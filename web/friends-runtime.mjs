/**
 * friends-runtime.mjs — 好友状态、卡片生成、上传和轮询。
 *
 * 页面只读 state.friends；所有网络动作都从这里走。卡片由本机
 * 日志现算，上传失败不阻塞打卡，下次启动 / 回前台再补。
 */

import {
    state,
    cultivationNow,
    dimensionRows,
    entryOf,
    habitDone,
    renderKeepScroll,
} from './runtime.mjs';
import { isRestDay, streakOf } from './core/habit-config.mjs';
import {
    CARD_STATE,
    buildFriendCard,
    cardFingerprint,
    lastSeven,
    parseFriendCard,
    staleDays,
} from './core/friend-card.mjs';
import { createFriendsClient } from './friends-api.mjs';
import { normalizeFriendName } from './core/friend-identity.mjs';

const LAST_FP_KEY = 'lift:friend:lastFp';
const PROFILE_NAME_KEY = 'lift:friend:name';
const POLL_MS = 15_000;
const REFRESH_MS = 5 * 60_000;

export const friendsClient = createFriendsClient();

/** 好友看到的显示名：注册后用 me.name，注册前用本机 profile */
export function profileName() {
    const me = friendsClient.me();
    if (me?.name) return me.name;
    try {
        return normalizeFriendName(localStorage.getItem(PROFILE_NAME_KEY)) || 'Me';
    } catch {
        return 'Me';
    }
}

/** 保存显示名；已注册时顺手把新名字推到好友卡 */
export function saveProfileName(name) {
    const clean = normalizeFriendName(name) || 'Me';
    if (friendsClient.hasIdentity()) {
        friendsClient.setName(clean);
        if (state.friends.me) {
            state.friends.me = { ...state.friends.me, name: clean };
        }
        schedulePublish(0);
    } else {
        try {
            localStorage.setItem(PROFILE_NAME_KEY, clean);
        } catch {
            /* ignore */
        }
    }
    return clean;
}

let publishTimer = null;
let publishInflight = null;
let pollTimer = null;
let refreshInflight = null;

function readLastFp() {
    try {
        return localStorage.getItem(LAST_FP_KEY) ?? '';
    } catch {
        return '';
    }
}

function writeLastFp(fp) {
    try {
        localStorage.setItem(LAST_FP_KEY, fp);
    } catch {
        /* ignore */
    }
}

function clearLastFp() {
    try {
        localStorage.removeItem(LAST_FP_KEY);
    } catch {
        /* ignore */
    }
}

function emptyFriends() {
    return {
        me: null,
        list: [],
        requests: [],
        sent: [],
        at: 0,
        state: 'idle',
        error: '',
    };
}

/** 服务端 state 用 friends；页面用 list。统一在这里换一次 */
function fromServerState(next) {
    return {
        me: next?.me ?? null,
        list: Array.isArray(next?.friends)
            ? next.friends
            : Array.isArray(next?.list)
              ? next.list
              : [],
        requests: Array.isArray(next?.requests) ? next.requests : [],
        sent: Array.isArray(next?.sent) ? next.sent : [],
    };
}

function updateFriendBadge() {
    const tab = document.querySelector('button[data-page="friends"]');
    if (tab) tab.dataset.badge = String(state.friends.requests.length || 0);
}

/** 启动时先把上次的 state 画出来，再后台刷新 */
export function loadFriendsCache() {
    if (!friendsClient.hasIdentity()) {
        state.friends = emptyFriends();
        return;
    }
    const cached = friendsClient.cachedState();
    if (!cached) {
        state.friends = { ...emptyFriends(), state: 'loading' };
        return;
    }
    state.friends = {
        ...emptyFriends(),
        ...fromServerState(cached.state),
        at: cached.at,
        state: 'ready',
    };
}

/** 把本机日志拼成一张好友卡；dims 和 Level 页共用 dimensionRows */
export function buildMyCard(nameOverride = '') {
    const c = cultivationNow();
    const dims = dimensionRows()
        .filter((dim) => dim.name !== '未映射')
        .map((dim) => ({ name: dim.name, xp: dim.xp }));
    const name = String(nameOverride || profileName()).trim() || 'Me';

    return buildFriendCard({
        name,
        today: state.today,
        xp: c.totalXp,
        week: { xp: c.weekXp },
        dims,
        habits: state.habits,
        stateFor: (habit, date) => {
            const entry = entryOf(habit, date);
            if (entry?.checked && !entry.skipped) return CARD_STATE.DONE;
            if (isRestDay(habit, date)) return CARD_STATE.REST;
            if (entry) return CARD_STATE.MISSED;
            return CARD_STATE.UNKNOWN;
        },
        streakFor: (habit) =>
            streakOf(habit, state.today, (date) => habitDone(habit, date)),
        soulFor: (habit) => habit.soul ?? '',
        todayTasks: [...c.todayTaskBySoul.entries()].map(([soul, xp]) => ({
            name: soul,
            xp,
        })),
    });
}

async function publishNow() {
    if (state.mode === 'preview' || !friendsClient.hasIdentity()) {
        return { ok: false, skipped: true };
    }
    if (publishInflight) return publishInflight;

    publishInflight = (async () => {
        const card = buildMyCard();
        const fp = cardFingerprint(card);
        if (fp === readLastFp()) return { ok: true, skipped: true };

        try {
            const res = await friendsClient.putCard(card);
            if (res.ok) writeLastFp(fp);
            return res;
        } catch (error) {
            return { ok: false, error: error?.message || 'upload failed' };
        } finally {
            publishInflight = null;
        }
    })();

    return publishInflight;
}

/** 打卡 / 滴答同步 / 改配置后调用；2 秒防抖，避免连点多次上传 */
export function schedulePublish(delay = 2000) {
    if (state.mode === 'preview' || !friendsClient.hasIdentity()) return;
    clearTimeout(publishTimer);
    publishTimer = setTimeout(() => {
        publishNow().catch(() => {});
    }, delay);
}

export async function refreshFriends({ force = false } = {}) {
    if (!friendsClient.hasIdentity()) {
        state.friends = emptyFriends();
        return state.friends;
    }
    if (!force && state.friends.at && Date.now() - state.friends.at < POLL_MS) {
        return state.friends;
    }
    if (refreshInflight) return refreshInflight;

    state.friends.state = 'loading';
    refreshInflight = (async () => {
        const before = JSON.stringify({
            me: state.friends.me,
            list: state.friends.list,
            requests: state.friends.requests,
            sent: state.friends.sent,
        });
        try {
            const next = await friendsClient.fetchState();
            state.friends = {
                ...emptyFriends(),
                ...fromServerState(next),
                at: Date.now(),
                state: 'ready',
                error: '',
            };
            const after = JSON.stringify({
                me: state.friends.me,
                list: state.friends.list,
                requests: state.friends.requests,
                sent: state.friends.sent,
            });
            updateFriendBadge();
            const typing =
                document.activeElement?.matches('input, textarea, select') ??
                false;
            if (
                before !== after &&
                !typing &&
                !state.connectOpen &&
                state.page === 'friends'
            ) {
                renderKeepScroll();
            }
            return state.friends;
        } catch (error) {
            state.friends.state = 'error';
            state.friends.error = error?.message || 'refresh failed';
            const typing =
                document.activeElement?.matches('input, textarea, select') ??
                false;
            if (
                !typing &&
                !state.connectOpen &&
                state.page === 'friends'
            ) {
                renderKeepScroll();
            }
            return state.friends;
        } finally {
            refreshInflight = null;
        }
    })();

    return refreshInflight;
}

/** 回前台时不必每 15 秒拉一次；5 分钟内用缓存 */
export function refreshFriendsOnForeground() {
    if (!friendsClient.hasIdentity()) return;
    if (Date.now() - state.friends.at > REFRESH_MS) {
        refreshFriends({ force: true });
    }
}

export function startFriendsPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
        if (document.visibilityState !== 'visible') return;
        if (state.page === 'friends') {
            refreshFriends({ force: true });
            return;
        }
        // 不在好友页时也慢慢刷新，保证 tab 上的请求红点能出现
        if (state.friends.at && Date.now() - state.friends.at > REFRESH_MS) {
            refreshFriends({ force: true });
        }
    }, POLL_MS);
}

export function friendByCode(code) {
    return state.friends.list.find((f) => f.code === code) ?? null;
}

export function friendCard(friend) {
    if (!friend?.card) return null;
    try {
        return parseFriendCard(friend.card);
    } catch {
        return null;
    }
}

/** 好友详情的 7 天视图：取卡片最后 7 天，连击原样带出 */
export function friendWeek(friend) {
    const card = friendCard(friend);
    if (!card) return null;
    return {
        card,
        ...lastSeven(card),
        stale: staleDays(card, state.today),
    };
}

export async function registerMe({ name, card }) {
    const me = await friendsClient.register({ name, card });
    clearLastFp();
    writeLastFp(cardFingerprint(card));
    await refreshFriends({ force: true });
    return me;
}

export async function unregisterMe() {
    await friendsClient.unregister();
    clearLastFp();
    state.friends = emptyFriends();
}

export function pendingCount() {
    return state.friends.requests.length;
}
