import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    MODE_GIT,
    MODE_KEY,
    MODE_LOCAL,
    collectFiles,
    loadLocal,
    loadMode,
    restoreFiles,
    saveMode,
    seedConfig,
} from '../web/local.mjs';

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

function fakeRepo(files = {}) {
    const store = new Map(Object.entries(files));
    const writes = [];
    return {
        writes,
        store,
        getText: (p) => store.get(p) ?? '',
        set: (p, t) => {
            store.set(p, t);
            writes.push([p, t]);
        },
        mirrorPaths: (prefix) =>
            [...store.keys()]
                .filter((k) => k.startsWith(`${prefix}/`))
                .sort(),
        load: async (paths) => ({
            texts: Object.fromEntries(paths.map((p) => [p, store.get(p) ?? ''])),
            error: null,
        }),
    };
}

test('seedConfig：本地模式第一天的配置', () => {
    const cfg = seedConfig('2026-12-01');
    assert.equal(cfg.version, 2);
    assert.equal(cfg.logDir, 'habit');
    assert.deepEqual(cfg.cultivation, { since: '2026-12-01' });
    assert.deepEqual(cfg.dida, { since: '2026-12-01', tags: [] });
    assert.deepEqual(cfg.workout, { file: 'workout', exercises: [] });
    assert.deepEqual(cfg.habits, []);
});

test('loadMode / saveMode：local / git / 清除', () => {
    const storage = memStore();
    assert.equal(loadMode(storage), '');
    saveMode(MODE_LOCAL, storage);
    assert.equal(loadMode(storage), MODE_LOCAL);
    assert.equal(storage.getItem(MODE_KEY), MODE_LOCAL);
    saveMode(MODE_GIT, storage);
    assert.equal(loadMode(storage), MODE_GIT);
    saveMode('', storage);
    assert.equal(loadMode(storage), '');
});

test('loadLocal：没有 habits.json 时种一份，有数据时原样读回', async () => {
    const empty = fakeRepo();
    const seeded = await loadLocal(empty, '2026-12-01');
    assert.equal(seeded.config.version, 2);
    assert.deepEqual(seeded.config.habits, []);
    assert.equal(seeded.config.cultivation.since, '2026-12-01');
    assert.ok(empty.writes.some(([p]) => p === 'habits.json'));

    const repo = fakeRepo({
        'habits.json': JSON.stringify({
            version: 2,
            habits: [{ name: 'study', soul: '智慧' }],
        }),
        'habit/2026-11.md': '- [x] study [date:: 2026-11-30]',
        'workout/2026-12.md': '- [x] Squat [reps:: 5x5] [date:: 2026-12-01]',
        'dida/2026-12.md': '- [x] task [date:: 2026-12-01]',
        'focus/2026-12.md': '- [x] Focus 25m [id:: f1] [type:: pomodoro] [min:: 25] [date:: 2026-12-01]',
        'refine/2026-12.md': '- [x] Refine [id:: r1] [amount:: 1] [xp:: 5] [date:: 2026-12-01]',
        'piano.json': JSON.stringify({ version: 1, pieces: [{ id: 'p1', name: '曲名', systems: [] }] }),
        'piano/2026-12.md': '- [x] BPM 72 [id:: r1] [date:: 2026-12-18] [bpm:: 72] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1]',
        'notes.md': '# hi',
    });
    const data = await loadLocal(repo, '2026-12-01');
    assert.deepEqual(data.config.habits, [{ name: 'study', soul: '智慧' }]);
    assert.equal(data.months['2026-11'], '- [x] study [date:: 2026-11-30]');
    assert.ok(data.workouts['2026-12']);
    assert.ok(data.dida['2026-12']);
    assert.match(data.focus['2026-12'], /\[id:: f1\]/);
    assert.match(data.refine['2026-12'], /\[id:: r1\]/);
    assert.equal(data.pianoCfg.pieces[0].name, '曲名');
    assert.match(data.piano['2026-12'], /\[id:: r1\]/);
    assert.equal(data.note, '# hi');
});

test('collectFiles / restoreFiles：只动 lift:file:*，token 和 cfg 保留', () => {
    const storage = memStore();
    storage.setItem('lift:file:habits.json', '{"version":2}');
    storage.setItem('lift:file:habit/2026-11.md', 'old');
    storage.setItem('lift:file:focus/2026-11.md', 'focus old');
    storage.setItem('lift:file:habit/../evil.md', 'bad');
    storage.setItem('lift:cfg', '{"token":"ghp_x"}');
    storage.setItem('lift:dida', '{"token":"dida_x"}');

    const files = collectFiles(storage);
    assert.deepEqual(files, {
        'habits.json': '{"version":2}',
        'habit/2026-11.md': 'old',
        'focus/2026-11.md': 'focus old',
        'habit/../evil.md': 'bad',
    });

    restoreFiles(storage, {
        'habits.json': '{"version":2,"habits":[]}',
        'habit/2026-12.md': 'new',
        'focus/2026-12.md': 'focus new',
        'habit/../evil.md': 'still bad',
    });

    assert.equal(storage.getItem('lift:file:habits.json'), '{"version":2,"habits":[]}');
    assert.equal(storage.getItem('lift:file:habit/2026-12.md'), 'new');
    assert.equal(storage.getItem('lift:file:focus/2026-12.md'), 'focus new');
    assert.equal(storage.getItem('lift:file:habit/2026-11.md'), null);
    assert.equal(storage.getItem('lift:file:focus/2026-11.md'), null);
    assert.equal(storage.getItem('lift:file:habit/../evil.md'), null);
    assert.equal(storage.getItem('lift:cfg'), '{"token":"ghp_x"}');
    assert.equal(storage.getItem('lift:dida'), '{"token":"dida_x"}');
});
