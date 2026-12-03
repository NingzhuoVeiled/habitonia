import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    normalizeExercises,
    exerciseByName,
    canonicalName,
    updateExercise,
    serializeExercises,
    stripUnitSuffix,
    withUnitSuffix,
    parseExerciseNumber,
    orderColumns,
    splitReps,
} from '../web/core/workout-config.mjs';

/* ───────────── 读配置 ───────────── */

test('normalizeExercises：字符串当成 weighted，对象按 type 和 unit 读', () => {
    assert.deepEqual(
        normalizeExercises([
            'Squat',
            { name: 'Pull-up', type: 'simple' },
            { name: 'Running', type: 'simple', unit: 'km', aliases: ['run'] },
        ]),
        [
            { name: 'Squat', type: 'weighted', unit: '', aliases: [] },
            { name: 'Pull-up', type: 'simple', unit: '', aliases: [] },
            { name: 'Running', type: 'simple', unit: 'km', aliases: ['run'] },
        ],
    );
});

test('normalizeExercises：跳过空名字和重复名字，weighted 不保留单位', () => {
    assert.deepEqual(
        normalizeExercises([
            null,
            '',
            '  ',
            { name: '  ' },
            { name: 'Squat', type: '???', unit: 'km' },
            'squat',
            { name: 'Run', type: 'simple', unit: ' km ' },
        ]),
        [
            { name: 'Squat', type: 'weighted', unit: '', aliases: [] },
            { name: 'Run', type: 'simple', unit: 'km', aliases: [] },
        ],
    );
    assert.deepEqual(normalizeExercises(undefined), []);
});

/* ───────────── 单位后缀 ───────────── */

test('stripUnitSuffix 去掉末尾单位，大小写和空格都认', () => {
    assert.equal(stripUnitSuffix('5km', 'km'), '5');
    assert.equal(stripUnitSuffix('5 KM', 'km'), '5');
    assert.equal(stripUnitSuffix('30min', 'min'), '30');
    assert.equal(stripUnitSuffix('5', 'km'), '5');
    assert.equal(stripUnitSuffix('5km', ''), '5km');
    assert.equal(stripUnitSuffix('', 'km'), '');
});

test('withUnitSuffix 补单位，已经带了就不重复', () => {
    assert.equal(withUnitSuffix('5', 'km'), '5km');
    assert.equal(withUnitSuffix('5km', 'km'), '5km');
    assert.equal(withUnitSuffix('5 KM', 'km'), '5 KM');
    assert.equal(withUnitSuffix('5', ''), '5');
    assert.equal(withUnitSuffix('', 'km'), '');
});

test('单位里的正则特殊字符按字面处理', () => {
    assert.equal(stripUnitSuffix('5m/s', 'm/s'), '5');
    assert.equal(withUnitSuffix('5', 'm/s'), '5m/s');
});

test('parseExerciseNumber 取开头的数字，带单位也认', () => {
    assert.equal(parseExerciseNumber('5km'), 5);
    assert.equal(parseExerciseNumber('30 min'), 30);
    assert.equal(parseExerciseNumber('0.5h'), 0.5);
    assert.equal(parseExerciseNumber('5x5'), 5);
    assert.equal(parseExerciseNumber(' 12 '), 12);
    assert.equal(parseExerciseNumber(''), null);
    assert.equal(parseExerciseNumber('abc'), null);
    assert.equal(parseExerciseNumber(null), null);
});

/* ───────────── 名字解析 ───────────── */

test('exerciseByName 认现名和别名，忽略大小写和首尾空格', () => {
    const list = normalizeExercises([
        { name: 'Weight-bearing Pull-up', aliases: ['Weighted Pull-up'] },
    ]);
    assert.equal(exerciseByName(list, 'weight-bearing pull-up')?.name, 'Weight-bearing Pull-up');
    assert.equal(exerciseByName(list, ' weighted pull-up ')?.name, 'Weight-bearing Pull-up');
    assert.equal(exerciseByName(list, 'Pull-up'), null);
});

test('canonicalName 把老名字换回现名，认不出来原样返回', () => {
    const list = normalizeExercises([{ name: 'Pull-up', aliases: ['Chin-up'] }]);
    assert.equal(canonicalName(list, 'Chin-up'), 'Pull-up');
    assert.equal(canonicalName(list, 'Squat'), 'Squat');
});

/* ───────────── 改动作 ───────────── */

test('updateExercise 改类型和单位，不动名字和别名', () => {
    const list = [{ name: 'Pull-up' }];
    const next = updateExercise(list, 'Pull-up', {
        name: 'Pull-up',
        type: 'simple',
        unit: ' 次 ',
    });

    assert.deepEqual(next, [
        { name: 'Pull-up', type: 'simple', unit: '次', aliases: [] },
    ]);
    assert.deepEqual(list, [{ name: 'Pull-up' }]);
});

test('updateExercise 改回 weighted 时丢掉单位', () => {
    const list = [{ name: 'Run', type: 'simple', unit: 'km' }];
    const next = updateExercise(list, 'Run', { name: 'Run', type: 'weighted' });

    assert.equal(next[0].type, 'weighted');
    assert.equal(next[0].unit, '');
});

test('updateExercise 没传 unit 时保留原来的单位', () => {
    const list = [{ name: 'Run', type: 'simple', unit: 'km' }];
    const next = updateExercise(list, 'Run', { name: 'Run', type: 'simple' });

    assert.equal(next[0].unit, 'km');
});

test('updateExercise 改名时旧名字进 aliases，和现名相同的别名去掉', () => {
    const list = [{ name: 'Pull-up', aliases: ['Chin-up'] }];
    const next = updateExercise(list, 'Pull-up', { name: 'Chin-up', type: 'weighted' });

    assert.equal(next[0].name, 'Chin-up');
    assert.deepEqual(next[0].aliases, ['Pull-up']);
});

test('updateExercise 找不到或新名字为空返回 null', () => {
    assert.equal(updateExercise([{ name: 'Squat' }], 'Deadlift', { name: 'x' }), null);
    assert.equal(updateExercise([{ name: 'Squat' }], 'Squat', { name: '   ' }), null);
});

/* ───────────── 写回配置 ───────────── */

test('serializeExercises：weighted 且无别名压回字符串，simple 带类型和单位', () => {
    assert.deepEqual(
        serializeExercises([
            { name: 'Squat', type: 'weighted', unit: '', aliases: [] },
            { name: 'Pull-up', type: 'simple', unit: '', aliases: [] },
            { name: 'Running', type: 'simple', unit: 'km', aliases: [] },
            { name: 'Chin-up', type: 'weighted', unit: '', aliases: ['Pull-up'] },
        ]),
        [
            'Squat',
            { name: 'Pull-up', type: 'simple' },
            { name: 'Running', type: 'simple', unit: 'km' },
            { name: 'Chin-up', aliases: ['Pull-up'] },
        ],
    );
});

test('serializeExercises 和 normalizeExercises 能来回', () => {
    const list = [
        { name: 'Squat', type: 'weighted', unit: '', aliases: [] },
        { name: 'Running', type: 'simple', unit: 'km', aliases: ['run'] },
    ];
    assert.deepEqual(normalizeExercises(serializeExercises(list)), list);
});

/* ───────────── 逐组拆分 ───────────── */

test('splitReps：5x5 拆成 5 组，每组 5 次，重量跟着每组', () => {
    assert.deepEqual(splitReps('5x5', '37.5'), [
        { weight: '37.5', reps: '5' },
        { weight: '37.5', reps: '5' },
        { weight: '37.5', reps: '5' },
        { weight: '37.5', reps: '5' },
        { weight: '37.5', reps: '5' },
    ]);
});

test('splitReps：7,5,5 / 7/5/5 按顺序拆成三组', () => {
    const want = [
        { weight: '', reps: '7' },
        { weight: '', reps: '5' },
        { weight: '', reps: '5' },
    ];
    assert.deepEqual(splitReps('7,5,5'), want);
    assert.deepEqual(splitReps('7/5/5'), want);
    assert.deepEqual(splitReps('7×5×5'), [{ weight: '', reps: '7×5×5' }]);
});

test('splitReps：单个数字是一组，空值也保留一条空组', () => {
    assert.deepEqual(splitReps('8', '60kg'), [{ weight: '60kg', reps: '8' }]);
    assert.deepEqual(splitReps('', '60'), [{ weight: '60', reps: '' }]);
    assert.deepEqual(splitReps(undefined), [{ weight: '', reps: '' }]);
});

test('splitReps：组数上限 20，避免脏数据把页面撑爆', () => {
    assert.equal(splitReps('99x5').length, 20);
});

/* ───────────── 历史列顺序 ───────────── */

test('orderColumns：按保存的顺序排列，忽略大小写', () => {
    assert.deepEqual(
        orderColumns(['Bench Press', 'Pull-up', 'Squat'], ['squat', 'BENCH PRESS']),
        ['Squat', 'Bench Press', 'Pull-up'],
    );
});

test('orderColumns：没保存过的列保持原顺序追加在后面', () => {
    assert.deepEqual(
        orderColumns(['A', 'B', 'C', 'D'], ['C', 'A']),
        ['C', 'A', 'B', 'D'],
    );
});

test('orderColumns：没有保存顺序时原样返回，不改入参', () => {
    const list = ['A', 'B'];
    const out = orderColumns(list, []);
    assert.deepEqual(out, ['A', 'B']);
    assert.notEqual(out, list);
    assert.deepEqual(orderColumns(list, null), ['A', 'B']);
});

test('orderColumns：保存列表里的空名字和重复项跳过', () => {
    assert.deepEqual(
        orderColumns(['A', 'B', 'C'], ['', 'B', 'b', 'A']),
        ['B', 'A', 'C'],
    );
    assert.deepEqual(orderColumns(['A', 'B'], ['X', 'Y']), ['A', 'B']);
});
