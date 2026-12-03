/**
 * habit-config.mjs — habits.json 里「习惯定义」的纯函数。
 *
 * 这里只处理定义（名字、最小要求、启动步骤、批注、顺序），
 * 不碰每天的日志行，也不依赖 DOM / 网络 / Obsidian。
 */

import { DEFAULT_EARLY_TARGET, normalizeClock } from './clock.mjs';

/** 移动数组元素；index 或目标越界时返回 null */
export function moveItem(list, index, delta) {
    const next = Array.isArray(list) ? list.slice() : [];
    const to = index + delta;
    if (index < 0 || index >= next.length || to < 0 || to >= next.length) {
        return null;
    }
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    return next;
}

/** Launcher textarea → 步骤数组：一行一步，去掉空行 */
export function parseLauncher(text) {
    return String(text ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

/** 去掉一行 markdown 记号 */
function plainLine(raw) {
    return raw
        .replace(/^\s{0,3}#{1,6}\s+/, '')
        .replace(/^\s{0,3}>\s?/, '')
        .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')
        .replace(/^\s*[-*+]\s+/, '')
        .replace(/^\s*\d+[.)]\s+/, '')
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/[*_~]/g, '')
        .replace(/==/g, '')
        .trim();
}

/** 批注按空行分段；段内的软换行合并成空格，整段都显示在习惯行里 */
function plainParagraphs(text) {
    return String(text ?? '')
        .split(/\r?\n\s*\r?\n/)
        .map((block) =>
            block
                .split(/\r?\n/)
                .map(plainLine)
                .filter(Boolean)
                .join(' '),
        )
        .filter(Boolean);
}

/** 习惯行要显示的所有定义行：minimum → launcher 每一步 → annotation 每一段 */
export function habitMetaLines(habit) {
    const lines = [];
    const minimum = String(habit?.minimum ?? '').trim();
    if (minimum) lines.push(minimum);

    lines.push(...normalizeLauncher(habit?.launcher));
    lines.push(...plainParagraphs(habit?.annotation));
    return lines;
}

function normalizeLauncher(value) {
    if (Array.isArray(value)) {
        return value.map((s) => String(s).trim()).filter(Boolean);
    }
    return parseLauncher(value);
}

/** 按名字（含别名）找习惯定义；配置里写的是老名字也能命中 */
export function findHabitByName(habits, name) {
    const wanted = String(name ?? '').trim();
    if (!wanted) return null;
    const list = Array.isArray(habits) ? habits : [];
    return (
        list.find((h) => [h?.name, ...(h?.aliases ?? [])].includes(wanted)) ??
        null
    );
}

/**
 * 更新一个习惯的定义字段。改名时把旧名字补进 aliases，
 * 空字段直接删掉，habit 本身不被修改。
 * 找不到 oldName 返回 null。
 */
export function updateHabit(habits, oldName, fields = {}) {
    const list = Array.isArray(habits) ? habits : [];
    const index = list.findIndex((h) => h.name === oldName);
    if (index < 0) return null;

    const old = list[index];
    const name = String(fields.name ?? old.name).trim() || old.name;
    const next = { ...old, name };

    if (fields.minimum !== undefined) {
        const minimum = String(fields.minimum).trim();
        if (minimum) next.minimum = minimum;
        else delete next.minimum;
    }
    if (fields.annotation !== undefined) {
        const annotation = String(fields.annotation).trim();
        if (annotation) next.annotation = annotation;
        else delete next.annotation;
    }
    if (fields.launcher !== undefined) {
        const launcher = normalizeLauncher(fields.launcher);
        if (launcher.length) next.launcher = launcher;
        else delete next.launcher;
    }
    if (fields.weekendRest !== undefined) {
        next.weekendRest = fields.weekendRest ? 'on' : 'off';
    }
    if (fields.early !== undefined) {
        if (fields.early) {
            next.early = true;
            next.earlyTarget =
                normalizeClock(fields.earlyTarget) || DEFAULT_EARLY_TARGET;
        } else {
            delete next.early;
            delete next.earlyTarget;
        }
    }
    if (fields.soul !== undefined) {
        const soul = String(fields.soul).trim();
        if (soul) next.soul = soul;
        else delete next.soul;
    }

    if (name !== oldName) {
        next.aliases = [...(old.aliases ?? []), oldName].filter(
            (alias, i, arr) => alias !== name && arr.indexOf(alias) === i,
        );
    }

    const out = list.slice();
    out[index] = next;
    return out;
}

/* ───────────── 周末休息 ───────────── */

/** 习惯的周末休息开关。老配置写 "off"，新写入 "on"；也接受布尔值。 */
export function weekendsOff(habit) {
    const v = habit?.weekendRest;
    return v === true || v === 'on' || v === 'yes' || v === 1;
}

/** 周六 / 周日。日期一律按 UTC 解析，避免时区把日子挪一天。 */
export function isWeekendDate(date) {
    const [y, m, d] = String(date ?? '').split('-').map(Number);
    if (!y || !m || !d) return false;
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return dow === 0 || dow === 6;
}

/** 这个习惯在这一天不需要打卡：周末 + 开了周末休息 */
export function isRestDay(habit, date) {
    return weekendsOff(habit) && isWeekendDate(date);
}

function shiftIso(date, delta) {
    const [y, m, d] = String(date ?? '').split('-').map(Number);
    if (!y || !m || !d) return date;
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + delta);
    return dt.toISOString().slice(0, 10);
}

/** from 和 to 之间有没有"必须打卡"的日子（休息日不算） */
function hasActiveDayBetween(habit, from, to) {
    for (let d = shiftIso(from, 1); d < to; d = shiftIso(d, 1)) {
        if (!isRestDay(habit, d)) return true;
    }
    return false;
}

/**
 * 当前连击。休息日不打断也不计数；今天还没打卡时从昨天往前数。
 * @param {(date: string) => boolean} isDone
 */
export function streakOf(habit, today, isDone) {
    let streak = 0;
    let d = today;
    if (!isDone(d) && !isRestDay(habit, d)) d = shiftIso(d, -1);

    for (let guard = 0; guard < 3650; guard++) {
        if (!isDone(d)) {
            if (isRestDay(habit, d)) {
                d = shiftIso(d, -1);
                continue;
            }
            break;
        }
        streak++;
        d = shiftIso(d, -1);
    }
    return streak;
}

/** 历史最长连击：两个完成日之间没有"必须打卡"的日子就算连着 */
export function bestStreakOf(habit, dates) {
    const sorted = [...(dates ?? [])].sort();
    let best = 0;
    let run = 0;
    let prev = null;

    for (const d of sorted) {
        run = prev !== null && !hasActiveDayBetween(habit, prev, d) ? run + 1 : 1;
        if (run > best) best = run;
        prev = d;
    }
    return best;
}
