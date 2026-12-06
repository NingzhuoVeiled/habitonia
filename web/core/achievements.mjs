/**
 * achievements.mjs — 成就定义与从日志派生。
 *
 * 成就不存计数器，全部从 habit / dida / focus 日志现算：
 *  - 连续 / 累计：至少完成一个习惯的日历日；全休日跳过，不算断也不加天数
 *  - 专注时长：番茄 + 正计时的分钟累加，每 100 小时一档
 *  - 单日深度：单日专注分钟和
 *  - 专注连续：每天至少 25 分钟
 *  - 韧性：不屈不挠（断签回归）和月满（自然月 28 天）
 *  - 标签专精：按 focus 行上的真标签累计，每个标签 100–1000 小时
 *  - 元成就：解锁 10 个成就
 *
 * 返回的节点带 value / target / progress / unlocked / date，页面只负责画。
 * 这里不读 localStorage、不碰 DOM。
 */

import { focusMinutes } from './focus-log.mjs';
import { isRestDay } from './habit-config.mjs';

/* ───────────── 等级颜色 ───────────── */

export const RARITIES = {
    common: { label: '普通', en: 'Common', order: 0 },
    uncommon: { label: '优秀', en: 'Uncommon', order: 1 },
    rare: { label: '稀有', en: 'Rare', order: 2 },
    epic: { label: '史诗', en: 'Epic', order: 3 },
    legendary: { label: '传说', en: 'Legendary', order: 4 },
    mythic: { label: '神话', en: 'Mythic', order: 5 },
};

/** 家族顺序固定；空家族在页面上显示 ??? */
export const FAMILIES = [
    { id: 'streak', label: '连续', en: 'Streak' },
    { id: 'total', label: '累计', en: 'Total days' },
    { id: 'focus', label: '专注时长', en: 'Focus hours' },
    { id: 'deep', label: '单日深度', en: 'Deep focus' },
    { id: 'focusStreak', label: '专注连续', en: 'Focus streak' },
    { id: 'resilience', label: '韧性', en: 'Resilience' },
    { id: 'tag', label: '标签专精', en: 'Tag mastery' },
    { id: 'meta', label: '元', en: 'Meta' },
];

export const FAMILY_INDEX = new Map(FAMILIES.map((f, i) => [f.id, i]));

/* ───────────── 节点表 ───────────── */

const STREAK_TIERS = [
    [7, '启程', 'common'],
    [14, '半月', 'common'],
    [21, '三周', 'uncommon'],
    [30, '月轮', 'uncommon'],
    [60, '双月', 'rare'],
    [100, '百日', 'rare'],
    [180, '半载', 'epic'],
    [365, '岁寒', 'legendary'],
];

const TOTAL_TIERS = [
    [30, '跬步', 'common'],
    [100, '百炼', 'rare'],
    [365, '千里', 'legendary'],
];

const FOCUS_TIERS = [
    [10, '初定', 'common', '初'],
    [100, '专注一重 · 入定', 'uncommon', '一'],
    [200, '专注二重', 'uncommon', '二'],
    [300, '专注三重', 'rare', '三'],
    [400, '专注四重', 'rare', '四'],
    [500, '专注五重 · 坐忘', 'epic', '五'],
    [600, '专注六重', 'epic', '六'],
    [700, '专注七重', 'epic', '七'],
    [800, '专注八重', 'epic', '八'],
    [900, '专注九重', 'epic', '九'],
    [1000, '专注十重 · 通玄', 'legendary', '十'],
    [1100, '专注十一重', 'legendary', '十一'],
    [1200, '专注十二重', 'legendary', '十二'],
    [1300, '专注十三重', 'legendary', '十三'],
    [1400, '专注十四重', 'legendary', '十四'],
    [1500, '专注十五重 · 返虚', 'legendary', '十五'],
    [1600, '专注十六重', 'mythic', '十六'],
    [1700, '专注十七重', 'mythic', '十七'],
    [1800, '专注十八重', 'mythic', '十八'],
    [1900, '专注十九重', 'mythic', '十九'],
    [2000, '专注二十重 · 合道', 'mythic', '二十'],
];

const DEEP_TIERS = [
    [6, '小闭关', 'rare', '闭'],
    [7, '大闭关', 'epic', '深'],
    [8, '破关', 'legendary', '破'],
];

const TAG_TIERS = [
    [100, '立基', 'uncommon'],
    [200, '专精', 'rare'],
    [300, '精进', 'rare'],
    [400, '深耕', 'epic'],
    [500, '通达', 'epic'],
    [600, '精纯', 'epic'],
    [700, '浑厚', 'legendary'],
    [800, '圆融', 'legendary'],
    [900, '出神', 'legendary'],
    [1000, '入化', 'mythic'],
];

function baseDefinitions() {
    const out = [];

    for (const [days, name, rarity] of STREAK_TIERS) {
        out.push({
            id: `streak-${days}`,
            family: 'streak',
            kind: 'streak',
            target: days,
            unit: 'day',
            name,
            rarity,
            seal: [...name][0],
            desc: `连续 ${days} 天，每天至少完成一个习惯。`,
        });
    }

    for (const [days, name, rarity] of TOTAL_TIERS) {
        out.push({
            id: `total-${days}`,
            family: 'total',
            kind: 'total',
            target: days,
            unit: 'day',
            name,
            rarity,
            seal: [...name][0],
            desc: `累计 ${days} 天完成过习惯。`,
        });
    }

    for (const [hours, name, rarity, seal] of FOCUS_TIERS) {
        out.push({
            id: `focus-${hours}`,
            family: 'focus',
            kind: 'focus',
            target: hours * 60,
            unit: 'min',
            name,
            rarity,
            seal,
            desc: `累计专注 ${hours} 小时。`,
        });
    }

    for (const [hours, name, rarity, seal] of DEEP_TIERS) {
        out.push({
            id: `deep-${hours}`,
            family: 'deep',
            kind: 'deep',
            target: hours * 60,
            unit: 'min',
            name,
            rarity,
            seal,
            desc: `单日专注累计 ${hours} 小时。`,
        });
    }

    out.push({
        id: 'focus-streak-7',
        family: 'focusStreak',
        kind: 'focusStreak',
        target: 7,
        unit: 'day',
        name: '日日入定',
        rarity: 'rare',
        seal: '日',
        desc: '连续 7 天，每天至少专注 25 分钟。',
    });

    out.push({
        id: 'resilience-return',
        family: 'resilience',
        kind: 'resilience',
        target: 3,
        unit: 'day',
        name: '不屈不挠',
        rarity: 'epic',
        seal: '不',
        desc: '在 7 天连续之后断签 3 天以上，再连续回来 3 天。',
    });

    out.push({
        id: 'resilience-month',
        family: 'resilience',
        kind: 'monthly',
        target: 28,
        unit: 'day',
        name: '月满',
        rarity: 'rare',
        seal: '月',
        desc: '一个自然月里有 28 天完成过习惯。',
    });

    out.push({
        id: 'meta-10',
        family: 'meta',
        kind: 'meta',
        target: 10,
        unit: 'count',
        name: '成就猎人',
        rarity: 'legendary',
        seal: '成',
        desc: '解锁 10 个成就。',
        hidden: true,
    });

    return out;
}

/* ───────────── 日期与日志工具 ───────────── */

function shiftISO(iso, delta) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d + delta);
    const p = (n) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
}

function dateRange(from, to) {
    const out = [];
    if (!from || !to || from > to) return out;
    let d = from;
    for (let guard = 0; d <= to && guard < 5000; guard += 1) {
        out.push(d);
        d = shiftISO(d, 1);
    }
    return out;
}

function focusTag(entry, didaByDate, date = entry?.date) {
    const own = (Array.isArray(entry?.tags) ? entry.tags : [])
        .map((t) => String(t ?? '').trim())
        .filter(Boolean);
    if (own.length > 0) return own[0];

    const names = Array.isArray(entry?.tasks) ? entry.tasks : [];
    if (names.length === 0) return '';
    const tasks = didaByDate?.get?.(date) ?? [];
    for (const name of names) {
        const key = String(name ?? '').trim();
        if (!key) continue;
        const hit = tasks.find(
            (t) =>
                String(t?.name ?? '').trim() === key &&
                (t?.tags?.length ?? 0) > 0,
        );
        if (hit) {
            const tag = String(hit.tags[0] ?? '').trim();
            if (tag) return tag;
        }
    }
    return '';
}

function unlock(node, date, value) {
    if (!node || node.unlocked) return false;
    node.unlocked = true;
    node.date = date || '';
    node.value = Math.max(Number(value) || 0, node.target);
    node.progress = 1;
    return true;
}

/* ───────────── 派生 ───────────── */

/**
 * @param {object} input
 * @param {Array} input.habits 习惯配置
 * @param {Map} input.byDate 习惯日志按天索引
 * @param {Map} input.didaByDate 滴答任务按天索引（用于把专注任务名对到标签）
 * @param {Map} input.focusByDate 专注记录按天索引
 * @param {string} input.today 今天（YYYY-MM-DD）
 */
export function computeAchievements({
    habits = [],
    byDate = new Map(),
    didaByDate = new Map(),
    focusByDate = new Map(),
    today = '',
} = {}) {
    const nodes = baseDefinitions().map((d) => ({
        ...d,
        value: 0,
        progress: 0,
        unlocked: false,
        date: '',
        count: 0,
    }));

    const habitDates = [...byDate.keys()]
        .filter((d) => d && d <= today)
        .sort();
    const firstHabit = habitDates[0] ?? '';

    const active = new Set();
    for (const [date, entries] of byDate) {
        if (!date || date > today) continue;
        if (
            (entries ?? []).some(
                (e) => e && e.checked && !e.skipped,
            )
        ) {
            active.add(date);
        }
    }

    const allRest = (date) =>
        habits.length > 0 && habits.every((h) => isRestDay(h, date));

    /* 连续：全休日跳过，其他没有打卡的日就断 */
    const streakNodes = nodes.filter((n) => n.kind === 'streak');
    let run = 0;
    let bestStreak = 0;
    for (const date of dateRange(firstHabit, today)) {
        if (allRest(date)) continue;
        if (!active.has(date)) {
            run = 0;
            continue;
        }
        run += 1;
        bestStreak = Math.max(bestStreak, run);
        for (const node of streakNodes) {
            if (run >= node.target) unlock(node, date, run);
        }
    }

    let currentStreak = 0;
    let cursor = today;
    if (firstHabit) {
        if (!active.has(cursor) && !allRest(cursor)) {
            cursor = shiftISO(cursor, -1);
        }
        while (cursor >= firstHabit) {
            if (allRest(cursor)) {
                cursor = shiftISO(cursor, -1);
                continue;
            }
            if (!active.has(cursor)) break;
            currentStreak += 1;
            cursor = shiftISO(cursor, -1);
        }
    }
    for (const node of streakNodes) {
        if (!node.unlocked) {
            node.value = bestStreak;
            node.current = currentStreak;
        }
    }

    /* 累计：只数有打卡的日历日 */
    const totalNodes = nodes.filter((n) => n.kind === 'total');
    let totalDays = 0;
    for (const date of dateRange(firstHabit, today)) {
        if (!active.has(date)) continue;
        totalDays += 1;
        for (const node of totalNodes) {
            if (totalDays >= node.target) unlock(node, date, totalDays);
        }
    }
    for (const node of totalNodes) {
        if (!node.unlocked) node.value = totalDays;
    }

    /* 专注：番茄 + 正计时都算 */
    const focusDates = [...focusByDate.keys()]
        .filter((d) => d && d <= today)
        .sort();
    const focusNodes = nodes.filter((n) => n.kind === 'focus');
    const deepNodes = nodes.filter((n) => n.kind === 'deep');
    let focusTotal = 0;
    let maxDeep = 0;
    for (const date of focusDates) {
        const min = focusMinutes(focusByDate.get(date) ?? []);
        if (!(min > 0)) continue;
        maxDeep = Math.max(maxDeep, min);
        const before = focusTotal;
        focusTotal += min;
        for (const node of focusNodes) {
            if (before < node.target && focusTotal >= node.target) {
                unlock(node, date, focusTotal);
            }
        }
        for (const node of deepNodes) {
            if (min >= node.target) unlock(node, date, min);
        }
    }
    for (const node of focusNodes) {
        if (!node.unlocked) node.value = focusTotal;
    }
    for (const node of deepNodes) {
        if (!node.unlocked) node.value = maxDeep;
    }

    /* 专注连续：每天至少 25 分钟，没有全休日概念 */
    const focusStreakNode = nodes.find((n) => n.kind === 'focusStreak');
    const firstFocus = focusDates[0] ?? '';
    let focusRun = 0;
    let bestFocus = 0;
    for (const date of dateRange(firstFocus, today)) {
        const min = focusMinutes(focusByDate.get(date) ?? []);
        if (min >= 25) {
            focusRun += 1;
            bestFocus = Math.max(bestFocus, focusRun);
            if (focusRun >= focusStreakNode.target) {
                unlock(focusStreakNode, date, focusRun);
            }
        } else {
            focusRun = 0;
        }
    }
    let currentFocus = 0;
    let focusCursor = today;
    const minAt = (d) => focusMinutes(focusByDate.get(d) ?? []);
    if (firstFocus) {
        if (minAt(focusCursor) < 25) focusCursor = shiftISO(focusCursor, -1);
        while (focusCursor >= firstFocus && minAt(focusCursor) >= 25) {
            currentFocus += 1;
            focusCursor = shiftISO(focusCursor, -1);
        }
    }
    if (!focusStreakNode.unlocked) {
        focusStreakNode.value = bestFocus;
        focusStreakNode.current = currentFocus;
    }

    /* 韧性：把有打卡的日切成一段段，全休日不参与切分 */
    const runs = [];
    let currentRun = null;
    for (const date of dateRange(firstHabit, today)) {
        if (allRest(date)) continue;
        if (active.has(date)) {
            if (!currentRun) {
                currentRun = { days: [] };
                runs.push(currentRun);
            }
            currentRun.days.push(date);
        } else {
            currentRun = null;
        }
    }

    const returnNode = nodes.find((n) => n.kind === 'resilience');
    let returns = 0;
    let firstReturn = '';
    let currentReturn = 0;
    let bestReturn = 0;
    for (let i = 1; i < runs.length; i += 1) {
        const prev = runs[i - 1];
        const next = runs[i];
        const gap = [];
        let d = shiftISO(prev.days[prev.days.length - 1], 1);
        while (d < next.days[0]) {
            if (!allRest(d)) gap.push(d);
            d = shiftISO(d, 1);
        }
        const qualifies = prev.days.length >= 7 && gap.length >= 3;
        if (qualifies) {
            bestReturn = Math.max(bestReturn, Math.min(3, next.days.length));
        }
        if (qualifies && next.days.length >= 3) {
            returns += 1;
            if (!firstReturn) firstReturn = next.days[2];
        }
        if (i === runs.length - 1 && qualifies) {
            currentReturn = Math.min(3, next.days.length);
        }
    }
    if (returns > 0) unlock(returnNode, firstReturn, 3);
    returnNode.count = returns;
    if (!returnNode.unlocked) {
        returnNode.value = bestReturn;
        returnNode.current = currentReturn;
    }

    /* 月满：自然月里 28 天有打卡 */
    const monthCounts = new Map();
    let firstMonthFull = '';
    let bestMonth = 0;
    for (const date of dateRange(firstHabit, today)) {
        if (!active.has(date)) continue;
        const month = date.slice(0, 7);
        const n = (monthCounts.get(month) ?? 0) + 1;
        monthCounts.set(month, n);
        bestMonth = Math.max(bestMonth, n);
        if (n >= 28 && !firstMonthFull) firstMonthFull = date;
    }
    const monthNode = nodes.find((n) => n.kind === 'monthly');
    let fullMonths = 0;
    for (const n of monthCounts.values()) if (n >= 28) fullMonths += 1;
    if (fullMonths > 0) unlock(monthNode, firstMonthFull, 28);
    monthNode.count = fullMonths;
    if (!monthNode.unlocked) {
        monthNode.value = bestMonth;
        monthNode.current = monthCounts.get(today.slice(0, 7)) ?? 0;
    }

    /* 标签专精：只认真标签；每个标签 100–1000 小时 */
    const tagMap = new Map();
    for (const date of focusDates) {
        for (const entry of focusByDate.get(date) ?? []) {
            const min = Number(entry?.min) || 0;
            if (!(min > 0)) continue;
            const tag = focusTag(entry, didaByDate, date);
            if (!tag) continue;
            let group = tagMap.get(tag);
            if (!group) {
                group = { name: tag, minutes: 0, dates: [] };
                tagMap.set(tag, group);
            }
            group.minutes += min;
            group.dates.push({ date, min });
        }
    }

    const tags = [];
    for (const group of tagMap.values()) {
        if (group.minutes < 60) continue;
        group.nodes = [];
        for (const [hours, name, rarity] of TAG_TIERS) {
            const node = {
                id: `tag:${encodeURIComponent(group.name)}:${hours}`,
                family: 'tag',
                kind: 'tag',
                target: hours * 60,
                unit: 'min',
                name: `${name} · ${group.name}`,
                rarity,
                seal: [...group.name][0] ?? '专',
                desc: `在「${group.name}」上累计专注 ${hours} 小时。`,
                tag: group.name,
                value: 0,
                progress: 0,
                unlocked: false,
                date: '',
                count: 0,
            };
            nodes.push(node);
            group.nodes.push(node);
        }

        let total = 0;
        for (const { date, min } of group.dates) {
            total += min;
            for (const node of group.nodes) {
                if (total >= node.target) unlock(node, date, total);
            }
        }
        for (const node of group.nodes) {
            if (!node.unlocked) node.value = total;
        }
        group.unlocked = group.nodes.filter((n) => n.unlocked).length;
        tags.push(group);
    }
    tags.sort(
        (a, b) => b.minutes - a.minutes || a.name.localeCompare(b.name),
    );

    /* 元成就：解锁 10 个（不算自己） */
    const metaNode = nodes.find((n) => n.kind === 'meta');
    const others = nodes.filter((n) => n.family !== 'meta' && n.unlocked);
    metaNode.value = others.length;
    if (others.length >= 10) {
        const dates = others
            .map((n) => n.date)
            .filter(Boolean)
            .sort();
        unlock(metaNode, dates[9] ?? today, 10);
    }
    metaNode.count = others.length;

    /* 进度和家族分组 */
    for (const node of nodes) {
        if (node.unlocked) {
            node.progress = 1;
        } else {
            node.progress =
                node.target > 0
                    ? Math.min(1, Math.max(0, node.value / node.target))
                    : 0;
        }
    }

    const families = FAMILIES.map((f) => {
        const list = nodes.filter((n) => n.family === f.id);
        return {
            ...f,
            nodes: list,
            unlocked: list.filter((n) => n.unlocked).length,
        };
    });

    return {
        nodes,
        families,
        tags,
        unlocked: nodes.filter((n) => n.unlocked).length,
        total: nodes.length,
    };
}