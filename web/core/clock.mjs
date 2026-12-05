/**
 * clock.mjs — 起床 / 睡觉时间的纯逻辑。
 *
 * 时间一律存 24 小时 "HH:MM"（本地时间）；比较直接用字符串比，
 * 所以 normalizeClock 负责补零和范围校验，其它函数都先过它。
 */

export const CLOCK_NAME = 'clock';
export const CLOCK_KEYS = ['wake', 'sleep'];
export const DEFAULT_EARLY_TARGET = '07:30';

const DAY_MINUTES = 24 * 60;
const NOON = 12 * 60;

/** "7:5" / "07:05" → "07:05"；非法返回 '' */
export function normalizeClock(value) {
    const m = String(value ?? '')
        .trim()
        .match(/^(\d{1,2}):(\d{1,2})$/);
    if (!m) return '';
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (!Number.isInteger(h) || !Number.isInteger(min)) return '';
    if (h < 0 || h > 23 || min < 0 || min > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** 当前本地时间 → "HH:MM" */
export function nowClock(date = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${p(date.getHours())}:${p(date.getMinutes())}`;
}

/** 时间不晚于 target 就算准时 */
export function isOnTime(time, target = DEFAULT_EARLY_TARGET) {
    const t = normalizeClock(time);
    const goal = normalizeClock(target) || DEFAULT_EARLY_TARGET;
    return !!t && t <= goal;
}

/** "HH:MM" → 当天第几分钟；非法返回 null */
export function clockMinutes(time) {
    const v = normalizeClock(time);
    if (!v) return null;
    const [h, m] = v.split(':').map(Number);
    return h * 60 + m;
}

/** 分钟数 → "HH:MM"（超过 24:00 的按第二天算） */
export function minutesText(minutes) {
    const n = Math.round(Number(minutes));
    if (!Number.isFinite(n)) return '';
    const v = ((n % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
    const h = String(Math.floor(v / 60)).padStart(2, '0');
    const m = String(v % 60).padStart(2, '0');
    return `${h}:${m}`;
}

/**
 * 一"夜"的纵轴值：以中午 12:00 为界，晚上 12:00–24:00 记 0–719，
 * 凌晨 0:00–12:00 记 720–1439。这样 23:40 在 00:30 上面，
 * 入睡 → 起床的差值正好是睡眠分钟数。
 */
export function nightValue(time) {
    const m = clockMinutes(time);
    if (m == null) return null;
    return m >= NOON ? m - NOON : m + NOON;
}

/**
 * 起床时间的纵轴值：和 nightValue 同一根轴，但起床只可能从午夜往中午走。
 * 过了中午也继续往下排（12:11 → 1451），不能像 nightValue 那样绕回 0，
 * 否则 12:11 会被画到 00:11 附近，平均值也会被拉去半夜。
 */
export function wakeNightValue(time) {
    const m = clockMinutes(time);
    if (m == null) return null;
    return m + NOON;
}

/** nightValue / wakeNightValue 的逆运算：折线纵轴值 → "HH:MM" */
export function nightText(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '';
    return minutesText(n + NOON);
}

/**
 * 入睡 → 起床的睡眠时长（分钟）。
 * 23:40 → 07:12 = 452；00:30 → 07:12 = 402。
 * 缺一边、顺序不对或超过 16 小时返回 null。
 */
export function sleepDuration(wake, sleep) {
    const w = clockMinutes(wake);
    const s = clockMinutes(sleep);
    if (w == null || s == null) return null;
    const span = w - (s >= NOON ? s - DAY_MINUTES : s);
    return span > 0 && span <= 16 * 60 ? span : null;
}

/** 配置里的 early 开关：兼容 true / "on" / "yes" / 1 */
export function earlyOn(habit) {
    const v = habit?.early;
    return v === true || v === 'on' || v === 'yes' || v === 1;
}

/** 习惯的目标起床时间，没写或写错就回落到 07:30 */
export function earlyTargetOf(habit) {
    return normalizeClock(habit?.earlyTarget) || DEFAULT_EARLY_TARGET;
}

/** 从日志行 entry 读 { wake, sleep, late }；late = 过了午夜才睡（仍算前一天） */
export function clockOf(entry) {
    const tokens = entry?.tokens ?? [];
    const read = (key) => tokens.find((t) => t.key === key)?.value ?? '';
    const late = String(read('late')).trim().toLowerCase();
    return {
        wake: normalizeClock(read('wake')),
        sleep: normalizeClock(read('sleep')),
        late: late === '1' || late === 'on' || late === 'yes' || late === 'true',
    };
}

/**
 * 起床时间 → 应该自动勾选哪些早起习惯、哪些还差着。
 * 纯函数，写日志的部分在页面层。
 */
export function earlyDecision(habits, time) {
    const value = normalizeClock(time);
    const checked = [];
    const late = [];
    if (!value) return { checked, late };

    for (const habit of habits ?? []) {
        if (!earlyOn(habit)) continue;
        const target = earlyTargetOf(habit);
        if (value <= target) checked.push(habit.name);
        else late.push({ name: habit.name, target });
    }
    return { checked, late };
}