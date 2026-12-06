/**
 * cave.mjs — 洞府：每周刷新的入场费用、挑战条件、进度与日志。
 *
 * 洞府不是存储的计数器：费用按周 + 洞府等级 deterministic roll，
 * 挑战进度从 habit / focus 日志现算，成功才把 XP 记进总修为。
 *
 * 灵石规则：每个 ≥25 分钟的番茄钟 = 1 灵石；正计时不算。
 * 入场灵石不退：失败只损失入场费，不扣已有修为、不断连击。
 */

import { parse } from './habit-log.mjs';
import { isRestDay } from './habit-config.mjs';
import { focusMinutes } from './focus-log.mjs';
import {
    clockMinutes,
    clockOf,
    nightValue,
} from './clock.mjs';

export const CAVE_LEVELS = [
    { name: '金丹', group: '金丹', shallow: 2, mid: 4, deep: 7, rate: 10 },
    { name: '元婴', group: '元婴', shallow: 3, mid: 6, deep: 10, rate: 12 },
    { name: '化神', group: '化神', shallow: 5, mid: 8, deep: 14, rate: 15 },
    { name: '炼虚', group: '炼虚', shallow: 7, mid: 12, deep: 20, rate: 18 },
    { name: '合体', group: '合体', shallow: 10, mid: 16, deep: 26, rate: 22 },
    { name: '大乘', group: '大乘', shallow: 14, mid: 22, deep: 36, rate: 26 },
    { name: '渡劫', group: '渡劫', shallow: 20, mid: 32, deep: 50, rate: 30 },
];

export const CAVE_DEPTHS = [
    { id: 'shallow', name: '浅层', mult: 1, cap: 3, days: 3, window: 5 },
    { id: 'mid', name: '中层', mult: 1.4, cap: 5, days: 4, window: 6 },
    { id: 'deep', name: '深层', mult: 1.8, cap: null, days: 5, window: 7 },
];

export const CAVE_TYPES = ['focus', 'sleep', 'habit'];

/** 练气 / 筑基也能进最低的金丹洞府；之后按当前大境界取洞府等级 */
export function caveLevelFor(group) {
    if (group === '练气' || group === '筑基') return CAVE_LEVELS[0];
    return CAVE_LEVELS.find((level) => level.group === group) ?? null;
}

export function caveLevelByName(name) {
    return CAVE_LEVELS.find((level) => level.name === name) ?? null;
}

export function caveDepth(id) {
    return CAVE_DEPTHS.find((depth) => depth.id === id) ?? null;
}

/** 周一为一周的开始；返回 YYYY-MM-DD */
export function weekStart(date) {
    const [y, m, d] = String(date ?? '').split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return '';
    const offset = (dt.getDay() + 6) % 7;
    dt.setDate(dt.getDate() - offset);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        '0',
    )}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function shiftIso(date, delta) {
    const [y, m, d] = String(date ?? '').split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    if (Number.isNaN(dt.getTime())) return '';
    dt.setDate(dt.getDate() + delta);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
        2,
        '0',
    )}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** FNV-1a；同一周 / 洞府 / 深度得到同一个数 */
function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i += 1) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function fraction(seed) {
    return (hash(seed) % 10000) / 10000;
}

function pickCost({ min, cap, seed, balance }) {
    const r = fraction(seed);
    let cost;
    if (r < 0.2) {
        cost = cap ?? balance;
    } else if (r < 0.5) {
        cost = min + (cap - min) * (0.6 + 0.4 * fraction(`${seed}|a`));
    } else if (r < 0.8) {
        cost = min + (cap - min) * (0.3 + 0.3 * fraction(`${seed}|b`));
    } else {
        cost = min + (cap - min) * 0.3 * fraction(`${seed}|c`);
    }
    return Math.round(cost);
}

/**
 * 一周的入场费用。
 * - 浅 / 中按门槛的 3× / 5× 封顶，费用与余额无关；
 * - 深层不封顶，20% 概率 all-in 当前余额；
 * - 三层严格递增：中层一定比浅层贵，深层一定比中层贵。
 * 余额不足时费用照常返回，UI 会禁用；深层为了保持递增可能超过余额。
 */
export function rollCaveCosts({ week, level, balance }) {
    const bal = Math.max(0, Math.floor(Number(balance) || 0));
    const out = {};
    let previous = 0;
    for (const depth of CAVE_DEPTHS) {
        const min = level[depth.id];
        const seed = `${week}|${level.name}|${depth.id}`;
        const cap = depth.id === 'deep' ? bal : min * depth.cap;
        const floor = Math.max(min, previous + 1);
        const raw = pickCost({ min, cap, seed, balance: bal });
        out[depth.id] = Math.max(floor, Math.min(cap, raw));
        previous = out[depth.id];
    }
    return out;
}

export function caveXp(level, depthId, cost) {
    const depth = caveDepth(depthId);
    if (!level || !depth) return 0;
    return Math.max(0, Math.round((Number(cost) || 0) * level.rate * depth.mult));
}

export function caveTypeFor(dims = [], sleepDays = 0) {
    if (sleepDays < 3) return 'sleep';
    const known = ['肉身', '韧性', '智慧', '灵魂'];
    const lowest = dims
        .filter((dim) => known.includes(dim.name))
        .sort((a, b) => (Number(a.xp) || 0) - (Number(b.xp) || 0))[0];
    if (!lowest) return 'habit';
    if (lowest.name === '智慧') return 'focus';
    if (lowest.name === '韧性') return 'sleep';
    return 'habit';
}

function cond(kind, need) {
    return { kind, need: Math.max(1, Math.floor(need)) };
}

/** 洞府的挑战条件；同为 kind 的条件不会重复 */
export function caveConditions(type, depthId, levelName = '金丹') {
    const depth = caveDepth(depthId);
    if (!depth) return [];
    const days = depth.days;
    const high = ['合体', '大乘', '渡劫'].includes(levelName);

    if (depthId !== 'deep') {
        if (type === 'sleep') {
            return depthId === 'mid'
                ? [cond('sleep', days), cond('sleepBefore', days - 1)]
                : [cond('sleep', days)];
        }
        return [cond(type, days)];
    }

    if (type === 'sleep') {
        return [
            cond('sleep', days),
            cond('sleepBefore', days - 1),
            cond('wakeBefore', days - 1),
        ];
    }
    if (type === 'focus') {
        return high
            ? [
                  cond('focus', days),
                  cond('sleep', days - 1),
                  cond('sleepBefore', days - 2),
              ]
            : [cond('focus', days), cond('sleep', days - 1)];
    }
    return high
        ? [cond('habit', days), cond('focus', days - 1), cond('sleep', days - 1)]
        : [cond('habit', days), cond('focus', days - 1)];
}

function tokenValue(entry, key) {
    return entry.tokens.find((token) => token.key === key)?.value ?? '';
}

/** 一行洞府记录 */
export function caveLine({
    id,
    week,
    level,
    depth,
    cost,
    xp,
    type,
    start,
    end,
    date,
}) {
    const cleanId = String(id ?? '').replace(/\s+/g, '');
    const cleanLevel = String(level ?? '').trim();
    const cleanDepth = String(depth ?? '').trim();
    const cleanType = String(type ?? '').trim();
    const cleanStart = String(start ?? '').trim();
    const cleanEnd = String(end ?? '').trim();
    const cleanDate = String(date ?? '').trim();
    const cleanWeek = String(week ?? '').trim();
    if (
        !cleanId ||
        !caveLevelByName(cleanLevel) ||
        !caveDepth(cleanDepth) ||
        !CAVE_TYPES.includes(cleanType) ||
        !cleanStart ||
        !cleanEnd ||
        !cleanDate
    ) {
        return '';
    }
    return `- [x] Cave [id:: ${cleanId}] [week:: ${cleanWeek}] [level:: ${cleanLevel}] [depth:: ${cleanDepth}] [cost:: ${Math.max(
        0,
        Math.round(Number(cost) || 0),
    )}] [xp:: ${Math.max(
        0,
        Math.round(Number(xp) || 0),
    )}] [type:: ${cleanType}] [start:: ${cleanStart}] [end:: ${cleanEnd}] [date:: ${cleanDate}]`;
}

/** 追加一行；没有结尾换行就补，块之间留一个空行 */
export function appendCaveLine(text, line) {
    const src = String(text ?? '');
    if (!line) return src;
    if (!src) return `${line}\n`;
    const sep = src.endsWith('\n\n') ? '' : src.endsWith('\n') ? '\n' : '\n\n';
    return `${src}${sep}${line}\n`;
}

export function parseCave(text) {
    const parsed = parse(text);
    const entries = [];
    for (const e of parsed.entries) {
        if (!e.checked) continue;
        const id = tokenValue(e, 'id');
        const level = caveLevelByName(tokenValue(e, 'level'));
        const depth = tokenValue(e, 'depth');
        const type = tokenValue(e, 'type');
        const start = tokenValue(e, 'start') || e.date;
        const end =
            tokenValue(e, 'end') ||
            (start ? shiftIso(start, (caveDepth(depth)?.window ?? 1) - 1) : '');
        const cost = Number(tokenValue(e, 'cost'));
        const storedXp = Number(tokenValue(e, 'xp'));
        if (!id || !level || !caveDepth(depth) || !CAVE_TYPES.includes(type) || !start || !end) {
            continue;
        }
        entries.push({
            line: e.line,
            raw: e.raw,
            id,
            week: tokenValue(e, 'week') || weekStart(start),
            level: level.name,
            depth,
            type,
            cost: Math.max(0, Math.round(Number.isFinite(cost) ? cost : 0)),
            xp:
                Number.isFinite(storedXp) && storedXp > 0
                    ? Math.round(storedXp)
                    : caveXp(level, depth, cost),
            start,
            end,
            date: e.date || start,
        });
    }
    return { ...parsed, entries };
}

export function indexCave(months = {}) {
    const byId = new Map();
    const byDate = new Map();
    let cost = 0;
    let entries = [];
    for (const [month, text] of Object.entries(months ?? {})) {
        for (const entry of parseCave(text).entries) {
            const item = { ...entry, month };
            byId.set(item.id, item);
            if (!byDate.has(item.date)) byDate.set(item.date, []);
            byDate.get(item.date).push(item);
            cost += item.cost;
            entries.push(item);
        }
    }
    entries = entries.sort(
        (a, b) => b.start.localeCompare(a.start) || b.id.localeCompare(a.id),
    );
    for (const list of byDate.values()) {
        list.sort((a, b) => a.start.localeCompare(b.start));
    }
    return { byId, byDate, cost, entries };
}

function habitDone(habit, date, byDate) {
    const list = byDate.get(date) ?? [];
    for (const name of [habit.name, ...(habit.aliases ?? [])]) {
        const hit = list.find((entry) => entry.name === name);
        if (hit) return !!hit.checked && !hit.skipped;
    }
    return false;
}

function clockOn(date, byDate) {
    const list = byDate.get(date) ?? [];
    return clockOf(list.find((entry) => entry.name === 'clock'));
}

function focusQualified(entries) {
    const list = Array.isArray(entries) ? entries : [];
    const pomodoros = list.filter((entry) => entry.type === 'pomodoro').length;
    return pomodoros >= 4 || focusMinutes(list) >= 100;
}

/** 从日志算洞府进度；成功 / 失败 / 进行中 */
export function caveProgress(entry, { habits = [], byDate = new Map(), focusByDate = new Map(), today }) {
    const conditions = caveConditions(entry.type, entry.depth, entry.level);
    const counts = Object.fromEntries(conditions.map((item) => [item.kind, 0]));
    const start = entry.start;
    const end = entry.end;
    const last = today < end ? today : end;

    for (let date = start; date && date <= last; date = shiftIso(date, 1)) {
        const clock = clockOn(date, byDate);
        const focus = focusByDate.get(date) ?? [];
        if (focusQualified(focus)) counts.focus = (counts.focus ?? 0) + 1;
        if (clock.sleep || clock.wake) counts.sleep = (counts.sleep ?? 0) + 1;
        const bed = clock.sleep ? nightValue(clock.sleep) : null;
        if (bed != null && bed <= 23 * 60 + 30 - 12 * 60) {
            counts.sleepBefore = (counts.sleepBefore ?? 0) + 1;
        }
        const wake = clock.wake ? clockMinutes(clock.wake) : null;
        if (wake != null && wake <= 7 * 60 + 30) {
            counts.wakeBefore = (counts.wakeBefore ?? 0) + 1;
        }
        const active = habits.filter((habit) => !isRestDay(habit, date));
        if (
            active.length > 0 &&
            active.every((habit) => habitDone(habit, date, byDate))
        ) {
            counts.habit = (counts.habit ?? 0) + 1;
        }
    }

    const rows = conditions.map((item) => ({
        ...item,
        done: Math.min(counts[item.kind] ?? 0, item.need),
    }));
    const ok = rows.every((item) => item.done >= item.need);
    const status = ok ? 'success' : today > end ? 'fail' : 'active';
    const leftDays =
        status === 'active'
            ? Math.max(
                  0,
                  Math.round(
                      (new Date(`${end}T00:00:00`) -
                          new Date(`${today}T00:00:00`)) /
                          86400000,
                  ) + 1,
              )
            : 0;
    return { conditions: rows, status, leftDays, start, end };
}