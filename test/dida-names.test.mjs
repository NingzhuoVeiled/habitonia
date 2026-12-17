import { test } from 'node:test';
import assert from 'node:assert/strict';

import { didaDate } from '../web/core/dida-api.mjs';
import {
    buildTaskTitleMap,
    focusTitleObservations,
    liveTitleObservations,
    observeTaskTitles,
    taskTitleMap,
} from '../web/core/dida-names.mjs';

test('liveTitleObservations：只收有 id / 标题的任务，时间用观察时刻', () => {
    const obs = liveTitleObservations(
        [
            { id: 't1', title: ' 新 名字 ' },
            { id: 't2', title: '' },
            { title: '没 id' },
        ],
        { now: 1234 },
    );
    assert.deepEqual(obs, [{ id: 't1', title: '新 名字', at: 1234 }]);
});

test('focusTitleObservations：取 taskId 和会话时间，单任务可回退 record.taskId', () => {
    const start = new Date(2026, 11, 16, 9, 0);
    const end = new Date(2026, 11, 16, 9, 25);
    const records = [
        {
            id: 'f1',
            type: 0,
            startTime: didaDate(start),
            endTime: didaDate(end),
            tasks: [
                { taskId: 't1', title: '旧名字', endTime: didaDate(end) },
                { title: '空占位' },
            ],
        },
        {
            id: 'f2',
            type: 0,
            taskId: 't2',
            startTime: didaDate(start),
            endTime: didaDate(end),
            tasks: [{ title: '单任务' }],
        },
    ];
    const obs = focusTitleObservations(records);
    assert.equal(obs.length, 2);
    assert.deepEqual(
        obs.map((o) => [o.id, o.title]),
        [
            ['t1', '旧名字'],
            ['t2', '单任务'],
        ],
    );
    assert.equal(obs[0].at, end.getTime());
});

test('observeTaskTitles：旧快照不覆盖新名字；新标题变化标记 renamed', () => {
    const cache = { t1: { title: '新名字', at: 200 } };
    const old = observeTaskTitles(cache, [
        { id: 't1', title: '旧名字', at: 100 },
        { id: 't2', title: '另一个任务', at: 100 },
    ]);
    assert.equal(old.renamed, false);
    assert.equal(old.cache.t1.title, '新名字');
    assert.equal(old.cache.t2.title, '另一个任务');

    const changed = observeTaskTitles(old.cache, [
        { id: 't1', title: '更新的名字', at: 300 },
    ]);
    assert.equal(changed.renamed, true);
    assert.equal(changed.cache.t1.title, '更新的名字');

    const sameTime = observeTaskTitles(changed.cache, [
        { id: 't1', title: '同时间的另一个名字', at: 300 },
    ]);
    assert.equal(sameTime.renamed, true);
    assert.equal(sameTime.cache.t1.title, '同时间的另一个名字');
});

test('taskTitleMap / buildTaskTitleMap：实时任务名覆盖旧快照', () => {
    const records = [
        {
            id: 'f1',
            type: 0,
            tasks: [
                { taskId: 't1', title: '旧快照' },
                { taskId: 't2', title: '只出现在快照里' },
            ],
        },
    ];
    const map = buildTaskTitleMap({
        cache: {},
        completedTasks: [{ id: 't1', title: '已完成任务的新名字' }],
        projectTasks: [{ id: 't3', title: '清单里的新名字' }],
        records,
    });
    assert.equal(map.get('t1'), '已完成任务的新名字');
    assert.equal(map.get('t2'), '只出现在快照里');
    assert.equal(map.get('t3'), '清单里的新名字');
    assert.deepEqual(
        [...taskTitleMap({ t1: { title: 'x', at: 0 }, t2: { title: '' } })],
        [['t1', 'x']],
    );
});
