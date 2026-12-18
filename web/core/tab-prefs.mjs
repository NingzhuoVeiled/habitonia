/**
 * tab-prefs.mjs — 底部 Tab 的顺序与显隐（纯函数）。
 *
 * 偏好里的形状是 [{ key, on }]，顺序就是底部从左到右的顺序。
 * 新版本新增的 Tab 会自动补在末尾并默认显示，旧数据不会丢。
 */

export const TAB_KEYS = [
    'habit',
    'workout',
    'practice',
    'level',
    'friends',
    'piano',
];

/** 英文原文；设置页和底部栏都用 tr() 取当前语言 */
export const TAB_LABELS = {
    habit: 'Habits',
    workout: 'Workout',
    practice: 'Practice',
    level: 'Profile',
    friends: 'Friends',
    piano: 'Piano',
};

export function defaultTabs() {
    return TAB_KEYS.map((key) => ({ key, on: true }));
}

/**
 * 把任意输入整理成完整、合法、至少有一个可见项的顺序表。
 * - 未知 key / 重复 key 丢掉
 * - 缺的 key 补在末尾（默认显示）
 * - 全部关闭时强制打开第一项
 */
export function normalizeTabs(raw) {
    const out = [];
    const seen = new Set();
    const list = Array.isArray(raw) ? raw : [];

    for (const item of list) {
        const key = typeof item === 'string' ? item : item?.key;
        if (!TAB_KEYS.includes(key) || seen.has(key)) continue;
        seen.add(key);
        const on = typeof item === 'string' ? true : item.on !== false;
        out.push({ key, on });
    }

    for (const key of TAB_KEYS) {
        if (!seen.has(key)) out.push({ key, on: true });
    }

    if (!out.some((t) => t.on)) out[0].on = true;
    return out;
}

export function visibleTabs(raw) {
    return normalizeTabs(raw).filter((t) => t.on);
}

export function isTabVisible(raw, key) {
    return normalizeTabs(raw).some((t) => t.key === key && t.on);
}

/**
 * 在完整顺序表里左右移动一项（隐藏的项也参与排序，
 * 这样重新打开时位置可预期）。越界或未知 key 原样返回。
 */
export function moveTab(raw, key, delta) {
    const list = normalizeTabs(raw);
    const from = list.findIndex((t) => t.key === key);
    const to = from + Number(delta);
    if (from < 0 || !Number.isFinite(to) || to < 0 || to >= list.length) {
        return list;
    }
    const [item] = list.splice(from, 1);
    list.splice(to, 0, item);
    return list;
}

/**
 * 打开 / 关闭一个 Tab。最后一个可见 Tab 不能关，
 * 返回的列表和原来等价，由调用方决定是否提示。
 */
export function setTabVisible(raw, key, on) {
    const list = normalizeTabs(raw);
    const item = list.find((t) => t.key === key);
    if (!item) return list;
    if (!on && item.on && list.filter((t) => t.on).length <= 1) {
        return list;
    }
    item.on = !!on;
    return list;
}
