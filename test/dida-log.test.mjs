import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    appendLine,
    cleanText,
    indexDida,
    lineFromTask,
    parseDida,
    reconcileDidaTitles,
    removeById,
    updateTaskTitle,
} from '../web/core/dida-log.mjs';
import { didaDate } from '../web/core/dida-api.mjs';
import { mergeDida } from '../web/core/merge.mjs';

function task(over = {}) {
    return {
        id: 't1',
        title: '写完周报',
        completedTime: didaDate(new Date(2026, 10, 30, 14, 30)),
        tags: ['学习', '工作'],
        projectId: 'p1',
        ...over,
    };
}

test('lineFromTask：id / 多个 tag / project / time / date', () => {
    const line = lineFromTask(task(), { projectName: '工作' });
    assert.equal(
        line,
        '- [x] 写完周报 [id:: t1] [tag:: 学习] [tag:: 工作] [project:: 工作] [time:: 14:30] [date:: 2026-11-30]',
    );
});

test('lineFromTask：没有标签也写一行，留给以后加映射', () => {
    const line = lineFromTask(task({ tags: [] }));
    assert.match(line, /\[id:: t1\]/);
    assert.doesNotMatch(line, /\[tag::/);
    assert.match(line, /\[date:: 2026-11-30\]/);
});

test('lineFromTask：标题里的方括号换成全角，不破坏字段语法', () => {
    const line = lineFromTask(task({ title: '写完[周报]' }));
    assert.match(line, /- \[x\] 写完［周报］/);
    const parsed = parseDida(`${line}\n`);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].name, '写完［周报］');
});

test('lineFromTask：没有完成时间返回 null', () => {
    assert.equal(lineFromTask(task({ completedTime: '' })), null);
    assert.equal(lineFromTask(task({ completedTime: 'nope' })), null);
});

test('cleanText：换行压成空格', () => {
    assert.equal(cleanText('a\n b'), 'a b');
});

test('parseDida：只收带 id 的行，tags 全部取出', () => {
    const text = [
        '- [x] 写完周报 [id:: t1] [tag:: 学习] [tag:: 工作] [time:: 14:30] [date:: 2026-11-30]',
        '- [ ] 手写的行 [date:: 2026-11-30]',
        '- [x] 没有 id 的机器行 [tag:: 学习] [date:: 2026-11-30]',
    ].join('\n');
    const parsed = parseDida(text);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.entries[0].id, 't1');
    assert.deepEqual(parsed.entries[0].tags, ['学习', '工作']);
    assert.equal(parsed.entries[0].time, '14:30');
});

test('appendLine：空文件、有/没有结尾换行', () => {
    assert.equal(appendLine('', '- [x] a'), '- [x] a\n');
    assert.equal(appendLine('- [x] a', '- [x] b'), '- [x] a\n- [x] b\n');
    assert.equal(appendLine('- [x] a\n', '- [x] b'), '- [x] a\n- [x] b\n');
});

test('removeById：只删目标行，其他字节不动', () => {
    const a = '- [x] a [id:: t1] [date:: 2026-11-30]';
    const b = '- [x] b [id:: t2] [date:: 2026-11-30]';
    const text = `${a}\n${b}\n`;
    assert.equal(removeById(text, 't2'), `${a}\n`);
    assert.equal(removeById(text, 'nope'), text);
});

test('updateTaskTitle：只换任务名，其他字段原样保留', () => {
    const line =
        '- [x] 旧名字 [id:: t1] [tag:: 学习] [project:: 工作] [time:: 14:30] [date:: 2026-11-30]';
    assert.equal(
        updateTaskTitle(line, 't1', '新名字'),
        '- [x] 新名字 [id:: t1] [tag:: 学习] [project:: 工作] [time:: 14:30] [date:: 2026-11-30]',
    );
    assert.equal(updateTaskTitle(line, 't1', '旧名字'), line);
    assert.equal(updateTaskTitle(line, 't1', ''), line);
    assert.equal(updateTaskTitle(line, 'nope', '新名字'), line);
});

test('reconcileDidaTitles：按 id 跨月改名，未知 id 原样', () => {
    const months = {
        '2026-11': '- [x] 旧名字 [id:: t1] [date:: 2026-11-30]\n',
        '2026-12': [
            '- [x] 别动 [id:: t2] [date:: 2026-12-01]',
            '- [x] 旧名字 [id:: t1] [tag:: 学习] [date:: 2026-12-02]',
        ].join('\n'),
    };
    const out = reconcileDidaTitles(months, new Map([['t1', '新名字']]));
    assert.equal(out.changed, true);
    assert.equal(
        out.months['2026-11'],
        '- [x] 新名字 [id:: t1] [date:: 2026-11-30]\n',
    );
    assert.equal(
        out.months['2026-12'],
        '- [x] 别动 [id:: t2] [date:: 2026-12-01]\n- [x] 新名字 [id:: t1] [tag:: 学习] [date:: 2026-12-02]',
    );
    assert.equal(
        months['2026-11'],
        '- [x] 旧名字 [id:: t1] [date:: 2026-11-30]\n',
    );
    assert.equal(
        reconcileDidaTitles(out.months, new Map([['t1', '新名字']])).changed,
        false,
    );
});

test('indexDida：按天分组、按时间排序、按 id 索引', () => {
    const t1 = lineFromTask(task({ id: 't1', completedTime: didaDate(new Date(2026, 10, 30, 21, 5)) }));
    const t2 = lineFromTask(task({ id: 't2', completedTime: didaDate(new Date(2026, 10, 30, 9, 0)) }));
    const { byDate, byId } = indexDida({ '2026-11': `${t1}\n${t2}\n` });
    assert.deepEqual(
        byDate.get('2026-11-30').map((e) => e.id),
        ['t2', 't1'],
    );
    assert.equal(byId.get('t1').name, '写完周报');
});

test('mergeDida：同名任务按 id 合并，不互相覆盖', () => {
    const base = lineFromTask(task({ id: 't1', title: 'update' })) + '\n';
    const local = base + lineFromTask(task({ id: 't2', title: 'update' })) + '\n';
    const remote = base + lineFromTask(task({ id: 't3', title: 'update' })) + '\n';

    const out = mergeDida(base, remote, local);
    assert.match(out, /\[id:: t1\]/);
    assert.match(out, /\[id:: t2\]/);
    assert.match(out, /\[id:: t3\]/);
});

test('mergeDida：同一条两边都改 → 本地优先', () => {
    const base = lineFromTask(task({ id: 't1', tags: [] })) + '\n';
    const local = lineFromTask(task({ id: 't1', tags: ['学习'] })) + '\n';
    const remote = lineFromTask(task({ id: 't1', tags: ['生活'] })) + '\n';
    assert.equal(mergeDida(base, remote, local), local);
});

test('mergeDida：只有本地改动 / 只有远端改动', () => {
    const base = lineFromTask(task({ id: 't1' })) + '\n';
    const local = base + lineFromTask(task({ id: 't2' })) + '\n';
    const remote = base + lineFromTask(task({ id: 't3' })) + '\n';

    assert.equal(mergeDida(base, base, local), local);
    assert.equal(mergeDida(base, remote, base), remote);
});
