/**
 * transport.mjs — Git 托管的 Contents API（GitHub / Gitee）。
 *
 * 只做两件事：读一个文件（带 sha）、写一个文件（带 sha）。
 * 不缓存、不重试、不了解日志格式 —— 那些在 sync.mjs。
 */

const GITHUB = 'https://api.github.com';
const GITEE = 'https://gitee.com/api/v5';

export class TransportError extends Error {
    constructor(message, { status = 0, conflict = false } = {}) {
        super(message);
        this.name = 'TransportError';
        this.status = status;
        this.conflict = conflict;
    }
}

export function encodeBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let bin = '';
    const CHUNK = 0x8000;
    for (let i = 0; i < bytes.length; i += CHUNK) {
        bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
}

export function decodeBase64(b64) {
    const bin = atob(String(b64).replace(/\s/g, ''));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return new TextDecoder().decode(bytes);
}

function encodePath(path) {
    return String(path)
        .split('/')
        .map((s) => encodeURIComponent(s))
        .join('/');
}

export function createTransport(cfg, fetchImpl = fetch) {
    const isGitee = cfg.host === 'gitee';
    const api = isGitee ? GITEE : GITHUB;
    const repo = `${cfg.owner}/${cfg.repo}`;
    const branch = cfg.branch || 'main';

    const authHeaders = () =>
        isGitee
            ? {}
            : {
                  Authorization: `Bearer ${cfg.token}`,
                  Accept: 'application/vnd.github+json',
                  'X-GitHub-Api-Version': '2022-11-28',
              };

    const tokenQuery = () =>
        isGitee && cfg.token
            ? `&access_token=${encodeURIComponent(cfg.token)}`
            : '';

    function fail(res, what) {
        const conflict = res.status === 409 || res.status === 422;
        throw new TransportError(`${what} ${res.status}`, {
            status: res.status,
            conflict,
        });
    }

    /** Gitee 的 PUT 只更新已有文件（sha 必填），新建必须用 POST */
    const writeMethod = (sha) => (isGitee && !sha ? 'POST' : 'PUT');

    return {
        cfg,

        /** @returns {{text: string, sha: string|null}} 文件不存在时返回空文本 + null */
        async read(path) {
            const url =
                `${api}/repos/${repo}/contents/${encodePath(path)}` +
                `?ref=${encodeURIComponent(branch)}${tokenQuery()}`;

            const res = await fetchImpl(url, {
                method: 'GET',
                headers: authHeaders(),
            });

            if (res.status === 404) return { text: '', sha: null };
            if (!res.ok) fail(res, 'read');

            const json = await res.json();
            if (Array.isArray(json)) {
                throw new TransportError('read: 这是一个目录，不是文件', {
                    status: 200,
                });
            }
            return {
                text: json.content ? decodeBase64(json.content) : '',
                sha: json.sha ?? null,
            };
        },

        /** @returns {{sha: string|null}} */
        async write(path, text, sha, message) {
            const body = {
                message,
                content: encodeBase64(text),
                branch,
                ...(sha ? { sha } : {}),
                ...(isGitee && cfg.token ? { access_token: cfg.token } : {}),
            };

            const res = await fetchImpl(
                `${api}/repos/${repo}/contents/${encodePath(path)}`,
                {
                    method: writeMethod(sha),
                    headers: {
                        'Content-Type': 'application/json',
                        ...authHeaders(),
                    },
                    body: JSON.stringify(body),
                },
            );

            if (!res.ok) fail(res, 'write');
            const json = await res.json();
            return { sha: json?.content?.sha ?? null };
        },

        /** 列出某个目录下的 .md 文件名（用于训练历史） */
        async list(dir) {
            const url =
                `${api}/repos/${repo}/contents/${encodePath(dir)}` +
                `?ref=${encodeURIComponent(branch)}${tokenQuery()}`;

            const res = await fetchImpl(url, {
                method: 'GET',
                headers: authHeaders(),
            });
            if (res.status === 404) return [];
            if (!res.ok) fail(res, 'list');

            const json = await res.json();
            if (!Array.isArray(json)) return [];
            return json
                .filter((f) => f.type === 'file' && f.name.endsWith('.md'))
                .map((f) => `${dir}/${f.name}`);
        },
    };
}
