#!/usr/bin/env node
/**
 * 本地预览服务器（只为开发用，零依赖）。
 *   node scripts/dev-server.mjs        → http://127.0.0.1:8787/
 *
 * 服务整个项目根目录，所以 web/ 里可以直接 import ../core/*.mjs、
 * fetch ../test/fixtures/*。
 */

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, extname, join, resolve, sep } from 'node:path';

const ROOT = resolve(process.env.ROOT ?? resolve(dirname(fileURLToPath(import.meta.url)), '..'));
const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '127.0.0.1';
// 根目录自己就有 index.html（部署包）时，让 / 直接用它；否则跳到 /web/
const HAS_INDEX = existsSync(resolve(ROOT, 'index.html'));

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
    try {
        const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
        if (url === '/' && !HAS_INDEX) {
            res.writeHead(302, { location: '/web/' }).end();
            return;
        }
        const target = url;
        let file = resolve(join(ROOT, target));

        if (file !== ROOT && !file.startsWith(ROOT + sep)) {
            res.writeHead(403).end('forbidden');
            return;
        }

        let info = await stat(file).catch(() => null);
        if (info?.isDirectory()) {
            file = join(file, 'index.html');
            info = await stat(file).catch(() => null);
        }
        if (!info) {
            res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
            res.end(`404 ${target}`);
            return;
        }

        res.writeHead(200, {
            'content-type': MIME[extname(file)] ?? 'application/octet-stream',
            'cache-control': 'no-store',
        });
        res.end(await readFile(file));
    } catch (err) {
        res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
        res.end(String(err));
    }
}).listen(PORT, HOST, () => {
    console.log(`habitonia dev → http://${HOST}:${PORT}/  (HOST=0.0.0.0 可让手机同网访问)`);
});
