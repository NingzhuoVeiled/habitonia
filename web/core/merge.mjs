/**
 * merge.mjs — 三方合并。只在"远端 sha 变了"时触发，正常情况下永远不跑。
 *
 * 单写者模式下本地永远是主副本，所以这里的策略很保守：
 *  - 一行一个 key（date + name），取并集；
 *  - 只有一边改动过 → 用改动的那一边；
 *  - 两边都改过 → 本地优先（手机是"手"，桌面/别的设备是"备份"）。
 */

import { parse } from './habit-log.mjs';
import { parseDida } from './dida-log.mjs';
import { parseFocus } from './focus-log.mjs';
import { parseCave } from './cave.mjs';
import { parseRefine } from './stone.mjs';
import { parsePiano } from './piano-log.mjs';

const K = (date, name) => `${date}\u0000${name}`;
const DK = (e) => (e.id ? `id\u0000${e.id}` : K(e.date, e.name));
const FK = (e) =>
    e.id && e.type
        ? `focus\u0000${e.type}\u0000${e.id}`
        : K(e.date, e.name);
const RK = (e) => (e.id ? `refine\u0000${e.id}` : K(e.date, e.name));
const CK = (e) => (e.id ? `cave\u0000${e.id}` : K(e.date, e.name));
const PK = (e) => (e.id ? `piano\u0000${e.id}` : K(e.date, e.name));

function index(text) {
    const parsed = parse(text);
    const map = new Map();
    for (const e of parsed.entries) {
        if (e.date) map.set(K(e.date, e.name), e.raw);
    }
    return { lines: parsed.lines, entries: parsed.entries, map };
}

/** 结构化日志（habit / workout）：按行合并 */
export function mergeLogs(base, remote, local) {
    if (remote === base) return local;
    if (local === base) return remote;

    const B = index(base);
    const R = index(remote);
    const L = index(local);

    const pick = (k) => {
        const l = L.map.get(k);
        const r = R.map.get(k);
        const b = B.map.get(k);
        if (l === r) return l;
        if (l === b) return r;
        if (r === b) return l;
        return l;
    };

    const lines = L.lines.slice();
    for (const e of L.entries) {
        const v = pick(K(e.date, e.name));
        if (v === undefined) lines[e.line] = null;
        else lines[e.line] = v;
    }

    const out = lines.filter((l) => l !== null);
    const extra = [];
    for (const [k, raw] of R.map) {
        if (!L.map.has(k) && B.map.get(k) !== raw) extra.push(raw);
    }

    if (extra.length === 0) return out.join('\n');

    let text = out.join('\n');
    if (!text.endsWith('\n')) text += '\n';
    if (!text.endsWith('\n\n')) text += '\n';
    return `${text}${extra.join('\n')}\n`;
}

/** 自由文本（笔记）：无法自动合并，以本地为准 */
export function mergePlain(base, remote, local) {
    if (remote === base) return local;
    if (local === base) return remote;
    return local;
}

/* ── 按 id 合并的日志：滴答任务 / 专注 ── */

function keyedIndex(text, parseFn, keyFn) {
    const parsed = parseFn(text);
    const map = new Map();
    for (const e of parsed.entries) {
        if (e.date) map.set(keyFn(e), e.raw);
    }
    return { lines: parsed.lines, entries: parsed.entries, map };
}

function mergeKeyed(base, remote, local, parseFn, keyFn) {
    if (remote === base) return local;
    if (local === base) return remote;

    const B = keyedIndex(base, parseFn, keyFn);
    const R = keyedIndex(remote, parseFn, keyFn);
    const L = keyedIndex(local, parseFn, keyFn);

    const pick = (k) => {
        const l = L.map.get(k);
        const r = R.map.get(k);
        const b = B.map.get(k);
        if (l === r) return l;
        if (l === b) return r;
        if (r === b) return l;
        return l;
    };

    const lines = L.lines.slice();
    for (const e of L.entries) {
        const v = pick(keyFn(e));
        if (v === undefined) lines[e.line] = null;
        else lines[e.line] = v;
    }

    const out = lines.filter((l) => l !== null);
    const extra = [];
    for (const [k, raw] of R.map) {
        if (!L.map.has(k) && B.map.get(k) !== raw) extra.push(raw);
    }

    if (extra.length === 0) return out.join('\n');

    let text = out.join('\n');
    if (!text.endsWith('\n')) text += '\n';
    if (!text.endsWith('\n\n')) text += '\n';
    return `${text}${extra.join('\n')}\n`;
}

export function mergeDida(base, remote, local) {
    return mergeKeyed(base, remote, local, parseDida, DK);
}

export function mergeFocus(base, remote, local) {
    return mergeKeyed(base, remote, local, parseFocus, FK);
}

export function mergeRefine(base, remote, local) {
    return mergeKeyed(base, remote, local, parseRefine, RK);
}

export function mergeCave(base, remote, local) {
    return mergeKeyed(base, remote, local, parseCave, CK);
}

export function mergePiano(base, remote, local) {
    return mergeKeyed(base, remote, local, parsePiano, PK);
}
