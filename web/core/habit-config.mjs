/**
 * habit-config.mjs — habits.json 里「习惯定义」的纯函数。
 *
 * 这里只处理定义（名字、最小要求、启动步骤、批注、顺序），
 * 不碰每天的日志行，也不依赖 DOM / 网络 / Obsidian。
 */

/** 移动数组元素；index 或目标越界时返回 null */
export function moveItem(list, index, delta) {
    const next = Array.isArray(list) ? list.slice() : [];
    const to = index + delta;
    if (index < 0 || index >= next.length || to < 0 || to >= next.length) {
        return null;
    }
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    return next;
}

/** Launcher textarea → 步骤数组：一行一步，去掉空行 */
export function parseLauncher(text) {
    return String(text ?? '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
}

/** 去掉 markdown 记号，取第一段有内容的文字；给习惯行当副标题 */
function firstPlainLine(text) {
    for (const raw of String(text ?? '').split(/\r?\n/)) {
        const line = raw
            .replace(/^\s{0,3}#{1,6}\s+/, '')
            .replace(/^\s{0,3}>\s?/, '')
            .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/, '')
            .replace(/^\s*[-*+]\s+/, '')
            .replace(/^\s*\d+[.)]\s+/, '')
            .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
            .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
            .replace(/`([^`]*)`/g, '$1')
            .replace(/[*_~]/g, '')
            .replace(/==/g, '')
            .trim();
        if (line) return line;
    }
    return '';
}

/** 习惯行要显示的所有定义行：minimum → launcher 每一步 → annotation 第一行 */
export function habitMetaLines(habit) {
    const lines = [];
    const minimum = String(habit?.minimum ?? '').trim();
    if (minimum) lines.push(minimum);

    lines.push(...normalizeLauncher(habit?.launcher));

    const annotation = firstPlainLine(habit?.annotation);
    if (annotation) lines.push(annotation);
    return lines;
}

function normalizeLauncher(value) {
    if (Array.isArray(value)) {
        return value.map((s) => String(s).trim()).filter(Boolean);
    }
    return parseLauncher(value);
}

/** 按名字（含别名）找习惯定义；配置里写的是老名字也能命中 */
export function findHabitByName(habits, name) {
    const wanted = String(name ?? '').trim();
    if (!wanted) return null;
    const list = Array.isArray(habits) ? habits : [];
    return (
        list.find((h) => [h?.name, ...(h?.aliases ?? [])].includes(wanted)) ??
        null
    );
}

/**
 * 更新一个习惯的定义字段。改名时把旧名字补进 aliases，
 * 空字段直接删掉，habit 本身不被修改。
 * 找不到 oldName 返回 null。
 */
export function updateHabit(habits, oldName, fields = {}) {
    const list = Array.isArray(habits) ? habits : [];
    const index = list.findIndex((h) => h.name === oldName);
    if (index < 0) return null;

    const old = list[index];
    const name = String(fields.name ?? old.name).trim() || old.name;
    const next = { ...old, name };

    if (fields.minimum !== undefined) {
        const minimum = String(fields.minimum).trim();
        if (minimum) next.minimum = minimum;
        else delete next.minimum;
    }
    if (fields.annotation !== undefined) {
        const annotation = String(fields.annotation).trim();
        if (annotation) next.annotation = annotation;
        else delete next.annotation;
    }
    if (fields.launcher !== undefined) {
        const launcher = normalizeLauncher(fields.launcher);
        if (launcher.length) next.launcher = launcher;
        else delete next.launcher;
    }

    if (name !== oldName) {
        next.aliases = [...(old.aliases ?? []), oldName].filter(
            (alias, i, arr) => alias !== name && arr.indexOf(alias) === i,
        );
    }

    const out = list.slice();
    out[index] = next;
    return out;
}
