#!/usr/bin/env node
/**
 * 把 dist/ 推到静态托管（默认 GitHub Pages）。
 *
 *   node scripts/deploy.mjs
 *   REPO=git@github.com:someone/site.git node scripts/deploy.mjs
 *
 * 走 SSH，不需要 token。每次都是新开一个仓库、只保留一个提交，
 * 所以 dist/.git 里不会有历史堆积（强制推送）。
 */

import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const REPO = process.env.REPO ?? 'git@github.com:NingzhuoVeiled/habit-app.git';

function run(cmd, args, opts = {}) {
    return execFileSync(cmd, args, {
        cwd: DIST,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        ...opts,
    }).trim();
}

function fail(msg) {
    console.error(msg);
    process.exit(1);
}

// 1. 先构建（构建失败就别往下走）
console.log('› build');
execFileSync(process.execPath, [join(ROOT, 'scripts/build.mjs')], { stdio: 'inherit' });

// 2. 仓库还不存在的话，git 只会给一句 "Repository not found"，很难懂
try {
    execFileSync('git', ['ls-remote', '--exit-code', REPO, 'HEAD'], {
        stdio: ['ignore', 'ignore', 'ignore'],
        timeout: 30000,
    });
} catch (e) {
    if (e.status === 2) {
        console.log('› 远端还是空的，继续');
    } else {
        fail(
            `\n远端还不行：${REPO}\n` +
                'SSH 能连上但仓库不存在。先在 GitHub 上建一个空仓库（Public，不要勾 README/LICENSE），\n' +
                '或者换一个地址：REPO=git@github.com:<你>/<仓库>.git node scripts/deploy.mjs\n',
        );
    }
}

// 3. dist 单独当仓库，单提交、强制推送
run('git', ['init', '-b', 'main']);
run('git', ['add', '-A']);
run('git', [
    '-c',
    'user.name=habit-app',
    '-c',
    'user.email=habit-app@localhost',
    'commit',
    '-m',
    `deploy ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`,
]);
run('git', ['remote', 'add', 'origin', REPO]);
run('git', ['push', '-f', 'origin', 'main']);

const files = run('git', ['ls-files']).split('\n').length;
console.log(`\n✓ 已推送 ${files} 个文件 → ${REPO}`);

const m = /github\.com[:/]([^/]+)\/([^/]+?)(?:\.git)?$/.exec(REPO);
if (m) {
    const [, owner, repo] = m;
    console.log(`\n还差一步（只能在网页上点）：`);
    console.log(`  1. 打开 https://github.com/${owner}/${repo}/settings/pages`);
    console.log(`  2. Source 选 "Deploy from a branch"，Branch 选 main / (root)，Save`);
    console.log(`  3. 等一分钟，站点地址：https://${owner}.github.io/${repo}/`);
}
