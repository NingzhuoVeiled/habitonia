/**
 * piano-config.mjs — piano.json 里的曲目结构（纯函数）。
 *
 * 层级：曲目 → 系统（乐谱的一行）→ 小节。
 * 记录用 ID 关联结构，所以改名不影响历史；ID 全局唯一。
 */

export const PIANO_FILE = 'piano.json';
export const PIANO_VERSION = 1;

const text = (value) => String(value ?? '').trim();

/** 生成带前缀的 ID；调用方负责检查碰撞 */
export function newId(prefix = 'p') {
    const uuid = globalThis.crypto?.randomUUID?.();
    const rand = uuid
        ? uuid.replace(/-/g, '').slice(0, 12)
        : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    return `${prefix}_${rand}`;
}

export function emptyPianoConfig() {
    return { version: PIANO_VERSION, pieces: [] };
}

function normalizeMeasure(raw, used) {
    if (!raw || typeof raw !== 'object') return null;
    const label = text(raw.label ?? raw.name);
    if (!label) return null;
    const id = uniqueId(raw.id, 'm', used);
    return { id, label };
}

function normalizeSystem(raw, used) {
    if (!raw || typeof raw !== 'object') return null;
    const name = text(raw.name);
    if (!name) return null;
    const id = uniqueId(raw.id, 's', used);
    const measures = (Array.isArray(raw.measures) ? raw.measures : [])
        .map((m) => normalizeMeasure(m, used))
        .filter(Boolean);
    return { id, name, measures };
}

function normalizePiece(raw, used) {
    if (!raw || typeof raw !== 'object') return null;
    const name = text(raw.name);
    if (!name) return null;
    const id = uniqueId(raw.id, 'p', used);
    const systems = (Array.isArray(raw.systems) ? raw.systems : [])
        .map((s) => normalizeSystem(s, used))
        .filter(Boolean);
    return { id, name, systems };
}

function uniqueId(value, prefix, used) {
    let id = text(value);
    if (!id || used.has(id)) id = newId(prefix);
    while (used.has(id)) id = newId(prefix);
    used.add(id);
    return id;
}

/** 任意输入 → 合法结构；坏条目丢掉，缺的 ID 补上 */
export function normalizePianoConfig(raw) {
    const used = new Set();
    const pieces = (Array.isArray(raw?.pieces) ? raw.pieces : [])
        .map((p) => normalizePiece(p, used))
        .filter(Boolean);
    return { version: PIANO_VERSION, pieces };
}

/** 文件文本 → 结构；空 / 坏 JSON 按空配置处理 */
export function parsePianoConfig(source) {
    const str = String(source ?? '');
    if (!str.trim()) return emptyPianoConfig();
    let raw;
    try {
        raw = JSON.parse(str);
    } catch {
        return emptyPianoConfig();
    }
    return normalizePianoConfig(raw);
}

/** 结构 → 写入 piano.json 的文本 */
export function pianoConfigText(cfg) {
    return `${JSON.stringify(normalizePianoConfig(cfg), null, 2)}\n`;
}

export function findPiece(cfg, pieceId) {
    return (cfg?.pieces ?? []).find((p) => p.id === pieceId) ?? null;
}

export function findSystem(cfg, systemId) {
    for (const piece of cfg?.pieces ?? []) {
        const system = (piece.systems ?? []).find((s) => s.id === systemId);
        if (system) return { piece, system };
    }
    return null;
}

export function findMeasure(cfg, measureId) {
    for (const piece of cfg?.pieces ?? []) {
        for (const system of piece.systems ?? []) {
            const measure = (system.measures ?? []).find(
                (m) => m.id === measureId,
            );
            if (measure) return { piece, system, measure };
        }
    }
    return null;
}

function cloneConfig(cfg) {
    return normalizePianoConfig(cfg);
}

export function addPiece(cfg, name, { id } = {}) {
    const label = text(name);
    if (!label) return null;
    const base = cloneConfig(cfg);
    const used = new Set();
    for (const piece of base.pieces) {
        used.add(piece.id);
        for (const system of piece.systems) {
            used.add(system.id);
            for (const measure of system.measures) used.add(measure.id);
        }
    }
    const pieceId = id && !used.has(id) ? id : newId('p');
    base.pieces.push({ id: pieceId, name: label, systems: [] });
    return base;
}

export function renamePiece(cfg, pieceId, name) {
    const label = text(name);
    if (!label) return null;
    const base = cloneConfig(cfg);
    const piece = base.pieces.find((p) => p.id === pieceId);
    if (!piece) return null;
    piece.name = label;
    return base;
}

export function deletePiece(cfg, pieceId) {
    const base = cloneConfig(cfg);
    if (!base.pieces.some((p) => p.id === pieceId)) return null;
    base.pieces = base.pieces.filter((p) => p.id !== pieceId);
    return base;
}

export function addSystem(cfg, pieceId, name, { id } = {}) {
    const label = text(name);
    if (!label) return null;
    const base = cloneConfig(cfg);
    const piece = base.pieces.find((p) => p.id === pieceId);
    if (!piece) return null;
    const used = new Set();
    for (const p of base.pieces) {
        for (const system of p.systems) {
            used.add(system.id);
            for (const measure of system.measures) used.add(measure.id);
        }
    }
    const systemId = id && !used.has(id) ? id : newId('s');
    piece.systems.push({ id: systemId, name: label, measures: [] });
    return base;
}

export function duplicateSystem(cfg, systemId, { id, name } = {}) {
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        const index = piece.systems.findIndex((s) => s.id === systemId);
        if (index < 0) continue;
        const source = piece.systems[index];
        const used = new Set();
        for (const p of base.pieces) {
            for (const s of p.systems) {
                used.add(s.id);
                for (const m of s.measures) used.add(m.id);
            }
        }
        let copyId = id && !used.has(id) ? id : newId('s');
        while (used.has(copyId)) copyId = newId('s');
        used.add(copyId);
        const measures = source.measures.map((measure) => {
            let copyMeasureId = newId('m');
            while (used.has(copyMeasureId)) copyMeasureId = newId('m');
            used.add(copyMeasureId);
            return { id: copyMeasureId, label: measure.label };
        });
        piece.systems.splice(index + 1, 0, {
            id: copyId,
            name: text(name) || source.name,
            measures,
        });
        return base;
    }
    return null;
}

export function renameSystem(cfg, systemId, name) {
    const label = text(name);
    if (!label) return null;
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        const system = piece.systems.find((s) => s.id === systemId);
        if (system) {
            system.name = label;
            return base;
        }
    }
    return null;
}

export function deleteSystem(cfg, systemId) {
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        const before = piece.systems.length;
        piece.systems = piece.systems.filter((s) => s.id !== systemId);
        if (piece.systems.length !== before) return base;
    }
    return null;
}

export function addMeasure(cfg, systemId, label, { id } = {}) {
    const textLabel = text(label);
    if (!textLabel) return null;
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        const system = piece.systems.find((s) => s.id === systemId);
        if (!system) continue;
        const used = new Set();
        for (const p of base.pieces) {
            for (const s of p.systems) {
                for (const measure of s.measures) used.add(measure.id);
            }
        }
        const measureId = id && !used.has(id) ? id : newId('m');
        system.measures.push({ id: measureId, label: textLabel });
        return base;
    }
    return null;
}

export function renameMeasure(cfg, measureId, label) {
    const textLabel = text(label);
    if (!textLabel) return null;
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        for (const system of piece.systems) {
            const measure = system.measures.find((m) => m.id === measureId);
            if (measure) {
                measure.label = textLabel;
                return base;
            }
        }
    }
    return null;
}

export function deleteMeasure(cfg, measureId) {
    const base = cloneConfig(cfg);
    for (const piece of base.pieces) {
        for (const system of piece.systems) {
            const before = system.measures.length;
            system.measures = system.measures.filter((m) => m.id !== measureId);
            if (system.measures.length !== before) return base;
        }
    }
    return null;
}

/** 新增小节时给一个顺手的默认编号：已有纯数字最大值 + 1，没有就从 1 开始 */
export function nextMeasureLabel(system) {
    let max = 0;
    for (const measure of system?.measures ?? []) {
        const label = text(measure?.label);
        if (/^\d+$/.test(label)) max = Math.max(max, Number(label));
    }
    return String(max + 1);
}
