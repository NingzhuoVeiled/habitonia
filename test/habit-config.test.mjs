import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    moveItem,
    parseLauncher,
    habitMetaLines,
    updateHabit,
    findHabitByName,
    weekendsOff,
    isWeekendDate,
    isRestDay,
    streakOf,
    bestStreakOf,
} from '../web/core/habit-config.mjs';

/* ───────────── 顺序 ───────────── */

test('moveItem 上移 / 下移，不修改原数组', () => {
    const list = ['a', 'b', 'c'];
    assert.deepEqual(moveItem(list, 1, -1), ['b', 'a', 'c']);
    assert.deepEqual(moveItem(list, 1, 1), ['a', 'c', 'b']);
    assert.deepEqual(list, ['a', 'b', 'c']);
});

test('moveItem 越界返回 null', () => {
    const list = ['a', 'b'];
    assert.equal(moveItem(list, 0, -1), null);
    assert.equal(moveItem(list, 1, 1), null);
    assert.equal(moveItem(list, -1, 1), null);
    assert.equal(moveItem(list, 5, -1), null);
    assert.equal(moveItem([], 0, 1), null);
});

/* ───────────── launcher ───────────── */

test('parseLauncher 一行一步，去掉空行和首尾空格', () => {
    assert.deepEqual(parseLauncher('  open laptop \n\n close tabs\r\n timer  '), [
        'open laptop',
        'close tabs',
        'timer',
    ]);
    assert.deepEqual(parseLauncher(''), []);
    assert.deepEqual(parseLauncher(null), []);
});

/* ───────────── 行副标题 ───────────── */

test('habitMetaLines 按 minimum → launcher → annotation 顺序全部返回', () => {
    assert.deepEqual(
        habitMetaLines({
            minimum: '10 min',
            launcher: ['a', 'b'],
            annotation: 'why\nmore',
        }),
        ['10 min', 'a', 'b', 'why more'],
    );
});

test('habitMetaLines 显示完整 annotation，按空行分段并去掉 markdown 记号', () => {
    assert.deepEqual(habitMetaLines({ annotation: '## 先坐下来\n\n再想别的' }), [
        '先坐下来',
        '再想别的',
    ]);
    assert.deepEqual(habitMetaLines({ annotation: '**10 分钟**就算赢' }), ['10 分钟就算赢']);
    assert.deepEqual(habitMetaLines({ annotation: '- [ ] 打开电脑' }), ['打开电脑']);
    assert.deepEqual(habitMetaLines({ annotation: '[链接](https://example.com)' }), ['链接']);
});

test('habitMetaLines 空习惯返回空数组', () => {
    assert.deepEqual(habitMetaLines({}), []);
    assert.deepEqual(habitMetaLines({ minimum: '  ', launcher: [], annotation: '  ' }), []);
});

/* ───────────── 按名字找定义 ───────────── */

test('findHabitByName 认得别名和首尾空格', () => {
    const habits = [
        { name: 'workout', aliases: ['exercise'] },
        { name: 'read' },
    ];
    assert.equal(findHabitByName(habits, 'workout')?.name, 'workout');
    assert.equal(findHabitByName(habits, 'exercise')?.name, 'workout');
    assert.equal(findHabitByName(habits, ' read ')?.name, 'read');
});

test('findHabitByName 找不到或名字为空返回 null', () => {
    const habits = [{ name: 'read' }];
    assert.equal(findHabitByName(habits, 'run'), null);
    assert.equal(findHabitByName(habits, ''), null);
    assert.equal(findHabitByName(habits, null), null);
    assert.equal(findHabitByName(null, 'read'), null);
});

/* ───────────── 更新习惯定义 ───────────── */

test('updateHabit 写入新字段，原有字段保留，输入不被修改', () => {
    const habits = [{ name: 'study 1h', weekendRest: 'off' }];
    const next = updateHabit(habits, 'study 1h', {
        name: 'study 1h',
        minimum: '10 min',
        launcher: ['a', 'b'],
        annotation: 'why',
    });

    assert.deepEqual(next, [
        {
            name: 'study 1h',
            weekendRest: 'off',
            minimum: '10 min',
            launcher: ['a', 'b'],
            annotation: 'why',
        },
    ]);
    assert.deepEqual(habits, [{ name: 'study 1h', weekendRest: 'off' }]);
});

test('updateHabit 改名时旧名字进 aliases 并去重', () => {
    const habits = [{ name: 'english', aliases: ['speaking'] }];
    const next = updateHabit(habits, 'english', { name: 'english 10min' });

    assert.equal(next[0].name, 'english 10min');
    assert.deepEqual(next[0].aliases, ['speaking', 'english']);
});

test('updateHabit 清空字段时删掉键', () => {
    const habits = [
        { name: 'x', minimum: '1 min', launcher: ['a'], annotation: 'b' },
    ];
    const next = updateHabit(habits, 'x', {
        minimum: '',
        launcher: [],
        annotation: '  ',
    });

    assert.equal('minimum' in next[0], false);
    assert.equal('launcher' in next[0], false);
    assert.equal('annotation' in next[0], false);
});

test('updateHabit 设置 / 清空维度', () => {
    const habits = [{ name: 'x' }];
    const set = updateHabit(habits, 'x', { soul: ' 智慧 ' });
    assert.equal(set[0].soul, '智慧');

    const cleared = updateHabit(set, 'x', { soul: '' });
    assert.equal('soul' in cleared[0], false);
});

test('updateHabit 设置 / 清空早起习惯和目标时间', () => {
    const habits = [{ name: 'get up' }];
    const set = updateHabit(habits, 'get up', {
        early: true,
        earlyTarget: '7:5',
    });
    assert.equal(set[0].early, true);
    assert.equal(set[0].earlyTarget, '07:05');

    const fallback = updateHabit(habits, 'get up', {
        early: true,
        earlyTarget: 'abc',
    });
    assert.equal(fallback[0].earlyTarget, '07:30');

    const cleared = updateHabit(set, 'get up', { early: false });
    assert.equal('early' in cleared[0], false);
    assert.equal('earlyTarget' in cleared[0], false);
});

test('updateHabit 只更新传入的字段，其余字段不动', () => {
    const habits = [
        { name: 'x', minimum: '1 min', launcher: ['a'], annotation: 'b' },
    ];
    const next = updateHabit(habits, 'x', { name: 'x', minimum: '2 min' });

    assert.equal(next[0].minimum, '2 min');
    assert.deepEqual(next[0].launcher, ['a']);
    assert.equal(next[0].annotation, 'b');
});

test('updateHabit 找不到返回 null', () => {
    assert.equal(updateHabit([{ name: 'x' }], 'y', { name: 'z' }), null);
});

test('updateHabit 写周末休息开关，落成 "on" / "off"', () => {
    const habits = [{ name: 'read' }];
    assert.equal(updateHabit(habits, 'read', { weekendRest: true })[0].weekendRest, 'on');
    assert.equal(updateHabit(habits, 'read', { weekendRest: false })[0].weekendRest, 'off');
});

/* ───────────── 周末休息 ───────────── */

test('weekendsOff 认 "on" / true，"off" 和缺省算关', () => {
    assert.equal(weekendsOff({ weekendRest: 'on' }), true);
    assert.equal(weekendsOff({ weekendRest: true }), true);
    assert.equal(weekendsOff({ weekendRest: 'off' }), false);
    assert.equal(weekendsOff({}), false);
});

test('isWeekendDate 只认周六周日', () => {
    assert.equal(isWeekendDate('2026-11-28'), true); // Sat
    assert.equal(isWeekendDate('2026-11-29'), true); // Sun
    assert.equal(isWeekendDate('2026-11-30'), false); // Mon
    assert.equal(isWeekendDate('2026-12-04'), false); // Fri
    assert.equal(isWeekendDate(''), false);
});

test('isRestDay：只有开了周末休息的习惯，周末才不算打卡日', () => {
    assert.equal(isRestDay({ weekendRest: 'on' }, '2026-11-28'), true);
    assert.equal(isRestDay({ weekendRest: 'on' }, '2026-11-30'), false);
    assert.equal(isRestDay({ weekendRest: 'off' }, '2026-11-28'), false);
});

test('streakOf：周末休息的习惯，连击穿过周末不断', () => {
    const done = new Set(['2026-11-26', '2026-11-27']);
    const isDone = (d) => done.has(d);

    assert.equal(streakOf({ weekendRest: 'on' }, '2026-11-29', isDone), 2);
    // 不开周末休息：周日的前一天是周六，没打就断了
    assert.equal(streakOf({ weekendRest: 'off' }, '2026-11-29', isDone), 0);
});

test('streakOf：休息日打了卡也算一天', () => {
    const done = new Set(['2026-11-26', '2026-11-27', '2026-11-28']);
    assert.equal(streakOf({ weekendRest: 'on' }, '2026-11-29', (d) => done.has(d)), 3);
});

test('bestStreakOf：中间只隔休息日算连续，不开开关就断开', () => {
    const dates = ['2026-11-26', '2026-11-27', '2026-11-30'];
    assert.equal(bestStreakOf({ weekendRest: 'on' }, dates), 3);
    assert.equal(bestStreakOf({ weekendRest: 'off' }, dates), 2);
});

test('bestStreakOf：空数据是 0，普通连续照旧', () => {
    assert.equal(bestStreakOf({}, []), 0);
    assert.equal(bestStreakOf({}, ['2026-11-01', '2026-11-02', '2026-11-03']), 3);
});
