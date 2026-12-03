import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mdToHtml, esc } from '../web/core/markdown.mjs';

/* ── ==高亮== ── */

test('==text== 变成 <mark>', () => {
    assert.equal(mdToHtml('plain ==important== text'), '<p>plain <mark>important</mark> text</p>');
});

test('单字符、多词、行首都能高亮', () => {
    assert.equal(mdToHtml('==x=='), '<p><mark>x</mark></p>');
    assert.equal(mdToHtml('==is  it  ok=='), '<p><mark>is  it  ok</mark></p>');
});

test('一行里出现多次，各自成对', () => {
    assert.equal(
        mdToHtml('==one== and ==two=='),
        '<p><mark>one</mark> and <mark>two</mark></p>',
    );
});

test('高亮可以和粗体嵌套', () => {
    assert.equal(
        mdToHtml('**bold ==inside bold==**'),
        '<p><strong>bold <mark>inside bold</mark></strong></p>',
    );
    assert.equal(
        mdToHtml('==hl **bold**=='),
        '<p><mark>hl <strong>bold</strong></mark></p>',
    );
});

test('=== 不会被当成高亮的开头', () => {
    assert.equal(mdToHtml('a===b'), '<p>a===b</p>');
    assert.equal(mdToHtml('a===b and 4==4'), '<p>a===b and 4==4</p>');
});

test('散文里的等号 `a == b` 不高亮', () => {
    assert.equal(mdToHtml('a == b and c == d'), '<p>a == b and c == d</p>');
    assert.equal(mdToHtml('4 == 4'), '<p>4 == 4</p>');
});

test('未闭合的 == 原样保留', () => {
    assert.equal(mdToHtml('half ==gone'), '<p>half ==gone</p>');
});

test('行内代码里的 == 不被高亮，且代码不被加粗', () => {
    assert.equal(
        mdToHtml('code `a==b==c` here'),
        '<p>code <code>a==b==c</code> here</p>',
    );
    assert.equal(mdToHtml('code `**x**` here'), '<p>code <code>**x**</code> here</p>');
});

test('任务 / 引用 / 标题 / 列表里也能高亮', () => {
    assert.equal(
        mdToHtml('- [x] task with ==hl=='),
        '<ul>\n<li class="task"><span class="box">✓</span>task with <mark>hl</mark></li>\n</ul>',
    );
    assert.equal(mdToHtml('> quote ==q=='), '<blockquote>quote <mark>q</mark></blockquote>');
    assert.equal(mdToHtml('# head ==h=='), '<h1>head <mark>h</mark></h1>');
    assert.equal(mdToHtml('- ==a==\n- ==b=='), '<ul>\n<li><mark>a</mark></li>\n<li><mark>b</mark></li>\n</ul>');
});

/* ── 原有语法不能回归 ── */

test('粗体、斜体、链接、分隔线、代码块照旧', () => {
    assert.equal(mdToHtml('**b**'), '<p><strong>b</strong></p>');
    assert.equal(mdToHtml('a *i* b'), '<p>a <em>i</em> b</p>');
    assert.equal(
        mdToHtml('[x](https://e.com)'),
        '<p><a href="https://e.com" rel="noopener noreferrer" target="_blank">x</a></p>',
    );
    assert.equal(mdToHtml('---'), '<hr>');
    assert.equal(mdToHtml('```\n==x==\n```'), '<pre><code>==x==</code></pre>');
});

test('链接只允许 http(s) / mailto / 相对路径，危险协议降级成文字', () => {
    assert.equal(mdToHtml('[x](mailto:a@b.com)'), '<p><a href="mailto:a@b.com" rel="noopener noreferrer">x</a></p>');
    assert.equal(mdToHtml('[x](./notes.md)'), '<p><a href="./notes.md" rel="noopener noreferrer">x</a></p>');
    assert.equal(mdToHtml('[x](#top)'), '<p><a href="#top" rel="noopener noreferrer">x</a></p>');
    assert.equal(mdToHtml('[x](//evil.com)'), '<p><a href="//evil.com" rel="noopener noreferrer" target="_blank">x</a></p>');

    assert.equal(mdToHtml('[click](javascript:alert%281%29)'), '<p>click</p>');
    assert.equal(mdToHtml('[click](data:text/html,hi)'), '<p>click</p>');
    assert.equal(mdToHtml('[click](vbscript:msgbox)'), '<p>click</p>');
});

test('HTML 被转义，高亮不会引出一个标签', () => {
    assert.equal(mdToHtml('<b>'), '<p>&lt;b&gt;</p>');
    assert.equal(mdToHtml('==<i>=='), '<p><mark>&lt;i&gt;</mark></p>');
    assert.equal(esc('a & "b"'), 'a &amp; &quot;b&quot;');
});

test('空输入与纯空行不炸', () => {
    assert.equal(mdToHtml(''), '');
    assert.equal(mdToHtml('\n\n\n'), '');
});
