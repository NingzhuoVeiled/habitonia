/**
 * piano-log.mjs — BPM / 错误标记记录在 markdown 里的行，以及统计汇总。
 *
 * 普通记录（系统 / 小节）：
 *   - [x] BPM 72 [id:: r1] [date:: 2026-12-18] [bpm:: 72] [pid:: p1]
 *     [piece:: 曲名] [sid:: s1] [system:: 系统 1] [mid:: m1] [measure:: 1]
 *   - [x] Error [id:: e1] [date:: 2026-12-18] [err:: 1] [pid:: p1]
 *     [piece:: 曲名] [sid:: s1] [system:: 系统 1]
 *
 * 过渡位置（小节之间 / 系统之间 / 开头结尾）的错误：
 *   - [x] Error [id:: e2] ... [gap:: measure] [after:: m1] [aftername:: 1]
 *     [before:: m2] [beforename:: 2]
 *   - [x] Error [id:: e3] ... [gap:: system] [after:: s1] [aftername:: 系统 1]
 *     [before:: s2] [beforename:: 系统 2]
 *
 * 设计约束：
 *  1. id 是去重和冲突合并的键；删除 / 修改也按 id 找行。
 *  2. 结构改名只影响显示；统计按 ID 关联，所以历史不会丢。
 *  3. 只收 checked 且字段齐全的机器行。
 *  4. 系统级 / 过渡记录没有 mid / measure。
 */

import { padDate, parse } from './habit-log.mjs';
import { cleanText, tokenValue } from './dida-log.mjs';

export const MAX_BPM = 1000;

/** 校验并转成整数 BPM；非法返回 null */
export function normalizeBpm(value) {
    const raw = String(value ?? '').trim();
    if (!/^\d+$/.test(raw)) return null;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1 || n > MAX_BPM) return null;
    return n;
}

function normalizeGap(value) {
    return value === 'measure' || value === 'system' ? value : '';
}

/** 一条 BPM / 错误记录 → markdown 行；缺关键字段返回 null */
export function lineFromPianoEntry(entry) {
    const kind = entry?.kind === 'error' ? 'error' : 'bpm';
    const gap = kind === 'error' ? normalizeGap(entry?.gap) : '';
    const id = cleanText(entry?.id);
    const date = padDate(entry?.date);
    const pieceId = cleanText(entry?.pieceId);
    const systemId = cleanText(entry?.systemId);
    const measureId = cleanText(entry?.measureId);
    const afterId = gap ? cleanText(entry?.afterId) : '';
    const beforeId = gap ? cleanText(entry?.beforeId) : '';
    const bpm = kind === 'bpm' ? normalizeBpm(entry?.bpm) : null;

    if (!id || !date || !pieceId) return null;
    if (kind === 'bpm' && (!systemId || !bpm)) return null;
    if (kind === 'error' && !gap && !systemId) return null;
    if (gap === 'measure' && (!systemId || !afterId || !beforeId)) return null;
    if (gap === 'system' && !afterId && !beforeId) return null;

    const parts = [
        kind === 'error' ? '- [x] Error' : `- [x] BPM ${bpm}`,
        `[id:: ${id}]`,
        `[date:: ${date}]`,
        kind === 'error' ? '[err:: 1]' : `[bpm:: ${bpm}]`,
        `[pid:: ${pieceId}]`,
        `[piece:: ${cleanText(entry?.pieceName)}]`,
    ];

    if (gap) {
        if (gap === 'measure') {
            parts.push(
                `[sid:: ${systemId}]`,
                `[system:: ${cleanText(entry?.systemName)}]`,
            );
        }
        parts.push(`[gap:: ${gap}]`);
        if (afterId) {
            parts.push(`[after:: ${afterId}]`);
            const name = cleanText(entry?.afterName);
            if (name) parts.push(`[aftername:: ${name}]`);
        }
        if (beforeId) {
            parts.push(`[before:: ${beforeId}]`);
            const name = cleanText(entry?.beforeName);
            if (name) parts.push(`[beforename:: ${name}]`);
        }
    } else {
        parts.push(
            `[sid:: ${systemId}]`,
            `[system:: ${cleanText(entry?.systemName)}]`,
        );
        if (measureId) {
            parts.push(
                `[mid:: ${measureId}]`,
                `[measure:: ${cleanText(entry?.measureLabel)}]`,
            );
        }
    }

    return parts.join(' ');
}

/** 解析一整月的 BPM / 错误日志；只收带必要字段的机器行 */
export function parsePiano(text) {
    const parsed = parse(text);
    const entries = [];

    for (const e of parsed.entries) {
        const id = tokenValue(e, 'id');
        const bpmRaw = tokenValue(e, 'bpm');
        const errorRaw = tokenValue(e, 'err').toLowerCase();
        const bpm = Number(bpmRaw);
        const isBpm = bpmRaw !== '' && Number.isFinite(bpm) && bpm > 0;
        const isError = errorRaw === '1' || errorRaw === 'true';
        const kind = isBpm ? 'bpm' : isError ? 'error' : '';
        const pieceId = tokenValue(e, 'pid');
        const gapRaw = tokenValue(e, 'gap').toLowerCase();
        const gap =
            gapRaw === 'measure' || gapRaw === 'system' ? gapRaw : '';
        const systemId = tokenValue(e, 'sid');
        const afterId = gap ? tokenValue(e, 'after') : '';
        const beforeId = gap ? tokenValue(e, 'before') : '';

        if (!e.checked || !id || !e.date || !pieceId || !kind) continue;
        if (kind === 'bpm' && !systemId) continue;
        if (kind === 'error') {
            if (gap === 'measure') {
                if (!systemId || !afterId || !beforeId) continue;
            } else if (gap === 'system') {
                if (!afterId && !beforeId) continue;
            } else if (!systemId) {
                continue;
            }
        }

        entries.push({
            line: e.line,
            raw: e.raw,
            checked: e.checked,
            name: e.name,
            id,
            date: e.date,
            kind,
            error: kind === 'error',
            bpm: kind === 'bpm' ? bpm : null,
            pieceId,
            pieceName: tokenValue(e, 'piece'),
            systemId: systemId || '',
            systemName: tokenValue(e, 'system'),
            measureId: tokenValue(e, 'mid'),
            measureLabel: tokenValue(e, 'measure'),
            gap,
            afterId,
            afterName: gap ? tokenValue(e, 'aftername') : '',
            beforeId,
            beforeName: gap ? tokenValue(e, 'beforename') : '',
        });
    }

    return { ...parsed, entries };
}

/** 追加一行；不合法的 entry 原样返回 */
export function addPianoEntry(text, entry) {
    const line = lineFromPianoEntry(entry);
    const src = String(text ?? '');
    if (!line) return src;
    if (!src.trim()) return `${line}\n`;
    return src.endsWith('\n') ? `${src}${line}\n` : `${src}\n${line}\n`;
}

/** 按记录 id 删一行；找不到原样返回 */
export function removePianoEntry(text, id) {
    const src = String(text ?? '');
    const parsed = parsePiano(src);
    const hit = parsed.entries.find((e) => e.id === id);
    if (!hit) return src;
    const lines = parsed.lines.slice();
    lines.splice(hit.line, 1);
    return lines.join('\n');
}

/** 曲目 / 系统 / 小节 的唯一键；系统级记录的 measureId 为空 */
export function pianoItemKey(pieceId, systemId, measureId = '') {
    return `${pieceId ?? ''}\u0000${systemId ?? ''}\u0000${measureId ?? ''}`;
}

/** 过渡位置的唯一键：measure = 两个小节之间；system = 系统之间（含开头 / 结尾） */
export function pianoGapKey(gapType, pieceId, afterId = '', beforeId = '') {
    return `gap\u0000${gapType ?? ''}\u0000${pieceId ?? ''}\u0000${afterId ?? ''}\u0000${beforeId ?? ''}`;
}

/** 任意一条 BPM / 错误记录的统计键 */
export function pianoEntryKey(entry) {
    if (entry?.gap) {
        return pianoGapKey(
            entry.gap,
            entry.pieceId,
            entry.afterId,
            entry.beforeId,
        );
    }
    return pianoItemKey(entry?.pieceId, entry?.systemId, entry?.measureId);
}

/** 所有月份 → 按天 / 按 id / 按时间顺序的列表 */
export function indexPiano(months = {}) {
    const byDate = new Map();
    const byId = new Map();
    const all = [];

    for (const month of Object.keys(months ?? {}).sort()) {
        const text = months[month];
        if (typeof text !== 'string' || !text) continue;
        for (const e of parsePiano(text).entries) {
            byId.set(e.id, e);
            all.push(e);
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push(e);
        }
    }

    return { byDate, byId, all };
}

/** 某一天每个系统 / 小节 / 过渡位置的记录，保持录入顺序 */
export function pianoToday(entries = [], date) {
    const map = new Map();
    for (const e of Array.isArray(entries) ? entries : []) {
        if (!e || e.date !== date) continue;
        const key = pianoEntryKey(e);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(e);
    }
    return map;
}

/**
 * 所有预设项（系统 / 小节 / 过渡位置）的统计行。
 * 过渡位置按 开头 → 系统1 → 小节1 → [1→2] → 小节2 → 系统1→系统2 → 系统2 → 结尾 顺序排列。
 * 没记录过的项也会出现，值为 null / 0 / ''。
 */
export function pianoStats(cfg, entries = []) {
    const ordered = (Array.isArray(entries) ? entries : [])
        .slice()
        .sort((a, b) => String(a.date).localeCompare(String(b.date)));

    const acc = new Map();
    for (const e of ordered) {
        const key = pianoEntryKey(e);
        let stat = acc.get(key);
        if (!stat) {
            stat = {
                maxBpm: null,
                latestBpm: null,
                dates: new Set(),
                lastDate: '',
                errors: 0,
            };
            acc.set(key, stat);
        }
        if (e.kind === 'error' || e.error) {
            stat.errors += 1;
            continue;
        }
        const bpm = Number(e.bpm);
        if (!Number.isFinite(bpm) || bpm <= 0) continue;
        stat.maxBpm = stat.maxBpm === null ? bpm : Math.max(stat.maxBpm, bpm);
        stat.latestBpm = bpm;
        stat.lastDate = e.date;
        stat.dates.add(e.date);
    }

    const rows = [];
    const row = (piece, system, measure) => {
        const measureId = measure?.id ?? '';
        const stat = acc.get(pianoItemKey(piece.id, system.id, measureId));
        return {
            kind: measure ? 'measure' : 'system',
            pieceId: piece.id,
            pieceName: piece.name,
            systemId: system.id,
            systemName: system.name,
            measureId,
            measureLabel: measure?.label ?? '',
            maxBpm: stat?.maxBpm ?? null,
            latestBpm: stat?.latestBpm ?? null,
            days: stat?.dates.size ?? 0,
            lastDate: stat?.lastDate ?? '',
            errors: stat?.errors ?? 0,
        };
    };
    const gapRow = (piece, gapType, after, before, system = null) => {
        const afterId = after?.id ?? '';
        const beforeId = before?.id ?? '';
        const stat = acc.get(pianoGapKey(gapType, piece.id, afterId, beforeId));
        const nameOf = (item) =>
            !item ? '' : gapType === 'measure' ? item.label : item.name;
        return {
            kind: 'gap',
            gapType,
            pieceId: piece.id,
            pieceName: piece.name,
            systemId: system?.id ?? '',
            systemName: system?.name ?? '',
            measureId: '',
            measureLabel: '',
            afterId,
            afterName: nameOf(after),
            beforeId,
            beforeName: nameOf(before),
            maxBpm: null,
            latestBpm: null,
            days: 0,
            lastDate: '',
            errors: stat?.errors ?? 0,
        };
    };

    for (const piece of cfg?.pieces ?? []) {
        const systems = piece.systems ?? [];
        if (systems.length) {
            rows.push(gapRow(piece, 'system', null, systems[0]));
        }
        systems.forEach((system, systemIndex) => {
            rows.push(row(piece, system, null));
            const measures = system.measures ?? [];
            measures.forEach((measure, measureIndex) => {
                rows.push(row(piece, system, measure));
                if (measureIndex + 1 < measures.length) {
                    rows.push(
                        gapRow(
                            piece,
                            'measure',
                            measure,
                            measures[measureIndex + 1],
                            system,
                        ),
                    );
                }
            });
            if (systemIndex + 1 < systems.length) {
                rows.push(
                    gapRow(
                        piece,
                        'system',
                        system,
                        systems[systemIndex + 1],
                    ),
                );
            }
        });
        if (systems.length) {
            rows.push(
                gapRow(piece, 'system', systems[systems.length - 1], null),
            );
        }
    }

    return rows;
}
