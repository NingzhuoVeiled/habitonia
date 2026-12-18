/**
 * sync.mjs — 本地镜像 + 脏文件队列 + 推送。
 *
 * 模型：每个文件都有一份本地镜像和一份"最后同步的基线"。
 *   - 本地 !== 基线  → 有未推送的改动
 *   - 推送前先读远端 sha；sha 没变就直接写，变了就三方合并再写
 *   - 冲突（409/422）退避重试 3 次
 *
 * 浏览器里由 localStorage 承载；测试里可以注入任意 storage。
 */

import { createTransport } from './transport.mjs';
import {
    mergeCave,
    mergeDida,
    mergeFocus,
    mergeLogs,
    mergePiano,
    mergePlain,
    mergeRefine,
} from './core/merge.mjs';

const TEXT = (p) => `lift:file:${p}`;
const BASE = (p) => `lift:base:${p}`;
const SHA = (p) => `lift:sha:${p}`;

const isLog = (p) =>
    p.startsWith('habit/') ||
    p.startsWith('workout/') ||
    p.startsWith('dida/') ||
    p.startsWith('focus/') ||
    p.startsWith('refine/') ||
    p.startsWith('cave/') ||
    p.startsWith('piano/');

function mergeFor(path, base, remote, local) {
    if (path.startsWith('dida/')) return mergeDida(base, remote, local);
    if (path.startsWith('focus/')) return mergeFocus(base, remote, local);
    if (path.startsWith('refine/')) return mergeRefine(base, remote, local);
    if (path.startsWith('cave/')) return mergeCave(base, remote, local);
    if (path.startsWith('piano/')) return mergePiano(base, remote, local);
    return isLog(path)
        ? mergeLogs(base, remote, local)
        : mergePlain(base, remote, local);
}

function commitMessage(path, date) {
    if (path.startsWith('habit/')) return `habit: ${date}`;
    if (path.startsWith('workout/')) return `workout: ${date}`;
    if (path.startsWith('dida/')) return `dida: ${date}`;
    if (path.startsWith('focus/')) return `focus: ${date}`;
    if (path.startsWith('refine/')) return `refine: ${date}`;
    if (path.startsWith('cave/')) return `cave: ${date}`;
    if (path.startsWith('piano/')) return `piano: ${date}`;
    return 'note: update';
}

export function createRepo({
    transport = null,
    storage = globalThis.localStorage,
    onStatus = () => {},
    debounceMs = 1500,
    now = () => new Date().toISOString().slice(0, 10),
} = {}) {
    let timer = null;
    let inflight = null;

    const read = (k) => {
        try {
            return storage.getItem(k);
        } catch {
            return null;
        }
    };
    // 配额满时 localStorage 会写不进去。不能静默丢：文本留在内存里，
    // 同步层照常推到 Git；状态栏和顶部横幅提示用户导出备份。
    const unsaved = new Map();
    const baseCache = new Map();
    let storageFull = false;
    const write = (k, v) => {
        try {
            storage.setItem(k, v);
            return true;
        } catch {
            storageFull = true;
            return false;
        }
    };
    const getText = (p) => (unsaved.has(p) ? unsaved.get(p) : read(TEXT(p)) ?? '');
    const getBase = (p) => (baseCache.has(p) ? baseCache.get(p) : read(BASE(p)));
    const getSha = (p) => read(SHA(p)) ?? '';

    function setLocal(p, text) {
        if (write(TEXT(p), text)) {
            unsaved.delete(p);
            if (unsaved.size === 0) storageFull = false;
        } else {
            unsaved.set(p, text);
        }
    }

    // 基线写失败时留在内存里，避免 isDirty 永远为真造成反复推送
    function setBase(p, text) {
        if (write(BASE(p), text)) baseCache.delete(p);
        else baseCache.set(p, text);
    }

    function isDirty(p) {
        const base = getBase(p);
        return base !== null && getText(p) !== base;
    }

    function dirtyPaths() {
        const out = new Set();
        try {
            for (let i = 0; i < storage.length; i++) {
                const k = storage.key(i);
                if (!k || !k.startsWith('lift:base:')) continue;
                const p = k.slice('lift:base:'.length);
                if (isDirty(p)) out.add(p);
            }
        } catch {
            /* ignore */
        }
        // 还没写进 localStorage 的新文件也要进队列
        for (const p of unsaved.keys()) {
            const base = getBase(p);
            if (base === null ? getText(p) !== '' : getText(p) !== base) out.add(p);
        }
        return out;
    }

    function status(extra = {}) {
        const pending = dirtyPaths().size;
        onStatus({
            pending,
            connected: !!transport,
            storageFull: storageFull || unsaved.size > 0,
            ...extra,
        });
    }

    /** 读远端一个文件；如果本地有未推送改动，先把它推上去再读 */
    async function pull(p) {
        if (!transport) return getText(p);
        if (isDirty(p)) {
            await flushPath(p);
            return getText(p);
        }
        // 请求期间用户可能刚改了这个文件：本地变了就不能用远端覆盖，
        // 把基线换成远端内容、保留本地文本，让它留在脏队列里。
        const before = getText(p);
        const { text, sha } = await transport.read(p);
        write(SHA(p), sha ?? '');
        setBase(p, text);
        if (getText(p) === before) setLocal(p, text);
        return getText(p);
    }

    /** 批量拉取（并行；当前月的 habit / workout / notes） */
    async function load(paths) {
        const out = {};
        let error = null;
        await Promise.all(
            paths.map(async (p) => {
                try {
                    out[p] = await pull(p);
                } catch (e) {
                    error = error ?? e;
                    out[p] = getText(p);
                }
            }),
        );
        status(error ? { state: 'error', error: error.message } : { state: 'synced' });
        return { texts: out, error };
    }

    async function flushPath(p) {
        if (!transport) return false;

        const local = getText(p);
        const base = getBase(p) ?? '';
        if (local === base) return false;

        let sha = getSha(p) || null;
        let remoteText = null; // 只有冲突之后才知道远端内容

        for (let attempt = 0; attempt < 4; attempt++) {
            const text =
                remoteText === null
                    ? local
                    : mergeFor(p, base, remoteText, local);

            try {
                const res = await transport.write(
                    p,
                    text,
                    sha,
                    commitMessage(p, now()),
                );
                // 请求期间用户可能又点了一下：本地变了就别回写，
                // 保留更新的那份，让它留在脏队列里等下一轮。
                if (getText(p) === local) setLocal(p, text);
                setBase(p, text);
                write(SHA(p), res?.sha ?? '');
                return true;
            } catch (e) {
                if (!e.conflict) throw e;

                // 乐观写失败（别人刚改过）：拉最新的 sha，合并后再写一次
                const remote = await transport.read(p);
                sha = remote.sha;
                remoteText = remote.text;
            }
        }
        return false;
    }

    async function flush() {
        if (!transport) {
            status({ state: 'preview' });
            return { ok: true, pending: dirtyPaths().size };
        }

        const paths = dirtyPaths();
        if (paths.size === 0) {
            status({ state: 'synced' });
            return { ok: true, pending: 0 };
        }

        status({ state: 'saving' });
        const t0 = globalThis.performance?.now?.() ?? Date.now();

        try {
            await Promise.all([...paths].map((p) => flushPath(p)));
        } catch (e) {
            const offline =
                e instanceof TypeError ||
                /Failed to fetch|NetworkError|Load failed/i.test(e.message);
            status({
                state: offline ? 'offline' : 'error',
                error: e.message,
            });
            return { ok: false, error: e };
        }

        const ms = Math.round((globalThis.performance?.now?.() ?? Date.now()) - t0);
        status({ state: 'synced', ms });
        return { ok: true, pending: dirtyPaths().size };
    }

    async function run() {
        // 上一轮还在飞就等它结束——不能像以前那样直接丢掉这一轮，
        // 否则"点完又反悔"的最后一次改动会一直卡在本地。
        if (inflight) await inflight;

        inflight = flush().finally(() => {
            inflight = null;
        });
        const res = await inflight;

        // 等的时候又产生了新改动 → 再排一轮（只在成功时重排，避免离线死循环）
        if (res.ok && dirtyPaths().size > 0) schedule();
    }

    function schedule() {
        status({ state: 'pending' });
        if (!transport) return;
        clearTimeout(timer);
        timer = setTimeout(run, debounceMs);
    }

    return {
        /** 有配置时走远端；否则纯本地预览 */
        live: !!transport,
        getText,
        getSha,
        isDirty,
        dirtyPaths,
        /** 本地镜像里已经有哪些文件（按目录前缀），首屏秒开用 */
        mirrorPaths(prefix) {
            const out = [];
            try {
                for (let i = 0; i < storage.length; i++) {
                    const k = storage.key(i);
                    if (!k || !k.startsWith(`lift:file:${prefix}/`)) continue;
                    const p = k.slice('lift:file:'.length);
                    if (p.endsWith('.md') && !out.includes(p)) out.push(p);
                }
            } catch {
                /* ignore */
            }
            return out.sort();
        },
        /** 有基线才敢在镜像首屏上直接写；没有就回落到完整加载 */
        hasBase(p) {
            return getBase(p) !== null;
        },
        async list(dir) {
            return transport?.list ? transport.list(dir) : [];
        },
        set(path, text) {
            setLocal(path, text);
            schedule();
        },
        load,
        flush,
        schedule,
        async flushNow() {
            clearTimeout(timer);
            if (inflight) await inflight;
            return flush();
        },
    };
}

export function repoFromConfig(cfg, opts = {}) {
    return createRepo({
        ...opts,
        transport: createTransport(cfg, opts.fetchImpl ?? fetch),
    });
}

/** 纯内存 storage：预览模式下用，绝不碰真实的 localStorage 缓存 */
export function memStorage() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        key: (i) => [...m.keys()][i] ?? null,
        get length() {
            return m.size;
        },
    };
}
