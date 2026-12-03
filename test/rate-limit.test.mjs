import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    RATE_WINDOW,
    clientIp,
    enforceRateLimit,
    rateRule,
} from '../functions/_lib/rate-limit.mjs';

function fakeCache() {
    const m = new Map();
    return {
        async match(req) {
            return m.has(req.url) ? new Response(m.get(req.url)) : undefined;
        },
        async put(req, res) {
            m.set(req.url, await res.text());
        },
    };
}

const req = (method, ip) =>
    new Request('https://example.com/api/friends/state', {
        method,
        headers: ip ? { 'cf-connecting-ip': ip } : {},
    });

test('rateRule：写操作更严，读操作更宽', () => {
    assert.deepEqual(rateRule('GET'), { bucket: 'r', limit: 120 });
    assert.deepEqual(rateRule('HEAD'), { bucket: 'r', limit: 120 });
    assert.deepEqual(rateRule('POST'), { bucket: 'w', limit: 30 });
    assert.deepEqual(rateRule('PUT'), { bucket: 'w', limit: 30 });
    assert.deepEqual(rateRule('DELETE'), { bucket: 'w', limit: 30 });
});

test('clientIp：优先 cf-connecting-ip，其次 x-forwarded-for', () => {
    const h = (pairs) => new Headers(pairs);
    assert.equal(clientIp(h({ 'cf-connecting-ip': '1.2.3.4' })), '1.2.3.4');
    assert.equal(
        clientIp(h({ 'x-forwarded-for': '5.6.7.8, 9.9.9.9' })),
        '5.6.7.8',
    );
    assert.equal(clientIp(h({})), '');
});

test('enforceRateLimit：同一 IP 第 31 次写操作被拦', async () => {
    const cache = fakeCache();
    for (let i = 0; i < 30; i++) {
        assert.equal(await enforceRateLimit(req('POST', '1.2.3.4'), cache), null);
    }
    const hit = await enforceRateLimit(req('POST', '1.2.3.4'), cache);
    assert.deepEqual(hit, {
        bucket: 'w',
        limit: 30,
        retry: RATE_WINDOW,
    });

    // 换个 IP 不受影响
    assert.equal(await enforceRateLimit(req('POST', '5.6.7.8'), cache), null);
});

test('enforceRateLimit：读操作额度独立且更宽', async () => {
    const cache = fakeCache();
    for (let i = 0; i < 120; i++) {
        assert.equal(await enforceRateLimit(req('GET', '1.2.3.4'), cache), null);
    }
    assert.ok(await enforceRateLimit(req('GET', '1.2.3.4'), cache));
    // 读被限了，写还应该能走
    assert.equal(await enforceRateLimit(req('POST', '1.2.3.4'), cache), null);
});

test('enforceRateLimit：没有 Cache API 或没有 IP 时放行', async () => {
    assert.equal(await enforceRateLimit(req('POST', '1.2.3.4'), null), null);
    assert.equal(await enforceRateLimit(req('POST', ''), fakeCache()), null);
});