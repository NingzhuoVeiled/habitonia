/**
 * friends-api.mjs — 好友服务端的浏览器客户端。
 *
 * 只负责：注册、上传卡片、拉取 state、请求/接受/拒绝/移除。
 * secret 只存本机；网络失败时卡片进 outbox，下次启动补发。
 */

import {
    hashSecret,
    normalizeFriendCode,
    normalizeFriendName,
    randomSecret,
} from './core/friend-identity.mjs';

/**
 * 网页里走同源相对路径；Capacitor 壳的页面在 https://localhost，
 * 相对路径会打到本地 WebView 上，必须指向线上好友服务。
 */
const NATIVE_API = 'https://habitonia.pages.dev/api/friends';

function inNativeShell() {
    if (globalThis.Capacitor?.isNativePlatform?.()) return true;
    return (
        typeof location !== 'undefined' &&
        location.protocol === 'https:' &&
        (location.hostname === 'localhost' ||
            location.hostname === '127.0.0.1')
    );
}

export const FRIEND_API = inNativeShell() ? NATIVE_API : '/api/friends';
export const ME_KEY = 'lift:friend:me';
export const CACHE_KEY = 'lift:friend:cache';
export const OUTBOX_KEY = 'lift:friend:outbox';

export class FriendsError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'FriendsError';
        this.status = status;
    }
}

function readJson(read, key) {
    try {
        const raw = read(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

export function createFriendsClient({
    fetchImpl = (...args) => fetch(...args),
    storage = globalThis.localStorage,
    base = FRIEND_API,
    now = () => Date.now(),
} = {}) {
    const root = String(base ?? FRIEND_API).replace(/\/+$/, '');
    const read = (k) => {
        try {
            return storage.getItem(k);
        } catch {
            return null;
        }
    };
    const write = (k, v) => {
        try {
            storage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
        } catch {
            /* 配额满就算了，下次再写 */
        }
    };
    const remove = (k) => {
        try {
            storage.removeItem(k);
        } catch {
            /* ignore */
        }
    };

    function readMe() {
        const me = readJson(read, ME_KEY);
        if (!me || typeof me !== 'object') return null;
        const code = normalizeFriendCode(me.code);
        const secret = String(me.secret ?? '');
        const name = normalizeFriendName(me.name) || 'Me';
        if (!code || secret.length < 16) return null;
        return { code, secret, name };
    }

    function requireMe() {
        const me = readMe();
        if (!me) throw new FriendsError(401, 'not registered');
        return me;
    }

    async function call(method, path, { body, auth = true } = {}) {
        const me = auth ? requireMe() : null;
        const headers = { 'content-type': 'application/json' };
        if (me) headers.authorization = `Bearer ${me.secret}`;

        let res;
        try {
            res = await fetchImpl(`${root}${path}`, {
                method,
                headers,
                ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            });
        } catch (error) {
            throw new FriendsError(0, error?.message || 'network error');
        }

        let payload = null;
        try {
            payload = await res.json();
        } catch {
            /* 非 JSON 响应按 HTTP 状态处理 */
        }
        if (!res.ok || payload?.ok === false) {
            throw new FriendsError(
                res.status || 0,
                payload?.error || `HTTP ${res.status || 0}`,
            );
        }
        return payload ?? {};
    }

    return {
        me() {
            return readMe();
        },

        hasIdentity() {
            return !!readMe();
        },

        cachedState() {
            const cached = readJson(read, CACHE_KEY);
            if (!cached || !cached.state || typeof cached.state !== 'object') {
                return null;
            }
            return cached;
        },

        async register({ name, card } = {}) {
            const display = normalizeFriendName(name) || 'Me';
            if (!card) throw new FriendsError(400, 'card is required');

            const secret = randomSecret();
            const secretHash = await hashSecret(secret);
            const payload = await call('POST', '/register', {
                body: { name: display, card, secretHash },
                auth: false,
            });
            const code = normalizeFriendCode(payload.code);
            if (!code) throw new FriendsError(500, 'server returned an invalid code');

            const me = { code, secret, name: display };
            write(ME_KEY, me);
            remove(CACHE_KEY);
            return me;
        },

        setName(name) {
            const me = requireMe();
            const display = normalizeFriendName(name);
            if (!display) throw new FriendsError(400, 'name is required');
            const next = { ...me, name: display };
            write(ME_KEY, next);
            return next;
        },

        async fetchState() {
            const me = requireMe();
            const payload = await call('GET', `/${me.code}/state`);
            const { ok, ...state } = payload;
            const cached = {
                state: {
                    me: state.me ?? null,
                    friends: Array.isArray(state.friends) ? state.friends : [],
                    requests: Array.isArray(state.requests) ? state.requests : [],
                    sent: Array.isArray(state.sent) ? state.sent : [],
                },
                at: now(),
            };
            write(CACHE_KEY, cached);
            return cached.state;
        },

        async putCard(card) {
            const me = requireMe();
            try {
                const payload = await call('PUT', `/${me.code}/card`, {
                    body: { name: me.name, card },
                });
                remove(OUTBOX_KEY);
                return { ok: true, updatedAt: payload.updatedAt ?? now() };
            } catch (error) {
                if (error instanceof FriendsError && error.status === 0) {
                    write(OUTBOX_KEY, { card, at: now() });
                    return { ok: false, queued: true, error: error.message };
                }
                throw error;
            }
        },

        async flushOutbox() {
            const outbox = readJson(read, OUTBOX_KEY);
            if (!outbox?.card) return { ok: true, skipped: true };
            const me = readMe();
            if (!me) return { ok: false, error: 'not registered' };

            try {
                const payload = await call('PUT', `/${me.code}/card`, {
                    body: { name: me.name, card: outbox.card },
                });
                remove(OUTBOX_KEY);
                return { ok: true, updatedAt: payload.updatedAt ?? now() };
            } catch (error) {
                return {
                    ok: false,
                    error: error?.message || 'network error',
                    status: error?.status ?? 0,
                };
            }
        },

        async request(code) {
            const me = requireMe();
            const to = normalizeFriendCode(code);
            if (!to) throw new FriendsError(400, 'invalid friend code');
            if (to === me.code) throw new FriendsError(400, 'cannot add yourself');
            return call('POST', `/${me.code}/request`, { body: { to } });
        },

        async accept(code) {
            const me = requireMe();
            const from = normalizeFriendCode(code);
            if (!from) throw new FriendsError(400, 'invalid friend code');
            return call('POST', `/${me.code}/accept`, { body: { from } });
        },

        async decline(code) {
            const me = requireMe();
            const from = normalizeFriendCode(code);
            if (!from) throw new FriendsError(400, 'invalid friend code');
            return call('POST', `/${me.code}/decline`, { body: { from } });
        },

        async remove(code) {
            const me = requireMe();
            const friend = normalizeFriendCode(code);
            if (!friend) throw new FriendsError(400, 'invalid friend code');
            return call('DELETE', `/${me.code}/${friend}`);
        },

        async unregister() {
            const me = readMe();
            if (me) await call('DELETE', `/${me.code}`);
            remove(ME_KEY);
            remove(CACHE_KEY);
            remove(OUTBOX_KEY);
            return { ok: true };
        },

        clear() {
            remove(ME_KEY);
            remove(CACHE_KEY);
            remove(OUTBOX_KEY);
        },
    };
}
