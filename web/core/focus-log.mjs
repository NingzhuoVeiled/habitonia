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

/** task 对象上的清单名：显式名称 > projectId 映射 > 完成任务 id 映射 */
function listNameOf(task, record, projectNameById, projectByTaskId) {
    if (!task || typeof task !== 'object') return '';

    const explicit =
        task.projectName ??
        task.listName ??
        task.project?.name ??
        task.list?.name ??
        record?.projectName ??
        record?.listName ??
        '';
    if (explicit) return cleanText(explicit);

    const projectId =
        task.projectId ??
        task.listId ??
        task.project?.id ??
        task.list?.id ??
        record?.projectId ??
        record?.listId;
    if (projectId != null) {
        const mapped =
            projectNameById?.get?.(projectId) ??
            projectNameById?.get?.(String(projectId));
        if (mapped) return cleanText(mapped);
    }

    const taskId = task.id ?? task.taskId;
    if (taskId != null) {
        const mapped =
            projectByTaskId?.get?.(taskId) ??
            projectByTaskId?.get?.(String(taskId));
        if (mapped) return cleanText(mapped);
    }

    return '';
}

/** 接口记录 → 去重后的清单名；行生成和历史补全共用 */
export function focusLists(
    record,
    { projectNameById = null, projectByTaskId = null } = {},
) {
    const taskObjects = Array.isArray(record?.tasks) ? record.tasks : [];
    return [
        ...new Set(
            taskObjects
                .map((t) =>
                    listNameOf(t, record, projectNameById, projectByTaskId),
                )
                .filter(Boolean),
        ),
    ];
}

/** task 对象上的任务 id；旧测试数据可能只有 title */
function focusTaskId(t, record, single = false) {
    if (t && typeof t === 'object') {
        const id = t.taskId ?? t.id;
        if (id !== undefined && id !== null && id !== '') return cleanText(id);
    }
    if (single && record?.taskId !== undefined && record?.taskId !== null) {
        return cleanText(record.taskId);
    }
    return '';
}

function mappedTitle(titleByTaskId, id) {
    if (!id || !titleByTaskId) return '';
    if (typeof titleByTaskId.get === 'function') {
        return (
            titleByTaskId.get(id) ??
            titleByTaskId.get(String(id)) ??
            ''
        );
    }
    return titleByTaskId[id] ?? '';
}

/**
 * 接口记录 → 去重后的任务名。
 * 有 taskId 且给了映射时，用映射里的当前任务名（滴答改名后旧记录仍存旧快照名）；
 * 没有映射时退回记录自带的 title / timerName。行生成和历史改名共用。
 */
export function focusTasksOf(record, titleByTaskId = null) {
    const taskObjects = Array.isArray(record?.tasks) ? record.tasks : [];
    const single = taskObjects.length === 1;
    const out = [];
    for (const t of taskObjects) {
        const id = focusTaskId(t, record, single);
        const rawTitle =
            typeof t === 'string' ? t : t?.title || t?.timerName || '';
        const title = cleanText(mappedTitle(titleByTaskId, id) || rawTitle);
        if (title && !out.includes(title)) out.push(title);
    }
    return out;
}

/** 接口记录 → 一行 markdown；缺 id / 类型 / 时间返回 null */
export function lineFromFocus(
    record,
    {
        now = Date.now(),
        type = '',
        projectNameById = null,
        projectByTaskId = null,
    } = {},
) {
    if (!record || record.id === undefined || record.id === null) return null;
    const id = cleanText(record.id);
    const kind = focusType(record, type);
    if (!id || !kind) return null;

    const when = focusWhen(record, { now });
    if (!when) return null;

    const taskObjects = Array.isArray(record.tasks) ? record.tasks : [];
    const tasks = focusTasksOf(record);
    const cleanLists = focusLists(record, {
        projectNameById,
        projectByTaskId,
    });

    const tags = [];
    for (const t of taskObjects) {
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
    for (const list of cleanLists) parts.push(`[list:: ${list}]`);
    for (const tag of cleanTags) parts.push(`[tag:: ${tag}]`);
    if (note) parts.push(`[note:: ${note}]`);
    parts.push(`[date:: ${when.date}]`);
    return parts.join(' ');
}

/**
 * 历史补全专用：只替换/插入 [list::]，其他 token、任务、时间、备注原样保留。
 * 拿不到清单时返回原文，避免把旧行改坏。
 */
export function patchFocusLists(raw, lists = []) {
    const src = String(raw ?? '');
    const clean = [
        ...new Set(
            (Array.isArray(lists) ? lists : [])
                .map((l) => cleanText(l))
                .filter(Boolean),
        ),
    ];
    if (!src || clean.length === 0) return src;

    const without = src.replace(/\s*\[list::\s*[^\]]*\]/g, '');
    const tokens = clean.map((list) => `[list:: ${list}]`).join(' ');

    let index = -1;
    const taskRe = /\[task::\s*[^\]]*\]/g;
    for (const match of without.matchAll(taskRe)) {
        index = match.index + match[0].length;
    }
    if (index < 0) {
        const before = without.search(/\[(?:tag|note|date)::/);
        index = before >= 0 ? before : without.length;
    }

    const left = without.slice(0, index).replace(/\s+$/, '');
    const right = without.slice(index).replace(/^\s+/, '');
    return `${left} ${tokens}${right ? ` ${right}` : ''}`;
}

/**
 * 任务名对账专用：只替换/插入 [task::]，其他 token、时间、备注原样保留。
 * 拿不到任务名时返回原文，避免把旧行改坏。
 */
export function patchFocusTasks(raw, tasks = []) {
    const src = String(raw ?? '');
    const clean = [
        ...new Set(
            (Array.isArray(tasks) ? tasks : [])
                .map((t) => cleanText(t))
                .filter(Boolean),
        ),
    ];
    if (!src || clean.length === 0) return src;

    const without = src.replace(/\s*\[task::\s*[^\]]*\]/g, '');
    const tokens = clean.map((task) => `[task:: ${task}]`).join(' ');

    let index = -1;
    const minRe = /\[min::\s*[^\]]*\]/g;
    for (const match of without.matchAll(minRe)) {
        index = match.index + match[0].length;
    }
    if (index < 0) {
        const before = without.search(/\[(?:list|tag|note|date)::/);
        index = before >= 0 ? before : without.length;
    }

    const left = without.slice(0, index).replace(/\s+$/, '');
    const right = without.slice(index).replace(/^\s+/, '');
    return `${left} ${tokens}${right ? ` ${right}` : ''}`;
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
            lists: e.tokens
                .filter((t) => t.key === 'list')
                .map((t) => t.value)
                .filter(Boolean),
            list: tokenValue(e, 'list'),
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

/**
 * 任务改名对账：用完整专注记录（带 taskId）和当前任务名表，
 * 把旧行上的 [task::] 换成任务现在叫的名字；其他字段一律不动。
 */
export function reconcileFocusTasks(
    months = {},
    records = [],
    titleByTaskId = null,
) {
    const out = { ...months };
    const index = new Map();
    for (const [month, text] of Object.entries(months)) {
        for (const e of parseFocus(text).entries) {
            if (!e.date || !e.checked) continue;
            if (!index.has(e.key)) {
                index.set(e.key, { month, key: e.key, raw: e.raw });
            }
        }
    }

    let changed = false;
    for (const record of Array.isArray(records) ? records : []) {
        const kind = focusType(record);
        const key = focusKey(record, kind);
        if (!key) continue;
        const hit = index.get(key);
        if (!hit) continue;

        const tasks = focusTasksOf(record, titleByTaskId);
        if (tasks.length === 0) continue;
        const line = patchFocusTasks(hit.raw, tasks);
        if (line === hit.raw) continue;

        const monthText = out[hit.month];
        if (typeof monthText !== 'string') continue;
        const next = replaceFocusByKey(monthText, key, line);
        if (next === monthText) continue;
        out[hit.month] = next;
        hit.raw = line;
        changed = true;
    }

    return { months: out, changed };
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
