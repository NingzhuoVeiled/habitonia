import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    COMPLETED_MAX,
    createDidaClient,
    dayWindows,
    didaDate,
    fetchCompletedAll,
    fromDidaTime,
    localDateTime,
    localDayStart,
} from '../web/core/dida-api.mjs';

test('didaDate：UTC +0000 格式', () => {
    const d = new Date(Date.UTC(2026, 10, 30, 6, 5, 4, 7));
    assert.equal(didaDate(d), '2026-11-30T06:05:04.007+0000');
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
