import { test } from 'node:test';
import assert from 'node:assert/strict';

import { didaDate } from '../web/core/dida-api.mjs';
import {
    focusKey,
    focusMinutes,
    focusMonthMinutes,
    focusTasksOf,
    focusWhen,
    indexFocus,
    lineFromFocus,
    parseFocus,
    patchFocusLists,
    patchFocusTasks,
    reconcileFocusTasks,
    removeFocusByKey,
    replaceFocusByKey,
} from '../web/core/focus-log.mjs';
import { mergeFocus } from '../web/core/merge.mjs';

const START = new Date(2026, 10, 30, 9, 0);
const END = new Date(2026, 10, 30, 9, 25);

function record(over = {}) {
    return {
        id: 'f1',
        type: 0,
        startTime: didaDate(START),
        endTime: didaDate(END),
        duration: 1500,
        tasks: [{ title: '写完周报' }],
        note: 'Deep work',
        ...over,
    };
}

test('lineFromFocus：番茄钟的完整字段', () => {
    const line = lineFromFocus(record());
    assert.equal(
        line,
        '- [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25] [min:: 25] [task:: 写完周报] [note:: Deep work] [date:: 2026-11-30]',
    );
});

test('lineFromFocus：正计时 / timerName / 没有备注', () => {
    const line = lineFromFocus(
        record({
            id: 'f2',
            type: 1,
            endTime: didaDate(new Date(2026, 10, 30, 10, 30)),
            duration: 5400,
            tasks: [{ timerName: '阅读' }],
            note: '',
        }),
    );
    assert.match(line, /- \[x\] Focus 90m /);
    assert.match(line, /\[type:: timing\]/);
    assert.match(line, /\[task:: 阅读\]/);
    assert.doesNotMatch(line, /\[note::/);
});

test('lineFromFocus：任务 / 备注里的方括号换成全角', () => {
    const line = lineFromFocus(
        record({
            tasks: [{ title: '写完[周报]' }],
            note: 'a[b]',
        }),
    );
    assert.match(line, /\[task:: 写完［周报］\]/);
    assert.match(line, /\[note:: a［b］\]/);
    assert.equal(parseFocus(`${line}\n`).entries.length, 1);
});

test('lineFromFocus / parseFocus：任务标签写进 [tag::]', () => {
    const line = lineFromFocus(
        record({
            tasks: [{ title: '写完周报', tags: ['工作', '学习'] }],
            tags: ['工作'],
        }),
    );
    assert.match(line, /\[task:: 写完周报\] \[tag:: 工作\] \[tag:: 学习\]/);
    const entry = parseFocus(`${line}\n`).entries[0];
    assert.deepEqual(entry.tags, ['工作', '学习']);
});

test('lineFromFocus / parseFocus：清单名写进 [list::] 并去重', () => {
    const line = lineFromFocus(
        record({
            tasks: [
                { title: '写完周报', projectId: 'p1', tags: ['工作'] },
                { title: '看论文', projectName: '学习' },
                { title: '写完周报', projectId: 'p1' },
            ],
        }),
        { projectNameById: new Map([['p1', '工作']]) },
    );
    assert.match(line, /\[task:: 写完周报\] \[task:: 看论文\]/);
    assert.match(line, /\[list:: 工作\] \[list:: 学习\]/);
    const entry = parseFocus(`${line}\n`).entries[0];
    assert.deepEqual(entry.lists, ['工作', '学习']);
    assert.equal(entry.list, '工作');
});

test('lineFromFocus：没有 projectId 时用已完成任务的 project 兜底', () => {
    const line = lineFromFocus(
        record({ tasks: [{ id: 't1', title: '写完周报' }] }),
        { projectByTaskId: new Map([['t1', '工作']]) },
    );
    assert.match(line, /\[list:: 工作\]/);
});

test('lineFromFocus：拿不到清单时不写 [list::]', () => {
    const line = lineFromFocus(record());
    assert.doesNotMatch(line, /\[list::/);
});

test('patchFocusLists：只替换清单 token，其他字段原样保留', () => {
    const raw =
        '- [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25] [min:: 25] [task:: 写完周报] [tag:: 工作] [note:: Deep work] [date:: 2026-11-30]';
    const withList = patchFocusLists(raw, ['工作']);
    assert.match(
        withList,
        /\[task:: 写完周报\] \[list:: 工作\] \[tag:: 工作\]/,
    );
    assert.match(withList, /\[note:: Deep work\]/);
    assert.equal(patchFocusLists(withList, ['学习']), withList.replace('[list:: 工作]', '[list:: 学习]'));
    assert.equal(
        patchFocusLists(patchFocusLists(withList, ['学习']), ['学习']),
        patchFocusLists(withList, ['学习']),
    );
    assert.equal(patchFocusLists(raw, []), raw);
});

test('focusTasksOf：按 taskId 用当前任务名，去重并保留兜底名字', () => {
    const source = {
        id: 'f1',
        type: 0,
        tasks: [
            { taskId: 't1', title: '旧名字' },
            { taskId: 't2', title: '没改的' },
            { taskId: 't1', title: '旧名字' },
        ],
    };
    assert.deepEqual(
        focusTasksOf(source, new Map([['t1', '新名字']])),
        ['新名字', '没改的'],
    );
    assert.deepEqual(focusTasksOf(source), ['旧名字', '没改的']);

    const single = {
        id: 'f2',
        type: 0,
        taskId: 't9',
        tasks: [{ title: '单任务旧名' }],
    };
    assert.deepEqual(
        focusTasksOf(single, new Map([['t9', '单任务新名']])),
        ['单任务新名'],
    );
});

test('patchFocusTasks：只替换任务 token，其他 token 原样保留', () => {
    const raw =
        '- [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25] [min:: 25] [task:: 旧名字] [task:: 另一个] [list:: 工作] [tag:: 学习] [note:: Deep work] [date:: 2026-11-30]';
    const next = patchFocusTasks(raw, ['新名字']);
    assert.equal(
        next,
        '- [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25] [min:: 25] [task:: 新名字] [list:: 工作] [tag:: 学习] [note:: Deep work] [date:: 2026-11-30]',
    );
    assert.equal(patchFocusTasks(next, ['新名字']), next);
    assert.equal(patchFocusTasks(raw, []), raw);
});

test('reconcileFocusTasks：按记录里的 taskId 把旧行任务名换成新名字', () => {
    const oldLine = lineFromFocus(
        record({
            id: 'f1',
            tasks: [{ taskId: 't1', title: '旧名字' }],
        }),
    );
    const other = lineFromFocus(
        record({ id: 'f2', tasks: [{ title: '别动' }] }),
    );
    const months = { '2026-11': `${oldLine}\n${other}\n` };
    const records = [
        record({
            id: 'f1',
            tasks: [{ taskId: 't1', title: '旧名字' }],
        }),
        record({ id: 'missing', tasks: [{ taskId: 't1', title: '旧名字' }] }),
    ];

    const out = reconcileFocusTasks(
        months,
        records,
        new Map([['t1', '新名字']]),
    );
    assert.equal(out.changed, true);
    assert.equal(
        out.months['2026-11'],
        `${oldLine.replace('[task:: 旧名字]', '[task:: 新名字]')}\n${other}\n`,
    );
    assert.equal(
        reconcileFocusTasks(
            out.months,
            records,
            new Map([['t1', '新名字']]),
        ).changed,
        false,
    );
    assert.equal(months['2026-11'], `${oldLine}\n${other}\n`);
});

test('lineFromFocus：没有 endTime 时用 duration 补；缺 id / 时长返回 null', () => {
    const line = lineFromFocus(record({ endTime: '' }));
    assert.match(line, /\[end:: 09:25\]/);

    assert.equal(lineFromFocus(record({ id: '' })), null);
    assert.equal(lineFromFocus(record({ duration: 0, endTime: '' })), null);
    assert.equal(lineFromFocus(record({ startTime: 'nope' })), null);
});

test('lineFromFocus：还没结束的会话不写', () => {
    const now = new Date(2026, 10, 30, 9, 10).getTime();
    assert.equal(lineFromFocus(record(), { now }), null);
});

test('focusWhen：分钟四舍五入，最少 1 分钟', () => {
    const short = focusWhen(
        record({
            endTime: didaDate(new Date(2026, 10, 30, 9, 0, 30)),
            duration: 30,
        }),
    );
    assert.equal(short.min, 1);
    assert.equal(short.date, '2026-11-30');
    assert.equal(short.start, '09:00');
    assert.equal(short.end, '09:00');
});

test('focusWhen：真实接口的 duration 是毫秒，按墙钟时间识别', () => {
    const start = new Date(2026, 10, 30, 9, 47);
    const end = new Date(2026, 10, 30, 10, 17);
    const when = focusWhen({
        id: 'f1',
        type: 0,
        startTime: didaDate(start),
        endTime: didaDate(end),
        duration: 1800000, // 30 分钟，毫秒
    });
    assert.equal(when.seconds, 1800);
    assert.equal(when.min, 30);
    assert.equal(when.start, '09:47');
    assert.equal(when.end, '10:17');
});

test('focusWhen：文档里的秒格式仍然兼容；有暂停时也不误判', () => {
    const seconds = focusWhen(record({ duration: 1500 }));
    assert.equal(seconds.seconds, 1500);
    assert.equal(seconds.min, 25);

    // 30 分钟墙钟、25 分钟实际专注，接口给毫秒
    const paused = focusWhen({
        id: 'f2',
        type: 0,
        startTime: didaDate(new Date(2026, 10, 30, 9, 0)),
        endTime: didaDate(new Date(2026, 10, 30, 9, 30)),
        duration: 1500000,
    });
    assert.equal(paused.min, 25);
});

test('lineFromFocus：type 缺失时可以用调用方给的类型', () => {
    const line = lineFromFocus(record({ type: undefined }), {
        type: 'timing',
    });
    assert.match(line, /\[type:: timing\]/);
    assert.equal(focusKey(record({ type: undefined }), 'timing'), 'timing:f1');
});

test('parseFocus：只收带 id / type / min 的机器行', () => {
    const text = [
        lineFromFocus(record()),
        '- [ ] 手写的行 [date:: 2026-11-30]',
        '- [x] 没有 id 的机器行 [type:: pomodoro] [min:: 10] [date:: 2026-11-30]',
        '- [x] 未知类型 [id:: f9] [type:: other] [min:: 10] [date:: 2026-11-30]',
    ].join('\n');

    const parsed = parseFocus(text);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].id, 'f1');
    assert.equal(parsed.entries[0].type, 'pomodoro');
    assert.equal(parsed.entries[0].min, 25);
    assert.deepEqual(parsed.entries[0].tasks, ['写完周报']);
    assert.equal(parsed.entries[0].note, 'Deep work');
});

test('indexFocus：按天分组、按开始时间排序、按 type:id 索引', () => {
    const late = lineFromFocus(
        record({
            id: 'f2',
            startTime: didaDate(new Date(2026, 10, 30, 21, 0)),
            endTime: didaDate(new Date(2026, 10, 30, 21, 25)),
        }),
    );
    const early = lineFromFocus(record());
    const { byDate, byKey } = indexFocus({
        '2026-11': `${late}\n${early}\n`,
    });

    assert.deepEqual(
        byDate.get('2026-11-30').map((e) => e.id),
        ['f1', 'f2'],
    );
    assert.equal(byKey.get('pomodoro:f1').name, 'Focus 25m');
    assert.equal(byKey.get('pomodoro:f2').start, '21:00');
});

test('indexFocus：番茄钟和正计时同 id 不会互相覆盖', () => {
    const pomodoro = lineFromFocus(record());
    const timing = lineFromFocus(record({ type: 1 }));
    const { byKey } = indexFocus({ '2026-11': `${pomodoro}\n${timing}\n` });
    assert.equal(byKey.size, 2);
    assert.ok(byKey.has('pomodoro:f1'));
    assert.ok(byKey.has('timing:f1'));
});

test('removeFocusByKey：只删目标行，其他字节不动', () => {
    const a = lineFromFocus(record({ id: 'f1' }));
    const b = lineFromFocus(record({ id: 'f2' }));
    const text = `${a}\n${b}\n`;

    assert.equal(removeFocusByKey(text, 'pomodoro:f2'), `${a}\n`);
    assert.equal(removeFocusByKey(text, 'pomodoro:nope'), text);
});

test('replaceFocusByKey：同一 key 换成本地最新行，其他字节不动', () => {
    const a = lineFromFocus(record({ id: 'f1' }));
    const b = lineFromFocus(record({ id: 'f2' }));
    const text = `${a}\n${b}\n`;
    const fixed = lineFromFocus(record({ id: 'f1', note: 'updated' }));

    assert.equal(replaceFocusByKey(text, 'pomodoro:f1', fixed), `${fixed}\n${b}\n`);
    assert.equal(replaceFocusByKey(text, 'pomodoro:nope', fixed), text);
    assert.equal(replaceFocusByKey(text, 'pomodoro:f1', a), text);
});

test('focusMinutes / focusMonthMinutes：按分钟汇总', () => {
    const entries = [{ min: 25 }, { min: 50 }, { min: 0 }];
    assert.equal(focusMinutes(entries), 75);
    assert.equal(focusMinutes([]), 0);

    const byDate = new Map([
        ['2026-11-30', [{ min: 25 }]],
        ['2026-12-01', [{ min: 50 }]],
        ['2026-12-02', [{ min: 10 }]],
    ]);
    assert.equal(focusMonthMinutes(byDate, '2026-11'), 25);
    assert.equal(focusMonthMinutes(byDate, '2026-12'), 60);
});

test('mergeFocus：按 type:id 合并，同 id 不同类互不覆盖', () => {
    const base = lineFromFocus(record({ id: 'f1' })) + '\n';
    const local =
        base +
        lineFromFocus(record({ id: 'f1', type: 1 })) + '\n' +
        lineFromFocus(record({ id: 'f2' })) + '\n';
    const remote = base + lineFromFocus(record({ id: 'f3' })) + '\n';

    const out = mergeFocus(base, remote, local);
    assert.match(out, /\[id:: f1\] \[type:: pomodoro\]/);
    assert.match(out, /\[id:: f1\] \[type:: timing\]/);
    assert.match(out, /\[id:: f2\]/);
    assert.match(out, /\[id:: f3\]/);
});

test('mergeFocus：同一条两边都改 → 本地优先；单边改动直接采用', () => {
    const base = lineFromFocus(record({ note: 'base' })) + '\n';
    const local = lineFromFocus(record({ note: 'local' })) + '\n';
    const remote = lineFromFocus(record({ note: 'remote' })) + '\n';
    assert.equal(mergeFocus(base, remote, local), local);

    const extra = base + lineFromFocus(record({ id: 'f2' })) + '\n';
    assert.equal(mergeFocus(base, base, extra), extra);
    assert.equal(mergeFocus(base, extra, base), extra);
});
