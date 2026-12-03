/**
 * history-cell.mjs — 历史表单元格的纯格式化。
 *
 * 一格 = 某天某个动作的全部组，按训练时添加的顺序压缩：
 *   - 连续几组重量相同 → 累成一行：`60kg 5/5/5`
 *   - 重量一变 → 换行另起一组：`62.5kg 5`
 *
 * 所以 60 → 62.5 → 60 这种「变了一次又变回来」的记录也按原顺序
 * 排成三行，不合并、不按重量排序。
 */

import { esc } from './markdown.mjs';

/** 次数写法：`5,5,5` / `5/5/5` → `5/5/5`；`5x5` → `5×5` */
export function repsDisplay(reps) {
    if (!reps) return '';
    return String(reps).replace(/,/g, '/').replace(/x/gi, '×');
}

/**
 * 把一天的组压成「重量组」：相邻同重量合并，顺序不变。
 * 比较时忽略单位（60 和 60kg 算同一个重量），显示保留记录里的写法。
 * 返回 [{ key, weight, reps: ['5', '5', ...] }]
 */
export function historyGroups(items) {
    const groups = [];
    for (const it of items ?? []) {
        const weight = String(it?.weight ?? '').trim();
        const key = weight.replace(/\s*kg$/i, '');
        const reps = repsDisplay(it?.reps ?? '');
        if (!key && !reps) continue;

        const last = groups.at(-1);
        if (last && last.key === key) last.reps.push(reps);
        else groups.push({ key, weight, reps: [reps] });
    }
    return groups;
}

/** 一格 → HTML。不同重量的组之间用 <br> 换行，顺序即训练顺序。 */
export function historyCellHtml(items) {
    if (!items || items.length === 0) return '<td class="miss">–</td>';

    const lines = historyGroups(items)
        .map((g) => [g.weight, g.reps.filter(Boolean).join('/')].filter(Boolean).join(' '))
        .filter(Boolean);

    if (lines.length === 0) return '<td class="miss">–</td>';
    return `<td>${lines.map(esc).join('<br>')}</td>`;
}

/** 一格 → 纯文本（图表 tooltip 用）：不同重量用 · 分隔。 */
export function historyCellText(items) {
    return historyGroups(items)
        .map((g) => [g.weight, g.reps.filter(Boolean).join('/')].filter(Boolean).join(' '))
        .filter(Boolean)
        .join(' · ');
}