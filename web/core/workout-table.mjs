/**
 * workout-table.mjs — 一次性的迁移工具：把 workout.md 里的宽表转成行日志。
 *
 * 只在迁移时用；迁移完成后 app 只认行日志（core/habit-log.mjs）。
 *
 * 旧表一格的含义各不相同，所以这里显式声明"哪些动作是自重"：
 *   - 有重量：`36.25 5x5` / `25 2x10` / `25 10 7`
 *   - 自重：  `9 5 3`（逐组次数） / `5x10`（组×次）
 */

import { padDate } from './habit-log.mjs';

const ROW_RE = /^\s*\|/;

function splitRow(line) {
    if (!ROW_RE.test(line)) return null;
    return line
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
}

/** 找表头首格为「日期」的那张表，返回 { header, rows, headerLine, bodyEnd } */
export function parseWorkoutTable(text) {
    const lines = String(text ?? '').split('\n');
    let headerLine = -1;
    let header = null;

    for (let i = 0; i < lines.length; i++) {
        const cells = splitRow(lines[i]);
        if (cells && cells[0] === '日期') {
            headerLine = i;
            header = cells;
            break;
        }
    }
    if (headerLine < 0) throw new Error('找不到表头「日期」的训练表');

    const rows = [];
    for (let i = headerLine + 2; i < lines.length; i++) {
        const cells = splitRow(lines[i]);
        if (!cells) break;
        if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(cells[0])) break;
        rows.push({
            line: i,
            date: padDate(cells[0]),
            cells: cells.slice(1),
        });
    }

    return {
        header: header.slice(1),
        rows,
        headerLine,
        bodyEnd: rows.length ? rows[rows.length - 1].line : headerLine + 1,
    };
}

/**
 * 一格 → { weight?, reps? }
 * 规则：
 *   `5x10`        → { reps: '5x10' }           只有一个 token
 *   `36.25 5x5`   → { weight, reps }           第二个 token 含 x
 *   `9 5 3`       → { reps: '9,5,3' }          自重，逐组次数
 *   `25 10 7`     → { weight: 25, reps: '10,7' }
 */
export function cellToEntry(cell, { bodyweight = false } = {}) {
    const s = String(cell ?? '').trim();
    if (!s) return null;

    // 重量允许写成 `60` 或 `60kg`，统一去掉单位再交给上层格式化
    const parts = s.split(/\s+/).map((p) => p.replace(/kg$/i, ''));
    if (parts.length === 1) {
        if (/^\d+x\d+$/i.test(parts[0])) return { reps: parts[0].toLowerCase() };
        return { reps: parts[0] };
    }

    const [first, ...rest] = parts;
    if (/x/i.test(rest[0])) return { weight: first, reps: rest.join('') };
    if (bodyweight) return { reps: parts.join(',') };
    if (parts.length === 2) return { weight: first, reps: rest[0] };
    return { weight: first, reps: rest.join(',') };
}

/** 表 → 每天一组行。返回 [{ date, lines: [...] }] */
export function tableToDays(text, { bodyweight = [], rename = {}, unit = 'kg' } = {}) {
    const t = parseWorkoutTable(text);
    const days = [];

    for (const row of t.rows) {
        const lines = [];
        const used = new Set();

        row.cells.forEach((cell, i) => {
            const raw = t.header[i];
            if (!raw) return;
            const name = rename[raw] ?? raw;

            const e = cellToEntry(cell, { bodyweight: bodyweight.includes(name) });
            if (!e) return;

            // 两列映射到同一个动作时，同一天只能有一行，否则静默丢数据
            if (used.has(name)) {
                throw new Error(
                    `${row.date} 的「${name}」在表里出现了两次，请先在原表合并`,
                );
            }
            used.add(name);

            const fields = [];
            if (e.weight != null) fields.push(`[weight:: ${e.weight}${unit}]`);
            if (e.reps != null) fields.push(`[reps:: ${e.reps}]`);
            fields.push(`[date:: ${row.date}]`);

            lines.push(`- [x] ${name} ${fields.join(' ')}`);
        });
        if (lines.length) days.push({ date: row.date, lines });
    }

    return { header: t.header.map((h) => rename[h] ?? h), days };
}

/** 按月份分组，生成月文件的文本（天与天之间空一行）。 */
export function renderMonthFiles(days) {
    const byMonth = new Map();
    for (const d of days) {
        const month = d.date.slice(0, 7);
        if (!byMonth.has(month)) byMonth.set(month, []);
        byMonth.get(month).push(d);
    }

    const files = new Map();
    for (const [month, list] of [...byMonth.entries()].sort()) {
        const blocks = list.map((d) => d.lines.join('\n'));
        files.set(`${month}.md`, blocks.join('\n\n') + '\n');
    }
    return files;
}
