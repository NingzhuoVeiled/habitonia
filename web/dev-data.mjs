/**
 * dev-data.mjs — 预览模式的数据源：读本地 fixture，走真实的解析路径。
 *
 * 训练数据这里仍在内存里做一次"宽表 → 行日志"的转换，所以预览里的
 * 训练页和仓库里已经迁移好的 workout/*.md 结构一致。
 */

import { tableToDays, renderMonthFiles } from './core/workout-table.mjs';
import { EXERCISE_RENAME, BODYWEIGHT } from './core/workout-names.mjs';

const FIX = new URL('../../test/fixtures/', import.meta.url);

const MONTHS = ['2026-09', '2026-10', '2026-11'];

async function grab(path) {
    const res = await fetch(new URL(path, FIX));
    if (!res.ok) throw new Error(`${path} → ${res.status}`);
    return res;
}

/** 滴答日志可能只有部分月份，缺的月份不算错 */
async function grabOptional(path) {
    const res = await fetch(new URL(path, FIX));
    if (!res.ok) return null;
    return res.text();
}

export async function loadDev() {
    const habits = await (await grab('habits.json')).json();

    const months = {};
    for (const m of MONTHS) {
        months[m] = await (await grab(`${m}.md`)).text();
    }

    const workoutMd = await (await grab('workout.md')).text();
    const { days } = tableToDays(workoutMd, {
        bodyweight: BODYWEIGHT,
        rename: EXERCISE_RENAME,
    });

    const workouts = {};
    for (const [name, text] of renderMonthFiles(days)) {
        workouts[name.replace(/\.md$/, '')] = text;
    }

    const note = await (await grab('notes.md')).text();

    const dida = {};
    for (const m of MONTHS) {
        const text = await grabOptional(`dida/${m}.md`);
        if (text) dida[m] = text;
    }

    const focus = {};
    for (const m of [...MONTHS, '2026-12']) {
        const text = await grabOptional(`focus/${m}.md`);
        if (text) focus[m] = text;
    }

    const refine = {};
    for (const m of [...MONTHS, '2026-12']) {
        const text = await grabOptional(`refine/${m}.md`);
        if (text) refine[m] = text;
    }

    const cave = {};
    for (const m of [...MONTHS, '2026-12']) {
        const text = await grabOptional(`cave/${m}.md`);
        if (text) cave[m] = text;
    }

    return { habits, months, workouts, note, dida, focus, refine, cave };
}
