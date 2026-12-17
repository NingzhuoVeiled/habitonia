/**
 * dida-api.mjs — 滴答清单 Open API 的最小客户端。
 *
 * 只做几件事：列清单 / 列标签、查已完成任务、查专注记录、按时间窗口拉取。
 * 不读 localStorage、不碰 DOM；token 由调用方保管。
 *
 * 文档：https://developer.dida365.com/docs#/openapi
 *  - 个人 API Token：滴答网页版 → 设置 → 账户 → API Token
 *  - 已完成任务单次最多返回 200 条，超出时要自己把窗口切小
 *  - GET /open/v1/tag 返回账号里已有的标签，设置里的标签映射用它做下拉
 */

const BASE = 'https://api.dida365.com/open/v1';
export const COMPLETED_MAX = 200;

export class DidaError extends Error {
    constructor(message, { status = 0 } = {}) {
        super(message);
        this.name = 'DidaError';
        this.status = status;
    }
}

/**
 * 滴答要的是 `YYYY-MM-DDTHH:mm:ss.SSS+0000`，不是带冒号的 +00:00。
 * 专注接口文档写的是不带毫秒的格式，传 `{ ms: false }` 即可。
 */
export function didaDate(value, { ms = true } = {}) {
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) throw new Error(`dida: 非法时间 ${value}`);
    const p = (n) => String(n).padStart(2, '0');
    return (
        `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}` +
        `T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}` +
        (ms
            ? `.${String(d.getUTCMilliseconds()).padStart(3, '0')}+0000`
            : '+0000')
    );
}

/**
 * 滴答返回的 `2026-03-04T23:58:20.000+0000` 在 Safari 里不一定能被
 * `new Date()` 直接吃下，所以先规范成 `+00:00` 再解析。
 */
export function fromDidaTime(text) {
    const s = String(text ?? '').trim();
    const m = s.match(
        /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?([+-]\d{2}:?\d{2}|Z)$/,
    );
    if (!m) return null;
    const ms = (m[3] ?? '0').padEnd(3, '0');
    const zone =
        m[4] === 'Z' ? 'Z' : m[4].replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    const d = new Date(`${m[1]}T${m[2]}.${ms}${zone}`);
    return Number.isNaN(d.getTime()) ? null : d;
}

/** 本地日期 / 时间，给日志行和按天分组用 */
export function localDateTime(value) {
    const d = value instanceof Date ? value : fromDidaTime(value);
    if (!d || Number.isNaN(d.getTime())) return null;
    const p = (n) => String(n).padStart(2, '0');
    return {
        date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
        time: `${p(d.getHours())}:${p(d.getMinutes())}`,
    };
}

/** 本地某天的 00:00 */
export function localDayStart(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
}

/** 本地某天的 23:59:59.999 */
export function localDayEnd(iso) {
    const d = localDayStart(iso);
    d.setDate(d.getDate() + 1);
    return new Date(d.getTime() - 1);
}

/** 按天数切窗口（首尾都含） */
export function dayWindows(fromISO, toISO, days = 7) {
    const out = [];
    const end = localDayEnd(toISO).getTime();
    let start = localDayStart(fromISO);

    while (start.getTime() <= end) {
        const next = new Date(start);
        next.setDate(next.getDate() + days);
        const stop = new Date(Math.min(next.getTime() - 1, end));
        out.push({ from: start, to: stop });
        start = next;
    }
    return out;
}

export function createDidaClient({ token, fetchImpl = fetch, base = BASE } = {}) {
    if (!token) throw new Error('dida: token is required');

    async function call(path, { method = 'GET', body } = {}) {
        const res = await fetchImpl(`${base}${path}`, {
            method,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(body ? { 'Content-Type': 'application/json' } : {}),
            },
            ...(body ? { body: JSON.stringify(body) } : {}),
        });

        if (!res.ok) {
            let detail = '';
            try {
                const json = await res.json();
                detail = json?.error_description || json?.error || '';
            } catch {
                /* 错误体不是 JSON 就算了 */
            }
            throw new DidaError(detail || `dida ${res.status}`, {
                status: res.status,
            });
        }
        if (res.status === 204) return null;
        return res.json();
    }

    return {
        /** 只保留任务清单，过滤掉笔记清单 */
        async listProjects() {
            const json = await call('/project');
            const list = Array.isArray(json) ? json : [];
            return list.filter((p) => p && p.kind !== 'NOTE');
        },

        /** 某个清单下的任务（含当前任务名），改名对账用 */
        async projectData(projectId) {
            if (!projectId) return {};
            const json = await call(`/project/${encodeURIComponent(projectId)}/data`);
            return json && typeof json === 'object' ? json : {};
        },

        /** 账号里已有的标签；任务里的 tags 用的就是这里的 name */
        async listTags() {
            const json = await call('/tag');
            return Array.isArray(json) ? json : [];
        },

        /**
         * 查已完成任务。`from` / `to` 可以是 Date，也可以是 ISO 字符串。
         * 不传 projectIds 时查所有可见清单（含 Inbox）。
         */
        async listCompleted({ from, to, projectIds } = {}) {
            const body = {};
            if (Array.isArray(projectIds) && projectIds.length > 0) {
                body.projectIds = projectIds;
            }
            if (from) body.startDate = didaDate(from);
            if (to) body.endDate = didaDate(to);

            const json = await call('/task/completed', {
                method: 'POST',
                body,
            });
            return Array.isArray(json) ? json : [];
        },

        /**
         * 查一段时间内的专注记录。`type`：0 = 番茄钟，1 = 正计时。
         * 单次最多 30 天，超出时由调用方切窗。
         */
        async listFocus({ from, to, type } = {}) {
            const query = new URLSearchParams();
            if (from) query.set('from', didaDate(from, { ms: false }));
            if (to) query.set('to', didaDate(to, { ms: false }));
            if (type !== undefined && type !== null) {
                query.set('type', String(type));
            }
            const qs = query.toString();
            const json = await call(`/focus${qs ? `?${qs}` : ''}`);
            return Array.isArray(json) ? json : [];
        },
    };
}

/**
 * GET /tag → 设置下拉用的标签选项。
 * 任务里的 tags 存的是 name（通常小写），label 只用来显示，
 * 所以 value 必须用 name，不能拿 label 去映射。
 */
export function normalizeTags(list) {
    const byName = new Map();
    for (const raw of Array.isArray(list) ? list : []) {
        const name = String(raw?.name ?? raw?.label ?? '').trim();
        if (!name || byName.has(name)) continue;
        byName.set(name, {
            name,
            label: String(raw?.label ?? name).trim() || name,
            color: String(raw?.color ?? '').trim(),
            sortOrder: Number.isFinite(Number(raw?.sortOrder))
                ? Number(raw.sortOrder)
                : Number.MAX_SAFE_INTEGER,
        });
    }
    return [...byName.values()].sort(
        (a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label),
    );
}

/**
 * 拉一段日期里的全部已完成任务。
 * 单窗口返回 200 条时说明可能被截断，二分成两半继续拉；
 * 最后按 task id 去重。
 */
export async function fetchCompletedAll(
    client,
    { from, to, projectIds, days = 7 } = {},
) {
    const out = new Map();

    async function pull(a, b, depth = 0) {
        const tasks = await client.listCompleted({ from: a, to: b, projectIds });
        const span = b.getTime() - a.getTime();

        if (tasks.length >= COMPLETED_MAX && span > 60_000 && depth < 24) {
            const mid = new Date(a.getTime() + Math.floor(span / 2));
            await pull(a, mid, depth + 1);
            await pull(new Date(mid.getTime() + 1), b, depth + 1);
            return;
        }

        for (const task of tasks) {
            if (task?.id) out.set(task.id, task);
        }
    }

    for (const w of dayWindows(from, to, days)) {
        await pull(w.from, w.to);
    }
    return [...out.values()];
}

/**
 * 拉一段日期里的全部专注记录。
 * 官方单次查询最多 30 天，所以按 30 天切窗；番茄钟 / 正计时分别查。
 * 某个 type 返回 404 时视为该类型不可用，不影响另一个类型。
 */
export async function fetchFocusAll(
    client,
    { from, to, days = 30 } = {},
) {
    const out = new Map();
    const unsupportedTypes = new Set();

    for (const type of [0, 1]) {
        let unsupported = false;
        for (const w of dayWindows(from, to, days)) {
            let records;
            try {
                records = await client.listFocus({
                    from: w.from,
                    to: w.to,
                    type,
                });
            } catch (e) {
                if (e?.status === 404) {
                    unsupported = true;
                    break;
                }
                throw e;
            }

            for (const record of records) {
                if (!record || record.id === undefined || record.id === null) {
                    continue;
                }
                const kind = Number(record.type ?? type) === 1 ? 1 : 0;
                out.set(`${kind}:${record.id}`, { ...record, type: kind });
            }
        }
        if (unsupported) unsupportedTypes.add(type);
    }

    return {
        records: [...out.values()],
        unsupportedTypes: [...unsupportedTypes],
    };
}
