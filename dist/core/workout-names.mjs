/**
 * workout-names.mjs — 旧表表头 → 英文动作名。
 *
 * 只在迁移阶段用（表头是中文，日志统一用英文名）。迁移完成后，
 * 新动作直接写英文，不再需要这张表。
 */

export const EXERCISE_RENAME = {
    深蹲: 'Squat',
    卧推: 'Bench Press',
    引体向上: 'Pull-up',
    高位下拉: 'Lat Pulldown',
    侧平举: 'Lateral Raise',
    悬垂举腿: 'Hanging Leg Raise',
    // 原表最后一列是打字遗漏，实际就是侧平举
    侧: 'Lateral Raise',
};

/** 自重动作：日志里不写 weight 字段 */
export const BODYWEIGHT = ['Pull-up', 'Hanging Leg Raise'];
