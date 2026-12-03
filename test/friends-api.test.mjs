import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    CACHE_KEY,
    FriendsError,
    ME_KEY,
    OUTBOX_KEY,
    createFriendsClient,
} from '../web/friends-api.mjs';
import {
    hashSecret,
    normalizeFriendCode,
    normalizeFriendName,
    randomSecret,
} from '../web/core/friend-identity.mjs';

function memStore() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        removeItem: (k) => m.delete(k),
        key: (i) => [...m.keys()][i] ?? null,
        get length() {
            return m.size;
        },
        raw: m,
    };
}

function fakeFetch(handler) {
    const calls = [];
    return {
        calls,
        fetchImpl: async (url, init) => {
            calls.push({ url, init });
            const result = await handler(url, init);
            if (result instanceof Error) throw result;
            return {
                ok: result.status === undefined || result.status < 400,
                status: result.status ?? 200,
                json: async () => result.body,
            };
        },
    };
}

const ME = { code: 'ABCDEFGHJK', secret: 's'.repeat(43), name: 'Ning' };

function clientWith(storage, handler) {
    const fake = fakeFetch(handler);
    const client = createFriendsClient({
        storage,
        fetchImpl: fake.fetchImpl,
        base: 'https://x.test/api/friends',
        now: () => 42,
    });
    return { client, calls: fake.calls };
}

test('身份工具：好友码归一化、名字截断、secret 哈希稳定', async () => {
    assert.equal(normalizeFriendCode('abc-def-ghjk'), 'ABCDEFGHJK');
    assert.equal(normalizeFriendCode('ABCDEFGHI0'), '');
    assert.equal(normalizeFriendName('  Ning\n Zhu  '), 'Ning Zhu');
    assert.equal(normalizeFriendName('x'.repeat(50)).length, 24);

    const secret = randomSecret();
    assert.ok(secret.length >= 40);
    assert.match(await hashSecret(secret), /^[0-9a-f]{64}$/);
    assert.equal(await hashSecret(secret), await hashSecret(secret));
});

test('register：生成 secret，只把 hash 发给服务端，成功后存本机', async () => {
    const storage = memStore();
    const { client, calls } = clientWith(storage, () => ({
        body: { ok: true, code: 'ABCDEFGHJK' },
    }));

    const me = await client.register({
        name: 'Ning',
        card: { v: 1, name: 'Ning' },
    });

    assert.deepEqual(me, { code: 'ABCDEFGHJK', name: 'Ning', secret: me.secret });
    assert.ok(me.secret.length >= 40);
    assert.deepEqual(JSON.parse(storage.getItem(ME_KEY)), me);

    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/friends\/register$/);
    assert.equal(calls[0].init.method, 'POST');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.name, 'Ning');
    assert.deepEqual(body.card, { v: 1, name: 'Ning' });
    assert.equal(body.secretHash, await hashSecret(me.secret));
});

test('fetchState：带 Bearer，写缓存；cachedState 能读回', async () => {
    const storage = memStore();
    storage.setItem(ME_KEY, JSON.stringify(ME));
    const state = {
        me: { code: ME.code, name: ME.name, card: {}, updatedAt: 1 },
        friends: [{ code: 'BCDEFGHJKL', name: 'B', card: {}, updatedAt: 2 }],
        requests: [],
        sent: [],
    };
    const { client, calls } = clientWith(storage, () => ({
        body: { ok: true, ...state },
    }));

    const got = await client.fetchState();
    assert.deepEqual(got, state);
    assert.match(calls[0].url, new RegExp(`/api/friends/${ME.code}/state$`));
    assert.equal(calls[0].init.headers.authorization, `Bearer ${ME.secret}`);

    const cached = client.cachedState();
    assert.deepEqual(cached.state, state);
    assert.equal(cached.at, 42);
});

test('putCard：成功就清 outbox；网络失败先排队，恢复后能补发', async () => {
    const storage = memStore();
    storage.setItem(ME_KEY, JSON.stringify(ME));

    let fail = false;
    const { client, calls } = clientWith(storage, (url, init) => {
        if (fail) return new TypeError('Failed to fetch');
        return { body: { ok: true, updatedAt: 99 } };
    });

    const card = { v: 1, name: 'Ning', xp: 10 };
    const ok = await client.putCard(card);
    assert.equal(ok.ok, true);
    assert.equal(calls[0].init.method, 'PUT');
    assert.match(calls[0].url, new RegExp(`/api/friends/${ME.code}/card$`));
    assert.equal(storage.getItem(OUTBOX_KEY), null);

    fail = true;
    const queued = await client.putCard({ ...card, xp: 20 });
    assert.equal(queued.ok, false);
    assert.equal(queued.queued, true);
    assert.ok(storage.getItem(OUTBOX_KEY));

    fail = false;
    const flushed = await client.flushOutbox();
    assert.equal(flushed.ok, true);
    assert.equal(storage.getItem(OUTBOX_KEY), null);
});

test('request / accept / decline / remove：路径、方法和 body 正确', async () => {
    const storage = memStore();
    storage.setItem(ME_KEY, JSON.stringify(ME));
    const { client, calls } = clientWith(storage, (url, init) => {
        if (url.endsWith('/request')) return { body: { ok: true, status: 'pending' } };
        if (url.endsWith('/accept')) return { body: { ok: true, status: 'accepted' } };
        if (url.endsWith('/decline')) return { body: { ok: true, status: 'declined' } };
        return { body: { ok: true, status: 'removed' } };
    });

    const req = await client.request('bcde-fghj-kl');
    assert.equal(req.status, 'pending');

    await client.accept('BCDEFGHJKL');
    await client.decline('BCDEFGHJKL');
    await client.remove('BCDEFGHJKL');

    const [r1, r2, r3, r4] = calls;
    assert.equal(r1.init.method, 'POST');
    assert.equal(r1.init.body, JSON.stringify({ to: 'BCDEFGHJKL' }));
    assert.equal(r2.init.body, JSON.stringify({ from: 'BCDEFGHJKL' }));
    assert.equal(r3.init.body, JSON.stringify({ from: 'BCDEFGHJKL' }));
    assert.equal(r4.init.method, 'DELETE');
    assert.match(r4.url, /\/api\/friends\/ABCDEFGHJK\/BCDEFGHJKL$/);
});

test('HTTP 401 抛 FriendsError，不静默吞掉', async () => {
    const storage = memStore();
    storage.setItem(ME_KEY, JSON.stringify(ME));
    const { client } = clientWith(storage, () => ({
        status: 401,
        body: { ok: false, error: 'invalid secret' },
    }));

    await assert.rejects(
        () => client.fetchState(),
        (err) => err instanceof FriendsError && err.status === 401 && /secret/.test(err.message),
    );
});

test('unregister：注销后清掉本机身份和缓存', async () => {
    const storage = memStore();
    storage.setItem(ME_KEY, JSON.stringify(ME));
    storage.setItem(CACHE_KEY, JSON.stringify({ state: {}, at: 1 }));
    const { client } = clientWith(storage, () => ({
        body: { ok: true, status: 'deleted' },
    }));

    await client.unregister();
    assert.equal(storage.getItem(ME_KEY), null);
    assert.equal(storage.getItem(CACHE_KEY), null);
    assert.equal(client.me(), null);
});

test('没有身份时直接报错，不发请求', async () => {
    const storage = memStore();
    const { client, calls } = clientWith(storage, () => ({ body: { ok: true } }));

    assert.equal(client.me(), null);
    await assert.rejects(() => client.fetchState(), /not registered/i);
    assert.equal(calls.length, 0);
});
