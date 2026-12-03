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

function json(body, status = 200, extra = {}) {
    return new Response(JSON.stringify(body), {
        status,
        headers: { ...HEADERS, ...extra },
    });
}

export async function onRequest(context) {
    const { request, env } = context;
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
