/**
 * friend-card.mjs — 好友卡的生成与解析（纯函数）。
 *
 * 卡片是好友之间唯一共享的数据：段位经验、四维、最近 14 天的
 * 习惯状态和当前连击。这里只做白名单，不碰心情、备注、滴答、
 * 训练和 token；所有页面都通过这个模块读写卡片。
 */

export const CARD_VERSION = 1;
export const CARD_DAYS = 14;
export const MAX_CARD_BYTES = 16384;
export const MAX_HABITS = 50;
export const MAX_DIMS = 12;
export const MAX_NAME = 24;
export const MAX_SOUL = 24;

/** 卡片里的单日状态；数字越小越"没发生"，方便比较和存紧凑 JSON */
export const CARD_STATE = Object.freeze({
    MISSED: 0,
    DONE: 1,
    REST: 2,
    UNKNOWN: 3,
});

const STATE_VALUES = new Set(Object.values(CARD_STATE));

function isIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''))) return false;
    const [y, m, d] = String(value).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    );
}

function shiftIso(date, delta) {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + delta);
    return dt.toISOString().slice(0, 10);
}

function normalizeName(value) {
    const name = String(value ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    return name || 'Friend';
}

function normalizeXp(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
}

function normalizeState(value) {
    const n = Number(value);
    return STATE_VALUES.has(n) ? n : CARD_STATE.UNKNOWN;
}

/** 生成一张卡片：14 天窗口 + 每个习惯的状态和连击，只写白名单字段 */
export function buildFriendCard({
    name,
    today,
    xp,
    week = null,
    dims = [],
    habits = [],
    stateFor = () => CARD_STATE.UNKNOWN,
    streakFor = () => 0,
    soulFor = (habit) => habit?.soul ?? '',
    todayTasks = [],
    updated = new Date().toISOString(),
} = {}) {
    if (!isIsoDate(today)) {
        throw new Error('buildFriendCard: today must be YYYY-MM-DD');
    }

    const days = [];
    for (let i = CARD_DAYS - 1; i >= 0; i--) days.push(shiftIso(today, -i));

    const safeWeek =
        week && Number.isFinite(Number(week.xp))
            ? { xp: normalizeXp(week.xp) }
            : null;

    const safeDims = (Array.isArray(dims) ? dims : [])
        .map((dim) => ({
            name: String(dim?.name ?? '').trim(),
            xp: normalizeXp(dim?.xp),
        }))
        .filter((dim) => dim.name)
        .slice(0, MAX_DIMS);

    const safeHabits = (Array.isArray(habits) ? habits : [])
        .slice(0, MAX_HABITS)
        .map((habit) => ({
            name: String(habit?.name ?? '').trim().slice(0, 80),
            soul: String(soulFor(habit) ?? '').trim().slice(0, MAX_SOUL),
            states: days.map((day) => normalizeState(stateFor(habit, day))),
            streak: normalizeXp(streakFor(habit)),
        }))
        .filter((habit) => habit.name);

    const safeTodayTasks = (Array.isArray(todayTasks) ? todayTasks : [])
        .slice(0, MAX_DIMS)
        .map((task) => ({
            name: String(task?.name ?? '').trim().slice(0, MAX_SOUL),
            xp: normalizeXp(task?.xp),
        }))
        .filter((task) => task.name && task.xp > 0);

    return {
        v: CARD_VERSION,
        name: normalizeName(name).slice(0, MAX_NAME),
        updated: String(updated),
        xp: normalizeXp(xp),
        ...(safeWeek ? { week: safeWeek } : {}),
        dims: safeDims,
        days,
        habits: safeHabits,
        today: {
            date: days[days.length - 1],
            tasks: safeTodayTasks,
        },
    };
}

/** 读一张卡片：对象或 JSON 文本；字段做边界检查，坏卡片直接报错 */
export function parseFriendCard(input) {
    let raw = input;
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        } catch {
            throw new Error('friend card: not valid JSON');
        }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('friend card: must be an object');
    }
    if (Number(raw.v) !== CARD_VERSION) {
        throw new Error('friend card: unsupported version');
    }

    const days = Array.isArray(raw.days) ? raw.days.map(String) : [];
    if (days.length === 0 || days.length > 31) {
        throw new Error('friend card: days must be 1–31');
    }
    for (let i = 0; i < days.length; i++) {
        if (!isIsoDate(days[i])) {
            throw new Error('friend card: invalid day');
        }
        if (i > 0 && days[i] <= days[i - 1]) {
            throw new Error('friend card: days must be ascending');
        }
    }

    const dims = Array.isArray(raw.dims) ? raw.dims : [];
    if (dims.length > MAX_DIMS) {
        throw new Error('friend card: too many dimensions');
    }
    const safeDims = dims.map((dim) => {
        const name = String(dim?.name ?? '').trim();
        if (!name) throw new Error('friend card: dimension name is required');
        const xp = Number(dim?.xp);
        if (!Number.isFinite(xp) || xp < 0) {
            throw new Error('friend card: invalid dimension xp');
        }
        return { name, xp: Math.round(xp) };
    });

    const habits = Array.isArray(raw.habits) ? raw.habits : [];
    if (habits.length > MAX_HABITS) {
        throw new Error('friend card: too many habits');
    }
    const seen = new Set();
    const safeHabits = habits.map((habit) => {
        const name = String(habit?.name ?? '').trim();
        if (!name) throw new Error('friend card: habit name is required');
        if (seen.has(name)) throw new Error('friend card: duplicate habit');
        seen.add(name);

        const states = Array.isArray(habit?.states) ? habit.states : [];
        if (states.length !== days.length) {
            throw new Error('friend card: habit states must match days');
        }
        const safeStates = states.map((state) => {
            const n = Number(state);
            if (!STATE_VALUES.has(n)) throw new Error('friend card: invalid state');
            return n;
        });

        const streak = Number(habit?.streak);
        if (!Number.isFinite(streak) || streak < 0) {
            throw new Error('friend card: invalid streak');
        }
        return {
            name,
            soul: String(habit?.soul ?? '').trim().slice(0, MAX_SOUL),
            states: safeStates,
            streak: Math.round(streak),
        };
    });

    let today = null;
    if (raw.today !== undefined && raw.today !== null) {
        if (typeof raw.today !== 'object' || Array.isArray(raw.today)) {
            throw new Error('friend card: today must be an object');
        }
        const tasks = Array.isArray(raw.today.tasks) ? raw.today.tasks : [];
        if (tasks.length > MAX_DIMS) {
            throw new Error('friend card: too many today tasks');
        }
        const safeTasks = tasks.map((task) => {
            const taskName = String(task?.name ?? '').trim();
            if (!taskName) throw new Error('friend card: today task name is required');
            const taskXp = Number(task?.xp);
            if (!Number.isFinite(taskXp) || taskXp < 0) {
                throw new Error('friend card: invalid today task xp');
            }
            return { name: taskName.slice(0, MAX_SOUL), xp: Math.round(taskXp) };
        });
        const date = String(raw.today.date ?? '');
        if (date && !isIsoDate(date)) {
            throw new Error('friend card: invalid today date');
        }
        today = { date: date || days[days.length - 1], tasks: safeTasks };
    }

    const name = normalizeName(raw.name);
    if (String(raw.name ?? '').trim().length > MAX_NAME) {
        throw new Error('friend card: name too long');
    }

    const xp = Number(raw.xp);
    if (!Number.isFinite(xp) || xp < 0) {
        throw new Error('friend card: invalid xp');
    }

    let week = null;
    if (raw.week !== undefined && raw.week !== null) {
        if (typeof raw.week !== 'object' || Array.isArray(raw.week)) {
            throw new Error('friend card: week must be an object');
        }
        const weekXp = Number(raw.week.xp);
        if (!Number.isFinite(weekXp) || weekXp < 0) {
            throw new Error('friend card: invalid week xp');
        }
        week = { xp: Math.round(weekXp) };
    }

    const card = {
        v: CARD_VERSION,
        name,
        updated: String(raw.updated ?? ''),
        xp: Math.round(xp),
        dims: safeDims,
        days,
        habits: safeHabits,
    };
    if (week) card.week = week;
    if (today) card.today = today;

    if (JSON.stringify(card).length > MAX_CARD_BYTES) {
        throw new Error('friend card: too large');
    }
    return card;
}

/** 最近 7 天：取卡片最后 7 天，连击原样带出 */
export function lastSeven(input) {
    const card = parseFriendCard(input);
    const n = Math.min(7, card.days.length);
    return {
        days: card.days.slice(-n),
        rows: card.habits.map((habit) => ({
            name: habit.name,
            states: habit.states.slice(-n),
            streak: habit.streak,
        })),
    };
}

/** 卡片指纹：不含 updated，用来判断"要不要重新上传" */
export function cardFingerprint(input) {
    const card = parseFriendCard(input);
    return JSON.stringify([
        card.v,
        card.name,
        card.xp,
        card.week,
        card.dims,
        card.days,
        card.habits,
    ]);
}

/** 请求列表里只给名字 + 段位，接受之前看不到习惯明细 */
export function previewCard(input) {
    const card = parseFriendCard(input);
    return {
        v: card.v,
        name: card.name,
        updated: card.updated,
        xp: card.xp,
        dims: card.dims,
    };
}

/** 卡片距今天几天；未来或坏时间按 0 算 */
export function staleDays(input, today) {
    let card;
    try {
        card = parseFriendCard(input);
    } catch {
        return 0;
    }
    const updated = new Date(card.updated);
    if (Number.isNaN(updated.getTime())) return 0;
    if (!isIsoDate(today)) return 0;

    const [y, m, d] = today.split('-').map(Number);
    const now = Date.UTC(y, m - 1, d);
    const then = Date.UTC(
        updated.getUTCFullYear(),
        updated.getUTCMonth(),
        updated.getUTCDate(),
    );
    return Math.max(0, Math.round((now - then) / 86_400_000));
}
