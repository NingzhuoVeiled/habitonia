import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    CAVE_DEPTHS,
    CAVE_LEVELS,
    appendCaveLine,
    caveConditions,
    caveDepth,
    caveLevelFor,
    caveLine,
    caveProgress,
    caveXp,
    indexCave,
    parseCave,
    rollCaveCosts,
    shiftIso,
    weekStart,
} from '../web/core/cave.mjs';

test('洞府等级与深度表完整，费用递增', () => {
    assert.equal(CAVE_LEVELS.length, 7);
    assert.equal(caveLevelFor('练气').name, '金丹');
    assert.equal(caveLevelFor('筑基').name, '金丹');
    assert.equal(caveLevelFor('金丹').name, '金丹');
    assert.equal(caveLevelFor('元婴').name, '元婴');
    assert.equal(caveLevelFor('渡劫').name, '渡劫');
    assert.equal(CAVE_DEPTHS.map((depth) => depth.id).join(','), 'shallow,mid,deep');
    for (let i = 1; i < CAVE_LEVELS.length; i += 1) {
        assert.ok(CAVE_LEVELS[i].rate > CAVE_LEVELS[i - 1].rate);
        assert.ok(CAVE_LEVELS[i].shallow > CAVE_LEVELS[i - 1].shallow);
        assert.ok(CAVE_LEVELS[i].deep > CAVE_LEVELS[i - 1].deep);
    }
});

test('费用：同周同洞府固定，浅中不超上限，深层不超余额', () => {
    const level = caveLevelFor('金丹');
    const week = weekStart('2026-12-06');
    const a = rollCaveCosts({ week, level, balance: 100 });
    const b = rollCaveCosts({ week, level, balance: 100 });
    assert.deepEqual(a, b);
    assert.ok(a.shallow >= level.shallow && a.shallow <= level.shallow * 3);
    assert.ok(a.mid >= level.mid && a.mid <= level.mid * 5);
    assert.ok(a.deep >= level.deep && a.deep <= 100);
    assert.equal(week, '2026-11-30');
    assert.equal(shiftIso(week, 7), '2026-12-07');
});

test('费用：浅 < 中 < 深，余额不足也不会倒挂', () => {
    const week = weekStart('2026-12-06');
    for (const level of CAVE_LEVELS) {
        for (const balance of [0, 1, 5, 17, 30, 60, 120]) {
            const costs = rollCaveCosts({ week, level, balance });
            assert.ok(
                costs.shallow < costs.mid,
                `${level.name} balance ${balance}: 浅 ${costs.shallow} 应小于中 ${costs.mid}`,
            );
            assert.ok(
                costs.mid < costs.deep,
                `${level.name} balance ${balance}: 中 ${costs.mid} 应小于深 ${costs.deep}`,
            );
        }
    }
});

test('XP：按实际消耗 × 每灵石收益率 × 深度倍率', () => {
    const gold = caveLevelFor('金丹');
    const tribulation = caveLevelFor('渡劫');
    assert.equal(caveXp(gold, 'shallow', 2), 20);
    assert.equal(caveXp(gold, 'deep', 7), 126);
    assert.equal(caveXp(tribulation, 'deep', 50), 2700);
    assert.equal(caveDepth('deep').mult, 1.8);
});

test('挑战条件：浅中一条，深层复合；高层三条', () => {
    assert.deepEqual(caveConditions('focus', 'shallow'), [
        { kind: 'focus', need: 3 },
    ]);
    assert.deepEqual(caveConditions('habit', 'mid'), [
        { kind: 'habit', need: 4 },
    ]);
    assert.deepEqual(caveConditions('focus', 'deep', '金丹'), [
        { kind: 'focus', need: 5 },
        { kind: 'sleep', need: 4 },
    ]);
    assert.deepEqual(caveConditions('focus', 'deep', '渡劫'), [
        { kind: 'focus', need: 5 },
        { kind: 'sleep', need: 4 },
        { kind: 'sleepBefore', need: 3 },
    ]);
    assert.deepEqual(caveConditions('sleep', 'deep', '金丹'), [
        { kind: 'sleep', need: 5 },
        { kind: 'sleepBefore', need: 4 },
        { kind: 'wakeBefore', need: 4 },
    ]);
});

test('日志行可以写回并解析；同月索引按 id 去重', () => {
    const line = caveLine({
        id: 'c-1',
        week: '2026-12-01',
        level: '金丹',
        depth: 'deep',
        cost: 7,
        xp: 126,
        type: 'focus',
        start: '2026-12-06',
        end: '2026-12-12',
        date: '2026-12-06',
    });
    assert.match(line, /Cave \[id:: c-1\]/);
    const parsed = parseCave(appendCaveLine('', line));
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].level, '金丹');
    assert.equal(parsed.entries[0].depth, 'deep');
    assert.equal(parsed.entries[0].cost, 7);
    assert.equal(parsed.entries[0].xp, 126);
    const index = indexCave({ '2026-12': appendCaveLine('', line) });
    assert.equal(index.entries.length, 1);
    assert.equal(index.cost, 7);
    assert.equal(index.byId.get('c-1').type, 'focus');
});

function focusDay(date) {
    return [
        { type: 'pomodoro', min: 25, date },
        { type: 'pomodoro', min: 25, date },
        { type: 'pomodoro', min: 25, date },
        { type: 'pomodoro', min: 25, date },
    ];
}

test('进度：专注达标 3 天成功；只有 2 天则在截止后失败', () => {
    const entry = {
        level: '金丹',
        depth: 'shallow',
        type: 'focus',
        start: '2026-12-01',
        end: '2026-12-05',
    };
    const focusByDate = new Map([
        ['2026-12-01', focusDay('2026-12-01')],
        ['2026-12-02', focusDay('2026-12-02')],
        ['2026-12-03', focusDay('2026-12-03')],
    ]);
    const ok = caveProgress(entry, {
        habits: [],
        byDate: new Map(),
        focusByDate,
        today: '2026-12-05',
    });
    assert.equal(ok.status, 'success');
    assert.equal(ok.conditions[0].done, 3);

    focusByDate.delete('2026-12-03');
    const fail = caveProgress(entry, {
        habits: [],
        byDate: new Map(),
        focusByDate,
        today: '2026-12-06',
    });
    assert.equal(fail.status, 'fail');
    assert.equal(fail.conditions[0].done, 2);
});

test('进度：睡眠时间和全勤都能从日志算出来', () => {
    const clock = (date, sleep, wake) => ({
        name: 'clock',
        checked: true,
        tokens: [
            ...(sleep ? [{ key: 'sleep', value: sleep }] : []),
            ...(wake ? [{ key: 'wake', value: wake }] : []),
        ],
        date,
    });
    const byDate = new Map([
        ['2026-12-01', [clock('2026-12-01', '23:00', '07:00')]],
        ['2026-12-02', [clock('2026-12-02', '23:20', '06:50')]],
        ['2026-12-03', [clock('2026-12-03', '03:30', '09:30')]],
    ]);
    const entry = {
        level: '金丹',
        depth: 'deep',
        type: 'sleep',
        start: '2026-12-01',
        end: '2026-12-07',
    };
    const progress = caveProgress(entry, {
        habits: [],
        byDate,
        focusByDate: new Map(),
        today: '2026-12-03',
    });
    const map = Object.fromEntries(
        progress.conditions.map((item) => [item.kind, item.done]),
    );
    assert.equal(map.sleep, 3);
    assert.equal(map.sleepBefore, 2);
    assert.equal(map.wakeBefore, 2);

    const habits = [{ name: 'a' }, { name: 'b' }];
    const habitDay = (date) => [
        { name: 'a', checked: true, date },
        { name: 'b', checked: true, date },
    ];
    const habitEntry = {
        level: '金丹',
        depth: 'shallow',
        type: 'habit',
        start: '2026-12-01',
        end: '2026-12-05',
    };
    const habitProgress = caveProgress(habitEntry, {
        habits,
        byDate: new Map([
            ['2026-12-01', habitDay('2026-12-01')],
            ['2026-12-02', habitDay('2026-12-02')],
            ['2026-12-03', habitDay('2026-12-03')],
        ]),
        focusByDate: new Map(),
        today: '2026-12-05',
    });
    assert.equal(habitProgress.status, 'success');
    assert.equal(habitProgress.conditions[0].done, 3);
});