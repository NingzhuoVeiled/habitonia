import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    historyCellHtml,
    historyCellText,
    historyGroups,
    repsDisplay,
} from '../web/core/history-cell.mjs';

/* ───────────── 一格里的重量分组 ───────────── */

test('historyCellText：tooltip 用纯文本，不同重量用 · 分隔', () => {
    assert.equal(
        historyCellText([
            { weight: '60kg', reps: '5' },
            { weight: '60kg', reps: '5' },
            { weight: '65kg', reps: '5' },
        ]),
        '60kg 5/5 · 65kg 5',
    );
    assert.equal(historyCellText([{ weight: '', reps: '9,5,3' }]), '9/5/3');
    assert.equal(historyCellText([]), '');
});

test('historyCellHtml：重量不变的连续组累成一行 次数/次数/次数', () => {
    assert.equal(
        historyCellHtml([
            { weight: '60kg', reps: '5' },
            { weight: '60kg', reps: '5' },
            { weight: '60kg', reps: '5' },
        ]),
        '<td>60kg 5/5/5</td>',
    );
});

test('historyCellHtml：重量一变就换行，不挤在同一行', () => {
    assert.equal(
        historyCellHtml([
            { weight: '60kg', reps: '5' },
            { weight: '60kg', reps: '5' },
            { weight: '62.5kg', reps: '5' },
        ]),
        '<td>60kg 5/5<br>62.5kg 5</td>',
    );
});

test('historyCellHtml：按训练顺序排列，重量变回来也不合并', () => {
    assert.equal(
        historyCellHtml([
            { weight: '60kg', reps: '5' },
            { weight: '62.5kg', reps: '5' },
            { weight: '60kg', reps: '5' },
        ]),
        '<td>60kg 5<br>62.5kg 5<br>60kg 5</td>',
    );
});

test('historyCellHtml：自重动作没有重量，只累加次数', () => {
    assert.equal(
        historyCellHtml([
            { weight: null, reps: '9' },
            { weight: null, reps: '5' },
            { weight: null, reps: '3' },
        ]),
        '<td>9/5/3</td>',
    );
});

test('historyCellHtml：一条记录里写 5,5,5 等同于三组', () => {
    assert.equal(
        historyCellHtml([{ weight: '60kg', reps: '5,5,5' }]),
        '<td>60kg 5/5/5</td>',
    );
});

test('historyCellHtml：60 和 60kg 算同一个重量', () => {
    assert.equal(
        historyCellHtml([
            { weight: '60', reps: '5' },
            { weight: '60kg', reps: '5' },
        ]),
        '<td>60 5/5</td>',
    );
});

test('historyCellHtml：空格子给占位符', () => {
    assert.equal(historyCellHtml([]), '<td class="miss">–</td>');
    assert.equal(historyCellHtml(null), '<td class="miss">–</td>');
    assert.equal(historyCellHtml([{ weight: '', reps: '' }]), '<td class="miss">–</td>');
});

test('historyGroups：跳过全空的组，保持顺序', () => {
    assert.deepEqual(
        historyGroups([
            { weight: '60kg', reps: '5' },
            { weight: '', reps: '' },
            { weight: '60kg', reps: '5' },
            { weight: '65kg', reps: '3' },
        ]),
        [
            { key: '60', weight: '60kg', reps: ['5', '5'] },
            { key: '65', weight: '65kg', reps: ['3'] },
        ],
    );
});

test('repsDisplay：逗号和 x 写法统一成 5/5 与 5×5', () => {
    assert.equal(repsDisplay('5,5,5'), '5/5/5');
    assert.equal(repsDisplay('5x5'), '5×5');
    assert.equal(repsDisplay(''), '');
});