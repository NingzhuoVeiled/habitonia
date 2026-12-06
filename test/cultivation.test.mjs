import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    XP_PER_HABIT,
    XP_PER_TASK,
    MAX_XP,
    habitXp,
    dayXp,
    realmOf,
    soulOf,
    soulForTags,
    taskXp,
    xpLedger,
    REALM_STEPS,
    SOUL_STEPS,
} from '../web/core/cultivation.mjs';

test('全勤翻倍：5 个 100 XP，6 个 120 XP', () => {
    assert.deepEqual(dayXp(0), { xp: 0, perfect: false });
    assert.deepEqual(dayXp(1), { xp: 10, perfect: false });
    assert.deepEqual(dayXp(4), { xp: 40, perfect: false });
    assert.deepEqual(dayXp(5, true), { xp: 100, perfect: true });
    assert.deepEqual(dayXp(6, true), { xp: 120, perfect: true });
    // perfect 但没有完成任何习惯：不给翻倍
    assert.deepEqual(dayXp(0, true), { xp: 0, perfect: false });
    // 负数/NaN 当 0
    assert.deepEqual(dayXp(-3), { xp: 0, perfect: false });
    assert.deepEqual(dayXp(undefined), { xp: 0, perfect: false });
});

test('连击奖励：每个 ≥7 天的习惯 +5，全勤只翻基础 XP', () => {
    // 5 个习惯，1 个连续 7 天：基础 50 + 全勤 50 + 连击 5
    assert.deepEqual(dayXp(5, true, 1), { xp: 105, perfect: true });
    // 不是全勤：基础 50 + 连击 5
    assert.deepEqual(dayXp(5, false, 1), { xp: 55, perfect: false });
    // 5 个都在连击：基础 50 + 全勤 50 + 25
    assert.deepEqual(dayXp(5, true, 5), { xp: 125, perfect: true });
    // 没完成任何习惯时连击不生效
    assert.deepEqual(dayXp(0, true, 3), { xp: 0, perfect: false });
});

test('habitXp：完成天数 × 10', () => {
    assert.equal(habitXp(15), 150);
    assert.equal(habitXp(0), 0);
    assert.equal(habitXp(undefined), 0);
    assert.equal(habitXp(-1), 0);
});

test('境界表覆盖 9 个大境界，经验严格递增', () => {
    assert.deepEqual(
        [...new Set(REALM_STEPS.map((s) => s.group))],
        ['练气', '筑基', '金丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫'],
    );
    for (let i = 1; i < REALM_STEPS.length; i++) {
        assert.ok(REALM_STEPS[i].at > REALM_STEPS[i - 1].at, `${REALM_STEPS[i].name} 门槛没有递增`);
    }
});

test('realmOf：边界落在正确的小阶上', () => {
    assert.equal(realmOf(0).step.name, '练气一层');
    assert.equal(realmOf(194).step.name, '练气一层');
    assert.equal(realmOf(195).step.name, '练气二层');
    assert.equal(realmOf(1560).step.name, '练气九层');
    assert.equal(realmOf(1754).step.name, '练气九层');
    assert.equal(realmOf(1755).step.name, '筑基初期');
    assert.equal(realmOf(61424).step.name, '大乘中期');
    assert.equal(realmOf(61425).step.name, '大乘后期');
    assert.equal(realmOf(64350).step.name, '渡劫初期');
    assert.equal(realmOf(66625).step.name, '渡劫中期');
    assert.equal(realmOf(68900).step.name, '渡劫后期');
    assert.equal(realmOf(71175).step.name, '渡劫大圆满');
    assert.equal(realmOf(71175).max, true);
    assert.equal(realmOf(999999).max, true);
});

test('realmOf：1100 XP 是练气六层，离练气七层还差 70', () => {
    const r = realmOf(1100);
    assert.equal(r.step.name, '练气六层');
    assert.equal(r.next.name, '练气七层');
    assert.equal(r.into, 125);
    assert.equal(r.span, 195);
    assert.equal(r.left, 70);
    assert.ok(Math.abs(r.progress - 125 / 195) < 0.000001);
});

test('realmOf：负数和非法值归零', () => {
    assert.equal(realmOf(-100).step.name, '练气一层');
    assert.equal(realmOf(Number.NaN).step.name, '练气一层');
});

test('单维 9 阶经验门槛递增，3,600 满阶', () => {
    assert.equal(SOUL_STEPS.length, 9);
    assert.equal(SOUL_STEPS[0].at, 0);
    assert.equal(SOUL_STEPS.at(-1).at, 3600);
    for (let i = 1; i < SOUL_STEPS.length; i++) {
        assert.ok(SOUL_STEPS[i].at > SOUL_STEPS[i - 1].at);
    }
});

test('soulOf：边界和进度', () => {
    assert.equal(soulOf(0).step.name, '1阶');
    assert.equal(soulOf(39).step.name, '1阶');
    assert.equal(soulOf(40).step.name, '2阶');
    assert.equal(soulOf(99).step.name, '2阶');
    assert.equal(soulOf(100).step.name, '3阶');
    assert.equal(soulOf(199).step.name, '3阶');
    assert.equal(soulOf(200).step.name, '4阶');
    assert.equal(soulOf(399).step.name, '4阶');
    assert.equal(soulOf(400).step.name, '5阶');
    assert.equal(soulOf(2299).step.name, '7阶');
    assert.equal(soulOf(2300).step.name, '8阶');
    assert.equal(soulOf(3599).step.name, '8阶');
    assert.equal(soulOf(3600).step.name, '9阶');
    assert.equal(soulOf(3600).max, true);

    const s = soulOf(280);
    assert.equal(s.step.name, '4阶');
    assert.equal(s.next.name, '5阶');
    assert.equal(s.left, 120);
    assert.ok(Math.abs(s.progress - 0.4) < 0.001);
});

test('单个习惯每天做一年：3,650 XP，超过 9 阶的 3,600', () => {
    assert.equal(365 * XP_PER_HABIT, 3650);
    assert.equal(soulOf(3600).step.name, '9阶');
    assert.equal(soulOf(3650).max, true);
});

test('旧曲线整体 ×1.5：MAX_XP = 71,175，渡劫分四段', () => {
    assert.equal(dayXp(6, true).xp, 120);
    // 旧曲线：6 个习惯全勤 + english / study 各自的任务 +5
    assert.equal(365 * (dayXp(6, true).xp + 2 * XP_PER_TASK), 47450);
    assert.equal(MAX_XP, 71175);
    assert.equal(Math.round(47450 * 1.5), MAX_XP);
    assert.equal(realmOf(MAX_XP).max, true);
    assert.equal(realmOf(MAX_XP - 1).max, false);
    assert.deepEqual(
        REALM_STEPS.filter((step) => step.group === '渡劫').map(
            (step) => step.stage,
        ),
        ['初期', '中期', '后期', '大圆满'],
    );
    // 5 个习惯仍然是 100/天，一年 36,500
    assert.equal(365 * dayXp(5, true).xp, 36500);
});

test('soulForTags：按规则顺序取第一个命中', () => {
    const rules = [
        { tag: '生活', soul: '灵魂' },
        { tag: '学习', soul: '智慧' },
    ];
    // 两个标签都命中时，规则表里靠前的 生活 赢
    assert.equal(soulForTags(['学习', '生活'], rules), '灵魂');
    assert.equal(soulForTags(['学习'], rules), '智慧');
    assert.equal(soulForTags(['工作'], rules), '');
    assert.equal(soulForTags([], rules), '');
    assert.equal(soulForTags(['学习'], []), '');
});

test('taskXp：命中标签每个 +5，一个任务最多算一次', () => {
    const rules = [{ tag: '学习', soul: '智慧' }];
    const tasks = [
        { id: '1', tags: ['学习'], checked: true },
        { id: '2', tags: ['学习', '生活'], checked: true },
        { id: '3', tags: ['工作'], checked: true },
        { id: '4', tags: ['学习'], checked: false },
        { id: '5', tags: ['学习'], checked: true },
    ];
    assert.deepEqual(taskXp(tasks, rules), { xp: 15, counted: 3 });
    assert.equal(XP_PER_TASK, 5);
    assert.deepEqual(taskXp(undefined, rules), { xp: 0, counted: 0 });
});

const LEDGER_HABITS = [
    { name: 'A', soul: '肉身' },
    { name: 'B', soul: '智慧' },
    { name: 'C', soul: '韧性' },
];
const LEDGER_RULES = [{ tag: '学习', soul: '智慧' }];

test('xpLedger：按天列出习惯、全勤加成和任务收入，新的在前', () => {
    const ledger = xpLedger({
        habits: LEDGER_HABITS,
        byDate: new Map([
            [
                '2026-12-01',
                [
                    { name: 'A', checked: true },
                    { name: 'B', checked: false },
                ],
            ],
            [
                '2026-12-02',
                [
                    { name: 'A', checked: true },
                    { name: 'B', checked: true },
                    { name: 'C', checked: true },
                ],
            ],
        ]),
        didaByDate: new Map([
            [
                '2026-12-01',
                [
                    { id: '1', name: '背单词', tags: ['学习'], checked: true },
                    { id: '2', name: '倒垃圾', tags: ['家务'], checked: true },
                    { id: '3', name: '取消的任务', tags: ['学习'], checked: false },
                ],
            ],
            [
                '2026-12-02',
                [{ id: '4', name: '读书', tags: ['学习'], checked: true }],
            ],
        ]),
        rules: LEDGER_RULES,
        since: '2026-12-01',
        taskSince: '2026-12-01',
        today: '2026-12-02',
    });

    assert.deepEqual(ledger.days.map((d) => d.date), ['2026-12-02', '2026-12-01']);
    assert.deepEqual(ledger.days.map((d) => d.total), [65, 15]);
    assert.deepEqual(
        ledger.days[0].entries.map((e) => [e.kind, e.name, e.soul, e.xp]),
        [
            ['habit', 'A', '肉身', 10],
            ['habit', 'B', '智慧', 10],
            ['habit', 'C', '韧性', 10],
            ['bonus', 'Perfect day', '', 30],
            ['task', '读书', '智慧', 5],
        ],
    );
    assert.deepEqual(
        ledger.days[1].entries.map((e) => [e.kind, e.name, e.xp]),
        [
            ['habit', 'A', 10],
            ['task', '背单词', 5],
        ],
    );
    assert.equal(ledger.income, 80);
    assert.equal(ledger.expenses, 0);
    assert.equal(ledger.net, 80);
});

test('xpLedger：休息日不算分母，全勤只按当天该做的习惯判断', () => {
    const ledger = xpLedger({
        habits: [
            ...LEDGER_HABITS.slice(0, 2),
            { name: 'C', soul: '韧性', weekendRest: 'on' },
        ],
        byDate: new Map([
            [
                '2026-12-05', // 周六
                [
                    { name: 'A', checked: true },
                    { name: 'B', checked: true },
                ],
            ],
        ]),
        since: '2026-12-05',
        taskSince: '2026-12-05',
        today: '2026-12-05',
    });

    assert.equal(ledger.days.length, 1);
    assert.equal(ledger.days[0].total, 40);
    assert.deepEqual(
        ledger.days[0].entries.map((e) => e.kind),
        ['habit', 'habit', 'bonus'],
    );
});

test('xpLedger：改名后用 alias 仍算，跳过 / 未完成 / since 之前都不算', () => {
    const ledger = xpLedger({
        habits: [
            { name: 'A', aliases: ['old A'], soul: '肉身' },
            { name: 'D', soul: '智慧' },
        ],
        byDate: new Map([
            [
                '2026-11-30', // since 之前
                [{ name: 'old A', checked: true }],
            ],
            [
                '2026-12-01',
                [
                    { name: 'old A', checked: true },
                    { name: 'D', checked: true, skipped: true },
                ],
            ],
        ]),
        didaByDate: new Map([
            ['2026-11-30', [{ id: '1', name: '旧的', tags: ['学习'], checked: true }]],
            ['2026-12-01', [{ id: '2', name: '背单词', tags: ['学习'], checked: true }]],
        ]),
        rules: LEDGER_RULES,
        since: '2026-12-01',
        taskSince: '2026-12-01',
        today: '2026-12-01',
    });

    assert.deepEqual(ledger.days.map((d) => d.date), ['2026-12-01']);
    assert.equal(ledger.days[0].total, 15);
    assert.deepEqual(
        ledger.days[0].entries.map((e) => [e.kind, e.name, e.xp]),
        [
            ['habit', 'A', 10],
            ['task', '背单词', 5],
        ],
    );
});

test('xpLedger：没有 XP 的日子和未来日期不出现', () => {
    const ledger = xpLedger({
        habits: LEDGER_HABITS,
        byDate: new Map([
            ['2026-12-01', []],
            [
                '2026-12-03', // 未来
                [{ name: 'A', checked: true }],
            ],
        ]),
        didaByDate: new Map([
            ['2026-12-01', [{ id: '1', tags: ['家务'], checked: true }]],
            ['2026-12-02', [{ id: '2', tags: [], checked: true }]],
        ]),
        rules: LEDGER_RULES,
        since: '2026-12-01',
        taskSince: '2026-12-01',
        today: '2026-12-02',
    });

    assert.deepEqual(ledger.days, []);
    assert.equal(ledger.income, 0);
    assert.equal(ledger.net, 0);
});

test('xpLedger：空数据不报错', () => {
    const ledger = xpLedger({ today: '2026-12-01', since: '2026-12-01' });
    assert.deepEqual(ledger, { days: [], income: 0, expenses: 0, net: 0 });
});

test('xpLedger：连续第 7 天起多一条连击 +5，全勤加成仍按基础 10', () => {
    const habits = [{ name: 'study', soul: '智慧' }];
    const byDate = new Map();
    for (let i = 1; i <= 7; i++) {
        const date = `2026-12-0${i}`;
        byDate.set(date, [{ name: 'study', checked: true, skipped: false }]);
    }
    const ledger = xpLedger({
        habits,
        byDate,
        didaByDate: new Map(),
        refineByDate: new Map(),
        since: '2026-12-01',
        taskSince: '2026-12-01',
        today: '2026-12-07',
    });

    // 前 6 天每天 10 + 全勤 10；第 7 天多 5
    assert.equal(ledger.income, 6 * 20 + 25);
    const day7 = ledger.days.find((d) => d.date === '2026-12-07');
    assert.deepEqual(
        day7.entries.map((e) => [e.kind, e.xp]),
        [
            ['habit', 10],
            ['streak', 5],
            ['bonus', 10],
        ],
    );
    assert.equal(day7.total, 25);
});
