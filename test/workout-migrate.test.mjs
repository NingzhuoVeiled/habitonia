import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { parse } from '../web/core/habit-log.mjs';
import {
    parseWorkoutTable,
    cellToEntry,
    tableToDays,
    renderMonthFiles,
} from '../web/core/workout-table.mjs';
import { EXERCISE_RENAME, BODYWEIGHT } from '../web/core/workout-names.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures');
const WORKOUT = readFileSync(join(FIX, 'workout.md'), 'utf8');
// 日志里的动作名统一用英文（原表头是中文）
const MIGRATE = { bodyweight: BODYWEIGHT, rename: EXERCISE_RENAME };

test('找到训练表：7 个动作列，9 条记录', () => {
    const t = parseWorkoutTable(WORKOUT);
    assert.deepEqual(t.header, [
        '深蹲',
        '卧推',
        '引体向上',
        '高位下拉',
        '侧平举',
        '悬垂举腿',
        '侧',
    ]);
    assert.equal(t.rows.length, 9);
    assert.equal(t.rows[0].date, '2026-09-05');
    assert.equal(t.rows.at(-1).date, '2026-11-12');
});

test('同一格的不同写法都能拆成 重量 + 次数', () => {
    const cases = [
        ['36.25 5x5', false, { weight: '36.25', reps: '5x5' }],
        ['9 5 3', true, { reps: '9,5,3' }],
        ['5x10', true, { reps: '5x10' }],
        ['25 10 7', false, { weight: '45', reps: '10,7' }],
        ['5 3x10', false, { weight: '7.5', reps: '3x10' }],
        ['40 3x5', false, { weight: '60', reps: '3x5' }],
        ['40kg 3x5', false, { weight: '60', reps: '3x5' }],
        ['', false, null],
    ];
    for (const [cell, bodyweight, want] of cases) {
        assert.deepEqual(
            cellToEntry(cell, { bodyweight }),
            want,
            `格子「${cell}」`,
        );
    }
});

test('带重量的行一律写成 `数字kg`', () => {
    const { days } = tableToDays(WORKOUT, MIGRATE);
    const weighted = days
        .flatMap((d) => d.lines)
        .filter((l) => l.includes('[weight::'));
    assert.ok(weighted.length >= 10, `带重量的行太少：${weighted.length}`);
    for (const line of weighted) {
        assert.match(line, /\[weight:: [\d.]+kg\]/, line);
    }
});

test('迁移出的行数 = 原表里非空格子的数量', () => {
    const t = parseWorkoutTable(WORKOUT);
    const nonEmpty = t.rows.reduce(
        (n, r) => n + r.cells.filter((c) => c.trim() !== '').length,
        0,
    );
    const { days } = tableToDays(WORKOUT, MIGRATE);
    const made = days.reduce((n, d) => n + d.lines.length, 0);
    assert.equal(made, nonEmpty);
});

test('回读对拍：生成的行解析回去，和原表格逐格一致', () => {
    const t = parseWorkoutTable(WORKOUT);
    const { days } = tableToDays(WORKOUT, MIGRATE);

    for (const row of t.rows) {
        const day = days.find((d) => d.date === row.date);
        const parsed = parse(day.lines.join('\n'));

        assert.equal(parsed.entries.length, day.lines.length);
        for (const e of parsed.entries) {
            assert.equal(e.date, row.date, `${row.date} 日期不一致`);
            assert.equal(e.checked, true);

            // 表头可能有两列映射到同一个名字（侧 / 侧平举），取真正有值的那列
            const idx = t.header
                .map((h, i) => [h, i])
                .filter(([h]) => (MIGRATE.rename[h] ?? h) === e.name)
                .map(([, i]) => i)
                .find((i) => row.cells[i] && row.cells[i].trim() !== '');
            assert.ok(idx !== undefined, `${row.date} 多出来的动作 ${e.name}`);

            const want = cellToEntry(row.cells[idx], {
                bodyweight: BODYWEIGHT.includes(e.name),
            });
            const got = {};
            const w = e.tokens.find((x) => x.key === 'weight')?.value;
            const r = e.tokens.find((x) => x.key === 'reps')?.value;
            if (w != null) got.weight = w.replace(/kg$/i, '');
            if (r != null) got.reps = r;
            assert.deepEqual(got, want, `${row.date}「${e.name}」`);
        }
    }
});

test('生成的月文件：三个月，天与天之间空一行', () => {
    const t = parseWorkoutTable(WORKOUT);
    const { days } = tableToDays(WORKOUT, MIGRATE);
    const files = renderMonthFiles(days);

    assert.deepEqual([...files.keys()], ['2026-09.md', '2026-10.md', '2026-11.md']);

    const novRows = t.rows.filter((r) => r.date.startsWith('2026-11'));
    const novCells = novRows.reduce(
        (n, r) => n + r.cells.filter((c) => c.trim() !== '').length,
        0,
    );

    const nov = files.get('2026-11.md');
    assert.ok(nov.includes('\n\n'), '11 月应有多个日期块');
    assert.equal(
        nov.split('\n').filter((l) => l.startsWith('- [x]')).length,
        novCells,
    );
    assert.ok(nov.endsWith('\n'), '文件应以换行结尾');
});

test('这些行能吃进 habit-log：确保能再次解析与写入', () => {
    const { days } = tableToDays(WORKOUT, MIGRATE);
    const text = renderMonthFiles(days).get('2026-11.md');
    const parsed = parse(text);
    assert.ok(parsed.entries.length > 0);
    for (const e of parsed.entries) {
        assert.match(e.date, /^\d{4}-\d{2}-\d{2}$/);
        assert.ok(e.tokens.some((t) => t.key === 'reps'));
    }
});
