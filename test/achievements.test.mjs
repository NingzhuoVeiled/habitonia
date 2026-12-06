import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    FAMILIES,
    RARITIES,
    computeAchievements,
} from '../web/core/achievements.mjs';

const pad = (n) => String(n).padStart(2, '0');

function iso(y, m, d) {
    return `${y}-${pad(m)}-${pad(d)}`;
}

function addDays(base, n) {
    const [y, m, d] = base.split('-').map(Number);
    const dt = new Date(y, m - 1, d + n);
    return iso(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
}

function range(start, n) {
    return Array.from({ length: n }, (_, i) => addDays(start, i));
}

function habitDays(days, name = 'read') {
    return new Map(days.map((d) => [d, [{ name, checked: true }]]));
}

function focusDays(days, min, extra = {}) {
    return new Map(days.map((d) => [d, [{ min, type: 'pomodoro', ...extra }]]));
}

const HABITS = [{ name: 'read', weekendRest: 'off' }];

function node(result, id) {
    return result.nodes.find((n) => n.id === id);
}

test('definitions: 39 base nodes, fixed family order, valid rarity', () => {
    const r = computeAchievements({ today: '2026-12-06' });
    assert.equal(r.total, 39);
    assert.equal(r.nodes.length, 39);
    assert.deepEqual(
        r.families.map((f) => f.id),
        [
            'streak',
            'total',
            'focus',
            'deep',
            'focusStreak',
            'resilience',
            'tag',
            'meta',
        ],
    );
    assert.equal(new Set(r.nodes.map((n) => n.id)).size, 39);
    assert.equal(r.families.find((f) => f.id === 'tag').nodes.length, 0);
    for (const n of r.nodes) {
        assert.ok(RARITIES[n.rarity], `${n.id} rarity`);
    }
});

test('连续 7 天：最后一天解锁，进度按当前连续', () => {
    const days = range('2026-11-30', 7);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-12-06',
    });
    const n = node(r, 'streak-7');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-12-06');
    assert.equal(n.value, 7);
    assert.equal(n.progress, 1);
});

test('连续：全休日跳过，不算断也不加天数', () => {
    const days = [
        '2026-11-23',
        '2026-11-24',
        '2026-11-25',
        '2026-11-26',
        '2026-11-27',
        '2026-11-30',
        '2026-12-01',
    ];
    const r = computeAchievements({
        habits: [{ name: 'read', weekendRest: 'on' }],
        byDate: habitDays(days),
        today: '2026-12-01',
    });
    const n = node(r, 'streak-7');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-12-01');
});

test('连续：断掉后成就进度保留最佳连续，当前连续单独记', () => {
    const days = [
        '2026-11-23',
        '2026-11-24',
        '2026-11-25',
        '2026-11-26',
        '2026-11-27',
        '2026-11-30',
    ];
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-12-01',
    });
    const n = node(r, 'streak-7');
    assert.equal(n.unlocked, false);
    assert.equal(n.value, 5);
    assert.equal(n.current, 1);
});

test('累计 30 天：按有打卡的日历日', () => {
    const days = range('2026-11-01', 30);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-11-30',
    });
    const n = node(r, 'total-30');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-11-30');
    assert.equal(n.value, 30);
});

test('专注时长：每 100 小时一档，10 小时先解锁', () => {
    const days = range('2026-11-27', 10);
    const r = computeAchievements({
        habits: HABITS,
        focusByDate: focusDays(days, 600),
        today: '2026-12-06',
    });
    const ten = node(r, 'focus-10');
    const hundred = node(r, 'focus-100');
    const two = node(r, 'focus-200');
    assert.equal(ten.unlocked, true);
    assert.equal(ten.date, '2026-11-27');
    assert.equal(hundred.unlocked, true);
    assert.equal(hundred.date, '2026-12-06');
    assert.equal(two.unlocked, false);
    assert.equal(two.value, 6000);
});

test('单日深度：6 / 7 / 8 小时同日解锁', () => {
    const r = computeAchievements({
        habits: HABITS,
        focusByDate: new Map([
            ['2026-12-06', [{ min: 480, type: 'timing' }]],
        ]),
        today: '2026-12-06',
    });
    for (const hours of [6, 7, 8]) {
        const n = node(r, `deep-${hours}`);
        assert.equal(n.unlocked, true, `${hours}h`);
        assert.equal(n.date, '2026-12-06');
    }
});

test('专注连续：7 天每天 25 分钟', () => {
    const days = range('2026-11-30', 7);
    const r = computeAchievements({
        habits: HABITS,
        focusByDate: focusDays(days, 25),
        today: '2026-12-06',
    });
    const n = node(r, 'focus-streak-7');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-12-06');
});

test('不屈不挠：7 天连续 + 断 3 天 + 回来 3 天', () => {
    const first = range('2026-11-01', 7);
    const back = range('2026-11-11', 3);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays([...first, ...back]),
        today: '2026-11-13',
    });
    const n = node(r, 'resilience-return');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-11-13');
    assert.equal(n.count, 1);
});

test('不屈不挠：断之前不足 7 天不算', () => {
    const first = range('2026-11-01', 6);
    const back = range('2026-11-10', 3);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays([...first, ...back]),
        today: '2026-11-12',
    });
    assert.equal(node(r, 'resilience-return').unlocked, false);
});

test('月满：自然月 28 天，只记第一次日期并累计月数', () => {
    const days = range('2026-11-01', 28);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-11-28',
    });
    const n = node(r, 'resilience-month');
    assert.equal(n.unlocked, true);
    assert.equal(n.date, '2026-11-28');
    assert.equal(n.count, 1);
});

test('标签专精：按真标签累计，每个标签 10 档', () => {
    const days = range('2026-11-27', 10);
    const r = computeAchievements({
        habits: HABITS,
        focusByDate: focusDays(days, 600, { tags: ['写作'] }),
        today: '2026-12-06',
    });
    assert.equal(r.tags.length, 1);
    assert.equal(r.tags[0].name, '写作');
    assert.equal(r.tags[0].minutes, 6000);
    assert.equal(r.tags[0].nodes.length, 10);
    const hundred = r.tags[0].nodes.find((n) => n.target === 100 * 60);
    assert.equal(hundred.unlocked, true);
    assert.equal(hundred.date, '2026-12-06');
    assert.equal(r.total, 49);
});

test('标签专精：没有显式标签时，用同日滴答任务的标签兜底', () => {
    const r = computeAchievements({
        habits: HABITS,
        focusByDate: focusDays(
            ['2026-12-06'],
            120,
            { tasks: ['写周报'] },
        ),
        didaByDate: new Map([
            [
                '2026-12-06',
                [{ name: '写周报', tags: ['工作'], checked: true }],
            ],
        ]),
        today: '2026-12-06',
    });
    assert.equal(r.tags.length, 1);
    assert.equal(r.tags[0].name, '工作');
    assert.equal(r.tags[0].minutes, 120);
});

test('空标签家族：没有卡牌', () => {
    const r = computeAchievements({ habits: HABITS, today: '2026-12-06' });
    const tag = r.families.find((f) => f.id === 'tag');
    assert.equal(tag.nodes.length, 0);
    assert.equal(r.tags.length, 0);
});

test('元成就：解锁 10 个后出现', () => {
    const days = range('2025-12-07', 365);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-12-06',
    });
    const meta = node(r, 'meta-10');
    assert.equal(meta.unlocked, true);
    assert.ok(meta.value >= 10);
});

test('进度：3 天连续显示 3 / 7', () => {
    const days = range('2026-12-04', 3);
    const r = computeAchievements({
        habits: HABITS,
        byDate: habitDays(days),
        today: '2026-12-06',
    });
    const n = node(r, 'streak-7');
    assert.equal(n.unlocked, false);
    assert.equal(n.value, 3);
    assert.equal(n.progress, 3 / 7);
});

test('家族顺序固定，节点名称和门槛不重复', () => {
    const ids = FAMILIES.map((f) => f.id);
    assert.equal(new Set(ids).size, ids.length);
    const r = computeAchievements({ today: '2026-12-06' });
    for (const f of r.families) {
        const targets = f.nodes.map((n) => `${n.family}:${n.target}`);
        assert.equal(new Set(targets).size, targets.length, f.id);
    }
});