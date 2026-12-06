#!/usr/bin/env node
/**
 * publish-release.mjs — 创建 GitHub / Gitee Release 并上传 APK。
 *
 * 凭据默认读 ~/.config/habitonia/release.env（或用 --env 指定）：
 *   GITHUB_TOKEN / GITEE_TOKEN / GITHUB_REPO / GITEE_REPO
 *
 * 用法：
 *   node publish-release.mjs --version 1.1.0 --apk <path> --notes <file>
 *        [--dry-run] [--skip-github] [--skip-gitee] [--env <file>]
 *
 * 先跑 --dry-run 确认仓库、tag、附件名；确认无误再去掉。
 * 已有的同 tag release 会复用，已存在同名附件会跳过。
 */

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, resolve } from 'node:path';

const args = parseArgs(process.argv.slice(2));
if (!args.version || !args.apk || !args.notes) {
    fail(
        '用法: publish-release.mjs --version X.Y.Z --apk <path> --notes <file> ' +
            '[--dry-run] [--skip-github] [--skip-gitee] [--env <file>]',
    );
}

const version = String(args.version).replace(/^v/, '');
const tag = `v${version}`;
const apkPath = resolve(args.apk);
const notesPath = resolve(args.notes);
const apk = await readFile(apkPath).catch(() => fail(`读不到 APK: ${apkPath}`));
const notes = await readFile(notesPath, 'utf8').catch(() =>
    fail(`读不到 Release 正文: ${notesPath}`),
);
const assetName = basename(apkPath);
if (!assetName.endsWith('.apk')) fail(`--apk 必须是 .apk 文件: ${assetName}`);
if (!notes.trim()) fail('Release 正文是空的');

const envPath = args.env
    ? resolve(args.env)
    : resolve(homedir(), '.config/habitonia/release.env');
const env = parseEnv(
    await readFile(envPath, 'utf8').catch(() =>
        fail(`读不到 ${envPath}；先复制 release.env.example 并填 token`),
    ),
);

const githubRepo = process.env.GITHUB_REPO || env.GITHUB_REPO;
const giteeRepo = process.env.GITEE_REPO || env.GITEE_REPO;
const githubToken = process.env.GITHUB_TOKEN || env.GITHUB_TOKEN;
const giteeToken = process.env.GITEE_TOKEN || env.GITEE_TOKEN;
const body = notes.trim();
const name = `Habitonia ${tag}`;

if (args.dryRun) {
    console.log(
        JSON.stringify(
            {
                tag,
                name,
                asset: assetName,
                apkBytes: apk.length,
                notesBytes: Buffer.byteLength(body),
                github: args.skipGithub ? 'skip' : githubRepo || '<missing>',
                gitee: args.skipGitee ? 'skip' : giteeRepo || '<missing>',
                tokenState: {
                    github: githubToken ? 'set' : 'missing',
                    gitee: giteeToken ? 'set' : 'missing',
                },
            },
            null,
            2,
        ),
    );
    process.exit(0);
}

const results = [];

if (!args.skipGithub) {
    if (!githubRepo || !githubToken) fail('缺少 GITHUB_REPO / GITHUB_TOKEN');
    const release = await githubCreateRelease(githubRepo, githubToken);
    const assetUrl = await githubUploadAsset(githubToken, release);
    results.push({ platform: 'GitHub', url: release.html_url, assetUrl });
}

if (!args.skipGitee) {
    if (!giteeRepo || !giteeToken) fail('缺少 GITEE_REPO / GITEE_TOKEN');
    const release = await giteeCreateRelease(giteeRepo, giteeToken);
    const assetUrl = await giteeUploadAsset(giteeRepo, giteeToken, release);
    results.push({
        platform: 'Gitee',
        url: `https://gitee.com/${giteeRepo}/releases/tag/${tag}`,
        assetUrl,
    });
}

for (const r of results) {
    console.log(`${r.platform}: ${r.url}`);
    if (r.assetUrl) console.log(`${r.platform} APK: ${r.assetUrl}`);
}

/* ─────────────── GitHub ─────────────── */

async function githubCreateRelease(repo, token) {
    const created = await githubApi(token, `/repos/${repo}/releases`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
            tag_name: tag,
            name,
            body,
            draft: false,
            prerelease: false,
        }),
    });

    if (created.res.ok) return created.data;
    if (created.res.status === 422) {
        const existing = await githubApi(
            token,
            `/repos/${repo}/releases/tags/${tag}`,
        );
        if (existing.res.ok) {
            console.log(`GitHub: ${tag} 的 release 已存在，复用`);
            return existing.data;
        }
    }
    fail(`GitHub 创建 release 失败 (${created.res.status}): ${redact(created.text)}`);
}

async function githubUploadAsset(token, release) {
    const existing = (release.assets || []).find((a) => a.name === assetName);
    if (existing) {
        console.log(`GitHub: 附件 ${assetName} 已存在，跳过上传`);
        return existing.browser_download_url;
    }

    const uploadBase = String(release.upload_url).replace(/\{.*$/, '');
    const res = await fetch(
        `${uploadBase}?name=${encodeURIComponent(assetName)}`,
        {
            method: 'POST',
            headers: {
                authorization: `Bearer ${token}`,
                accept: 'application/vnd.github+json',
                'x-github-api-version': '2022-11-28',
                'user-agent': 'habitonia-release',
                'content-type': 'application/vnd.android.package-archive',
                'content-length': String(apk.length),
            },
            body: apk,
        },
    );
    const text = await res.text();
    if (!res.ok) {
        fail(`GitHub 上传 APK 失败 (${res.status}): ${redact(text)}`);
    }
    const data = safeJson(text);
    return data?.browser_download_url || '';
}

async function githubApi(token, path, init = {}) {
    const res = await fetch(`https://api.github.com${path}`, {
        ...init,
        headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/vnd.github+json',
            'x-github-api-version': '2022-11-28',
            'user-agent': 'habitonia-release',
            ...(init.headers || {}),
        },
    });
    const text = await res.text();
    return { res, text, data: safeJson(text) };
}

/* ─────────────── Gitee ─────────────── */

async function giteeCreateRelease(repo, token) {
    const params = new URLSearchParams({
        access_token: token,
        tag_name: tag,
        name,
        body,
        target_commitish: 'main',
    });
    const res = await fetch(`https://gitee.com/api/v5/repos/${repo}/releases`, {
        method: 'POST',
        body: params,
    });
    const text = await res.text();
    const data = safeJson(text);
    if (res.ok && data) return data;

    const existing = await fetch(
        `https://gitee.com/api/v5/repos/${repo}/releases/tags/${tag}` +
            `?access_token=${encodeURIComponent(token)}`,
    );
    const existingText = await existing.text();
    const existingData = safeJson(existingText);
    if (existing.ok && existingData) {
        console.log(`Gitee: ${tag} 的发行版已存在，复用`);
        return existingData;
    }
    fail(`Gitee 创建发行版失败 (${res.status}): ${redact(text)}`);
}

async function giteeUploadAsset(repo, token, release) {
    if (!release?.id) fail('Gitee 返回的 release 没有 id，无法上传附件');

    const form = new FormData();
    form.set('access_token', token);
    form.set(
        'file',
        new Blob([apk], { type: 'application/vnd.android.package-archive' }),
        assetName,
    );

    const res = await fetch(
        `https://gitee.com/api/v5/repos/${repo}/releases/${release.id}/attach_files`,
        { method: 'POST', body: form },
    );
    const text = await res.text();
    if (!res.ok) {
        fail(`Gitee 上传 APK 失败 (${res.status}): ${redact(text)}`);
    }
    const data = safeJson(text);
    return data?.browser_download_url || data?.download_url || '';
}

/* ─────────────── 工具 ─────────────── */

function parseArgs(argv) {
    const out = { dryRun: false, skipGithub: false, skipGitee: false };
    const valueFlags = new Set([
        '--version',
        '--apk',
        '--notes',
        '--env',
    ]);
    for (let i = 0; i < argv.length; i++) {
        let arg = argv[i];
        if (arg === '--dry-run') {
            out.dryRun = true;
            continue;
        }
        if (arg === '--skip-github') {
            out.skipGithub = true;
            continue;
        }
        if (arg === '--skip-gitee') {
            out.skipGitee = true;
            continue;
        }
        const eq = arg.indexOf('=');
        if (arg.startsWith('--') && eq > 0) {
            const key = arg.slice(0, eq);
            const value = arg.slice(eq + 1);
            if (!valueFlags.has(key)) fail(`未知参数: ${key}`);
            out[key.slice(2)] = value;
            continue;
        }
        if (valueFlags.has(arg)) {
            const value = argv[++i];
            if (!value) fail(`${arg} 缺少值`);
            out[arg.slice(2)] = value;
            continue;
        }
        fail(`未知参数: ${arg}`);
    }
    return out;
}

function parseEnv(text) {
    const out = {};
    for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eq = trimmed.indexOf('=');
        if (eq < 0) continue;
        const key = trimmed.slice(0, eq).trim();
        let value = trimmed.slice(eq + 1).trim();
        if (
            (value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))
        ) {
            value = value.slice(1, -1);
        }
        out[key] = value;
    }
    return out;
}

function safeJson(text) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function redact(text) {
    let out = String(text ?? '');
    for (const token of [githubToken, giteeToken]) {
        if (token) out = out.split(token).join('<redacted>');
    }
    return out.slice(0, 2000);
}

function fail(message) {
    console.error(`publish-release: ${message}`);
    process.exit(1);
}