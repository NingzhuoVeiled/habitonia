import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    SPIRIT_XP,
    STONE_MIN,
    appendRefineLine,
    focusStone,
    indexRefine,
    parseRefine,
    refineLine,
    refineXp,
    removeRefineById,
    stoneBalance,
    stoneTotals,
} from '../web/core/stone.mjs';
import { mergeRefine } from '../web/core/merge.mjs';
import { xpLedger } from '../web/core/cultivation.mjs';

const pomodoro = (min, id = 'f1', date = '2026-12-06') => ({
    id,
    type: 'pomodoro',
    min,
    date,
});
const timing = (min, id = 'f1', date = '2026-12-06') => ({
    id,
    type: 'timing',
    min,
    date,
});

test('focusStone：每个 ≥25 分钟番茄钟算 1 个灵石', () => {
    assert.equal(focusStone(pomodoro(STONE_MIN)), 1);
    assert.equal(focusStone(pomodoro(24)), 0);
    assert.equal(focusStone(pomodoro(30)), 1);
    assert.equal(focusStone(pomodoro(50)), 1);
    assert.equal(focusStone(timing(25)), 0);
    assert.equal(focusStone(null), 0);
});

test('stoneTotals：按天汇总灵石和深度专注次数', () => {
    const byDate = new Map([
        ['2026-12-01', [pomodoro(25, 'a', '2026-12-01'), timing(25, 'b', '2026-12-01')]],
        ['2026-12-02', [pomodoro(25, 'c', '2026-12-02'), pomodoro(50, 'd', '2026-12-02')]],
        ['2026-12-03', [pomodoro(24, 'e', '2026-12-03')]],
    ]);
    const totals = stoneTotals(byDate);
    assert.equal(totals.stone, 3);
    assert.equal(totals.sessions, 3);
    assert.deepEqual(totals.byDate.get('2026-12-01'), {
        stone: 1,
        sessions: 1,
    });
    assert.deepEqual(totals.byDate.get('2026-12-02'), {
        stone: 2,
        sessions: 2,
    });
    assert.equal(totals.byDate.has('2026-12-03'), false);
    assert.deepEqual(stoneTotals(new Map()), {
        stone: 0,
        sessions: 0,
        byDate: new Map(),
    });
});

test('stoneBalance：累计获得减已炼化，允许负数', () => {
    assert.equal(stoneBalance({ stone: 5 }, { stone: 1 }), 4);
    assert.equal(stoneBalance({ stone: 1 }, { stone: 3 }), -2);
    assert.equal(stoneBalance(undefined, undefined), 0);
});

test('refineXp：1 灵石 = 5 XP', () => {
    assert.equal(SPIRIT_XP, 5);
    assert.equal(refineXp(0), 0);
    assert.equal(refineXp(1), 5);
    assert.equal(refineXp(3), 15);
    assert.equal(refineXp('4'), 20);
});

test('refineLine / parseRefine：能来回', () => {
    const line = refineLine({
        id: 'r-1',
        amount: 3,
        xp: 15,
        date: '2026-12-06',
    });
    assert.equal(
        line,
        '- [x] Refine [id:: r-1] [amount:: 3] [xp:: 15] [date:: 2026-12-06]',
    );
    const parsed = parseRefine(`${line}\n`);
    assert.equal(parsed.entries.length, 1);
    assert.deepEqual(parsed.entries[0], {
        line: 0,
        raw: line,
        name: 'Refine',
        id: 'r-1',
        amount: 3,
        xp: 15,
        date: '2026-12-06',
    });
});

test('parseRefine：缺字段 / 未勾选 / 坏行都跳过，缺 xp 时按 5 XP 算', () => {
    const text = [
        '- [x] Refine [id:: a] [amount:: 2] [date:: 2026-12-06]',
        '- [ ] Refine [id:: b] [amount:: 2] [xp:: 10] [date:: 2026-12-06]',
        '- [x] Refine [id:: c] [xp:: 10] [date:: 2026-12-06]',
        '- [x] Refine [id:: d] [amount:: 2] [xp:: 10]',
        '- [x] plain line [date:: 2026-12-06]',
    ].join('\n');
    const parsed = parseRefine(text);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].id, 'a');
    assert.equal(parsed.entries[0].xp, 10);
});

test('indexRefine：累计已炼化灵石和 XP，按 id / 日期索引', () => {
    const months = {
        '2026-12': [
            refineLine({ id: 'r1', amount: 1, xp: 5, date: '2026-12-01' }),
            refineLine({ id: 'r2', amount: 3, xp: 15, date: '2026-12-02' }),
        ].join('\n'),
        '2027-01': refineLine({
            id: 'r3',
            amount: 2,
            xp: 10,
            date: '2027-01-01',
        }),
    };
    const index = indexRefine(months);
    assert.equal(index.stone, 6);
    assert.equal(index.xp, 30);
    assert.equal(index.byId.get('r2').month, '2026-12');
    assert.equal(index.byDate.get('2026-12-02')[0].id, 'r2');
});

test('removeRefineById / appendRefineLine：撤销与追加', () => {
    const line = refineLine({
        id: 'r1',
        amount: 1,
        xp: 5,
        date: '2026-12-06',
    });
    const text = appendRefineLine('', line);
    assert.equal(text, `${line}\n`);
    assert.equal(removeRefineById(text, 'r1'), '');
    assert.equal(removeRefineById(text, 'missing'), text);
});

test('xpLedger：炼化 XP 计入收入，但不进四维', () => {
    const date = '2026-12-06';
    const ledger = xpLedger({
        habits: [],
        byDate: new Map(),
        didaByDate: new Map(),
        refineByDate: new Map([
            [date, [{ id: 'r1', amount: 2, xp: 10, date }]],
        ]),
        rules: [],
        since: '2026-12-01',
        taskSince: '2026-12-01',
        today: date,
    });
    assert.equal(ledger.income, 10);
    assert.equal(ledger.expenses, 0);
    assert.equal(ledger.days.length, 1);
    assert.deepEqual(ledger.days[0].entries[0], {
        kind: 'refine',
        name: 'Refine',
        soul: '',
        xp: 10,
        amount: 2,
        currency: undefined,
    });
});

test('mergeRefine：按 id 取并集，本地优先', () => {
    const base = refineLine({
        id: 'a',
        amount: 1,
        xp: 5,
        date: '2026-12-01',
    });
    const remote = refineLine({
        id: 'b',
        amount: 2,
        xp: 10,
        date: '2026-12-02',
    });
    const local = refineLine({
        id: 'a',
        amount: 3,
        xp: 15,
        date: '2026-12-01',
    });
    const merged = mergeRefine(`${base}\n`, `${base}\n${remote}\n`, `${local}\n`);
    assert.match(merged, /\[id:: a\].*\[amount:: 3\]/);
    assert.match(merged, /\[id:: b\]/);
});