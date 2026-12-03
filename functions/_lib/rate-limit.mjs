/**
 * rate-limit.mjs — 好友 Function 的按 IP 限流。
 *
 * pages.dev 不是一个可以挂 WAF 规则的 zone，所以在 Function 里做：
 * 用 Cache API 记 60 秒窗口的计数。缓存是每个机房各一份，属于尽力而为，
 * 但足以挡住单机脚本和意外循环，成本为零、不占 D1 额度。
 *
 * 读和写分开计数：注册 / 加好友这类写操作更贵，限制更严。
 */

export const RATE_WINDOW = 60; // 秒

/** 方法 → 限流桶和额度 */
export function rateRule(method) {
    const write = !/^(GET|HEAD)$/i.test(String(method ?? 'GET'));
    return write
        ? { bucket: 'w', limit: 30 }
        : { bucket: 'r', limit: 120 };
}

/** Cloudflare 会带 cf-connecting-ip；本地 / 代理环境退回 x-forwarded-for */
export function clientIp(headers) {
    const ip =
        headers.get('cf-connecting-ip') ||
        headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
        '';
    return String(ip).trim();
}

/**
 * 超限返回 { bucket, limit, retry }，放行返回 null。
 * cache 默认用当前环境的 caches.default；没有 Cache API 时直接放行。
 */
export async function enforceRateLimit(
    request,
    cache = globalThis.caches?.default,
) {
    const rule = rateRule(request.method);
    const ip = clientIp(request.headers);
    if (!ip || !cache) return null;

    const key = new Request(
        `https://rate.habitonia.internal/${rule.bucket}/${encodeURIComponent(ip)}`,
    );

    let count = 0;
    try {
        const hit = await cache.match(key);
        if (hit) count = Number(await hit.text()) || 0;
    } catch {
        return null; // 缓存读不了就放行，别把正常用户挡在外面
    }

    if (count >= rule.limit) return { ...rule, retry: RATE_WINDOW };

    try {
        await cache.put(
            key,
            new Response(String(count + 1), {
                headers: { 'cache-control': `max-age=${RATE_WINDOW}` },
            }),
        );
    } catch {
        /* 计数写失败就放行 */
    }
    return null;
}