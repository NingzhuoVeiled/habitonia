#!/usr/bin/env node
/**
 * 生成可托管的 dist/（零依赖）。
 *
 * 和直接 cp -r web/ dist/ 的区别：
 *   1. dev-data.mjs 不进包 —— 它读的是 ../../test/fixtures，线上没有。
 *      app.mjs 里那行 import 换成一个必抛错的桩：没配置仓库时照旧进连接页。
 *   2. sw.js 的预缓存清单按实际产出的文件生成。清单里有一个 404，addAll
 *      就会整个失败、SW 装不上；手抄清单迟早会漏。
 *   3. 缓存名带内容指纹，发新版自动换缓存。
 *   4. .nojekyll —— GitHub Pages 才不会拿 Jekyll 去处理这些文件。
 */

import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_VERSION, GITEE_RELEASES_URL, RELEASES } from '../web/core/releases.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'web');
const OUT = join(ROOT, 'dist');

// 只有本地开发才用得到，不进包
const DROP = new Set(['dev-data.mjs']);

async function walk(dir, base = dir, out = []) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) await walk(p, base, out);
        else out.push(relative(base, p).split(sep).join('/'));
    }
    return out;
}

function mustReplace(text, from, to, what) {
    if (!text.includes(from)) throw new Error(`build: 找不到${what}，源文件结构变了`);
    return text.replace(from, to);
}

async function main() {
    // 只允许删 dist 本身
    if (resolve(OUT) === resolve(ROOT) || !OUT.endsWith(`${sep}dist`)) {
        throw new Error(`build: 拒绝清理 ${OUT}`);
    }
    const info = await stat(OUT).catch(() => null);
    if (info?.isSymbolicLink?.()) throw new Error('build: dist 是符号链接，先手动处理');
    await rm(OUT, { recursive: true, force: true });
    await mkdir(OUT, { recursive: true });

    // 1. 拷文件
    for (const rel of await walk(SRC)) {
        if (DROP.has(rel)) continue;
        await mkdir(dirname(join(OUT, rel)), { recursive: true });
        await cp(join(SRC, rel), join(OUT, rel), { recursive: true });
    }

    // 2. app.mjs：预览入口换成桩
    const appPath = join(OUT, 'app.mjs');
    let app = await readFile(appPath, 'utf8');
    app = mustReplace(
        app,
        "import { loadDev } from './dev-data.mjs';",
        "// dist 里没有 fixture：预览入口必抛错，reload() 兜底进连接页\nconst loadDev = async () => {\n    throw new Error('preview data is not bundled');\n};",
        '预览数据的 import',
    );
    await writeFile(appPath, app);

    // 3. version.json：已安装的 APK 启动时查线上最新版本；浏览器走 SW 自动更新，不用它
    await writeFile(
        join(OUT, 'version.json'),
        `${JSON.stringify(
            {
                version: CURRENT_VERSION,
                date: RELEASES[0].date,
                download: GITEE_RELEASES_URL,
            },
            null,
            2,
        )}\n`,
    );

    // 4. sw.js：清单按实际文件生成，缓存名带指纹
    const files = (await walk(OUT))
        .filter((p) => p !== 'sw.js' && p !== '.nojekyll' && p !== 'version.json')
        .sort();
    const hash = createHash('sha256');
    for (const p of files) hash.update(p).update(await readFile(join(OUT, p)));
    const version = hash.digest('hex').slice(0, 8);

    // './' 是打开首页时那个导航请求，缓存它才能离线启动
    const shell = ['./', ...files.map((p) => `./${p}`)];
    const list = shell.map((p) => `    '${p}',`).join('\n');

    const swPath = join(OUT, 'sw.js');
    let sw = await readFile(swPath, 'utf8');
    sw = mustReplace(sw, /const CACHE = '[^']*';/.exec(sw)?.[0] ?? '\0', `const CACHE = 'habitonia-${version}';`, '缓存名');

    const start = sw.indexOf('const SHELL = [');
    const end = sw.indexOf('];', start);
    if (start < 0 || end < 0) throw new Error('build: 找不到 sw.js 的 SHELL 清单');
    sw = sw.slice(0, start) + `const SHELL = [\n${list}\n` + sw.slice(end);
    await writeFile(swPath, sw);

    // 5. GitHub Pages 别走 Jekyll
    await writeFile(join(OUT, '.nojekyll'), '');

    console.log(`dist/  ${shell.length} 个文件  cache=habitonia-${version}`);
    for (const p of shell) console.log(`  ${p}`);
}

await main();
