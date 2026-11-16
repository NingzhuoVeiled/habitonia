#!/usr/bin/env node
/**
 * 把 workout.md 里的训练表转成行日志，输出到 <out>/2026-*.md。
 * 默认只写到临时目录，不碰仓库。
 *
 *   node scripts/migrate-workout.mjs [--src <workout.md>] [--out <dir>]
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

import { parse } from '../web/core/habit-log.mjs';
import {
    parseWorkoutTable,
    tableToDays,
    renderMonthFiles,
} from '../web/core/workout-table.mjs';
import { EXERCISE_RENAME, BODYWEIGHT } from '../web/core/workout-names.mjs';

function arg(name, fallback) {
    const i = process.argv.indexOf(`--${name}`);
    return i >= 0 ? process.argv[i + 1] : fallback;
}

const src = resolve(
    arg(
        'src',
        '/home/ningzhuo/000-repositories/life-system/habit-and-workout/workout.md',
    ),
);
const outDir = resolve(arg('out', join(tmpdir(), 'habit-app-migrate')));

const text = readFileSync(src, 'utf8');
const table = parseWorkoutTable(text);
const { days } = tableToDays(text, {
    bodyweight: BODYWEIGHT,
    rename: EXERCISE_RENAME,
});
const files = renderMonthFiles(days);

mkdirSync(outDir, { recursive: true });

console.log(`源文件   ${src}`);
console.log(`表头     ${table.header.join(' | ')}`);
console.log(`训练记录 ${table.rows.length} 天`);
console.log('');

let total = 0;
for (const [name, content] of files) {
    const p = join(outDir, name);
    writeFileSync(p, content, 'utf8');

    const parsed = parse(content);
    const dates = [...new Set(parsed.entries.map((e) => e.date))];
    total += parsed.entries.length;

    console.log(`${p}`);
    console.log(`  行数 ${parsed.entries.length} / 天数 ${dates.length}`);

    for (const d of dates) {
        const lines = parsed.entries.filter((e) => e.date === d);
        console.log(`  ${d}  ${lines.map((e) => e.name).join('、')}`);
    }
    console.log('');
}

console.log(`合计 ${total} 行，写入 ${files.size} 个文件。`);
console.log('原文件未被修改。核对无误后，把这几个文件复制到 habit-and-workout/workout/ 下即可。');
