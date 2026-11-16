/**
 * habit-log.mjs — 纯函数核心：解析 / 补行 / 改行
 *
 * 设计约束（改代码前先读这段）：
 *  1. 不 import 任何东西。不依赖 Obsidian、不依赖网络、不读文件。
 *  2. 未触碰的行必须字节级不变。所有写入都是"定位一行 → 只改这一行"。
 *  3. 永远不删行、不排序、不规范化别的行。
 *  4. 写完立刻自检；自检不过就抛错，宁可不写也不能写坏。
 *  5. 日志里的 date 是"行的属性"，不是"块的属性"：真实数据有乱序块、
 *     块内混着别的日期，所以只能逐行看 `[date::]`，不能按天分组。
 */

const LINE_RE = /^- \[([ xX])\]\s+(.*)$/;
const TOKEN_RE = /\[([^\[\]:：]+)::\s*([^\]]*)\]/dg;
const DATE_CELL_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;

/** 把 `2026-1-1` 规范成 `2026-01-01`；不是日期返回 null。 */
export function padDate(s) {
    const m = String(s ?? '').trim().match(DATE_CELL_RE);
    if (!m) return null;
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
}

/**
 * 解析一行。不是 checklist 行则返回 null。
 * 返回的 name 已去掉所有 `[k:: v]` 字段（与 DataviewJS 里的 habitName 一致）。
 */
export function parseLine(raw) {
    const m = raw.match(LINE_RE);
    if (!m) return null;

    const checked = m[1].toLowerCase() === 'x';
    const body = m[2];
    const bodyStart = raw.length - body.length;

    TOKEN_RE.lastIndex = 0;
    const tokens = [];
    let t;
    while ((t = TOKEN_RE.exec(raw)) !== null) {
        tokens.push({
            key: t[1].trim(),
            value: t[2].trim(),
            start: t.index,
            end: t.index + t[0].length,
            valueStart: t.indices[2][0],
            valueEnd: t.indices[2][1],
        });
    }

    let name = body;
    for (let i = tokens.length - 1; i >= 0; i--) {
        const relStart = tokens[i].start - bodyStart;
        if (relStart < 0) continue;
        name = name.slice(0, relStart) + name.slice(tokens[i].end - bodyStart);
    }
    name = name.replace(/\s+/g, ' ').trim();

    const dateTok = tokens.find((x) => x.key === 'date');
    const doneTok = tokens.find((x) => x.key === 'done');

    return {
        raw,
        checked,
        name,
        date: dateTok ? padDate(dateTok.value) : null,
        skipped:
            !!doneTok && String(doneTok.value).toLowerCase() === 'no',
        tokens,
        bodyStart,
    };
}

/** 解析整份文件。lines 保留原始行，写入时按索引回填。 */
export function parse(text) {
    const src = String(text ?? '');
    const lines = src.split('\n');
    const entries = [];
    lines.forEach((raw, line) => {
        const e = parseLine(raw);
        if (e) entries.push({ ...e, line });
    });
    return { text: src, lines, entries };
}

/** 取某天某个习惯的那一行；没有返回 null。 */
export function findEntry(parsed, date, name) {
    const d = padDate(date) ?? date;
    return (
        parsed.entries.find((e) => e.date === d && e.name === name) ?? null
    );
}

/** 取某天全部条目。 */
export function entriesOf(parsed, date) {
    const d = padDate(date) ?? date;
    return parsed.entries.filter((e) => e.date === d);
}

/** 新行：`- [ ] name [date:: YYYY-MM-DD]`（数值习惯也先留空，完成时才填值）。 */
export function newLine(name, date) {
    return `- [ ] ${name} [date:: ${padDate(date) ?? date}]`;
}

/**
 * 补齐某天的空白行：缺哪个补哪个，已有的不动。
 *  - 该日期已有行 → 接在同日最后一行之后（保持同一天聚在一起）
 *  - 该日期完全没有 → 文件末尾空一行开新块
 */
export function ensureDay(text, { date, habits }) {
    const d = padDate(date) ?? date;
    const parsed = parse(text);
    const present = new Set(entriesOf(parsed, d).map((e) => e.name));

    // 改过名的习惯（aliases）算作"已有"，否则每次都会补一条新名字的重复行
    const missing = habits.filter(
        (h) => ![h.name, ...(h.aliases ?? [])].some((n) => present.has(n)),
    );
    if (missing.length === 0) return text;

    const added = missing.map((h) => newLine(h.name, d));
    const sameDay = entriesOf(parsed, d);

    if (sameDay.length > 0) {
        const at = Math.max(...sameDay.map((e) => e.line)) + 1;
        const lines = parsed.lines.slice();
        lines.splice(at, 0, ...added);
        return lines.join('\n');
    }

    const out = parsed.lines.slice();
    if (out.length > 0 && out[out.length - 1] === '') out.pop();
    if (out.length > 0) out.push('');
    out.push(...added);
    return out.join('\n') + '\n';
}

/**
 * 改某一行的状态。所有字段都是"绝对状态"，不是"翻转"，所以可以安全重放。
 *
 * @param {object} p
 * @param {string} p.date
 * @param {string} p.name
 * @param {boolean} p.checked  是否完成
 * @param {boolean} [p.skip]   是否 [done:: no]（确认没做到）
 * @param {string} [p.valueKey] 数值键，如 'weight'
 * @param {string|number|null} [p.value] 数值；null/'' 表示清除该字段
 */
export function setEntry(
    text,
    { date, name, checked, skip = false, valueKey, value },
) {
    const parsed = parse(text);
    const e = findEntry(parsed, date, name);
    if (!e) throw new Error(`找不到 ${date} 的「${name}」，请先 ensureDay`);

    let line = e.raw.replace(/^- \[[ xX]\]/, `- [${checked ? 'x' : ' '}]`);

    let p = parseLine(line);
    if (skip && !p.skipped) {
        line = insertToken(line, p, 'done', 'no', { afterName: true });
    } else if (!skip && p.skipped) {
        line = removeToken(line, p, 'done');
    }

    if (valueKey) {
        p = parseLine(line);
        const has = p.tokens.find((t) => t.key === valueKey);
        const clearing = value === null || value === undefined || value === '';
        if (clearing) {
            if (has) line = removeToken(line, p, valueKey);
        } else if (has) {
            line = replaceValue(line, has, String(value));
        } else {
            line = insertToken(line, p, valueKey, String(value), {
                beforeDate: true,
            });
        }
    }

    // 写完自检：语义必须与请求一致，否则拒绝写入
    const after = parseLine(line);
    if (!after) throw new Error('写入自检失败：行结构被破坏');
    if (after.checked !== !!checked) throw new Error('写入自检失败：勾选状态');
    if (after.skipped !== !!skip) throw new Error('写入自检失败：done 标记');
    if (valueKey) {
        const got = after.tokens.find((t) => t.key === valueKey)?.value ?? null;
        const want =
            value === null || value === undefined || value === ''
                ? null
                : String(value);
        if (got !== want) throw new Error(`写入自检失败：${valueKey}`);
    }

    if (line === e.raw) return text; // 无变化，一个字节都不动

    const lines = parsed.lines.slice();
    lines[e.line] = line;
    return lines.join('\n');
}

/* ── 行内手术：只动目标 token，保留你原有的空格与字段顺序 ── */

function insertToken(line, p, key, value, { afterName = false, beforeDate = false } = {}) {
    const token = `[${key}:: ${value}]`;

    if (beforeDate) {
        const d = p.tokens.find((t) => t.key === 'date');
        if (d) return `${line.slice(0, d.start)}${token} ${line.slice(d.start)}`;
    }
    if (afterName) {
        const first = p.tokens[0];
        if (first) {
            return `${line.slice(0, first.start)}${token} ${line.slice(first.start)}`;
        }
        return `${line} ${token}`;
    }
    return `${line} ${token}`;
}

function removeToken(line, p, key) {
    const t = p.tokens.find((x) => x.key === key);
    if (!t) return line;
    let start = t.start;
    while (start > 0 && line[start - 1] === ' ') start--;
    return line.slice(0, start) + line.slice(t.end);
}

function replaceValue(line, token, value) {
    return line.slice(0, token.valueStart) + value + line.slice(token.valueEnd);
}
