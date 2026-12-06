/**
 * cultivation.mjs — 纯函数：经验规则、境界、四维阶数。
 *
 * 经验不存计数器，全部从日志推导：总修为决定境界，单个习惯的完成天数
 * 决定那一维的阶数。这里只做数，不读文件、不碰 DOM。
 *
 * 曲线按「全勤当天基础 XP 翻倍」校准：
 *  - 6 个习惯全勤 = 120 XP/天（5 个习惯是 100/天）
 *  - english / study 各自对应的滴答任务再 +5，全满实际 130 XP/天
 *  - 旧曲线 47,450（130/天 × 365 天）整体 ×1.5 → 71,175
 *  - 渡劫拆成初期 / 中期 / 后期 / 大圆满四段
 *  - 单维 3,600 = 每天完成，一年到 9 阶
 *
 * 连击奖励：习惯连续 ≥7 天，当天额外 +5（base 的 50%），只加总修为。
 * 全勤和连击都是额外奖励，互不叠乘——全勤永远按 base 算。
 *
 * 滴答任务、连击、洞府和炼化都是额外经验，会让曲线提前到顶。
 */

import { isRestDay, streakOf } from './habit-config.mjs';

export const XP_PER_HABIT = 10;
export const XP_PER_TASK = 5;
export const XP_PER_STREAK = 5; // 连续 7 天以上的习惯，当天额外 +50%
export const STREAK_MIN = 7;
export const MAX_XP = 71175;

/** 四个固定维度；Level 页、习惯编辑和滴答标签映射共用这个顺序 */
export const DIMENSIONS = ['肉身', '韧性', '智慧', '灵魂'];

/** 每次完成给这一维加多少（总修为也吃同样的 +10） */
export function habitXp(doneDays) {
    return Math.max(0, Math.floor(Number(doneDays) || 0)) * XP_PER_HABIT;
}

/**
 * 任务标签 → 维度。规则按配置顺序取第一个命中的标签；
 * 一个任务最多算一维，不因为打了多个标签而重复加分。
 */
export function soulForTags(tags, rules = []) {
    const list = Array.isArray(tags) ? tags : [];
    if (list.length === 0) return '';
    for (const rule of rules) {
        if (rule && rule.tag && list.includes(rule.tag)) {
            return rule.soul || '';
        }
    }
    return '';
}

/** 一组任务的经验：只有命中标签映射的才算 */
export function taskXp(tasks, rules = []) {
    let xp = 0;
    let counted = 0;
    for (const task of Array.isArray(tasks) ? tasks : []) {
        if (!task || task.checked === false) continue;
        if (!soulForTags(task.tags, rules)) continue;
        xp += XP_PER_TASK;
        counted += 1;
    }
    return { xp, counted };
}

/**
 * 一天的修为。perfect 由调用方按「当天该做的习惯是否全做了」判断，
 * 因为周末休息的习惯不应该算进分母。
 *
 * - 基础：每个完成 +10
 * - 全勤：再按基础 XP 加一遍（10 个全做 = 200，而不是把连击奖励也翻倍）
 * - 连击：连续 ≥7 天的每个习惯再 +5（50% 基础），只加一次
 *
 * 全勤和连击都是额外奖励，互不叠乘：全勤奖励永远按 base（n × 10）算。
 */
export function dayXp(done, perfect = false, streakCount = 0) {
    const n = Math.max(0, Math.floor(Number(done) || 0));
    const all = !!perfect && n > 0;
    const streak = Math.min(
        n,
        Math.max(0, Math.floor(Number(streakCount) || 0)),
    );
    const base = n * XP_PER_HABIT;
    return {
        xp: base + (all ? base : 0) + streak * XP_PER_STREAK,
        perfect: all,
    };
}

/** 日志里按名字（含别名）找某个习惯当天的行 */
function entryFor(habit, list) {
    if (!Array.isArray(list)) return null;
    for (const name of [habit.name, ...(habit.aliases ?? [])]) {
        const entry = list.find((x) => x.name === name);
        if (entry) return entry;
    }
    return null;
}

/**
 * XP 收支明细：把日志还原成一条条可读的收入。
 *
 * - 习惯：每完成一个 +10
 * - 全勤加成：当天该做的习惯全做时，再记一条与基础习惯 XP 等额的加成
 * - 滴答任务：命中标签映射的每个 +5
 *
 * 目前没有扣减项。取消勾选会直接删掉日志行，不是一笔可追溯的支出，
 * 所以 expenses 恒为 0；收支面板会把这一点写清楚。
 */
export function xpLedger({
    habits = [],
    byDate = new Map(),
    didaByDate = new Map(),
    refineByDate = new Map(),
    caveByDate = new Map(),
    rules = [],
    since,
    taskSince = since,
    today,
    isRest = isRestDay,
} = {}) {
    const habitFrom = since ?? today ?? '';
    const taskFrom = taskSince ?? habitFrom;
    const dates = new Set([
        ...(byDate?.keys?.() ?? []),
        ...(didaByDate?.keys?.() ?? []),
        ...(refineByDate?.keys?.() ?? []),
        ...(caveByDate?.keys?.() ?? []),
    ]);
    const days = [];
    let income = 0;

    for (const date of [...dates].sort()) {
        if (!today || date > today) continue;
        const entries = [];

        if (date >= habitFrom) {
            const done = [];
            for (const habit of habits) {
                const entry = entryFor(habit, byDate.get(date));
                if (!entry?.checked || entry.skipped) continue;
                done.push(habit.name);
                entries.push({
                    kind: 'habit',
                    name: habit.name,
                    soul: habit.soul || '',
                    xp: XP_PER_HABIT,
                });

                // 连续 ≥7 天的习惯：当天额外 +50%（+5），只加一次
                const streak = streakOf(habit, date, (day) => {
                    const hit = entryFor(habit, byDate.get(day));
                    return !!hit?.checked && !hit.skipped;
                });
                if (streak >= STREAK_MIN) {
                    entries.push({
                        kind: 'streak',
                        name: habit.name,
                        soul: habit.soul || '',
                        xp: XP_PER_STREAK,
                    });
                }
            }

            const active = habits.filter((h) => !isRest(h, date));
            const perfect =
                active.length > 0 &&
                active.every((h) => done.includes(h.name));
            if (perfect) {
                entries.push({
                    kind: 'bonus',
                    name: 'Perfect day',
                    soul: '',
                    xp: done.length * XP_PER_HABIT,
                });
            }

            // 炼化是买来的修为：只进总修为，不进四维，也不参与全勤判断
            for (const refine of refineByDate.get(date) ?? []) {
                if (!refine || !(refine.xp > 0)) continue;
                entries.push({
                    kind: 'refine',
                    name: refine.name || 'Refine',
                    soul: '',
                    xp: refine.xp,
                    amount: refine.amount,
                    currency: refine.currency || refine.kind,
                });
            }

            // 洞府：成功才发 XP，只进总修为
            for (const cave of caveByDate.get(date) ?? []) {
                if (!cave || !(cave.xp > 0)) continue;
                entries.push({
                    kind: 'cave',
                    name: cave.name || 'Cave',
                    soul: '',
                    xp: cave.xp,
                    level: cave.level,
                    depth: cave.depth,
                });
            }
        }

        if (date >= taskFrom) {
            for (const task of didaByDate.get(date) ?? []) {
                if (!task || task.checked === false) continue;
                const soul = soulForTags(task.tags, rules);
                if (!soul) continue;
                entries.push({
                    kind: 'task',
                    name: task.name || '',
                    soul,
                    xp: XP_PER_TASK,
                });
            }
        }

        const total = entries.reduce((sum, entry) => sum + entry.xp, 0);
        if (total <= 0) continue;
        income += total;
        days.push({ date, entries, total });
    }

    days.reverse();
    const expenses = 0;
    return {
        days,
        income,
        expenses,
        net: income - expenses,
    };
}

/* ───────────── 总修为：九个境界 ───────────── */

const REALM_DEFS = [
    ['练气一层', 0, '练气', '一层'],
    ['练气二层', 195, '练气', '二层'],
    ['练气三层', 390, '练气', '三层'],
    ['练气四层', 585, '练气', '四层'],
    ['练气五层', 780, '练气', '五层'],
    ['练气六层', 975, '练气', '六层'],
    ['练气七层', 1170, '练气', '七层'],
    ['练气八层', 1365, '练气', '八层'],
    ['练气九层', 1560, '练气', '九层'],
    ['筑基初期', 1755, '筑基', '初期'],
    ['筑基中期', 3120, '筑基', '中期'],
    ['筑基后期', 4485, '筑基', '后期'],
    ['金丹初期', 5850, '金丹', '初期'],
    ['金丹中期', 8190, '金丹', '中期'],
    ['金丹后期', 10530, '金丹', '后期'],
    ['元婴初期', 12675, '元婴', '初期'],
    ['元婴中期', 15990, '元婴', '中期'],
    ['元婴后期', 19305, '元婴', '后期'],
    ['化神初期', 22425, '化神', '初期'],
    ['化神中期', 26325, '化神', '中期'],
    ['化神后期', 30225, '化神', '后期'],
    ['炼虚初期', 34125, '炼虚', '初期'],
    ['炼虚中期', 38025, '炼虚', '中期'],
    ['炼虚后期', 41925, '炼虚', '后期'],
    ['合体初期', 45825, '合体', '初期'],
    ['合体中期', 49140, '合体', '中期'],
    ['合体后期', 52455, '合体', '后期'],
    ['大乘初期', 55575, '大乘', '初期'],
    ['大乘中期', 58500, '大乘', '中期'],
    ['大乘后期', 61425, '大乘', '后期'],
    ['渡劫初期', 64350, '渡劫', '初期'],
    ['渡劫中期', 66625, '渡劫', '中期'],
    ['渡劫后期', 68900, '渡劫', '后期'],
    ['渡劫大圆满', 71175, '渡劫', '大圆满'],
];

export const REALM_STEPS = REALM_DEFS.map(([name, at, group, stage], index) => ({
    name,
    at,
    group,
    stage,
    index,
}));

/* ───────────── 单维：1–9 阶 ───────────── */

const SOUL_XP = [0, 40, 100, 200, 400, 800, 1400, 2300, 3600];

export const SOUL_STEPS = SOUL_XP.map((at, index) => ({
    name: `${index + 1}阶`,
    at,
    index,
}));

/* ───────────── 查表 ───────────── */

function progression(steps, xp) {
    const value = Math.max(0, Number(xp) || 0);
    let i = steps.length - 1;
    while (i > 0 && steps[i].at > value) i--;

    const step = steps[i];
    const next = steps[i + 1] ?? null;
    const span = next ? next.at - step.at : 0;
    const into = next ? value - step.at : 0;

    return {
        step,
        next,
        index: i,
        into,
        span,
        left: next ? next.at - value : 0,
        progress: next ? Math.min(1, Math.max(0, into / span)) : 1,
        max: !next,
    };
}

/** 总修为 → 当前境界、下一阶、进度 */
export function realmOf(xp) {
    return progression(REALM_STEPS, xp);
}

/** 单维经验 → 当前阶数、下一阶、进度 */
export function soulOf(xp) {
    return progression(SOUL_STEPS, xp);
}
