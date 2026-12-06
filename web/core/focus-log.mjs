/**
 * focus-log.mjs — 滴答专注记录在 markdown 里的行。
 *
 * 一行一次已结束的专注：
 *   - [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25]
 *     [min:: 25] [task:: 写完周报] [tag:: 工作] [note:: Deep work] [date:: 2026-12-02]
 *
 * 设计约束：
 *  1. `type:id` 是去重和冲突合并的键；番茄钟和正计时可能有同 id。
 *  2. 日期取本地 startTime 的日期；跨零点的会话归到开始日。
 *  3. 一行只描述一次会话，任务 / 备注是可读信息，不参与 XP。
 *  4. 解析不出 id / type / date 的行不参与去重。
 */

import { parse } from './habit-log.mjs';
import { fromDidaTime, localDateTime } from './dida-api.mjs';
import { cleanText, tokenValue } from './dida-log.mjs';

export const FOCUS_TYPES = ['pomodoro', 'timing'];

/** 官方 type：0 = 番茄钟，1 = 正计时 */
export function focusType(record, fallback = '') {
    const n = Number(record?.type);
    if (n === 0) return 'pomodoro';
    if (n === 1) return 'timing';
    return FOCUS_TYPES.includes(fallback) ? fallback : '';
}

/**
 * 一条接口记录 → 本地日期 / 时间 / 分钟；没结束或没时长的记录返回 null。
 *
 * 官方文档说 `duration` 是秒，但真实接口返回的是毫秒（25 分钟 = 1,500,000）。
 * 所以用开始 / 结束的墙钟时间判断单位：哪个解释更接近实际跨度就用哪个。
 * 这样文档格式和真实格式都能吃。
 */
export function focusWhen(record, { now = Date.now() } = {}) {
    const start = fromDidaTime(record?.startTime);
    const end = fromDidaTime(record?.endTime);
    if (!start) return null;

    let seconds = Number(record?.duration);
    if (!Number.isFinite(seconds) || seconds <= 0) {
        if (!end) return null;
        seconds = Math.max(0, (end.getTime() - start.getTime()) / 1000);
    } else if (end) {
        const wallMs = Math.max(0, end.getTime() - start.getTime());
        const asMs = seconds / 1000;
        const asSeconds = seconds;
        const msDiff = Math.abs(asMs * 1000 - wallMs);
        const secDiff = Math.abs(asSeconds * 1000 - wallMs);
        if (msDiff <= secDiff) seconds = asMs;
    }
    if (!(seconds > 0)) return null;

    const finish = end ?? new Date(start.getTime() + seconds * 1000);
    if (finish.getTime() > now) return null;

    const from = localDateTime(start);
    const to = localDateTime(finish);
    if (!from || !to) return null;

    return {
        date: from.date,
        start: from.time,
        end: to.time,
        seconds,
        min: Math.max(1, Math.round(seconds / 60)),
    };
}

export function focusKey(record, fallbackType = '') {
    const id = cleanText(record?.id);
    const type = focusType(record, fallbackType);
    return id && type ? `${type}:${id}` : '';
}

/** 接口记录 → 一行 markdown；缺 id / 类型 / 时间返回 null */
export function lineFromFocus(record, { now = Date.now(), type = '' } = {}) {
    if (!record || record.id === undefined || record.id === null) return null;
    const id = cleanText(record.id);
    const kind = focusType(record, type);
    if (!id || !kind) return null;

    const when = focusWhen(record, { now });
    if (!when) return null;

    const tasks = (Array.isArray(record.tasks) ? record.tasks : [])
        .map((t) =>
            cleanText(
                typeof t === 'string' ? t : t?.title || t?.timerName || '',
            ),
        )
        .filter(Boolean);
    const tags = [];
    for (const t of Array.isArray(record.tasks) ? record.tasks : []) {
        if (Array.isArray(t?.tags)) tags.push(...t.tags);
        else if (t?.tag) tags.push(t.tag);
    }
    if (Array.isArray(record.tags)) tags.push(...record.tags);
    const cleanTags = [
        ...new Set(tags.map((t) => cleanText(t)).filter(Boolean)),
    ];
    const note = cleanText(record.note).slice(0, 500);

    const parts = [
        `- [x] Focus ${when.min}m`,
        `[id:: ${id}]`,
        `[type:: ${kind}]`,
        `[start:: ${when.start}]`,
        `[end:: ${when.end}]`,
        `[min:: ${when.min}]`,
    ];
    for (const task of tasks) parts.push(`[task:: ${task}]`);
    for (const tag of cleanTags) parts.push(`[tag:: ${tag}]`);
    if (note) parts.push(`[note:: ${note}]`);
    parts.push(`[date:: ${when.date}]`);
    return parts.join(' ');
}

/** 解析一整月的专注日志；只收带 id / type / min 的机器行 */
export function parseFocus(text) {
    const parsed = parse(text);
    const entries = [];

    for (const e of parsed.entries) {
        const id = tokenValue(e, 'id');
        const type = tokenValue(e, 'type');
        const min = Number(tokenValue(e, 'min'));
        if (!id || !FOCUS_TYPES.includes(type) || !(min > 0)) {
            continue;
        }

        entries.push({
            line: e.line,
            raw: e.raw,
            checked: e.checked,
            name: e.name,
            id,
            type,
            key: `${type}:${id}`,
            date: e.date,
            start: tokenValue(e, 'start'),
            end: tokenValue(e, 'end'),
            min,
            tasks: e.tokens
                .filter((t) => t.key === 'task')
                .map((t) => t.value)
                .filter(Boolean),
            tags: e.tokens
                .filter((t) => t.key === 'tag')
                .map((t) => t.value)
                .filter(Boolean),
            note: tokenValue(e, 'note'),
        });
    }

    return { ...parsed, entries };
}

/** 按 key 删一行（滴答里删掉 / 修改后同步用）；找不到原样返回 */
export function removeFocusByKey(text, key) {
    const parsed = parseFocus(text);
    const hit = parsed.entries.find((e) => e.key === key);
    if (!hit) return text;
    const lines = parsed.lines.slice();
    lines.splice(hit.line, 1);
    return lines.join('\n');
}

/** 按 key 替换一行（时长 / 备注改了）；找不到原样返回 */
export function replaceFocusByKey(text, key, line) {
    if (!line) return text;
    const parsed = parseFocus(text);
    const hit = parsed.entries.find((e) => e.key === key);
    if (!hit || hit.raw === line) return text;
    const lines = parsed.lines.slice();
    lines[hit.line] = line;
    return lines.join('\n');
}

/** 所有月份 → 按天 / 按 type:id 的索引 */
export function indexFocus(months = {}) {
    const byDate = new Map();
    const byKey = new Map();

    for (const text of Object.values(months)) {
        for (const e of parseFocus(text).entries) {
            if (!e.date || !e.checked) continue;
            byKey.set(e.key, e);
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push(e);
        }
    }

    for (const list of byDate.values()) {
        list.sort(
            (a, b) =>
                (a.start || '').localeCompare(b.start || '') ||
                a.key.localeCompare(b.key),
        );
    }

    return { byDate, byKey };
}

/** 一组会话的总分钟数 */
export function focusMinutes(entries = []) {
    return (Array.isArray(entries) ? entries : []).reduce(
        (sum, e) => sum + (Number(e?.min) || 0),
        0,
    );
}

/** 某个月（YYYY-MM）的总分钟数 */
export function focusMonthMinutes(byDate, month) {
    let total = 0;
    for (const [date, entries] of byDate ?? []) {
        if (date.startsWith(month)) total += focusMinutes(entries);
    }
    return total;
}
