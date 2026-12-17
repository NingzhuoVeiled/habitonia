/**
 * dida-log.mjs — 滴答任务在 markdown 里的行。
 *
 * 一行一个已完成任务，事实只有这一份：
 *   - [x] 写完周报 [id:: …] [tag:: 学习] [tag:: 工作] [project:: 工作] [time:: 14:30] [date:: 2026-11-30]
 *
 * 设计约束：
 *  1. id 是去重和冲突合并的键；同名任务不会互相覆盖。
 *  2. tag 可以出现多次，每个标签一个 token；经验由标签映射现算，不写在行上。
 *  3. 没有映射标签的行也保留——以后加映射时，历史任务还能算进来。
 *  4. 行是机器写的，但允许人手工改；解析不出 id 的行不参与去重。
 */

import { parse } from './habit-log.mjs';
import { fromDidaTime, localDateTime } from './dida-api.mjs';

/** 标题 / 标签里的方括号会破坏 `[key:: value]` 语法，换成全角 */
export function cleanText(text) {
    return String(text ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\[/g, '［')
        .replace(/\]/g, '］')
        .replace(/\s+/g, ' ')
        .trim();
}

/** 已完成任务 → 本地日期 + 时间；没有完成时间返回 null */
export function taskWhen(task) {
    return localDateTime(fromDidaTime(task?.completedTime));
}

/** 已完成任务 → 一行 markdown；没有完成时间返回 null */
export function lineFromTask(task, { projectName = '' } = {}) {
    if (!task || !task.id) return null;
    const when = taskWhen(task);
    if (!when) return null;

    const tags = (Array.isArray(task.tags) ? task.tags : [])
        .map(cleanText)
        .filter(Boolean);

    const parts = [
        `- [x] ${cleanText(task.title) || '(untitled)'}`,
        `[id:: ${cleanText(task.id)}]`,
        ...tags.map((tag) => `[tag:: ${tag}]`),
    ];
    if (projectName) parts.push(`[project:: ${cleanText(projectName)}]`);
    parts.push(`[time:: ${when.time}]`, `[date:: ${when.date}]`);
    return parts.join(' ');
}

export function tokenValue(entry, key) {
    return entry.tokens.find((t) => t.key === key)?.value ?? '';
}

/** 解析一整个月的滴答日志；只收带 id 的机器行 */
export function parseDida(text) {
    const parsed = parse(text);
    const entries = [];
    for (const e of parsed.entries) {
        const id = tokenValue(e, 'id');
        if (!id) continue;
        entries.push({
            line: e.line,
            raw: e.raw,
            checked: e.checked,
            name: e.name,
            id,
            date: e.date,
            time: tokenValue(e, 'time'),
            project: tokenValue(e, 'project'),
            tags: e.tokens
                .filter((t) => t.key === 'tag')
                .map((t) => t.value)
                .filter(Boolean),
        });
    }
    return { ...parsed, entries };
}

/** 追加一行；没有结尾换行就补一个 */
export function appendLine(text, line) {
    const src = String(text ?? '');
    if (!line) return src;
    if (!src) return `${line}\n`;
    return `${src.endsWith('\n') ? src : `${src}\n`}${line}\n`;
}

/** 按 id 删一行（任务被反勾选时用）；找不到原样返回 */
export function removeById(text, id) {
    const parsed = parseDida(text);
    const hit = parsed.entries.find((e) => e.id === id);
    if (!hit) return text;
    const lines = parsed.lines.slice();
    lines.splice(hit.line, 1);
    return lines.join('\n');
}

/** 按 id 改一行里的任务名；其他字段和字节不动，找不到原样返回 */
export function updateTaskTitle(text, id, title) {
    const name = cleanText(title);
    if (!id || !name) return text;
    const parsed = parse(text);
    const hit = parsed.entries.find((e) => tokenValue(e, 'id') === id);
    if (!hit || hit.name === name) return text;
    const first = hit.tokens[0];
    if (!first) return text;
    const prefix = hit.raw.slice(0, first.start);
    const marker = prefix.match(/^- \[[ xX]\]\s+/);
    if (!marker) return text;
    const next = `${marker[0]}${name} ${hit.raw.slice(first.start)}`;
    if (next === hit.raw) return text;
    const lines = parsed.lines.slice();
    lines[hit.line] = next;
    return lines.join('\n');
}

/** 用任务 id → 当前任务名表，批量更新滴答任务日志里的标题 */
export function reconcileDidaTitles(months = {}, titleByTaskId = null) {
    if (!titleByTaskId) return { months: { ...months }, changed: false };
    const titleOf = (id) => {
        if (typeof titleByTaskId.get === 'function') {
            return (
                titleByTaskId.get(id) ??
                titleByTaskId.get(String(id)) ??
                ''
            );
        }
        return titleByTaskId[id] ?? '';
    };

    const out = {};
    let changed = false;
    for (const [month, text] of Object.entries(months)) {
        if (typeof text !== 'string' || !text) {
            out[month] = text;
            continue;
        }
        let next = text;
        for (const e of parseDida(text).entries) {
            if (!e.checked) continue;
            const title = titleOf(e.id);
            if (!title) continue;
            const updated = updateTaskTitle(next, e.id, title);
            if (updated !== next) {
                next = updated;
                changed = true;
            }
        }
        out[month] = next;
    }
    return { months: out, changed };
}

/**
 * 所有月份 → 按天 / 按 id 的索引。
 * 同一天按 time 排序，页面和上限规则都用这个顺序。
 */
export function indexDida(months = {}) {
    const byDate = new Map();
    const byId = new Map();

    for (const text of Object.values(months)) {
        for (const e of parseDida(text).entries) {
            if (!e.date || !e.checked) continue;
            byId.set(e.id, e);
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push(e);
        }
    }

    for (const list of byDate.values()) {
        list.sort(
            (a, b) =>
                (a.time || '').localeCompare(b.time || '') ||
                a.name.localeCompare(b.name),
        );
    }
    return { byDate, byId };
}
