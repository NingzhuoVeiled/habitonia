import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    EMPTY_LIST,
    EMPTY_TAG,
    EMPTY_TASK,
    OTHER_KEY,
    customRange,
    dayRange,
    donutGroups,
    entriesInRange,
    focusSummary,
    focusYears,
    groupFocus,
    heatLevel,
    heatmapOptions,
    heatmapYear,
    monthRange,
    rangeFor,
    resolveEntry,
    shiftAnchor,
    shiftISO,
    startOfWeek,
    weekRange,
} from '../web/core/focus-stats.mjs';

function entry(min, over = {}) {
    return {
        date: '2026-12-06',
        start: '09:00',
        key: `pomodoro:${Math.random().toString(36).slice(2)}`,
        min,
        type: 'pomodoro',
        tasks: [],
        lists: [],
        tags: [],
        ...over,
    };
}

test('区间：周一开始，月按自然月，自定义倒置自动交换', () => {
    assert.equal(startOfWeek('2026-12-06'), '2026-11-30');
    assert.deepEqual(weekRange('2026-12-06'), {
        start: '2026-11-30',
        end: '2026-12-06',
    });
    assert.deepEqual(monthRange('2026-12-06'), {
        start: '2026-12-01',
        end: '2026-12-31',
    });
    assert.deepEqual(dayRange('2026-12-06'), {
        start: '2026-12-06',
        end: '2026-12-06',
    });
    assert.deepEqual(customRange('2026-12-06', '2026-12-01'), {
        start: '2026-12-01',
        end: '2026-12-06',
    });
    assert.deepEqual(rangeFor('week', '2026-12-06'), weekRange('2026-12-06'));
    assert.equal(shiftAnchor('month', '2026-01-31', 1), '2026-02-01');
    assert.equal(shiftISO('2026-12-31', 1), '2027-01-01');
});

test('focusSummary：今日/累计专注与灵石只算今天以前', () => {
    const byDate = new Map([
        ['2026-12-04', [entry(20)]],
        ['2026-12-05', [entry(25)]],
        ['2026-12-06', [entry(30)]],
        ['2026-12-07', [entry(40)]], // 未来测试数据不进统计
    ]);
    const summary = focusSummary(byDate, '2026-12-06');
    assert.equal(summary.todayMin, 30);
    assert.equal(summary.totalMin, 75);
    assert.equal(summary.todayStones, 1);
    assert.equal(summary.totalStones, 2);
    assert.equal(summary.todaySessions, 1);
    assert.equal(summary.totalSessions, 3);
});

test('entriesInRange：按日期取行，并截断未来', () => {
    const byDate = new Map([
        ['2026-12-05', [entry(25, { date: '2026-12-05' })]],
        ['2026-12-06', [entry(30, { date: '2026-12-06' })]],
        ['2026-12-07', [entry(40, { date: '2026-12-07' })]],
    ]);
    const list = entriesInRange(
        byDate,
        { start: '2026-12-01', end: '2026-12-31' },
        '2026-12-06',
    );
    assert.deepEqual(
        list.map((e) => e.min),
        [25, 30],
    );
});

test('groupFocus：Task/List 按数量分摊，Tag 每个都拿全额', () => {
    const entries = [
        entry(30, { tasks: ['A', 'B', 'A'] }),
        entry(20, { tasks: [] }),
    ];
    const task = groupFocus(entries, 'task');
    assert.equal(task.total, 50);
    assert.equal(task.groups.find((g) => g.key === 'A').minutes, 15);
    assert.equal(task.groups.find((g) => g.key === 'B').minutes, 15);
    assert.equal(
        task.groups.find((g) => g.key === EMPTY_TASK).minutes,
        20,
    );
    assert.equal(task.groups.find((g) => g.key === 'A').percent, 30);

    const tagEntries = [entry(30, { tags: ['x', 'y'] })];
    const tag = groupFocus(tagEntries, 'tag');
    assert.equal(tag.groups.find((g) => g.key === 'x').minutes, 30);
    assert.equal(tag.groups.find((g) => g.key === 'y').minutes, 30);
    assert.equal(tag.groups[0].percent, 100);
});

test('groupFocus：清单按唯一清单分摊，空清单进未分类', () => {
    const entries = [
        entry(40, { lists: ['Work', 'Study', 'Work'] }),
        entry(20, { lists: [] }),
    ];
    const result = groupFocus(entries, 'list');
    assert.equal(result.groups.find((g) => g.key === 'Work').minutes, 20);
    assert.equal(result.groups.find((g) => g.key === 'Study').minutes, 20);
    assert.equal(
        result.groups.find((g) => g.key === EMPTY_LIST).minutes,
        20,
    );
});

test('resolveEntry：旧 focus 行用同日 dida 任务兜底 list/tag', () => {
    const didaByDate = new Map([
        [
            '2026-12-06',
            [
                {
                    name: '写完周报',
                    project: '工作',
                    tags: ['工作', '写作'],
                },
            ],
        ],
    ]);
    const resolved = resolveEntry(
        entry(25, { tasks: ['写完周报'] }),
        didaByDate,
    );
    assert.deepEqual(resolved.lists, ['工作']);
    assert.deepEqual(resolved.tags, ['工作', '写作']);

    const own = resolveEntry(
        entry(25, { tasks: ['写完周报'], lists: ['自定义'], tags: ['自己的'] }),
        didaByDate,
    );
    assert.deepEqual(own.lists, ['自定义']);
    assert.deepEqual(own.tags, ['自己的']);
});

test('donutGroups：前 5 组 + Other', () => {
    const groups = Array.from({ length: 7 }, (_, i) => ({
        key: `g${i}`,
        minutes: 10 - i,
        percent: 0,
        colorIndex: i < 5 ? i : -1,
    }));
    const donut = donutGroups(groups, 49, { dimension: 'task' });
    assert.equal(donut.segments.length, 6);
    assert.equal(donut.segments.at(-1).key, OTHER_KEY);
    assert.equal(donut.segments.at(-1).minutes, 5 + 4);
    assert.equal(donut.overlap, false);

    const tagDonut = donutGroups(groups, 49, { dimension: 'tag' });
    assert.equal(tagDonut.overlap, true);
});

test('heatLevel：固定 6 档', () => {
    assert.equal(heatLevel(0), 0);
    assert.equal(heatLevel(1), 1);
    assert.equal(heatLevel(29), 1);
    assert.equal(heatLevel(30), 2);
    assert.equal(heatLevel(60), 3);
    assert.equal(heatLevel(120), 4);
    assert.equal(heatLevel(240), 5);
});

test('heatmapYear：按周铺满一年，按 task 分摊 / 按 tag 全额筛选', () => {
    const byDate = new Map([
        [
            '2026-01-01',
            [entry(30, { date: '2026-01-01', tasks: ['A', 'B'], tags: ['x'] })],
        ],
        [
            '2026-12-06',
            [entry(60, { date: '2026-12-06', tasks: ['A'], tags: ['x'] })],
        ],
    ]);

    const all = heatmapYear(byDate, 2026, { dim: 'all', value: '' }, {
        today: '2026-12-06',
    });
    assert.equal(all.cells.length, all.weeks);
    assert.equal(all.cells[0].length, 7);
    assert.ok(all.totalMinutes > 0);
    assert.equal(all.activeDays, 2);

    const task = heatmapYear(
        byDate,
        2026,
        { dim: 'task', value: 'A' },
        { today: '2026-12-06' },
    );
    assert.equal(task.totalMinutes, 15 + 60);

    const tag = heatmapYear(
        byDate,
        2026,
        { dim: 'tag', value: 'x' },
        { today: '2026-12-06' },
    );
    assert.equal(tag.totalMinutes, 30 + 60);
    assert.equal(tag.overlap, true);
});

test('heatmapOptions：各维度按分钟降序，空桶也有选项', () => {
    const byDate = new Map([
        [
            '2026-12-06',
            [
                entry(30, { tasks: ['A', 'B'], lists: ['Work'], tags: ['x'] }),
                entry(20, { tasks: [], lists: [], tags: [] }),
            ],
        ],
    ]);
    const options = heatmapOptions(byDate, 2026, { today: '2026-12-06' });
    assert.equal(options.task[0].value, EMPTY_TASK);
    assert.ok(options.task.some((o) => o.value === 'A'));
    assert.equal(options.task.find((o) => o.value === 'A').minutes, 15);
    assert.equal(options.list[0].value, 'Work');
    assert.equal(options.list.at(-1).value, EMPTY_LIST);
    assert.equal(options.tag[0].value, 'x');
    assert.equal(options.tag.at(-1).value, EMPTY_TAG);
});

test('focusYears：今年始终可选，未来数据排除', () => {
    const byDate = new Map([
        ['2025-01-01', [entry(25)]],
        ['2026-12-06', [entry(25)]],
        ['2027-01-01', [entry(25)]],
    ]);
    assert.deepEqual(focusYears(byDate, '2026-12-06'), [2025, 2026]);
});