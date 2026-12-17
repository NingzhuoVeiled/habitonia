/**
 * dida-names.mjs — 滴答任务 id → 当前任务名的缓存和对账。
 *
 * 专注记录里的 tasks[].title 是会话发生时的快照；任务改名后旧会话仍带旧名。
 * 这里把接口里能拿到的任务 id + 当前任务名收集成观察值，并记住每个 id
 * 最近一次看到的标题和时间，用新旧对比判断有没有任务改名。
 *
 * 时间只用来忽略旧快照（比如同步窗口里昨天那场专注还带着旧名），
 * 不代表 Dida 官方的修改时间；实时任务列表观察到的标题用同步时刻。
 */

import { cleanText } from './dida-log.mjs';
import { fromDidaTime } from './dida-api.mjs';

function timeValue(value, fallback = 0) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    const d = fromDidaTime(value);
    return d ? d.getTime() : fallback;
}

/** 实时任务对象（已完成任务 / 清单里的任务）：标题就是当前任务名 */
export function liveTitleObservations(tasks = [], { now = Date.now() } = {}) {
    const at = timeValue(now, Date.now());
    const out = [];
    for (const task of Array.isArray(tasks) ? tasks : []) {
        const id = cleanText(task?.id ?? '');
        const title = cleanText(task?.title ?? '');
        if (!id || !title) continue;
        out.push({ id, title, at });
    }
    return out;
}

/** 专注记录里的任务快照：带 taskId，时间取会话时间，旧快照不会盖过新标题 */
export function focusTitleObservations(records = []) {
    const out = [];
    for (const record of Array.isArray(records) ? records : []) {
        const tasks = Array.isArray(record?.tasks) ? record.tasks : [];
        const single = tasks.length === 1;
        const recordAt =
            timeValue(record?.endTime) || timeValue(record?.startTime);
        for (const task of tasks) {
            if (!task || typeof task !== 'object') continue;
            const id = cleanText(
                task.taskId ??
                    task.id ??
                    (single ? record?.taskId : '') ??
                    '',
            );
            const title = cleanText(task.title || task.timerName || '');
            if (!id || !title) continue;
            const at =
                timeValue(task.endTime) ||
                timeValue(task.startTime) ||
                recordAt;
            out.push({ id, title, at });
        }
    }
    return out;
}

/**
 * 把观察值并进缓存。
 * - 旧时间戳的观察直接忽略（专注历史里改名前的旧快照）
 * - 同一时间或更晚的标题变化 → renamed: true（触发一次全量对账）
 */
export function observeTaskTitles(cache = {}, observations = []) {
    const next = {};
    for (const [id, entry] of Object.entries(cache ?? {})) {
        if (!id || !entry) continue;
        const title = cleanText(
            typeof entry === 'string' ? entry : entry.title,
        );
        if (!title) continue;
        const at =
            typeof entry === 'string'
                ? 0
                : Number.isFinite(Number(entry.at))
                  ? Number(entry.at)
                  : 0;
        next[id] = { title, at };
    }

    let renamed = false;
    for (const obs of Array.isArray(observations) ? observations : []) {
        if (!obs) continue;
        const id = cleanText(obs.id);
        const title = cleanText(obs.title);
        if (!id || !title) continue;
        const at = Number.isFinite(Number(obs.at)) ? Number(obs.at) : 0;
        const prev = next[id];
        if (!prev) {
            next[id] = { title, at };
            continue;
        }
        if (at < prev.at) continue;
        if (prev.title !== title) renamed = true;
        if (prev.title !== title || at > prev.at) {
            next[id] = { title, at };
        }
    }
    return { cache: next, renamed };
}

/** 缓存 → Map<taskId, title> */
export function taskTitleMap(cache = {}) {
    const map = new Map();
    for (const [id, entry] of Object.entries(cache ?? {})) {
        const title = cleanText(
            typeof entry === 'string' ? entry : entry?.title,
        );
        if (id && title) map.set(id, title);
    }
    return map;
}

/**
 * 全量对账时的当前任务名表：
 * 先用缓存 + 完整专注记录里的快照定出每个 taskId 最近一次的标题，
 * 再用实时任务（已完成任务、清单里的任务）无条件覆盖，因为它们是当前名字。
 */
export function buildTaskTitleMap({
    cache = {},
    completedTasks = [],
    projectTasks = [],
    records = [],
} = {}) {
    const merged = observeTaskTitles(
        cache,
        focusTitleObservations(records),
    ).cache;
    const map = taskTitleMap(merged);
    for (const task of [
        ...(Array.isArray(completedTasks) ? completedTasks : []),
        ...(Array.isArray(projectTasks) ? projectTasks : []),
    ]) {
        const id = cleanText(task?.id ?? '');
        const title = cleanText(task?.title ?? '');
        if (id && title) map.set(id, title);
    }
    return map;
}
