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

const K = (date, name) => `${date}\u0000${name}`;
const DK = (e) => (e.id ? `id\u0000${e.id}` : K(e.date, e.name));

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

/* ── 滴答任务日志：按 task id 合并，同名任务不会互相覆盖 ── */

function didaIndex(text) {
    const parsed = parseDida(text);
    const map = new Map();
    for (const e of parsed.entries) {
        if (e.date) map.set(DK(e), e.raw);
    }
    return { lines: parsed.lines, entries: parsed.entries, map };
}

export function mergeDida(base, remote, local) {
    if (remote === base) return local;
    if (local === base) return remote;

    const B = didaIndex(base);
    const R = didaIndex(remote);
    const L = didaIndex(local);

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
        const v = pick(DK(e));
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
