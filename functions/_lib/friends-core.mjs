/**
 * friends-core.mjs — 好友服务端的纯逻辑。
 *
 * 只存好友卡和关系，不存习惯日志。文件分两层：
 *  - createMemoryStore()：测试用，行为必须和 D1 版一致；
 *  - createD1Store(db)：Cloudflare D1 实现；
 *  - handleRequest()：路由 / 鉴权 / 校验，两个 store 共用。
 *
 * 好友卡由客户端自己生成，服务端只做边界检查和转发。
 */

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 10;
export const MAX_NAME = 24;
export const MAX_CARD_BYTES = 8192;
export const MAX_FRIENDS = 50;
export const MAX_REQUESTS = 50;

const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
const SECRET_HASH_RE = /^[0-9a-f]{64}$/i;
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * D1 schema。server/schema.sql 是同一份的副本；这里让首次请求自动建表，
 * 少一步手工 execute。CREATE TABLE IF NOT EXISTS 每个 isolate 只会跑一次。
 */
const SCHEMA_STATEMENTS = [
    `CREATE TABLE IF NOT EXISTS users (
        code TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        secret_hash TEXT NOT NULL,
        card TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS friends (
        a TEXT NOT NULL,
        b TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (a, b)
    )`,
    `CREATE INDEX IF NOT EXISTS friends_b ON friends (b)`,
    `CREATE TABLE IF NOT EXISTS requests (
        to_code TEXT NOT NULL,
        from_code TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (to_code, from_code)
    )`,
    `CREATE INDEX IF NOT EXISTS requests_from ON requests (from_code)`,
];

let schemaPromise = null;

/** 首次请求时建表；失败后下次请求重试 */
export function ensureSchema(db) {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            for (const sql of SCHEMA_STATEMENTS) {
                await db.prepare(sql).run();
            }
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    return schemaPromise;
}

class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.name = 'HttpError';
        this.status = status;
    }
}

/* ───────────── 编码 / 加密 ───────────── */

export function randomCode() {
    const bytes = new Uint8Array(CODE_LENGTH);
    crypto.getRandomValues(bytes);
    let out = '';
    for (const byte of bytes) out += CODE_ALPHABET[byte & 31];
    return out;
}

export function randomSecret() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    return base64url(bytes);
}

function base64url(bytes) {
    let bin = '';
    for (const byte of bytes) bin += String.fromCharCode(byte);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export async function hashSecret(secret) {
    const data = new TextEncoder().encode(String(secret ?? ''));
    const digest = await crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
}

function sameHash(a, b) {
    const left = String(a ?? '');
    const right = String(b ?? '');
    if (left.length !== right.length) return false;
    let out = 0;
    for (let i = 0; i < left.length; i++) {
        out |= left.charCodeAt(i) ^ right.charCodeAt(i);
    }
    return out === 0;
}

/* ───────────── 输入校验 ───────────── */

export function normalizeCode(value) {
    const code = String(value ?? '')
        .replace(/[\s-]/g, '')
        .toUpperCase();
    return CODE_RE.test(code) ? code : '';
}

export function normalizeName(value) {
    return String(value ?? '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_NAME);
}

function isIsoDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''))) return false;
    const [y, m, d] = String(value).split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return (
        dt.getUTCFullYear() === y &&
        dt.getUTCMonth() === m - 1 &&
        dt.getUTCDate() === d
    );
}

/** 服务端只做结构校验；真正的展示前客户端还会用 parseFriendCard 再验一次 */
function validateCard(input) {
    let text;
    if (typeof input === 'string') {
        text = input;
    } else if (input && typeof input === 'object') {
        try {
            text = JSON.stringify(input);
        } catch {
            throw new HttpError(400, 'card is not JSON');
        }
    } else {
        throw new HttpError(400, 'card is required');
    }

    const bytes = new TextEncoder().encode(text).length;
    if (bytes > MAX_CARD_BYTES) throw new HttpError(413, 'card too large');

    let card;
    try {
        card = JSON.parse(text);
    } catch {
        throw new HttpError(400, 'card is not valid JSON');
    }
    if (!card || typeof card !== 'object' || Array.isArray(card)) {
        throw new HttpError(400, 'card must be an object');
    }
    if (Number(card.v) !== 1) throw new HttpError(400, 'unsupported card version');
    if (!normalizeName(card.name) || String(card.name).trim().length > MAX_NAME) {
        throw new HttpError(400, 'card name is required');
    }
    if (typeof card.updated !== 'string') {
        throw new HttpError(400, 'card updated is required');
    }
    if (!Number.isFinite(Number(card.xp)) || Number(card.xp) < 0) {
        throw new HttpError(400, 'card xp is invalid');
    }
    if (!Array.isArray(card.dims) || !Array.isArray(card.habits)) {
        throw new HttpError(400, 'card dims and habits must be arrays');
    }
    if (card.dims.length > 12) throw new HttpError(400, 'too many dimensions');
    if (!Array.isArray(card.days) || card.days.length === 0 || card.days.length > 31) {
        throw new HttpError(400, 'card days must be 1–31');
    }
    for (let i = 0; i < card.days.length; i++) {
        if (!isIsoDate(card.days[i])) throw new HttpError(400, 'card has an invalid day');
        if (i > 0 && card.days[i] <= card.days[i - 1]) {
            throw new HttpError(400, 'card days must be ascending');
        }
    }
    if (card.habits.length > 50) throw new HttpError(400, 'too many habits');
    const seenHabits = new Set();
    for (const habit of card.habits) {
        if (!habit || typeof habit.name !== 'string' || !habit.name.trim()) {
            throw new HttpError(400, 'habit name is required');
        }
        const habitName = habit.name.trim();
        if (seenHabits.has(habitName)) {
            throw new HttpError(400, 'duplicate habit');
        }
        seenHabits.add(habitName);
        if (!Array.isArray(habit.states) || habit.states.length !== card.days.length) {
            throw new HttpError(400, 'habit states must match days');
        }
        if (!habit.states.every((s) => [0, 1, 2, 3].includes(Number(s)))) {
            throw new HttpError(400, 'habit state is invalid');
        }
        if (!Number.isFinite(Number(habit.streak)) || Number(habit.streak) < 0) {
            throw new HttpError(400, 'habit streak is invalid');
        }
    }
    for (const dim of card.dims) {
        if (!dim || !String(dim.name ?? '').trim()) {
            throw new HttpError(400, 'dimension name is required');
        }
        if (!Number.isFinite(Number(dim.xp)) || Number(dim.xp) < 0) {
            throw new HttpError(400, 'dimension xp is invalid');
        }
    }
    return { text: JSON.stringify(card), card };
}

function parseCardText(text) {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
}

function previewOf(cardText) {
    const card = parseCardText(cardText);
    if (!card) return { v: 1, name: '', updated: '', xp: 0, dims: [] };
    return {
        v: card.v,
        name: card.name,
        updated: card.updated,
        xp: card.xp,
        dims: card.dims,
    };
}

function publicUser(user) {
    return {
        code: user.code,
        name: user.name,
        card: parseCardText(user.card),
        updatedAt: user.updatedAt,
    };
}

/* ───────────── 内存 store（测试） ───────────── */

const key = (a, b) => `${a}\u0000${b}`;

export function createMemoryStore() {
    const users = new Map();
    const friends = new Set();
    const requests = new Map(); // key(to, from) -> at

    function friendCodes(code) {
        const out = new Set();
        for (const pair of friends) {
            const [a, b] = pair.split('\u0000');
            if (a === code) out.add(b);
            if (b === code) out.add(a);
        }
        return [...out];
    }

    return {
        async createUser(user) {
            users.set(user.code, { ...user });
            return true;
        },
        async getUser(code) {
            const user = users.get(code);
            return user ? { ...user } : null;
        },
        async getUsers(codes) {
            return (codes ?? [])
                .map((code) => users.get(code))
                .filter(Boolean)
                .map((user) => ({ ...user }));
        },
        async updateCard(code, { name, card, updatedAt }) {
            const user = users.get(code);
            if (!user) return false;
            user.name = name;
            user.card = card;
            user.updatedAt = updatedAt;
            return true;
        },
        async areFriends(a, b) {
            return friends.has(key(a, b)) || friends.has(key(b, a));
        },
        async listFriends(code) {
            return friendCodes(code);
        },
        async getRequest(to, from) {
            const at = requests.get(key(to, from));
            return at === undefined ? null : { to, from, at };
        },
        async addRequest(to, from, at) {
            if (to === from) return { status: 'self' };
            if (!users.has(to)) return { status: 'no-target' };
            if (friends.has(key(to, from)) || friends.has(key(from, to))) {
                return { status: 'friends' };
            }
            if (requests.has(key(to, from))) return { status: 'pending' };

            const reverse = requests.get(key(from, to));
            if (reverse !== undefined) {
                if (
                    friendCodes(to).length >= MAX_FRIENDS ||
                    friendCodes(from).length >= MAX_FRIENDS
                ) {
                    return { status: 'limit' };
                }
                friends.add(key(to, from));
                friends.add(key(from, to));
                requests.delete(key(from, to));
                return { status: 'accepted' };
            }

            let pending = 0;
            for (const k of requests.keys()) {
                if (k.startsWith(`${to}\u0000`)) pending += 1;
            }
            if (pending >= MAX_REQUESTS) return { status: 'limit' };

            requests.set(key(to, from), at);
            return { status: 'pending' };
        },
        async accept(to, from) {
            if (!requests.has(key(to, from))) return false;
            friends.add(key(to, from));
            friends.add(key(from, to));
            requests.delete(key(to, from));
            return true;
        },
        async decline(to, from) {
            return requests.delete(key(to, from));
        },
        async listRequests(code) {
            const out = [];
            for (const [pair, at] of requests) {
                const [to, from] = pair.split('\u0000');
                if (to === code) out.push({ code: from, at });
            }
            return out.sort((a, b) => b.at - a.at);
        },
        async listSent(code) {
            const out = [];
            for (const [pair, at] of requests) {
                const [to, from] = pair.split('\u0000');
                if (from === code) out.push({ code: to, at });
            }
            return out.sort((a, b) => b.at - a.at);
        },
        async removeFriend(a, b) {
            friends.delete(key(a, b));
            friends.delete(key(b, a));
            return true;
        },
        async deleteUser(code) {
            users.delete(code);
            for (const pair of [...friends]) {
                const [a, b] = pair.split('\u0000');
                if (a === code || b === code) friends.delete(pair);
            }
            for (const pair of [...requests.keys()]) {
                const [to, from] = pair.split('\u0000');
                if (to === code || from === code) requests.delete(pair);
            }
            return true;
        },
    };
}

/* ───────────── D1 store ───────────── */

export function createD1Store(db) {
    return {
        async createUser(user) {
            await db
                .prepare(
                    `INSERT INTO users (code, name, secret_hash, card, updated_at, created_at)
                     VALUES (?, ?, ?, ?, ?, ?)`,
                )
                .bind(
                    user.code,
                    user.name,
                    user.secretHash,
                    user.card,
                    user.updatedAt,
                    user.createdAt,
                )
                .run();
            return true;
        },
        async getUser(code) {
            return db
                .prepare(
                    `SELECT code, name, secret_hash AS secretHash, card,
                            updated_at AS updatedAt, created_at AS createdAt
                     FROM users WHERE code = ?`,
                )
                .bind(code)
                .first();
        },
        async getUsers(codes) {
            const list = (codes ?? []).filter(Boolean);
            if (list.length === 0) return [];
            const marks = list.map(() => '?').join(',');
            const { results } = await db
                .prepare(
                    `SELECT code, name, secret_hash AS secretHash, card,
                            updated_at AS updatedAt, created_at AS createdAt
                     FROM users WHERE code IN (${marks})`,
                )
                .bind(...list)
                .all();
            return results ?? [];
        },
        async updateCard(code, { name, card, updatedAt }) {
            const res = await db
                .prepare(
                    `UPDATE users SET name = ?, card = ?, updated_at = ?
                     WHERE code = ?`,
                )
                .bind(name, card, updatedAt, code)
                .run();
            return (res?.meta?.changes ?? 1) > 0;
        },
        async areFriends(a, b) {
            const row = await db
                .prepare(
                    `SELECT 1 AS ok FROM friends
                     WHERE (a = ? AND b = ?) OR (a = ? AND b = ?) LIMIT 1`,
                )
                .bind(a, b, b, a)
                .first();
            return !!row;
        },
        async listFriends(code) {
            const { results } = await db
                .prepare(
                    `SELECT b AS code FROM friends WHERE a = ?
                     UNION
                     SELECT a AS code FROM friends WHERE b = ?`,
                )
                .bind(code, code)
                .all();
            return (results ?? []).map((row) => row.code);
        },
        async getRequest(to, from) {
            const row = await db
                .prepare(
                    `SELECT to_code AS "to", from_code AS "from", created_at AS at
                     FROM requests WHERE to_code = ? AND from_code = ?`,
                )
                .bind(to, from)
                .first();
            return row ?? null;
        },
        async addRequest(to, from, at) {
            if (to === from) return { status: 'self' };
            const target = await this.getUser(to);
            if (!target) return { status: 'no-target' };
            if (await this.areFriends(to, from)) return { status: 'friends' };
            if (await this.getRequest(to, from)) return { status: 'pending' };

            const reverse = await this.getRequest(from, to);
            if (reverse) {
                if (
                    (await this.countFriends(to)) >= MAX_FRIENDS ||
                    (await this.countFriends(from)) >= MAX_FRIENDS
                ) {
                    return { status: 'limit' };
                }
                await this.accept(to, from, at);
                return { status: 'accepted' };
            }

            if ((await this.countRequests(to)) >= MAX_REQUESTS) {
                return { status: 'limit' };
            }

            await db
                .prepare(
                    `INSERT OR IGNORE INTO requests (to_code, from_code, created_at)
                     VALUES (?, ?, ?)`,
                )
                .bind(to, from, at)
                .run();
            return { status: 'pending' };
        },
        async accept(to, from, at) {
            if (!(await this.getRequest(to, from))) return false;
            await db.batch([
                db
                    .prepare(
                        `INSERT OR IGNORE INTO friends (a, b, created_at) VALUES (?, ?, ?)`,
                    )
                    .bind(to, from, at),
                db
                    .prepare(
                        `INSERT OR IGNORE INTO friends (a, b, created_at) VALUES (?, ?, ?)`,
                    )
                    .bind(from, to, at),
                db
                    .prepare(
                        `DELETE FROM requests WHERE to_code = ? AND from_code = ?`,
                    )
                    .bind(to, from),
            ]);
            return true;
        },
        async decline(to, from) {
            const res = await db
                .prepare(
                    `DELETE FROM requests WHERE to_code = ? AND from_code = ?`,
                )
                .bind(to, from)
                .run();
            return (res?.meta?.changes ?? 0) > 0;
        },
        async listRequests(code) {
            const { results } = await db
                .prepare(
                    `SELECT from_code AS code, created_at AS at
                     FROM requests WHERE to_code = ?
                     ORDER BY created_at DESC`,
                )
                .bind(code)
                .all();
            return results ?? [];
        },
        async listSent(code) {
            const { results } = await db
                .prepare(
                    `SELECT to_code AS code, created_at AS at
                     FROM requests WHERE from_code = ?
                     ORDER BY created_at DESC`,
                )
                .bind(code)
                .all();
            return results ?? [];
        },
        async removeFriend(a, b) {
            await db
                .prepare(
                    `DELETE FROM friends
                     WHERE (a = ? AND b = ?) OR (a = ? AND b = ?)`,
                )
                .bind(a, b, b, a)
                .run();
            return true;
        },
        async deleteUser(code) {
            await db.batch([
                db.prepare(`DELETE FROM friends WHERE a = ? OR b = ?`).bind(code, code),
                db
                    .prepare(`DELETE FROM requests WHERE to_code = ? OR from_code = ?`)
                    .bind(code, code),
                db.prepare(`DELETE FROM users WHERE code = ?`).bind(code),
            ]);
            return true;
        },
        async countRequests(to) {
            const row = await db
                .prepare(`SELECT COUNT(*) AS n FROM requests WHERE to_code = ?`)
                .bind(to)
                .first();
            return Number(row?.n ?? 0);
        },
        async countFriends(code) {
            const row = await db
                .prepare(`SELECT COUNT(*) AS n FROM friends WHERE a = ?`)
                .bind(code)
                .first();
            return Number(row?.n ?? 0);
        },
    };
}

/* ───────────── 路由 ───────────── */

function headerValue(headers, name) {
    if (!headers) return '';
    if (typeof headers.get === 'function') return headers.get(name) ?? '';
    const wanted = name.toLowerCase();
    const found = Object.keys(headers).find((k) => k.toLowerCase() === wanted);
    return found ? String(headers[found]) : '';
}

function parseJsonBody(body) {
    if (body == null) return {};
    if (typeof body === 'string') {
        try {
            const parsed = JSON.parse(body);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            throw new HttpError(400, 'body is not valid JSON');
        }
    }
    return body;
}

const ok = (body) => ({ status: 200, body: { ok: true, ...body } });
const fail = (status, error) => ({ status, body: { ok: false, error } });

async function authenticate(store, code, headers) {
    const user = await store.getUser(code);
    if (!user) throw new HttpError(404, 'friend code not found');

    const match = /^Bearer\s+(.+)$/i.exec(headerValue(headers, 'authorization'));
    if (!match) throw new HttpError(401, 'missing secret');
    const hash = await hashSecret(match[1].trim());
    if (!sameHash(hash, user.secretHash)) {
        throw new HttpError(401, 'invalid secret');
    }
    return user;
}

export async function handleRequest({
    method = 'GET',
    path = '/',
    headers = {},
    body = null,
    store,
    now = Date.now(),
    codeFactory = randomCode,
} = {}) {
    try {
        if (!store) throw new Error('handleRequest: store is required');
        const clean = String(path).split('?')[0].replace(/\/+$/, '') || '/';
        const verb = String(method).toUpperCase();

        if (clean === '/api/friends/register') {
            if (verb !== 'POST') return fail(405, 'method not allowed');
            const payload = parseJsonBody(body);
            const card = validateCard(payload.card);
            const name = normalizeName(payload.name || card.card.name);
            if (!name) return fail(400, 'name is required');
            const secretHash = String(payload.secretHash ?? '');
            if (!SECRET_HASH_RE.test(secretHash)) {
                return fail(400, 'secretHash must be a SHA-256 hex string');
            }

            let code = '';
            for (let i = 0; i < 8; i++) {
                const candidate = normalizeCode(codeFactory());
                if (!candidate) continue;
                if (!(await store.getUser(candidate))) {
                    code = candidate;
                    break;
                }
            }
            if (!code) return fail(500, 'could not allocate a friend code');

            await store.createUser({
                code,
                name,
                secretHash: secretHash.toLowerCase(),
                card: card.text,
                updatedAt: now,
                createdAt: now,
            });
            return ok({ code });
        }

        if (!clean.startsWith('/api/friends/')) return fail(404, 'not found');

        const parts = clean.slice('/api/friends/'.length).split('/').filter(Boolean);
        if (parts.length === 0 || parts.length > 2) return fail(404, 'not found');

        const code = normalizeCode(parts[0]);
        if (!code) return fail(404, 'friend code not found');

        // DELETE /api/friends/<code>：注销自己的好友身份
        if (parts.length === 1) {
            if (verb !== 'DELETE') return fail(405, 'method not allowed');
            await authenticate(store, code, headers);
            await store.deleteUser(code);
            return ok({ status: 'deleted' });
        }

        const action = parts[1];

        // DELETE /api/friends/<code>/<friend>：移除好友
        if (verb === 'DELETE') {
            const friend = normalizeCode(action);
            if (!friend) return fail(404, 'friend code not found');
            await authenticate(store, code, headers);
            await store.removeFriend(code, friend);
            return ok({ status: 'removed' });
        }

        const user = await authenticate(store, code, headers);
        const payload = parseJsonBody(body);

        if (action === 'state') {
            if (verb !== 'GET') return fail(405, 'method not allowed');
            const friendCodes = await store.listFriends(code);
            const friendUsers = await store.getUsers(friendCodes);
            const requests = await store.listRequests(code);
            const requestUsers = await store.getUsers(requests.map((r) => r.code));
            const sent = await store.listSent(code);
            const sentUsers = await store.getUsers(sent.map((r) => r.code));

            const requestById = new Map(requestUsers.map((u) => [u.code, u]));
            const sentById = new Map(sentUsers.map((u) => [u.code, u]));

            return ok({
                me: publicUser(user),
                friends: friendUsers.map(publicUser),
                requests: requests.map((r) => {
                    const from = requestById.get(r.code);
                    return {
                        code: r.code,
                        name: from?.name ?? '',
                        at: r.at,
                        preview: from ? previewOf(from.card) : null,
                    };
                }),
                sent: sent.map((r) => ({
                    code: r.code,
                    name: sentById.get(r.code)?.name ?? '',
                    at: r.at,
                })),
            });
        }

        if (action === 'card') {
            if (verb !== 'PUT') return fail(405, 'method not allowed');
            const card = validateCard(payload.card);
            const name = normalizeName(payload.name || card.card.name) || user.name;
            await store.updateCard(code, {
                name,
                card: card.text,
                updatedAt: now,
            });
            return ok({ updatedAt: now });
        }

        if (action === 'request') {
            if (verb !== 'POST') return fail(405, 'method not allowed');
            const to = normalizeCode(payload.to);
            if (!to) return fail(400, 'target code is required');
            if (to === code) return fail(400, 'cannot add yourself');

            const result = await store.addRequest(to, code, now);
            if (result.status === 'no-target') return fail(404, 'friend code not found');
            if (result.status === 'self') return fail(400, 'cannot add yourself');
            if (result.status === 'limit') return fail(409, 'friend or request limit reached');

            const target = await store.getUser(to);
            if (result.status === 'accepted' || result.status === 'friends') {
                return ok({
                    status: result.status,
                    friend: target ? publicUser(target) : null,
                });
            }
            return ok({ status: 'pending', to });
        }

        if (action === 'accept') {
            if (verb !== 'POST') return fail(405, 'method not allowed');
            const from = normalizeCode(payload.from);
            if (!from) return fail(400, 'requester code is required');
            const accepted = await store.accept(code, from, now);
            if (!accepted) return fail(404, 'request not found');
            return ok({ status: 'accepted' });
        }

        if (action === 'decline') {
            if (verb !== 'POST') return fail(405, 'method not allowed');
            const from = normalizeCode(payload.from);
            if (!from) return fail(400, 'requester code is required');
            await store.decline(code, from);
            return ok({ status: 'declined' });
        }

        return fail(404, 'not found');
    } catch (error) {
        if (error instanceof HttpError) return fail(error.status, error.message);
        return fail(500, 'internal error');
    }
}
