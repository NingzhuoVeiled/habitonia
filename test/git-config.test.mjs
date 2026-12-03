import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    CFG_KEY,
    clearActiveCfg,
    loadActiveCfg,
    loadCfgForHost,
    normalizeHost,
    saveActiveCfg,
    saveCfgDraft,
} from '../web/core/git-config.mjs';

function memStore(initial = {}) {
    const m = new Map(Object.entries(initial));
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

const github = {
    host: 'github',
    owner: 'NingzhuoVeiled',
    repo: 'habit-data',
    branch: 'main',
    token: 'ghp_github',
};

const gitee = {
    host: 'gitee',
    owner: 'Ningzhuo',
    repo: 'habit-app',
    branch: 'master',
    token: 'gt_gitee',
};

test('空存储：没有启用的配置，也没有草稿', () => {
    const store = memStore();
    assert.equal(loadActiveCfg(store), null);
    assert.equal(loadCfgForHost('github', store), null);
    assert.equal(loadCfgForHost('gitee', store), null);
});

test('旧版平铺配置照常读出来，并归到对应托管商', () => {
    const store = memStore({ [CFG_KEY]: JSON.stringify(gitee) });
    assert.deepEqual(loadActiveCfg(store), gitee);
    assert.deepEqual(loadCfgForHost('gitee', store), gitee);
    assert.equal(loadCfgForHost('github', store), null);
});

test('两家的 owner / repo / token 各存各的，互不覆盖', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveActiveCfg(gitee, store);

    assert.deepEqual(loadCfgForHost('github', store), github);
    assert.deepEqual(loadCfgForHost('gitee', store), gitee);
    assert.deepEqual(loadActiveCfg(store), gitee);

    saveActiveCfg(github, store);
    assert.deepEqual(loadActiveCfg(store), github);
    assert.deepEqual(loadCfgForHost('gitee', store), gitee);
});

test('切 Host 暂存草稿：不改变当前连接', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveCfgDraft(gitee, store);

    assert.deepEqual(loadActiveCfg(store), github);
    assert.deepEqual(loadCfgForHost('gitee', store), gitee);

    saveCfgDraft({ ...gitee, owner: 'someone-else' }, store);
    assert.deepEqual(loadActiveCfg(store), github);
    assert.deepEqual(loadCfgForHost('gitee', store), {
        ...gitee,
        owner: 'someone-else',
    });
});

test('不完整的配置不会抢占当前连接，只留成草稿', () => {
    const store = memStore();
    saveActiveCfg(github, store);

    saveActiveCfg({ host: 'gitee', owner: 'Ningzhuo', repo: '', token: '' }, store);

    assert.deepEqual(loadActiveCfg(store), github);
    assert.deepEqual(loadCfgForHost('gitee', store), {
        host: 'gitee',
        owner: 'Ningzhuo',
        repo: '',
        branch: '',
        token: '',
    });
});

test('只填了 branch 的空草稿直接丢掉', () => {
    const store = memStore();
    saveCfgDraft({ host: 'gitee', owner: '', repo: '', branch: 'main', token: '' }, store);
    assert.equal(loadCfgForHost('gitee', store), null);
    assert.equal(store.getItem(CFG_KEY), null);
});

test('断开只删当前那家，另一家的配置保留', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveActiveCfg(gitee, store);

    clearActiveCfg(store);
    assert.equal(loadActiveCfg(store), null);
    assert.deepEqual(loadCfgForHost('github', store), github);
});

test('坏 JSON 不影响启动', () => {
    const store = memStore({ [CFG_KEY]: '{not json' });
    assert.equal(loadActiveCfg(store), null);
    assert.equal(loadCfgForHost('github', store), null);
});

test('normalizeHost 只认 gitee，其他都落到 github', () => {
    assert.equal(normalizeHost('gitee'), 'gitee');
    assert.equal(normalizeHost('Gitee'), 'github');
    assert.equal(normalizeHost('github'), 'github');
    assert.equal(normalizeHost(''), 'github');
    assert.equal(normalizeHost(undefined), 'github');
});

test('改当前那家的表单不会偷偷改掉正在用的连接', () => {
    const store = memStore();
    saveActiveCfg(github, store);

    // 用户在 GitHub 表单里改了 owner，还没点 Connect 就切走了
    saveCfgDraft({ ...github, owner: 'edited-owner', token: 'ghp_new' }, store);

    // 正在用的连接还是旧值
    assert.deepEqual(loadActiveCfg(store), github);
    // 切回 GitHub 时表单恢复的是草稿
    assert.deepEqual(loadCfgForHost('github', store), {
        ...github,
        owner: 'edited-owner',
        token: 'ghp_new',
    });
});

test('点 Connect 后草稿生效，草稿记录清掉', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveCfgDraft({ ...github, owner: 'edited-owner' }, store);

    saveActiveCfg({ ...github, owner: 'edited-owner' }, store);

    assert.deepEqual(loadActiveCfg(store), { ...github, owner: 'edited-owner' });
    assert.deepEqual(loadCfgForHost('github', store), {
        ...github,
        owner: 'edited-owner',
    });
    assert.equal(JSON.parse(store.getItem(CFG_KEY)).drafts, undefined);
});

test('断开当前那家会连它的草稿一起清掉，另一家的草稿保留', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveCfgDraft(gitee, store);

    clearActiveCfg(store);
    assert.equal(loadCfgForHost('github', store), null);
    assert.deepEqual(loadCfgForHost('gitee', store), gitee);
});

test('草稿和已连接的配置一样时不落盘', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveCfgDraft({ ...github }, store);

    assert.deepEqual(loadCfgForHost('github', store), github);
    assert.equal(JSON.parse(store.getItem(CFG_KEY)).drafts, undefined);
});

test('新格式落盘：active + hosts 两份', () => {
    const store = memStore();
    saveActiveCfg(github, store);
    saveActiveCfg(gitee, store);

    const raw = JSON.parse(store.getItem(CFG_KEY));
    assert.equal(raw.active, 'gitee');
    assert.deepEqual(Object.keys(raw.hosts).sort(), ['gitee', 'github']);
    assert.equal(raw.hosts.github.token, 'ghp_github');
    assert.equal(raw.hosts.gitee.token, 'gt_gitee');
});