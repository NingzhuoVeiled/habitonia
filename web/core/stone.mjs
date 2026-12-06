/**
 * stone.mjs — 灵石：从专注日志推导的货币。
 *
 * 规则（2026-12 洞府改版）：
 *  - 只有番茄钟（type:: pomodoro）算；正计时不算。
 *  - 每个 ≥25 分钟的番茄钟算 1 个灵石（30 / 33 分钟也算）。
 *
 * 灵石不是存出来的计数器：每次渲染都从 focus 日志现算，所以删掉专注行
 * 会自动撤销对应灵石。炼化记录是另一份 refine/*.md 日志，XP 从那里现算。
 */

import { parse } from './habit-log.mjs';

export const STONE_MIN = 25;
export const SPIRIT_XP = 5;

/** 一次专注 → 是否赚到 1 灵石 */
export function focusStone(entry) {
    if (!entry || entry.type !== 'pomodoro') return 0;
    return Number(entry.min) >= STONE_MIN ? 1 : 0;
}

/** 全部专注日志 → 累计灵石、深度专注次数、按天的明细 */
export function stoneTotals(byDate = new Map()) {
    const outByDate = new Map();
    let stone = 0;
    let sessions = 0;

    for (const [date, entries] of byDate ?? []) {
        let dStone = 0;
        let dSessions = 0;
        for (const entry of Array.isArray(entries) ? entries : []) {
            if (!focusStone(entry)) continue;
            dStone += 1;
            dSessions += 1;
        }
        if (dSessions > 0) {
            outByDate.set(date, { stone: dStone, sessions: dSessions });
            stone += dStone;
            sessions += dSessions;
        }
    }

    return { stone, sessions, byDate: outByDate };
}

/** 某一天赚到的灵石；没有就是 0 */
export function dayStones(totals, date) {
    return totals?.byDate?.get(date) ?? { stone: 0, sessions: 0 };
}

/** 炼化比例：1 灵石 = 5 XP */
export function refineRate() {
    return SPIRIT_XP;
}

export function refineXp(amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    return n * SPIRIT_XP;
}

/** 余额 = 累计获得 − 已炼化；允许负数（删除专注记录后会出现） */
export function stoneBalance(totals, refined) {
    return (totals?.stone ?? 0) - (refined?.stone ?? 0);
}

function tokenValue(entry, key) {
    return entry.tokens.find((t) => t.key === key)?.value ?? '';
}

function cleanId(value) {
    return String(value ?? '')
        .replace(/\s+/g, '')
        .replace(/\]/g, '');
}

/** 炼化记录 → 一行 markdown */
export function refineLine({ id, amount, xp, date }) {
    const clean = cleanId(id);
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    const gain = Math.max(0, Math.round(Number(xp) || 0));
    const day = String(date ?? '').trim();
    if (!clean || n <= 0 || !day) return '';
    return `- [x] Refine [id:: ${clean}] [amount:: ${n}] [xp:: ${gain}] [date:: ${day}]`;
}

/** 追加一行；没有结尾换行就补，块之间留一个空行 */
export function appendRefineLine(text, line) {
    const src = String(text ?? '');
    if (!line) return src;
    if (!src) return `${line}\n`;
    const sep = src.endsWith('\n\n') ? '' : src.endsWith('\n') ? '\n' : '\n\n';
    return `${src}${sep}${line}\n`;
}

/** 解析一整月的炼化记录；只收带 id / amount / date 的行 */
export function parseRefine(text) {
    const parsed = parse(text);
    const entries = [];

    for (const e of parsed.entries) {
        if (!e.checked) continue;
        const id = tokenValue(e, 'id');
        const amount = Number(tokenValue(e, 'amount'));
        const xp = Number(tokenValue(e, 'xp'));
        if (!id || !(amount > 0) || !e.date) continue;
        entries.push({
            line: e.line,
            raw: e.raw,
            name: e.name || 'Refine',
            id,
            amount: Math.floor(amount),
            xp: Number.isFinite(xp) && xp > 0 ? xp : refineXp(amount),
            date: e.date,
        });
    }

    return { ...parsed, entries };
}

/** 所有月份 → 按天 / 按 id 的索引，以及已炼化总数 */
export function indexRefine(months = {}) {
    const byDate = new Map();
    const byId = new Map();
    let stone = 0;
    let xp = 0;

    for (const [month, text] of Object.entries(months ?? {})) {
        for (const e of parseRefine(text).entries) {
            const item = { ...e, month };
            byId.set(e.id, item);
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push(item);
            stone += e.amount;
            xp += e.xp;
        }
    }

    for (const list of byDate.values()) {
        list.sort((a, b) => a.id.localeCompare(b.id));
    }

    return { byDate, byId, stone, xp };
}

/** 按 id 删一行（撤销炼化）；找不到原样返回 */
export function removeRefineById(text, id) {
    const parsed = parseRefine(text);
    const hit = parsed.entries.find((e) => e.id === id);
    if (!hit) return text;
    const lines = parsed.lines.slice();
    lines.splice(hit.line, 1);
    return lines.join('\n');
}