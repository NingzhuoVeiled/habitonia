import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    COMPLETED_MAX,
    DidaError,
    createDidaClient,
    dayWindows,
    didaDate,
    fetchCompletedAll,
    fetchFocusAll,
    fromDidaTime,
    localDateTime,
    localDayStart,
    normalizeTags,
} from '../web/core/dida-api.mjs';

test('didaDate：UTC +0000 格式；专注接口可以不带毫秒', () => {
    const d = new Date(Date.UTC(2026, 10, 30, 6, 5, 4, 7));
    assert.equal(didaDate(d), '2026-11-30T06:05:04.007+0000');
    assert.equal(didaDate(d, { ms: false }), '2026-11-30T06:05:04+0000');
});

test('fromDidaTime：+0000 / +00:00 / Z 都能解析', () => {
    const a = fromDidaTime('2026-03-04T23:58:20.000+0000');
    assert.equal(a.toISOString(), '2026-03-04T23:58:20.000Z');

    const b = fromDidaTime('2026-03-04T23:58:20+00:00');
    assert.equal(b.toISOString(), '2026-03-04T23:58:20.000Z');

    const c = fromDidaTime('2026-03-04T23:58:20.000Z');
    assert.equal(c.toISOString(), '2026-03-04T23:58:20.000Z');

    assert.equal(fromDidaTime('2026-03-04'), null);
    assert.equal(fromDidaTime('nope'), null);
});

test('localDateTime：用本地时间，不受服务器时区影响', () => {
    const d = new Date(2026, 10, 30, 14, 30);
    assert.deepEqual(localDateTime(d), {
        date: '2026-11-30',
        time: '14:30',
    });
    assert.deepEqual(localDateTime(didaDate(d)), {
        date: '2026-11-30',
        time: '14:30',
    });
});

test('dayWindows：7 天一段，首尾都覆盖', () => {
    const ws = dayWindows('2026-11-01', '2026-11-15');
    assert.equal(ws.length, 3);

    assert.equal(localDateTime(ws[0].from).date, '2026-11-01');
    assert.equal(localDateTime(ws[0].to).date, '2026-11-07');
    assert.equal(localDateTime(ws[1].from).date, '2026-11-08');
    assert.equal(localDateTime(ws[1].to).date, '2026-11-14');
    assert.equal(localDateTime(ws[2].from).date, '2026-11-15');
    assert.equal(localDateTime(ws[2].to).date, '2026-11-15');
    assert.equal(localDayStart('2026-11-30').getHours(), 0);
});

test('client：Bearer、过滤 NOTE 清单、completed body', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        if (url.endsWith('/project')) {
            return new Response(
                JSON.stringify([
                    { id: 'p1', name: '学习', kind: 'TASK' },
                    { id: 'n1', name: '笔记', kind: 'NOTE' },
                ]),
                { status: 200 },
            );
        }
        return new Response(JSON.stringify([{ id: 't1' }]), { status: 200 });
    };

    const client = createDidaClient({ token: 'tok', fetchImpl });
    const projects = await client.listProjects();
    assert.deepEqual(
        projects.map((p) => p.id),
        ['p1'],
    );

    const tasks = await client.listCompleted({
        from: new Date(Date.UTC(2026, 10, 30)),
        to: new Date(Date.UTC(2026, 10, 31)),
        projectIds: ['p1'],
    });
    assert.equal(tasks.length, 1);

    const last = calls.at(-1);
    assert.equal(last.init.method, 'POST');
    assert.equal(last.init.headers.Authorization, 'Bearer tok');
    assert.equal(last.init.headers['Content-Type'], 'application/json');

    const body = JSON.parse(last.init.body);
    assert.deepEqual(body.projectIds, ['p1']);
    assert.match(body.startDate, /\+0000$/);
    assert.match(body.endDate, /\+0000$/);
});

test('client：401 抛出带 status 的 DidaError', async () => {
    const fetchImpl = async () =>
        new Response(JSON.stringify({ error_description: 'token invalid' }), {
            status: 401,
        });
    const client = createDidaClient({ token: 'bad', fetchImpl });
    await assert.rejects(
        () => client.listProjects(),
        (e) => e.name === 'DidaError' && e.status === 401 && /token invalid/.test(e.message),
    );
});

test('client：listTags 走 GET /tag，带 Bearer', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return new Response(
            JSON.stringify([{ name: 'work', label: 'Work', sortOrder: 1 }]),
            { status: 200 },
        );
    };
    const client = createDidaClient({ token: 'tok', fetchImpl });
    const tags = await client.listTags();

    assert.equal(calls[0].url, 'https://api.dida365.com/open/v1/tag');
    assert.equal(calls[0].init.method, 'GET');
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
    assert.deepEqual(tags.map((t) => t.name), ['work']);
});

test('client.projectData：GET 清单任务，id 编码、Bearer', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify({ tasks: [{ id: 't1', title: '新名字' }] }), {
            status: 200,
        });
    };
    const client = createDidaClient({ token: 'tok', fetchImpl });
    const data = await client.projectData('p/1');
    assert.equal(
        calls[0].url,
        'https://api.dida365.com/open/v1/project/p%2F1/data',
    );
    assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
    assert.deepEqual(data.tasks, [{ id: 't1', title: '新名字' }]);

    const empty = await client.projectData('');
    assert.deepEqual(empty, {});
    assert.equal(calls.length, 1);
});

test('normalizeTags：value 用 name，label 只显示；去重并按 sortOrder 排', () => {
    const tags = normalizeTags([
        { name: 'study', label: 'Study', sortOrder: 2, color: '#abc' },
        { name: 'work', label: 'Work', sortOrder: 1 },
        { name: 'study', label: '重复', sortOrder: 9 },
        { label: '只有 label' },
        {},
    ]);
    assert.deepEqual(
        tags.map((t) => [t.name, t.label]),
        [
            ['work', 'Work'],
            ['study', 'Study'],
            ['只有 label', '只有 label'],
        ],
    );
});

test('fetchCompletedAll：窗口满 200 条时二分，按 id 去重', async () => {
    const full = Array.from({ length: COMPLETED_MAX }, (_, i) => ({ id: `full${i}` }));
    let calls = 0;

    const client = {
        async listCompleted({ from, to }) {
            calls += 1;
            const span = to.getTime() - from.getTime();
            if (span > 10 * 86400000) return full;
            return [{ id: `sub${calls}` }];
        },
    };

    const out = await fetchCompletedAll(client, {
        from: '2026-11-01',
        to: '2026-11-15',
        days: 30,
    });

    assert.equal(calls, 3);
    assert.deepEqual(
        out.map((t) => t.id).sort(),
        ['sub2', 'sub3'],
    );
});

test('client.listFocus：GET /focus、type / from / to 查询参数、Bearer', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
        calls.push({ url, init });
        return new Response(JSON.stringify([{ id: 'f1', type: 0 }]), {
            status: 200,
        });
    };

    const client = createDidaClient({ token: 'tok', fetchImpl });
    const records = await client.listFocus({
        from: new Date(Date.UTC(2026, 10, 30)),
        to: new Date(Date.UTC(2026, 10, 31)),
        type: 0,
    });

    assert.equal(records.length, 1);
    const last = calls.at(-1);
    const url = new URL(last.url);
    assert.equal(url.pathname, '/open/v1/focus');
    assert.equal(url.searchParams.get('type'), '0');
    assert.match(
        url.searchParams.get('from'),
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+0000$/,
    );
    assert.match(
        url.searchParams.get('to'),
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+0000$/,
    );
    assert.equal(last.init.method, 'GET');
    assert.equal(last.init.headers.Authorization, 'Bearer tok');
});

test('fetchFocusAll：番茄钟 / 正计时都查，30 天切窗，按 type:id 去重', async () => {
    const calls = [];
    const client = {
        async listFocus({ from, to, type }) {
            calls.push({ from, to, type });
            return [
                { id: `f${type}`, type: type },
                { id: 'shared', type: type },
            ];
        },
    };

    const { records, unsupportedTypes } = await fetchFocusAll(client, {
        from: '2026-11-01',
        to: '2026-12-15',
    });

    assert.equal(calls.length, 4); // 45 天 → 2 个窗口 × 2 种类型
    assert.deepEqual(unsupportedTypes, []);
    assert.equal(records.length, 4);
    assert.deepEqual(
        records.map((r) => `${r.type}:${r.id}`).sort(),
        ['0:f0', '0:shared', '1:f1', '1:shared'],
    );
});

test('fetchFocusAll：单个 type 404 不影响另一个；两个都 404 时标记 unsupported', async () => {
    const client = {
        async listFocus({ type }) {
            if (type === 1) {
                throw new DidaError('not found', { status: 404 });
            }
            return [{ id: 'f0', type: 0 }];
        },
    };
    const first = await fetchFocusAll(client, {
        from: '2026-11-01',
        to: '2026-11-02',
    });
    assert.equal(first.records.length, 1);
    assert.deepEqual(first.unsupportedTypes, [1]);

    const none = {
        async listFocus() {
            throw new DidaError('not found', { status: 404 });
        },
    };
    const second = await fetchFocusAll(none, {
        from: '2026-11-01',
        to: '2026-11-02',
    });
    assert.equal(second.records.length, 0);
    assert.deepEqual(second.unsupportedTypes, [0, 1]);
});
