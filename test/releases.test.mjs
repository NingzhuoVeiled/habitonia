import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    CURRENT_VERSION,
    GITEE_RELEASES_URL,
    RELEASES,
    compareVersions,
    releaseDownloadUrl,
    releaseText,
    releasesSince,
} from '../web/core/releases.mjs';

test('RELEASES：最新一版在最前面，日期从新到旧', () => {
    assert.equal(CURRENT_VERSION, RELEASES[0].version);
    assert.ok(RELEASES.length >= 2);
    const dates = RELEASES.map((r) => r.date);
    assert.deepEqual(dates, [...dates].sort().reverse());
});

test('releasesSince：第一次打开只显示最新一版', () => {
    assert.deepEqual(
        releasesSince('').map((r) => r.version),
        [CURRENT_VERSION],
    );
});

test('releasesSince：已经看过最新版本返回空', () => {
    assert.deepEqual(releasesSince(CURRENT_VERSION), []);
});

test('releasesSince：看过旧版本只返回之后的新版本', () => {
    const oldest = RELEASES.at(-1).version;
    const list = releasesSince(oldest);
    assert.equal(list.length, RELEASES.length - 1);
    assert.equal(list[0].version, CURRENT_VERSION);
    assert.ok(!list.some((r) => r.version === oldest));
});

test('releasesSince：没记录过的旧版本返回全部', () => {
    assert.equal(releasesSince('0.0.0').length, RELEASES.length);
});

test('releaseText：每条更新都有中英文，按语言取文案', () => {
    for (const release of RELEASES) {
        for (const item of release.items) {
            assert.equal(typeof item.en, 'string');
            assert.equal(typeof item.zh, 'string');
            assert.ok(item.en.length > 0);
            assert.ok(item.zh.length > 0);
            assert.equal(releaseText(item, 'en'), item.en);
            assert.equal(releaseText(item, 'zh'), item.zh);
        }
    }
});

test('releaseDownloadUrl：默认去 Gitee 发行版页，单条可覆盖', () => {
    assert.equal(releaseDownloadUrl(RELEASES[0]), GITEE_RELEASES_URL);
    assert.match(GITEE_RELEASES_URL, /^https:\/\/gitee\.com\/.+\/releases$/);
    assert.equal(
        releaseDownloadUrl({ download: 'https://example.com/v1' }),
        'https://example.com/v1',
    );
    assert.equal(releaseDownloadUrl(null), GITEE_RELEASES_URL);
});

test('compareVersions：按数字段比较，忽略 v 前缀和缺省段', () => {
    assert.equal(compareVersions('1.0.0', '1.0.0'), 0);
    assert.equal(compareVersions('v1.0.1', '1.0.0'), 1);
    assert.equal(compareVersions('1.0.0', '1.0.1'), -1);
    assert.equal(compareVersions('1.10.0', '1.9.9'), 1);
    assert.equal(compareVersions('2.0', '1.9.9'), 1);
    assert.equal(compareVersions('1.0', '1.0.0'), 0);
    assert.equal(compareVersions('', '0.0.0'), 0);
});