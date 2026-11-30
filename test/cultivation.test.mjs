import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    XP_PER_HABIT,
    XP_PERFECT_DAY,
    XP_PER_TASK,
    habitXp,
    dayXp,
    realmOf,
    soulOf,
    soulForTags,
    taskXp,
    REALM_STEPS,
    SOUL_STEPS,
} from '../web/core/cultivation.mjs';

test('每天 5 个全勤 = 100 XP，不全勤没有 +50', () => {
    assert.deepEqual(dayXp(0), { xp: 0, perfect: false });
    assert.deepEqual(dayXp(1), { xp: 10, perfect: false });
    assert.deepEqual(dayXp(4), { xp: 40, perfect: false });
    assert.deepEqual(dayXp(5, true), { xp: 100, perfect: true });
    // perfect 但没有完成任何习惯：不给 +50
    assert.deepEqual(dayXp(0, true), { xp: 0, perfect: false });
    // 负数/NaN 当 0
    assert.deepEqual(dayXp(-3), { xp: 0, perfect: false });
    assert.deepEqual(dayXp(undefined), { xp: 0, perfect: false });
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
    assert.equal(realmOf(99).step.name, '练气一层');
    assert.equal(realmOf(100).step.name, '练气二层');
    assert.equal(realmOf(800).step.name, '练气九层');
    assert.equal(realmOf(899).step.name, '练气九层');
    assert.equal(realmOf(900).step.name, '筑基初期');
    assert.equal(realmOf(32999).step.name, '大乘后期');
    assert.equal(realmOf(33000).step.name, '渡劫');
    assert.equal(realmOf(36500).step.name, '渡劫大圆满');
    assert.equal(realmOf(36500).max, true);
    assert.equal(realmOf(999999).max, true);
});

test('realmOf：840 XP 是练气九层，离筑基还差 60', () => {
    const r = realmOf(840);
    assert.equal(r.step.name, '练气九层');
    assert.equal(r.next.name, '筑基初期');
    assert.equal(r.into, 40);
    assert.equal(r.span, 100);
    assert.equal(r.left, 60);
    assert.equal(r.progress, 0.4);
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

test('每天做一年正好满 9 阶，和全勤一年的总修为同时到顶', () => {
    assert.equal(365 * XP_PER_HABIT, 3650);
    assert.equal(soulOf(3600).step.name, '9阶');
    assert.equal(soulOf(3650).max, true);
});

test('一天全勤一年正好到总修为上限', () => {
    assert.equal(365 * (5 * XP_PER_HABIT + XP_PERFECT_DAY), 36500);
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
