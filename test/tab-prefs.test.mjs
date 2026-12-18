import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    TAB_KEYS,
    TAB_LABELS,
    defaultTabs,
    isTabVisible,
    moveTab,
    normalizeTabs,
    setTabVisible,
    visibleTabs,
} from '../web/core/tab-prefs.mjs';

const on = (list) => list.filter((t) => t.on).map((t) => t.key);

test('defaultTabs：六个 Tab 全部显示，顺序固定', () => {
    const tabs = defaultTabs();
    assert.deepEqual(tabs.map((t) => t.key), TAB_KEYS);
    assert.ok(tabs.every((t) => t.on));
    assert.deepEqual(TAB_KEYS, [
        'habit',
        'workout',
        'practice',
        'level',
        'friends',
        'piano',
    ]);
    for (const key of TAB_KEYS) assert.equal(TAB_LABELS[key].length > 0, true);
});

test('normalizeTabs：旧偏好里的 note 键被丢掉', () => {
    assert.deepEqual(
        normalizeTabs(['note', { key: 'note', on: true }]).map((t) => t.key),
        TAB_KEYS,
    );
});

test('normalizeTabs：空 / 坏数据回默认全开', () => {
    assert.deepEqual(normalizeTabs(undefined), defaultTabs());
    assert.deepEqual(normalizeTabs(null), defaultTabs());
    assert.deepEqual(normalizeTabs('nope'), defaultTabs());
    assert.deepEqual(normalizeTabs({}), defaultTabs());
});

test('normalizeTabs：丢掉未知和重复 key，缺的补在末尾', () => {
    const tabs = normalizeTabs([
        { key: 'friends', on: true },
        { key: 'nope', on: true },
        { key: 'friends', on: false },
        'level',
        { key: 'habit', on: false },
    ]);
    assert.deepEqual(tabs.map((t) => t.key), [
        'friends',
        'level',
        'habit',
        'workout',
        'practice',
        'piano',
    ]);
    assert.deepEqual(on(tabs), [
        'friends',
        'level',
        'workout',
        'practice',
        'piano',
    ]);
});

test('normalizeTabs：on 只认明确的 false，字符串 key 视为显示', () => {
    const tabs = normalizeTabs(['practice', { key: 'level', on: 0 }, { key: 'habit', on: false }]);
    assert.equal(tabs.find((t) => t.key === 'practice').on, true);
    assert.equal(tabs.find((t) => t.key === 'level').on, true);
    assert.equal(tabs.find((t) => t.key === 'habit').on, false);
});

test('normalizeTabs：全部关闭时强制打开第一项', () => {
    const tabs = normalizeTabs(TAB_KEYS.map((key) => ({ key, on: false })));
    assert.deepEqual(on(tabs), [tabs[0].key]);
    assert.equal(tabs[0].on, true);
});

test('visibleTabs / isTabVisible：按顺序返回可见项', () => {
    const tabs = normalizeTabs([
        { key: 'workout', on: true },
        { key: 'habit', on: false },
        { key: 'friends', on: true },
    ]);
    assert.deepEqual(visibleTabs(tabs).map((t) => t.key), [
        'workout',
        'friends',
        'practice',
        'level',
        'piano',
    ]);
    assert.equal(isTabVisible(tabs, 'habit'), false);
    assert.equal(isTabVisible(tabs, 'workout'), true);
    assert.equal(isTabVisible(tabs, 'nope'), false);
});

test('moveTab：左右交换，越界和未知 key 不变', () => {
    const base = normalizeTabs();
    assert.deepEqual(moveTab(base, 'practice', -1).map((t) => t.key), [
        'habit',
        'practice',
        'workout',
        'level',
        'friends',
        'piano',
    ]);
    assert.deepEqual(moveTab(base, 'habit', 1).map((t) => t.key), [
        'workout',
        'habit',
        'practice',
        'level',
        'friends',
        'piano',
    ]);
    assert.deepEqual(moveTab(base, 'habit', -1), base);
    assert.deepEqual(moveTab(base, 'friends', 1).map((t) => t.key), [
        'habit',
        'workout',
        'practice',
        'level',
        'piano',
        'friends',
    ]);
    assert.deepEqual(moveTab(base, 'piano', 1), base);
    assert.deepEqual(moveTab(base, 'nope', 1), base);
    assert.deepEqual(moveTab(base, 'habit', Number.NaN), base);
});

test('setTabVisible：关闭后保留原位置，重新打开回到原位', () => {
    const base = normalizeTabs();
    const hidden = setTabVisible(base, 'practice', false);
    assert.deepEqual(hidden.map((t) => t.key), TAB_KEYS);
    assert.deepEqual(on(hidden), ['habit', 'workout', 'level', 'friends', 'piano']);

    const shown = setTabVisible(hidden, 'practice', true);
    assert.deepEqual(on(shown), TAB_KEYS);
});

test('setTabVisible：最后一个可见 Tab 关不掉', () => {
    let tabs = normalizeTabs();
    for (const key of ['habit', 'practice', 'level', 'friends', 'piano']) {
        tabs = setTabVisible(tabs, key, false);
    }
    assert.deepEqual(on(tabs), ['workout']);
    assert.deepEqual(setTabVisible(tabs, 'workout', false), tabs);
    const reopened = setTabVisible(tabs, 'habit', true);
    assert.deepEqual(on(reopened), ['habit', 'workout']);
});

test('setTabVisible：未知 key 原样返回', () => {
    const base = normalizeTabs();
    assert.deepEqual(setTabVisible(base, 'nope', false), base);
});
