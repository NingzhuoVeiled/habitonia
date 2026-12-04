/**
 * /api/friends/* — Cloudflare Pages Function 适配层。
 *
 * 路由和校验都在 functions/_lib/friends-core.mjs；这里只把
 * Request / D1 binding 接进来，返回 JSON。
 */

import {
    createD1Store,
    ensureSchema,
    handleRequest,
} from '../../_lib/friends-core.mjs';
import { enforceRateLimit } from '../../_lib/rate-limit.mjs';

const HEADERS = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
};

/**
 * Capacitor 壳里的页面 origin 是 https://localhost（Android）或
 * capacitor://localhost（iOS）。浏览器和线上页面不需要 CORS 头，
 * 所以这里只对原生壳的 origin 放行。
 */
const NATIVE_ORIGINS = new Set([
    'https://localhost',
    'capacitor://localhost',
    'http://localhost',
]);

function corsHeaders(request) {
    const origin = request.headers.get('origin') ?? '';
    if (!NATIVE_ORIGINS.has(origin)) return {};
    return {
        'access-control-allow-origin': origin,
        'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS',
        'access-control-allow-headers': 'content-type, authorization',
        'access-control-max-age': '86400',
        vary: 'origin',
    };
}

export async function onRequest(context) {
    const { request, env } = context;
    const cors = corsHeaders(request);
    const json = (body, status = 200, extra = {}) =>
        new Response(JSON.stringify(body), {
            status,
            headers: { ...HEADERS, ...cors, ...extra },
        });

    // 预检不碰 D1，也不该被限流；直接回 204
    if (request.method === 'OPTIONS') {
        return new Response(null, {
            status: 204,
            headers: { ...HEADERS, ...cors },
        });
    }

    if (!env?.DB) {
        return json({ ok: false, error: 'D1 binding DB is not configured' }, 500);
    }

    // 先挡刷接口的：注册 / 加好友这类写操作 30 次/分，读 120 次/分
    const limited = await enforceRateLimit(request);
    if (limited) {
        return json({ ok: false, error: 'rate limited' }, 429, {
            'retry-after': String(limited.retry),
        });
    }

    try {
        await ensureSchema(env.DB);
    } catch (error) {
        return json(
            { ok: false, error: `D1 schema: ${error?.message || 'failed'}` },
            500,
        );
    }

    const url = new URL(request.url);
    let body = null;
    if (request.method !== 'GET' && request.method !== 'HEAD') {
        const length = Number(request.headers.get('content-length') ?? 0);
        if (length > 16_384) {
            return json({ ok: false, error: 'request too large' }, 413);
        }
        body = await request.json().catch(() => null);
    }

    const result = await handleRequest({
        method: request.method,
        path: url.pathname,
        headers: request.headers,
        body,
        store: createD1Store(env.DB),
    });
    return json(result.body, result.status);
}
