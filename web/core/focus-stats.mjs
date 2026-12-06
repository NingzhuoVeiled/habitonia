/**
 * focus-stats.mjs — 专注统计的纯计算：区间、排行、环形图和年度热力图。
 *
 * 口径（和页面/README 保持一致）：
 *  - Task / List：一次专注挂多个时，按唯一 key 数量平均分摊分钟数；
 *  - Tag：每个标签都算整次专注的分钟数（允许重叠，百分比合计可超过 100%）；
 *  - 没有 task / list / tag 的会话分别落到固定的空桶；
 *  - 旧 focus 行没有 list/tag 时，用同日 dida 已完成任务兜底。
 */

import { focusMinutes } from './focus-log.mjs';
import { dayStones, stoneTotals } from './stone.mjs';

export const EMPTY_TASK = '__no_task__';
export const EMPTY_LIST = '__unclassified__';
export const EMPTY_TAG = '__untagged__';
export const OTHER_KEY = '__other__';

const DAY_MS = 86400000;

function pad(n) {
    return String(n).padStart(2, '0');
}

function isoFromUtc(d) {
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(
        d.getUTCDate(),
    )}`;
}

/** YYYY-MM-DD ± N 天 */
export function shiftISO(iso, delta) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return isoFromUtc(new Date(Date.UTC(y, m - 1, d + delta)));
}

function dayNumber(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

/** 周一为一周开始 */
export function startOfWeek(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return shiftISO(iso, -((dow + 6) % 7));
}

export function monthStart(iso) {
    return `${String(iso).slice(0, 7)}-01`;
}

export function monthEnd(iso) {
    const [y, m] = String(iso).split('-').map(Number);
    const d = new Date(Date.UTC(y, m, 0));
    return `${y}-${pad(m)}-${pad(d.getUTCDate())}`;
}

/** 月份加减，锚点固定到 1 号，避免 31 号跳到下个月时溢出 */
export function shiftMonth(iso, delta) {
    const [y, m] = String(iso).split('-').map(Number);
    const d = new Date(Date.UTC(y, m - 1 + delta, 1));
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-01`;
}

export function dayRange(date) {
    return { start: date, end: date };
}

export function weekRange(date) {
    const start = startOfWeek(date);
    return { start, end: shiftISO(start, 6) };
}

export function monthRange(date) {
    return { start: monthStart(date), end: monthEnd(date) };
}

/** 自定义区间；缺一端就取另一端，倒置自动交换 */
export function customRange(start, end) {
    let a = String(start ?? '').slice(0, 10);
    let b = String(end ?? '').slice(0, 10);
    if (!a) a = b;
    if (!b) b = a;
    if (a > b) [a, b] = [b, a];
    return { start: a, end: b };
}

export function rangeFor(period, anchor, { start = '', end = '' } = {}) {
    if (period === 'week') return weekRange(anchor);
    if (period === 'month') return monthRange(anchor);
    if (period === 'custom') return customRange(start, end);
    return dayRange(anchor);
}

/** 前后翻页：日 ±1 天、周 ±7 天、月 ±1 月 */
export function shiftAnchor(period, anchor, delta) {
    if (period === 'week') return shiftISO(anchor, delta * 7);
    if (period === 'month') return shiftMonth(anchor, delta);
    if (period === 'custom') return anchor;
    return shiftISO(anchor, delta);
}

/** 区间内的专注行；未来日期不进入统计 */
export function entriesInRange(byDate, range, today = '') {
    const out = [];
    if (!range?.start || !range?.end) return out;
    const end = today && range.end > today ? today : range.end;
    for (const [date, list] of byDate ?? []) {
        if (date < range.start || date > end) continue;
        for (const entry of Array.isArray(list) ? list : []) out.push(entry);
    }
    out.sort(
        (a, b) =>
            String(a?.date ?? '').localeCompare(String(b?.date ?? '')) ||
            String(a?.start ?? '').localeCompare(String(b?.start ?? '')) ||
            String(a?.key ?? '').localeCompare(String(b?.key ?? '')),
    );
    return out;
}

/** 顶部四张卡：今日/累计专注分钟与灵石（累计获得，不是余额） */
export function focusSummary(byDate, today) {
    const visible = new Map();
    let todayMin = 0;
    let totalMin = 0;
    let todaySessions = 0;
    let totalSessions = 0;

    for (const [date, list] of byDate ?? []) {
        if (today && date > today) continue;
        const entries = Array.isArray(list) ? list : [];
        const min = focusMinutes(entries);
        totalMin += min;
        totalSessions += entries.length;
        visible.set(date, entries);
        if (date === today) {
            todayMin = min;
            todaySessions = entries.length;
        }
    }

    const stones = stoneTotals(visible);
    return {
        todayMin,
        totalMin,
        todaySessions,
        totalSessions,
        todayStones: dayStones(stones, today).stone,
        totalStones: stones.stone,
    };
}

function uniqueStrings(list) {
    return [
        ...new Set(
            (Array.isArray(list) ? list : [])
                .map((v) => String(v ?? '').trim())
                .filter(Boolean),
        ),
    ];
}

function didaTaskOn(didaByDate, date, name) {
    if (!didaByDate?.get || !name) return null;
    // 跨零点的专注归开始日，完成时间可能落在第二天
    for (const day of [date, shiftISO(date, 1)]) {
        const list = didaByDate.get(day) ?? [];
        const hit = (Array.isArray(list) ? list : []).find(
            (t) => String(t?.name ?? '').trim() === name,
        );
        if (hit) return hit;
    }
    return null;
}

/** 补齐 task/list/tag：focus 行自己的字段优先，旧行用同日 dida 任务兜底 */
export function resolveEntry(entry, didaByDate) {
    const tasks = uniqueStrings(entry?.tasks);
    const ownLists = uniqueStrings([
        ...(Array.isArray(entry?.lists) ? entry.lists : []),
        entry?.list,
    ]);
    const ownTags = uniqueStrings(entry?.tags);

    const fallback = tasks
        .map((name) => didaTaskOn(didaByDate, entry?.date, name))
        .filter(Boolean);

    return {
        ...entry,
        tasks,
        lists: ownLists.length
            ? ownLists
            : uniqueStrings(fallback.map((t) => t?.project)),
        tags: ownTags.length
            ? ownTags
            : uniqueStrings(
                  fallback.flatMap((t) =>
                      Array.isArray(t?.tags) ? t.tags : [],
                  ),
              ),
    };
}

function keysFor(entry, dimension) {
    if (dimension === 'tag') return entry.tags.length ? entry.tags : [EMPTY_TAG];
    if (dimension === 'list') {
        return entry.lists.length ? entry.lists : [EMPTY_LIST];
    }
    return entry.tasks.length ? entry.tasks : [EMPTY_TASK];
}

/**
 * 按维度聚合。
 * Task / List 把一次专注的分钟数平均分给唯一 key；Tag 每个标签拿全额。
 * percent 始终以实际专注总时长为分母，所以 Tag 模式合计可能超过 100%。
 */
export function groupFocus(entries, dimension = 'task', { didaByDate } = {}) {
    const map = new Map();
    let total = 0;

    for (const raw of Array.isArray(entries) ? entries : []) {
        const entry = resolveEntry(raw, didaByDate);
        const min = Math.max(0, Number(entry?.min) || 0);
        if (!(min > 0)) continue;

        total += min;
        const keys = keysFor(entry, dimension);
        const per = dimension === 'tag' ? min : min / keys.length;

        for (const key of keys) {
            let group = map.get(key);
            if (!group) {
                group = { key, label: key, minutes: 0 };
                map.set(key, group);
            }
            group.minutes += per;
        }
    }

    const groups = [...map.values()].sort(
        (a, b) =>
            b.minutes - a.minutes ||
            String(a.key).localeCompare(String(b.key)),
    );
    groups.forEach((group, index) => {
        group.percent = total > 0 ? (group.minutes / total) * 100 : 0;
        // 和环形图一致：前 5 组用分类色，其余用灰色
        group.colorIndex = index < 5 ? index : -1;
    });

    return { total, groups };
}

/** 环形图：前 5 组 + Other；Tag 模式返回 overlap 标记 */
export function donutGroups(groups, total, { dimension = 'task' } = {}) {
    const list = Array.isArray(groups) ? groups : [];
    const top = list.slice(0, 5).map((group) => ({ ...group }));
    const rest = list.slice(5);
    const segments = top;

    if (rest.length > 0) {
        const minutes = rest.reduce(
            (sum, group) => sum + (Number(group.minutes) || 0),
            0,
        );
        segments.push({
            key: OTHER_KEY,
            label: 'Other',
            minutes,
            percent: total > 0 ? (minutes / total) * 100 : 0,
            colorIndex: 5,
        });
    }

    return {
        segments,
        actual: total,
        attributed: list.reduce(
            (sum, group) => sum + (Number(group.minutes) || 0),
            0,
        ),
        overlap: dimension === 'tag',
    };
}

/** 年度热力图的固定 6 档：0 / <30m / <1h / <2h / <4h / 4h+ */
export function heatLevel(minutes) {
    const min = Number(minutes) || 0;
    if (!(min > 0)) return 0;
    if (min < 30) return 1;
    if (min < 60) return 2;
    if (min < 120) return 3;
    if (min < 240) return 4;
    return 5;
}

function addTotal(map, key, minutes) {
    map.set(key, (map.get(key) ?? 0) + minutes);
}

function sortedOptions(map) {
    return [...map.entries()]
        .map(([value, minutes]) => ({ value, label: value, minutes }))
        .sort(
            (a, b) =>
                b.minutes - a.minutes ||
                String(a.value).localeCompare(String(b.value)),
        );
}

/**
 * 年度热力图筛选项。Task / List 用分摊分钟，Tag 用整次分钟；
 * 空桶也会进选项，页面再翻译成“无任务 / 未分类 / 无标签”。
 */
export function heatmapOptions(byDate, year, { today = '', didaByDate } = {}) {
    const totals = { task: new Map(), list: new Map(), tag: new Map() };
    const prefix = `${year}-`;

    for (const [date, list] of byDate ?? []) {
        if (!date.startsWith(prefix) || (today && date > today)) continue;
        for (const raw of Array.isArray(list) ? list : []) {
            const entry = resolveEntry(raw, didaByDate);
            const min = Math.max(0, Number(entry?.min) || 0);
            if (!(min > 0)) continue;

            const tasks = entry.tasks.length ? entry.tasks : [EMPTY_TASK];
            const lists = entry.lists.length ? entry.lists : [EMPTY_LIST];
            const tags = entry.tags.length ? entry.tags : [EMPTY_TAG];

            for (const key of tasks) addTotal(totals.task, key, min / tasks.length);
            for (const key of lists) addTotal(totals.list, key, min / lists.length);
            for (const key of tags) addTotal(totals.tag, key, min);
        }
    }

    return {
        task: sortedOptions(totals.task),
        list: sortedOptions(totals.list),
        tag: sortedOptions(totals.tag),
    };
}

function filterAmount(entry, filter) {
    const dim = filter?.dim ?? 'all';
    const value = filter?.value ?? '';
    const min = Math.max(0, Number(entry?.min) || 0);
    if (!(min > 0)) return 0;
    if (dim === 'all') return min;

    if (dim === 'tag') {
        const tags = entry.tags.length ? entry.tags : [EMPTY_TAG];
        return tags.includes(value) ? min : 0;
    }

    const keys =
        dim === 'list'
            ? entry.lists.length
                ? entry.lists
                : [EMPTY_LIST]
            : entry.tasks.length
              ? entry.tasks
              : [EMPTY_TASK];
    return keys.includes(value) ? min / keys.length : 0;
}

/**
 * 一整年的热力图。返回按周分列、周一在上的 7 行格子。
 * 未来日期标记 future；区间外的月份用 null 占位。
 */
export function heatmapYear(
    byDate,
    year,
    filter = { dim: 'all', value: '' },
    { today = '', didaByDate } = {},
) {
    const daily = new Map();
    const prefix = `${year}-`;

    for (const [date, list] of byDate ?? []) {
        if (!date.startsWith(prefix) || (today && date > today)) continue;
        for (const raw of Array.isArray(list) ? list : []) {
            const entry = resolveEntry(raw, didaByDate);
            const amount = filterAmount(entry, filter);
            if (!(amount > 0)) continue;
            const day = daily.get(date) ?? { minutes: 0, sessions: 0 };
            day.minutes += amount;
            day.sessions += 1;
            daily.set(date, day);
        }
    }

    const first = `${year}-01-01`;
    const last = `${year}-12-31`;
    const gridStart = startOfWeek(first);
    const totalDays = dayNumber(last) - dayNumber(gridStart) + 1;
    const weeks = Math.max(1, Math.ceil(totalDays / 7));
    const cells = [];

    for (let week = 0; week < weeks; week += 1) {
        const column = [];
        for (let row = 0; row < 7; row += 1) {
            const date = shiftISO(gridStart, week * 7 + row);
            if (date < first || date > last) {
                column.push(null);
                continue;
            }
            const day = daily.get(date) ?? { minutes: 0, sessions: 0 };
            column.push({
                date,
                minutes: day.minutes,
                sessions: day.sessions,
                level: heatLevel(day.minutes),
                future: !!today && date > today,
            });
        }
        cells.push(column);
    }

    const months = [];
    for (let month = 1; month <= 12; month += 1) {
        const date = `${year}-${pad(month)}-01`;
        months.push({
            month,
            week: Math.floor(
                (dayNumber(date) - dayNumber(gridStart)) / 7,
            ),
        });
    }

    let totalMinutes = 0;
    let activeDays = 0;
    let sessions = 0;
    for (const day of daily.values()) {
        totalMinutes += day.minutes;
        sessions += day.sessions;
        if (day.minutes > 0) activeDays += 1;
    }

    return {
        year,
        weeks,
        cells,
        months,
        totalMinutes,
        activeDays,
        sessions,
        filter,
        overlap: (filter?.dim ?? 'all') === 'tag',
    };
}

/** 有专注数据的年份；今年始终在里面 */
export function focusYears(byDate, today) {
    const years = new Set();
    const current = Number(String(today).slice(0, 4));
    if (Number.isFinite(current)) years.add(current);
    for (const date of byDate?.keys?.() ?? []) {
        if (today && date > today) continue;
        const year = Number(String(date).slice(0, 4));
        if (Number.isFinite(year)) years.add(year);
    }
    return [...years].sort((a, b) => a - b);
}