import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    createMemoryStore,
    ensureSchema,
    handleRequest,
    hashSecret,
    normalizeCode,
    randomSecret,
} from '../functions/_lib/friends-core.mjs';

const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const NOW = 1_800_000_000_000;

function codeFor(n) {
    let s = '';
    for (let i = 0; i < 10; i++) {
        s = ALPHA[n % 32] + s;
        n = Math.floor(n / 32);
    }
    return s;
}

function makeFactory() {
    let n = 0;
    return () => codeFor(++n);
}

function card(name, xp = 100) {
    return {
        v: 1,
        name,
        updated: '2026-12-01T00:00:00.000Z',
        xp,
        dims: [{ name: '肉身', xp: 40 }],
        days: ['2026-11-30', '2026-12-01'],
        habits: [{ name: 'study', states: [1, 0], streak: 7 }],
    };
}

async function call(store, method, path, { body, secret, codeFactory } = {}) {
    return handleRequest({
        method,
        path,
        headers: secret ? { authorization: `Bearer ${secret}` } : {},
        body,
        store,
        now: NOW,
        codeFactory,
    });
}

async function register(store, name, secret, codeFactory, xp = 100) {
    const res = await call(store, 'POST', '/api/friends/register', {
        body: {
            name,
            card: card(name, xp),
            secretHash: await hashSecret(secret),
        },
        codeFactory,
    });
    assert.equal(res.status, 200);
    return res.body.code;
}

test('register：生成合法好友码，state 能用自己的 secret 读回', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const code = await register(store, 'Ning', 'secret-a', factory);

    assert.equal(code.length, 10);
    assert.equal(normalizeCode(code), code);
    for (const ch of code) assert.ok(ALPHA.includes(ch), code);

    const state = await call(store, 'GET', `/api/friends/${code}/state`, {
        secret: 'secret-a',
    });
    assert.equal(state.status, 200);
    assert.equal(state.body.me.code, code);
    assert.equal(state.body.me.name, 'Ning');
    assert.equal(state.body.friends.length, 0);
    assert.equal(state.body.requests.length, 0);
    assert.equal(state.body.sent.length, 0);
});

test('请求 → 接受：双方 state 里出现完整卡片', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    const sent = await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.body.status, 'pending');

    const aAfter = await call(store, 'GET', `/api/friends/${a}/state`, {
        secret: 'secret-a',
    });
    assert.equal(aAfter.body.sent.length, 1);
    assert.equal(aAfter.body.sent[0].code, b);

    const bBefore = await call(store, 'GET', `/api/friends/${b}/state`, {
        secret: 'secret-b',
    });
    assert.equal(bBefore.body.requests.length, 1);
    assert.equal(bBefore.body.requests[0].code, a);
    assert.equal(bBefore.body.requests[0].preview.name, 'A');
    assert.equal(bBefore.body.requests[0].preview.habits, undefined);
    assert.equal(bBefore.body.requests[0].preview.days, undefined);

    const accepted = await call(store, 'POST', `/api/friends/${b}/accept`, {
        body: { from: a },
        secret: 'secret-b',
    });
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.status, 'accepted');

    for (const [me, secret, friend] of [
        [a, 'secret-a', b],
        [b, 'secret-b', a],
    ]) {
        const state = await call(store, 'GET', `/api/friends/${me}/state`, {
            secret,
        });
        assert.equal(state.body.friends.length, 1);
        assert.equal(state.body.friends[0].code, friend);
        assert.equal(state.body.friends[0].card.habits[0].name, 'study');
        assert.equal(state.body.requests.length, 0);
        assert.equal(state.body.sent.length, 0);
    }
});

test('互相请求：第二个人请求时直接视为接受', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    const res = await call(store, 'POST', `/api/friends/${b}/request`, {
        body: { to: a },
        secret: 'secret-b',
    });

    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'accepted');
    assert.equal(res.body.friend.code, a);

    for (const [me, secret] of [
        [a, 'secret-a'],
        [b, 'secret-b'],
    ]) {
        const state = await call(store, 'GET', `/api/friends/${me}/state`, {
            secret,
        });
        assert.equal(state.body.friends.length, 1);
        assert.equal(state.body.requests.length, 0);
        assert.equal(state.body.sent.length, 0);
    }
});

test('拒绝：请求消失，双方都不是好友', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    const res = await call(store, 'POST', `/api/friends/${b}/decline`, {
        body: { from: a },
        secret: 'secret-b',
    });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'declined');

    for (const [me, secret] of [
        [a, 'secret-a'],
        [b, 'secret-b'],
    ]) {
        const state = await call(store, 'GET', `/api/friends/${me}/state`, {
            secret,
        });
        assert.equal(state.body.friends.length, 0);
        assert.equal(state.body.requests.length, 0);
        assert.equal(state.body.sent.length, 0);
    }
});

test('鉴权：错 secret / 没 secret 都读不到', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);

    for (const headers of [{ authorization: 'Bearer wrong' }, {}]) {
        const res = await handleRequest({
            method: 'GET',
            path: `/api/friends/${a}/state`,
            headers,
            store,
            now: NOW,
        });
        assert.equal(res.status, 401);
    }

    const update = await call(store, 'PUT', `/api/friends/${a}/card`, {
        body: { name: 'A', card: card('A', 200) },
        secret: 'wrong',
    });
    assert.equal(update.status, 401);
});

test('请求边界：自己、未知好友码、已经是好友', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    const self = await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: a },
        secret: 'secret-a',
    });
    assert.equal(self.status, 400);

    const unknown = await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: codeFor(999) },
        secret: 'secret-a',
    });
    assert.equal(unknown.status, 404);

    await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    await call(store, 'POST', `/api/friends/${b}/accept`, {
        body: { from: a },
        secret: 'secret-b',
    });

    const again = await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.status, 'friends');
});

test('坏卡片：字段缺失 400，超过 8KB 413', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();

    const missing = await call(store, 'POST', '/api/friends/register', {
        body: {
            name: 'A',
            card: { v: 1 },
            secretHash: await hashSecret('secret-a'),
        },
        codeFactory: factory,
    });
    assert.equal(missing.status, 400);

    const huge = await call(store, 'POST', '/api/friends/register', {
        body: {
            name: 'A',
            card: { ...card('A'), blob: 'x'.repeat(9000) },
            secretHash: await hashSecret('secret-a'),
        },
        codeFactory: factory,
    });
    assert.equal(huge.status, 413);
});

test('更新卡片：接受后对方看到新的名字和经验', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    await call(store, 'POST', `/api/friends/${b}/accept`, {
        body: { from: a },
        secret: 'secret-b',
    });

    const res = await call(store, 'PUT', `/api/friends/${a}/card`, {
        body: { name: 'A2', card: card('A2', 250) },
        secret: 'secret-a',
    });
    assert.equal(res.status, 200);

    const state = await call(store, 'GET', `/api/friends/${b}/state`, {
        secret: 'secret-b',
    });
    assert.equal(state.body.friends[0].name, 'A2');
    assert.equal(state.body.friends[0].card.xp, 250);
    assert.equal(state.body.friends[0].updatedAt, NOW);
});

test('移除好友 / 注销：双向清理，注销后原 secret 失效', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);
    const b = await register(store, 'B', 'secret-b', factory);

    await call(store, 'POST', `/api/friends/${a}/request`, {
        body: { to: b },
        secret: 'secret-a',
    });
    await call(store, 'POST', `/api/friends/${b}/accept`, {
        body: { from: a },
        secret: 'secret-b',
    });

    const removed = await call(store, 'DELETE', `/api/friends/${a}/${b}`, {
        secret: 'secret-a',
    });
    assert.equal(removed.status, 200);

    let state = await call(store, 'GET', `/api/friends/${b}/state`, {
        secret: 'secret-b',
    });
    assert.equal(state.body.friends.length, 0);

    const deleted = await call(store, 'DELETE', `/api/friends/${b}`, {
        secret: 'secret-b',
    });
    assert.equal(deleted.status, 200);

    const gone = await call(store, 'GET', `/api/friends/${b}/state`, {
        secret: 'secret-b',
    });
    assert.equal(gone.status, 404);
});

test('好友码和 secret 的格式校验', async () => {
    const store = createMemoryStore();
    const factory = makeFactory();
    const a = await register(store, 'A', 'secret-a', factory);

    assert.equal(normalizeCode(''), '');
    assert.equal(normalizeCode('abc-def-ghjk'), 'ABCDEFGHJK');
    assert.equal(normalizeCode('ABC'), '');
    assert.equal(normalizeCode('ABCDEFGHI0'), ''); // I / 0 不在字母表里
    assert.equal(normalizeCode('abcdefghjk'), 'ABCDEFGHJK');

    const state = await call(store, 'GET', `/api/friends/${a}/state`, {
        secret: 'secret-a',
    });
    assert.equal(state.status, 200);

    const secret = randomSecret();
    assert.equal(typeof secret, 'string');
    assert.ok(secret.length >= 40);
    assert.equal(await hashSecret('x'), await hashSecret('x'));
    assert.notEqual(await hashSecret('x'), await hashSecret('y'));
});

test('ensureSchema：首次请求建表，后续不再重复执行', async () => {
    let calls = 0;
    const seen = [];
    const db = {
        prepare: (sql) => ({
            run: async () => {
                calls += 1;
                seen.push(sql);
            },
        }),
    };

    await ensureSchema(db);
    await ensureSchema(db);
    assert.equal(calls, 5);
    assert.ok(seen.some((sql) => /CREATE TABLE IF NOT EXISTS users/.test(sql)));
    assert.ok(seen.some((sql) => /CREATE TABLE IF NOT EXISTS requests/.test(sql)));
});
