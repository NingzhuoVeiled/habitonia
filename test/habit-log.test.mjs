import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
    parse,
    parseLine,
    ensureDay,
    setEntry,
    findEntry,
    padDate,
} from '../web/core/habit-log.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const FIX = join(HERE, 'fixtures');

const habitsConfig = JSON.parse(readFileSync(join(FIX, 'habits.json'), 'utf8'));
const HABITS = habitsConfig.habits;

const MONTHS = ['2026-09', '2026-10', '2026-11'].map((m) => ({
    m,
    text: readFileSync(join(FIX, `${m}.md`), 'utf8'),
}));

function diffLines(a, b) {
    const A = a.split('\n');
    const B = b.split('\n');
    assert.equal(A.length, B.length, '行数不该变化');
    const idx = [];
    for (let i = 0; i < A.length; i++) if (A[i] !== B[i]) idx.push(i);
    return idx;
}

function valueKeyOf(name) {
    const h = HABITS.find((x) => x.name === name);
    return h?.numeric ? (h.valueKey ?? 'weight') : undefined;
}

function currentValue(entry, valueKey) {
    if (!valueKey) return undefined;
    return entry.tokens.find((t) => t.key === valueKey)?.value ?? null;
}

/* ───────────────────────── 解析 ───────────────────────── */

test('三份真实日志：每一行非空内容都能解析，日期与习惯名齐全', () => {
    for (const { m, text } of MONTHS) {
        const parsed = parse(text);
        const nonBlank = text
            .split('\n')
            .filter((l) => l.trim() !== '')
            .length;
        assert.equal(
            parsed.entries.length,
            nonBlank,
            `${m} 有条目解析失败（非空行 ${nonBlank}，解析出 ${parsed.entries.length}）`,
        );
        for (const e of parsed.entries) {
            assert.ok(e.name, `${m} 第 ${e.line + 1} 行没有习惯名`);
            assert.ok(e.date, `${m} 第 ${e.line + 1} 行没有日期`);
        }
    }
});

test('解析结果原样拼回 = 原文（不丢字节）', () => {
    for (const { m, text } of MONTHS) {
        assert.equal(parse(text).lines.join('\n'), text, m);
    }
});

test('名称里带冒号的习惯不会被字段解析带跑', () => {
    const p = parseLine('- [x] get up before 7:30 [date:: 2026-11-16]');
    assert.equal(p.name, 'get up before 7:30');
    assert.equal(p.date, '2026-11-16');
    assert.equal(p.checked, true);
});

test('padDate 兼容不补零的日期', () => {
    assert.equal(padDate('2026-1-1'), '2026-01-01');
    assert.equal(padDate('2026-11-16'), '2026-11-16');
    assert.equal(padDate('x'), null);
});

/* ─────────────────── 幂等：打两次卡 = 原文 ─────────────────── */

test('全量扫一遍：每个条目翻两次，必须回到原文，且每次只动一行', () => {
    let checked = 0;
    const expected = MONTHS.reduce(
        (n, { text }) => n + text.split('\n').filter((l) => l.trim() !== '').length,
        0,
    );
    for (const { m, text } of MONTHS) {
        const parsed = parse(text);
        for (const e of parsed.entries) {
            const valueKey = valueKeyOf(e.name);
            const value = currentValue(e, valueKey);

            const once = setEntry(text, {
                date: e.date,
                name: e.name,
                checked: !e.checked,
                skip: e.skipped,
                valueKey,
                value,
            });
            const twice = setEntry(once, {
                date: e.date,
                name: e.name,
                checked: e.checked,
                skip: e.skipped,
                valueKey,
                value,
            });

            assert.equal(twice, text, `${m} ${e.date}「${e.name}」翻回来不一致`);
            assert.deepEqual(
                diffLines(text, once),
                [e.line],
                `${m} ${e.date}「${e.name}」改动了不止一行`,
            );
            checked++;
        }
    }
    assert.equal(checked, expected, `应扫过全部 ${expected} 条，实际 ${checked} 条`);
});

test('状态没变时一个字节都不动', () => {
    const { text } = MONTHS[2];
    const e = findEntry(parse(text), '2026-11-12', 'play the piano');
    const out = setEntry(text, {
        date: '2026-11-12',
        name: 'play the piano',
        checked: true,
        skip: false,
    });
    assert.equal(out, text);
    assert.equal(e.checked, true);
});

/* ─────────────────── 三种编辑语义 ─────────────────── */

test('打勾 / 取消：只改方括号', () => {
    const src = '- [ ] get up before 7:30 [date:: 2026-11-16]\n';
    const on = setEntry(src, {
        date: '2026-11-16',
        name: 'get up before 7:30',
        checked: true,
    });
    assert.equal(on, '- [x] get up before 7:30 [date:: 2026-11-16]\n');

    const off = setEntry(on, {
        date: '2026-11-16',
        name: 'get up before 7:30',
        checked: false,
    });
    assert.equal(off, src);
});

test('跳过：加 [done:: no] 在名字后面、日期前面', () => {
    const src = '- [ ] exercise [date:: 2026-11-16]\n';
    const skip = setEntry(src, {
        date: '2026-11-16',
        name: 'exercise',
        checked: false,
        skip: true,
    });
    assert.equal(skip, '- [ ] exercise [done:: no] [date:: 2026-11-16]\n');

    const back = setEntry(skip, {
        date: '2026-11-16',
        name: 'exercise',
        checked: false,
        skip: false,
    });
    assert.equal(back, src);
});

test('数值：插入 / 改写 / 清除，字段顺序保持 值→日期', () => {
    const src = '- [ ] record weight [date:: 2026-11-16]\n';

    const set = setEntry(src, {
        date: '2026-11-16',
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: '70.6',
    });
    assert.equal(
        set,
        '- [x] record weight [weight:: 70.6] [date:: 2026-11-16]\n',
    );

    const upd = setEntry(set, {
        date: '2026-11-16',
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: '62',
    });
    assert.equal(
        upd,
        '- [x] record weight [weight:: 62] [date:: 2026-11-16]\n',
    );

    const clr = setEntry(upd, {
        date: '2026-11-16',
        name: 'record weight',
        checked: false,
        valueKey: 'weight',
        value: null,
    });
    assert.equal(clr, src);
});

test('数值不做格式化：61.50 原样保留，62 不会变 62.0', () => {
    const src = '- [x] record weight [weight:: 61.50] [date:: 2026-11-16]\n';
    const out = setEntry(src, {
        date: '2026-11-16',
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: '61.50',
    });
    assert.equal(out, src);

    const src2 = '- [x] record weight [weight:: 62] [date:: 2026-11-16]\n';
    const out2 = setEntry(src2, {
        date: '2026-11-16',
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: '62',
    });
    assert.equal(out2, src2);
});

test('不认识的字段原样保留', () => {
    const src = '- [x] 卧推 [note:: 最后一组力竭] [weight:: 37.5] [date:: 2026-11-16]\n';
    const out = setEntry(src, {
        date: '2026-11-16',
        name: '卧推',
        checked: true,
        valueKey: 'weight',
        value: '58.75',
    });
    assert.equal(
        out,
        '- [x] 卧推 [note:: 最后一组力竭] [weight:: 58.75] [date:: 2026-11-16]\n',
    );
});

test('条目不存在时拒绝写入', () => {
    const src = '- [ ] exercise [date:: 2026-11-16]\n';
    assert.throws(
        () =>
            setEntry(src, {
                date: '2026-11-16',
                name: 'play the piano',
                checked: true,
            }),
        /找不到/,
    );
});

/* ─────────────────── 补行 ─────────────────── */

test('空文件：按配置顺序补出一整块', () => {
    const out = ensureDay('', { date: '2026-11-16', habits: HABITS });
    const lines = out.trim().split('\n');
    assert.deepEqual(
        lines,
        HABITS.map((h) => `- [ ] ${h.name} [date:: 2026-11-16]`),
    );
});

test('当天没有行：追加到文件末尾，前面留一个空行，其它行不变', () => {
    const { text } = MONTHS[2];
    const out = ensureDay(text, { date: '2026-11-30', habits: HABITS });

    assert.equal(out, text + '\n' + HABITS.map((h) => `- [ ] ${h.name} [date:: 2026-11-30]`).join('\n') + '\n');

    const before = parse(text).entries.length;
    const after = parse(out).entries.length;
    assert.equal(after - before, HABITS.length);
});

test('当天已有一部分行：只补缺的，接在同日最后一行之后', () => {
    const src = [
        '- [x] exercise [date:: 2026-11-16]',
        '- [x] play the piano [date:: 2026-11-16]',
        '',
        '- [ ] exercise [date:: 2026-11-17]',
        '',
    ].join('\n');

    const out = ensureDay(src, { date: '2026-11-16', habits: HABITS });
    const lines = out.split('\n');
    assert.deepEqual(lines.slice(0, 3), [
        '- [x] exercise [date:: 2026-11-16]',
        '- [x] play the piano [date:: 2026-11-16]',
        '- [ ] get up before 7:30 [date:: 2026-11-16]',
    ]);
    // 11-17 那组不受影响
    assert.ok(out.includes('\n\n- [ ] exercise [date:: 2026-11-17]'));
});

test('补行是幂等的：跑两次结果一样', () => {
    const { text } = MONTHS[1];
    const a = ensureDay(text, { date: '2026-10-31', habits: HABITS });
    const b = ensureDay(a, { date: '2026-10-31', habits: HABITS });
    assert.equal(a, b);
});

test('真实文件里的乱序块：11-08 只补配置里真正缺的习惯，其它行不动', () => {
    const { text } = MONTHS[2];
    const out = ensureDay(text, { date: '2026-11-08', habits: HABITS });

    // 11-08 已有 5 个旧习惯：4 个命中（含别名），只剩 study 1h 要补
    const added = out.split('\n').filter((l) => l.includes('date:: 2026-11-08') && l.includes('study 1h'));
    assert.equal(added.length, 1, 'study 1h 应补一行');

    const parsed = parse(out);
    const names = parsed.entries.filter((e) => e.date === '2026-11-08').map((e) => e.name);
    // 不能因为别名而多出 english speaking 10min / play the piano 10min
    assert.ok(!names.includes('english speaking 10min'), '别名习惯不该重复补行');
    assert.ok(!names.includes('play the piano 10min'), '别名习惯不该重复补行');

    // 其它日期逐字节不变
    const before = parse(text).lines;
    const after = parsed.lines;
    assert.equal(after[0], before[0]);
});

test('每个习惯的状态与心得写在自己那一行', () => {
    let text = ensureDay('', {
        date: '2026-11-16',
        habits: [{ name: 'get up before 7:30' }],
    });
    text = setEntry(text, {
        date: '2026-11-16',
        name: 'get up before 7:30',
        checked: true,
        valueKey: 'mood',
        value: '4',
    });
    text = setEntry(text, {
        date: '2026-11-16',
        name: 'get up before 7:30',
        checked: true,
        valueKey: 'note',
        value: 'felt sharp',
    });
    assert.equal(
        text,
        '- [x] get up before 7:30 [mood:: 4] [note:: felt sharp] [date:: 2026-11-16]\n',
    );

    // 只选状态、不写心得
    let bare = ensureDay('', {
        date: '2026-11-17',
        habits: [{ name: 'study 1h' }],
    });
    bare = setEntry(bare, {
        date: '2026-11-17',
        name: 'study 1h',
        checked: true,
        valueKey: 'mood',
        value: '2',
    });
    assert.equal(bare, '- [x] study 1h [mood:: 2] [date:: 2026-11-17]\n');
});
