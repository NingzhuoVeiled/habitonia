/**
 * 训练动作的定义：名字 + 类型（+ 改名前的老名字）。
 *
 * habits.json 里 `workout.exercises` 有两种写法：
 *   "Squat"                                    → 老写法，等于 weighted
 *   { "name": "Pull-up", "type": "simple" }    → 单字段
 *
 * - weighted：两个输入，重量（kg）+ 组数×次数
 * - simple：一个自由输入，单位自己写在值里（5km / 30min / 5×10）
 */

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

        out.push({
            name,
            type: item.type === 'simple' ? 'simple' : 'weighted',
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
 * 改一个动作：名字和类型。改名时旧名字自动进 aliases，历史记录继续算数。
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
        if (e.aliases.length > 0) out.aliases = e.aliases;
        return out;
    });
}
