/**
 * cultivation.mjs — 纯函数：经验规则、境界、四维阶数。
 *
 * 经验不存计数器，全部从日志推导：总修为决定境界，单个习惯的完成天数
 * 决定那一维的阶数。这里只做数，不读文件、不碰 DOM。
 *
 * 曲线按「5 个习惯全勤 = 100 XP/天」校准：
 *  - 总修为 36,500 = 全勤一年到渡劫大圆满
 *  - 单维 3,600 = 每天完成，一年到 9 阶
 *
 * 滴答任务是额外经验：每项 +5、没有每日上限，会让曲线提前到顶。
 */

export const XP_PER_HABIT = 10;
export const XP_PERFECT_DAY = 50;
export const XP_PER_TASK = 5;
export const MAX_XP = 36500;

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
 */
export function dayXp(done, perfect = false) {
    const n = Math.max(0, Math.floor(Number(done) || 0));
    const all = !!perfect && n > 0;
    return {
        xp: n * XP_PER_HABIT + (all ? XP_PERFECT_DAY : 0),
        perfect: all,
    };
}

/* ───────────── 总修为：九个境界 ───────────── */

const REALM_DEFS = [
    ['练气一层', 0, '练气', '一层'],
    ['练气二层', 100, '练气', '二层'],
    ['练气三层', 200, '练气', '三层'],
    ['练气四层', 300, '练气', '四层'],
    ['练气五层', 400, '练气', '五层'],
    ['练气六层', 500, '练气', '六层'],
    ['练气七层', 600, '练气', '七层'],
    ['练气八层', 700, '练气', '八层'],
    ['练气九层', 800, '练气', '九层'],
    ['筑基初期', 900, '筑基', '初期'],
    ['筑基中期', 1600, '筑基', '中期'],
    ['筑基后期', 2300, '筑基', '后期'],
    ['金丹初期', 3000, '金丹', '初期'],
    ['金丹中期', 4200, '金丹', '中期'],
    ['金丹后期', 5400, '金丹', '后期'],
    ['元婴初期', 6500, '元婴', '初期'],
    ['元婴中期', 8200, '元婴', '中期'],
    ['元婴后期', 9900, '元婴', '后期'],
    ['化神初期', 11500, '化神', '初期'],
    ['化神中期', 13500, '化神', '中期'],
    ['化神后期', 15500, '化神', '后期'],
    ['炼虚初期', 17500, '炼虚', '初期'],
    ['炼虚中期', 19500, '炼虚', '中期'],
    ['炼虚后期', 21500, '炼虚', '后期'],
    ['合体初期', 23500, '合体', '初期'],
    ['合体中期', 25200, '合体', '中期'],
    ['合体后期', 26900, '合体', '后期'],
    ['大乘初期', 28500, '大乘', '初期'],
    ['大乘中期', 30000, '大乘', '中期'],
    ['大乘后期', 31500, '大乘', '后期'],
    ['渡劫', 33000, '渡劫', '渡劫'],
    ['渡劫大圆满', 36500, '渡劫', '大圆满'],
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
