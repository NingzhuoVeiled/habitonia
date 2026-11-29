import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    normalizeExercises,
    exerciseByName,
    canonicalName,
    updateExercise,
    serializeExercises,
} from '../web/core/workout-config.mjs';

/* ───────────── 读配置 ───────────── */

test('normalizeExercises：字符串当成 weighted，对象按 type 读', () => {
    assert.deepEqual(
        normalizeExercises([
            'Squat',
            { name: 'Pull-up', type: 'simple' },
            { name: 'Running', type: 'simple', aliases: ['run'] },
        ]),
        [
            { name: 'Squat', type: 'weighted', aliases: [] },
            { name: 'Pull-up', type: 'simple', aliases: [] },
            { name: 'Running', type: 'simple', aliases: ['run'] },
        ],
    );
});

test('normalizeExercises：跳过空名字和重复名字，不认识的 type 当 weighted', () => {
    assert.deepEqual(
        normalizeExercises([
            null,
            '',
            '  ',
            { name: '  ' },
            { name: 'Squat', type: '???' },
            'squat',
            { name: 'Run', type: 'simple' },
        ]),
        [
            { name: 'Squat', type: 'weighted', aliases: [] },
            { name: 'Run', type: 'simple', aliases: [] },
        ],
    );
    assert.deepEqual(normalizeExercises(undefined), []);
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

test('updateExercise 改类型，不动名字和别名', () => {
    const list = [{ name: 'Pull-up' }];
    const next = updateExercise(list, 'Pull-up', { name: 'Pull-up', type: 'simple' });

    assert.deepEqual(next, [{ name: 'Pull-up', type: 'simple', aliases: [] }]);
    assert.deepEqual(list, [{ name: 'Pull-up' }]);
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

test('serializeExercises：weighted 且无别名压回字符串，其余写对象', () => {
    assert.deepEqual(
        serializeExercises([
            { name: 'Squat', type: 'weighted', aliases: [] },
            { name: 'Pull-up', type: 'simple', aliases: [] },
            { name: 'Chin-up', type: 'weighted', aliases: ['Pull-up'] },
        ]),
        ['Squat', { name: 'Pull-up', type: 'simple' }, { name: 'Chin-up', aliases: ['Pull-up'] }],
    );
});

test('serializeExercises 和 normalizeExercises 能来回', () => {
    const list = [
        { name: 'Squat', type: 'weighted', aliases: [] },
        { name: 'Running', type: 'simple', aliases: ['run'] },
    ];
    assert.deepEqual(normalizeExercises(serializeExercises(list)), list);
});
