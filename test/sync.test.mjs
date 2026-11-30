import { test } from 'node:test';
import assert from 'node:assert/strict';

import { mergeLogs, mergePlain } from '../web/core/merge.mjs';
import { createRepo } from '../web/sync.mjs';

function memStore() {
    const m = new Map();
    return {
        getItem: (k) => (m.has(k) ? m.get(k) : null),
        setItem: (k, v) => m.set(k, String(v)),
        key: (i) => [...m.keys()][i] ?? null,
        get length() {
            return m.size;
        },
        _m: m,
    };
}

function fakeTransport(files = {}) {
    const store = new Map();
    let seq = 0;
    for (const [p, text] of Object.entries(files)) {
        store.set(p, { text, sha: `sha${++seq}` });
    }
    return {
        store,
        async read(p) {
            const f = store.get(p);
            return f ? { ...f } : { text: '', sha: null };
        },
        async write(p, text, sha) {
            const cur = store.get(p);
            if ((cur?.sha ?? null) !== (sha ?? null)) {
                const e = new Error('conflict');
                e.conflict = true;
                throw e;
            }
            const next = { text, sha: `sha${++seq}` };
            store.set(p, next);
            return { sha: next.sha };
        },
    };
}

/* ───────────── 合并 ───────────── */

test('mergeLogs：只有本地改动 → 用本地', () => {
    const base = '- [ ] a [date:: 2026-11-16]\n';
    const local = '- [x] a [date:: 2026-11-16]\n';
    assert.equal(mergeLogs(base, base, local), local);
});

test('mergeLogs：只有远端改动 → 用远端', () => {
    const base = '- [ ] a [date:: 2026-11-16]\n';
    const remote = '- [x] a [date:: 2026-11-16]\n';
    assert.equal(mergeLogs(base, remote, base), remote);
});

test('mergeLogs：两边各改不同条目 → 并集', () => {
    const base = '- [ ] a [date:: 2026-11-16]\n- [ ] b [date:: 2026-11-16]\n';
    const local = '- [x] a [date:: 2026-11-16]\n- [ ] b [date:: 2026-11-16]\n';
    const remote = '- [ ] a [date:: 2026-11-16]\n- [x] b [date:: 2026-11-16]\n';

    const out = mergeLogs(base, remote, local);
    assert.match(out, /- \[x\] a /);
    assert.match(out, /- \[x\] b /);
});

test('mergeLogs：远端多出来的一行不会被丢', () => {
    const base = '- [ ] a [date:: 2026-11-16]\n';
    const local = '- [x] a [date:: 2026-11-16]\n';
    const remote = '- [ ] a [date:: 2026-11-16]\n- [x] b [date:: 2026-11-16]\n';

    const out = mergeLogs(base, remote, local);
    assert.match(out, /- \[x\] a /);
    assert.match(out, /- \[x\] b /);
});

test('mergeLogs：同一条两边都改 → 本地优先', () => {
    const base = '- [ ] a [date:: 2026-11-16]\n';
    const local = '- [x] a [date:: 2026-11-16]\n';
    const remote = '- [ ] a [done:: no] [date:: 2026-11-16]\n';
    assert.equal(mergeLogs(base, remote, local), local);
});

test('mergePlain：本地优先，没本地改动才用远端', () => {
    assert.equal(mergePlain('v1', 'v2', 'v3'), 'v3');
    assert.equal(mergePlain('v1', 'v2', 'v1'), 'v2');
});

/* ───────────── 同步 ───────────── */

test('首次拉取：采纳远端内容并记下基线', async () => {
    const t = fakeTransport({ 'notes.md': 'hello\n' });
    const repo = createRepo({ transport: t, storage: memStore() });

    const { texts } = await repo.load(['notes.md']);
    assert.equal(texts['notes.md'], 'hello\n');
    assert.equal(repo.isDirty('notes.md'), false);
});

test('改完推送：写入远端、基线更新、不再脏', async () => {
    const t = fakeTransport({ 'notes.md': 'hello\n' });
    const repo = createRepo({ transport: t, storage: memStore(), debounceMs: 5 });
    await repo.load(['notes.md']);

    repo.set('notes.md', 'hello\nworld\n');
    assert.equal(repo.isDirty('notes.md'), true);

    const res = await repo.flushNow();
    assert.equal(res.ok, true);
    assert.equal(repo.isDirty('notes.md'), false);
    assert.equal(t.store.get('notes.md').text, 'hello\nworld\n');
});

test('远端被改过：自动合并后再写，不覆盖对方的行', async () => {
    const path = 'habit/2026-11.md';
    const base = '- [ ] a [date:: 2026-11-16]\n- [ ] b [date:: 2026-11-16]\n';
    const t = fakeTransport({ [path]: base });
    const repo = createRepo({ transport: t, storage: memStore() });
    await repo.load([path]);

    // 手机上勾了 a
    repo.set(
        path,
        '- [x] a [date:: 2026-11-16]\n- [ ] b [date:: 2026-11-16]\n',
    );

    // 别处（桌面）勾了 b，sha 变了
    t.store.set(path, {
        text: '- [ ] a [date:: 2026-11-16]\n- [x] b [date:: 2026-11-16]\n',
        sha: 'remote-new',
    });

    const res = await repo.flushNow();
    assert.equal(res.ok, true);

    const final = t.store.get(path).text;
    assert.match(final, /- \[x\] a /);
    assert.match(final, /- \[x\] b /);
});

test('网络失败：保持脏状态，不丢本地改动', async () => {
    const t = fakeTransport({ 'notes.md': 'v1' });
    let down = false;
    const flaky = {
        read: async (p) => {
            if (down) throw new TypeError('Failed to fetch');
            return t.read(p);
        },
        write: async (...args) => {
            if (down) throw new TypeError('Failed to fetch');
            return t.write(...args);
        },
    };

    const repo = createRepo({ transport: flaky, storage: memStore() });
    await repo.load(['notes.md']);
    down = true;

    repo.set('notes.md', 'v2');
    const res = await repo.flushNow();

    assert.equal(res.ok, false);
    assert.equal(repo.isDirty('notes.md'), true);
    assert.equal(repo.getText('notes.md'), 'v2');
});

test('预览模式（没有 transport）：只改本地，不报错', async () => {
    const repo = createRepo({ storage: memStore() });
    repo.set('notes.md', 'draft');
    const res = await repo.flushNow();
    assert.equal(res.ok, true);
    assert.equal(repo.getText('notes.md'), 'draft');
});

/* ───────────── 回归：反悔 / 飞行中再改 ───────────── */

test('反悔：勾上再取消，两次都写到远端', async () => {
    const path = 'habit/2026-11.md';
    const off = '- [ ] a [date:: 2026-11-16]\n';
    const on = '- [x] a [date:: 2026-11-16]\n';

    const t = fakeTransport({ [path]: off });
    const repo = createRepo({ transport: t, storage: memStore(), debounceMs: 5 });
    await repo.load([path]);

    repo.set(path, on);
    assert.equal((await repo.flushNow()).ok, true);
    assert.equal(t.store.get(path).text, on);

    repo.set(path, off);
    assert.equal((await repo.flushNow()).ok, true);
    assert.equal(t.store.get(path).text, off, '取消完成也要写回远端');
    assert.equal(repo.isDirty(path), false);
});

function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
}

function gatedTransport(initial) {
    const store = new Map();
    for (const [p, text] of Object.entries(initial)) {
        store.set(p, { text, sha: 's0' });
    }
    let hold = true;
    let releaseWait = null;
    let seq = 0;
    const api = {
        store,
        writes: [],
        async read(p) {
            const f = store.get(p);
            return f ? { ...f } : { text: '', sha: null };
        },
        async write(p, text, sha) {
            api.writes.push({ text, sha });
            if (hold) {
                await new Promise((res) => {
                    releaseWait = res;
                });
            }
            const cur = store.get(p);
            if ((cur?.sha ?? null) !== (sha ?? null)) {
                const e = new Error('conflict');
                e.conflict = true;
                throw e;
            }
            const next = { text, sha: `s${++seq}` };
            store.set(p, next);
            return { sha: next.sha };
        },
        release() {
            hold = false;
            if (releaseWait) {
                const r = releaseWait;
                releaseWait = null;
                r();
            }
        },
    };
    return api;
}

test('推送途中再改一次：新改动不会被旧响应覆盖，并且会自动补推', async () => {
    const path = 'notes.md';
    const t = gatedTransport({ [path]: 'v0' });
    const repo = createRepo({ transport: t, storage: memStore(), debounceMs: 1 });

    await repo.load([path]);

    repo.set(path, 'v1'); // 触发第一轮
    while (t.writes.length === 0) await sleep(2);

    repo.set(path, 'v2'); // 第一轮还在飞的时候又改
    t.release();

    // 等第二轮把 v2 推上去
    for (let i = 0; i < 100 && t.store.get(path).text !== 'v2'; i++) await sleep(5);

    assert.equal(t.store.get(path).text, 'v2');
    assert.equal(repo.getText(path), 'v2');
    assert.equal(repo.isDirty(path), false);
});

test('拉取途中本地又改了：保留本地改动，远端只更新基线', async () => {
    const path = 'habit/2026-11.md';
    const remote = '- [ ] a [date:: 2026-11-16]\n';
    const local = '- [x] a [date:: 2026-11-16]\n';

    let release;
    const gate = new Promise((r) => {
        release = r;
    });
    const writes = [];
    const t = {
        async read() {
            await gate;
            return { text: remote, sha: 's1' };
        },
        async write(p, text, sha) {
            writes.push({ text, sha });
            return { sha: 's2' };
        },
    };

    const storage = memStore();
    storage.setItem(`lift:file:${path}`, remote);
    storage.setItem(`lift:base:${path}`, remote);
    const repo = createRepo({
        transport: t,
        storage,
        debounceMs: 60_000,
    });

    const loading = repo.load([path]);
    repo.set(path, local); // 首屏镜像渲染后，用户立刻打卡
    release();

    const { texts } = await loading;
    assert.equal(texts[path], local, '拉取结果不能覆盖途中产生的本地改动');
    assert.equal(repo.getText(path), local);
    assert.equal(repo.isDirty(path), true, '本地改动要留在脏队列里');

    // 清掉防抖计时器，避免测试进程挂着一个长定时器
    await repo.flushNow();
    assert.equal(writes.at(-1).text, local);
});
