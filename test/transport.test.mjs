import { test } from 'node:test';
import assert from 'node:assert/strict';

import { createTransport, encodeBase64, decodeBase64 } from '../web/transport.mjs';

function mockFetch(handler) {
    const calls = [];
    const fn = async (url, init = {}) => {
        calls.push({ url, init });
        const out = await handler(url, init);
        return {
            status: out.status ?? 200,
            ok: (out.status ?? 200) >= 200 && (out.status ?? 200) < 300,
            json: async () => out.json,
        };
    };
    fn.calls = calls;
    return fn;
}

const cfgGithub = {
    host: 'github',
    owner: 'me',
    repo: 'habit-and-workout',
    branch: 'main',
    token: 'ghp_test',
};

const cfgGitee = {
    host: 'gitee',
    owner: 'me',
    repo: 'habit-and-workout',
    branch: 'main',
    token: 'gt_test',
};

test('base64 往返中文与换行不丢字节', () => {
    const text = '# 笔记\n- 卧推 37.5kg\n- 引体向上\n';
    assert.equal(decodeBase64(encodeBase64(text)), text);
});

test('GitHub 读文件：URL、鉴权头、base64 解码', async () => {
    const fetchImpl = mockFetch(() => ({
        json: { sha: 'abc', content: encodeBase64('- [x] a [date:: 2026-11-16]\n') },
    }));
    const t = createTransport(cfgGithub, fetchImpl);
    const res = await t.read('habit/2026-11.md');

    assert.equal(res.text, '- [x] a [date:: 2026-11-16]\n');
    assert.equal(res.sha, 'abc');

    const { url, init } = fetchImpl.calls[0];
    assert.match(url, /^https:\/\/api\.github\.com\/repos\/me\/habit-and-workout\/contents\/habit\/2026-11\.md\?ref=main$/);
    assert.equal(init.headers.Authorization, 'Bearer ghp_test');
    assert.match(init.headers.Accept, /github/);
});

test('Gitee 读文件：token 走 query，不发 Authorization 头', async () => {
    const fetchImpl = mockFetch(() => ({ json: { sha: 'g1', content: encodeBase64('x') } }));
    const t = createTransport(cfgGitee, fetchImpl);
    const res = await t.read('notes.md');

    assert.equal(res.text, 'x');
    const { url, init } = fetchImpl.calls[0];
    assert.match(url, /^https:\/\/gitee\.com\/api\/v5\/repos\/me\/habit-and-workout\/contents\/notes\.md\?ref=main&access_token=gt_test$/);
    assert.equal(init.headers.Authorization, undefined);
});

test('文件不存在：返回空文本 + 空 sha（新月份第一次写）', async () => {
    const fetchImpl = mockFetch(() => ({ status: 404, json: {} }));
    const t = createTransport(cfgGithub, fetchImpl);
    assert.deepEqual(await t.read('habit/2026-12.md'), { text: '', sha: null });
});

test('写文件：PUT、base64 内容、带上 sha', async () => {
    const fetchImpl = mockFetch(() => ({ json: { content: { sha: 'new' } } }));
    const t = createTransport(cfgGithub, fetchImpl);
    const res = await t.write('habit/2026-11.md', '- [x] a\n', 'old', 'habit: 2026-11-16');

    assert.equal(res.sha, 'new');
    const { url, init } = fetchImpl.calls[0];
    assert.equal(url, 'https://api.github.com/repos/me/habit-and-workout/contents/habit/2026-11.md');
    assert.equal(init.method, 'PUT');
    const body = JSON.parse(init.body);
    assert.equal(body.sha, 'old');
    assert.equal(body.branch, 'main');
    assert.equal(body.message, 'habit: 2026-11-16');
    assert.equal(decodeBase64(body.content), '- [x] a\n');
});

test('Gitee 新建文件：没有 sha 时用 POST，token 放 body', async () => {
    const fetchImpl = mockFetch(() => ({ status: 201, json: { content: { sha: 'g2' } } }));
    const t = createTransport(cfgGitee, fetchImpl);
    const res = await t.write('habit/2026-12.md', '- [x] a\n', null, 'habit: 2026-12-01');

    assert.equal(res.sha, 'g2');
    const { url, init } = fetchImpl.calls[0];
    assert.equal(url, 'https://gitee.com/api/v5/repos/me/habit-and-workout/contents/habit/2026-12.md');
    assert.equal(init.method, 'POST');
    assert.equal(init.headers.Authorization, undefined);
    const body = JSON.parse(init.body);
    assert.equal(body.sha, undefined);
    assert.equal(body.access_token, 'gt_test');
    assert.equal(body.branch, 'main');
    assert.equal(decodeBase64(body.content), '- [x] a\n');
});

test('Gitee 更新文件：有 sha 时用 PUT', async () => {
    const fetchImpl = mockFetch(() => ({ json: { content: { sha: 'g3' } } }));
    const t = createTransport(cfgGitee, fetchImpl);
    await t.write('habit/2026-12.md', 'x', 'g2', 'habit: 2026-12-02');

    const { init } = fetchImpl.calls[0];
    assert.equal(init.method, 'PUT');
    assert.equal(JSON.parse(init.body).sha, 'g2');
});

test('冲突状态码标记成 conflict，供上层重试', async () => {
    const fetchImpl = mockFetch(() => ({ status: 409, json: {} }));
    const t = createTransport(cfgGithub, fetchImpl);
    await assert.rejects(
        () => t.write('notes.md', 'x', 'old', 'm'),
        (e) => e.conflict === true && e.status === 409,
    );
});

test('列目录：只取 .md 文件', async () => {
    const fetchImpl = mockFetch(() => ({
        json: [
            { name: '2026-11.md', type: 'file' },
            { name: '2026-10.md', type: 'file' },
            { name: 'img.png', type: 'file' },
            { name: 'sub', type: 'dir' },
        ],
    }));
    const t = createTransport(cfgGithub, fetchImpl);
    assert.deepEqual(await t.list('workout'), [
        'workout/2026-11.md',
        'workout/2026-10.md',
    ]);
});
