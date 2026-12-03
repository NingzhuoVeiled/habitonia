/**
 * 训练动作的定义：名字 + 类型 + 单位（+ 改名前的老名字）。
 *
 * habits.json 里 `workout.exercises` 有两种写法：
 *   "Squat"                                              → 老写法，等于 weighted
 *   { "name": "Running", "type": "simple", "unit": "km" }
 *
 * - weighted：每行一组，两个输入：重量（kg）+ 次数。单位固定是 kg，不写进配置
 * - simple：一个输入 + 一个自己设的单位，值写成 `5km` 这种，输入框里只显示数字
 */

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 把值末尾的单位去掉，放进输入框："5km" + "km" → "5" */
export function stripUnitSuffix(value, unit) {
    const v = String(value ?? '').trim();
    const u = String(unit ?? '').trim();
    if (!v || !u) return v;
    return v.replace(new RegExp(`\\s*${escapeRe(u)}$`, 'i'), '').trim();
}

/** 写回 md 时补上单位："5" + "km" → "5km"；已经带了就不重复 */
export function withUnitSuffix(value, unit) {
    const v = String(value ?? '').trim();
    const u = String(unit ?? '').trim();
    if (!v || !u) return v;
    return v.toLowerCase().endsWith(u.toLowerCase()) ? v : `${v}${u}`;
}

/** 单字段动作的值 → 折线图用的数字。"5km" / "30 min" → 5 / 30；认不出来返回 null。 */
export function parseExerciseNumber(text) {
    const m = String(text ?? '').trim().match(/^(-?\d+(?:\.\d+)?)/);
    if (!m) return null;
    const v = Number(m[1]);
    return Number.isFinite(v) ? v : null;
}

/**
 * 旧的 reps 写法 → 逐组数组，每组一条 { weight, reps }。
 *   '5x5'   → 5 组 × 5 次（组数最多按 20 组算）
 *   '7,5,5' → 7 / 5 / 5 三组
 *   '8'     → 一组 8 次
 *   ''      → 一组空记录（weight 原样带出）
 */
export function splitReps(reps, weight = '') {
    const raw = String(reps ?? '').trim();
    if (!raw) return [{ weight, reps: '' }];

    const times = raw.match(/^(\d+)\s*[x×*]\s*(\d+)$/i);
    if (times) {
        const count = Math.min(20, Number(times[1]));
        const each = Number(times[2]);
        if (Number.isFinite(count) && count > 0 && Number.isFinite(each)) {
            return Array.from({ length: count }, () => ({
                weight,
                reps: String(each),
            }));
        }
    }

    if (/[,\/]/.test(raw)) {
        const parts = raw.split(/[,\/]/).map((s) => s.trim()).filter(Boolean);
        if (parts.length > 1 && parts.every((s) => /^\d+$/.test(s))) {
            return parts.map((repsEach) => ({
                weight,
                reps: String(Number(repsEach)),
            }));
        }
    }

    return [{ weight, reps: raw }];
}

export function normalizeExercises(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    const seen = new Set();
    for (const raw of list) {
        const item =
            typeof raw === 'string' ? { name: raw } : raw && typeof raw === 'object' ? raw : null;
        if (!item) continue;

        const name = String(item.name ?? '').trim();
        if (!name) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);

        const aliases = Array.isArray(item.aliases)
            ? [...new Set(item.aliases.map((a) => String(a ?? '').trim()).filter(Boolean))]
            : [];

        const type = item.type === 'simple' ? 'simple' : 'weighted';
        out.push({
            name,
            type,
            // 抗阻动作的单位固定是 kg，不存进配置
            unit: type === 'simple' ? String(item.unit ?? '').trim() : '',
            aliases: aliases.filter((a) => a.toLowerCase() !== key),
        });
    }
    return out;
}

/** 按名字（含别名，忽略大小写）找一个动作。 */
export function exerciseByName(exercises, name) {
    const key = String(name ?? '').trim().toLowerCase();
    if (!key) return null;
    return (
        normalizeExercises(exercises).find(
            (e) =>
                e.name.toLowerCase() === key ||
                e.aliases.some((a) => a.toLowerCase() === key),
        ) ?? null
    );
}

/** 记录里出现的老名字 → 配置里的现名。认不出来就原样返回。 */
export function canonicalName(exercises, name) {
    return exerciseByName(exercises, name)?.name ?? name;
}

/**
 * 改一个动作：名字、类型、单位。改名时旧名字自动进 aliases，历史记录继续算数。
 * 找不到返回 null；不修改输入。
 */
export function updateExercise(list, oldName, fields) {
    const exercises = normalizeExercises(list);
    const i = exercises.findIndex((e) => e.name === oldName);
    if (i < 0) return null;

    const target = exercises[i];
    const name = String(fields.name ?? target.name).trim();
    if (!name) return null;

    const next = { ...target, name };
    if (fields.type === 'simple' || fields.type === 'weighted') next.type = fields.type;
    if (fields.unit !== undefined) next.unit = String(fields.unit ?? '').trim();
    if (next.type === 'weighted') next.unit = '';
    if (name !== target.name) {
        next.aliases = [...new Set([...target.aliases, target.name])].filter(
            (a) => a.toLowerCase() !== name.toLowerCase(),
        );
    }
    exercises[i] = next;
    return exercises;
}

/** 写回 habits.json：weighted 且没有别名时压回普通字符串，别把配置写胖。 */
export function serializeExercises(list) {
    return normalizeExercises(list).map((e) => {
        if (e.type === 'weighted' && e.aliases.length === 0) return e.name;
        const out = { name: e.name };
        if (e.type === 'simple') out.type = 'simple';
        if (e.type === 'simple' && e.unit) out.unit = e.unit;
        if (e.aliases.length > 0) out.aliases = e.aliases;
        return out;
    });
}

/**
 * 按保存的列顺序排列：`saved` 里有的按它的顺序，没出现的保持原顺序追加。
 * 名字比较忽略大小写；空名字和重复项跳过。
 */
export function orderColumns(columns, saved) {
    const list = Array.isArray(columns) ? columns : [];
    const order = Array.isArray(saved) ? saved : [];
    if (order.length === 0) return [...list];

    const rank = new Map();
    for (const name of order) {
        const key = String(name ?? '').trim().toLowerCase();
        if (key && !rank.has(key)) rank.set(key, rank.size);
    }

    return [...list].sort((a, b) => {
        const ra = rank.get(String(a).toLowerCase()) ?? Infinity;
        const rb = rank.get(String(b).toLowerCase()) ?? Infinity;
        return ra === rb ? list.indexOf(a) - list.indexOf(b) : ra - rb;
    });
}
