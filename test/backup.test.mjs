import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
    BACKUP_APP,
    BACKUP_VERSION,
    allowedBackupPath,
    backupFileName,
    buildBackup,
    parseBackup,
} from '../web/core/backup.mjs';
import { defaultTabs, normalizeTabs } from '../web/core/tab-prefs.mjs';

const FILES = {
    'habits.json': '{"version":2,"habits":[]}',
    'piano.json': '{"version":1,"pieces":[]}',
    'notes.md': '# note',
    'habit/2026-11.md': '- [x] study [date:: 2026-11-30]',
    'habit/2026-12.md': '',
    'workout/2026-12.md': '- [x] Squat [reps:: 5x5] [date:: 2026-12-01]',
    'dida/2026-12.md': '- [x] task [id:: 1] [date:: 2026-12-01]',
    'focus/2026-12.md': '- [x] Focus 25m [id:: f1] [type:: pomodoro] [min:: 25] [date:: 2026-12-01]',
    'refine/2026-12.md': '- [x] Refine [id:: r1] [amount:: 1] [xp:: 5] [date:: 2026-12-01]',
    'cave/2026-12.md': '- [x] Cave [id:: c1] [level:: 金丹] [depth:: shallow] [cost:: 4] [xp:: 40] [type:: focus] [start:: 2026-12-01] [end:: 2026-12-05] [date:: 2026-12-01]',
    'piano/2026-12.md': '- [x] BPM 72 [id:: r1] [date:: 2026-12-18] [bpm:: 72] [pid:: p1] [piece:: 曲名] [sid:: s1] [system:: 系统 1]',
};

test('allowedBackupPath：只认数据文件，token / 配置 / 路径穿越都不行', () => {
    for (const p of Object.keys(FILES)) assert.equal(allowedBackupPath(p), true, p);

    for (const p of [
        'lift:cfg',
        'lift:dida',
        'lift:friend:me',
        'habit/../secret.md',
        'habit/2026-11.txt',
        'habit/2026-13.md',
        'notes/2026-12.md',
        '/habit/2026-12.md',
        'workout/2026-12.md.bak',
        'focus/2026-13.md',
        'focus/2026-12.md.bak',
        'refine/2026-13.md',
        'refine/2026-12.md.bak',
        'cave/2026-13.md',
        'cave/2026-12.md.bak',
        'piano/2026-13.md',
        'piano/2026-12.md.bak',
    ]) {
        assert.equal(allowedBackupPath(p), false, p);
    }
});

test('buildBackup：只打包白名单文件，保留好友身份，不碰 token', () => {
    const backup = buildBackup({
        files: {
            ...FILES,
            'lift:cfg': '{"token":"ghp_secret"}',
            'lift:dida': '{"token":"dida_secret"}',
            'secret.md': 'nope',
        },
        prefs: {
            size: 16,
            lh: 1.8,
            accent: '#af52de',
            lang: 'zh',
            tabs: normalizeTabs([
                { key: 'friends', on: true },
                { key: 'habit', on: false },
            ]),
            junk: true,
        },
        friend: { code: 'ABCDEFGHJK', secret: 's'.repeat(43), name: 'Ning' },
        exportedAt: '2026-12-01T12:00:00.000Z',
    });

    assert.equal(backup.app, BACKUP_APP);
    assert.equal(backup.version, BACKUP_VERSION);
    assert.equal(backup.exportedAt, '2026-12-01T12:00:00.000Z');
    assert.deepEqual(Object.keys(backup.files).sort(), Object.keys(FILES).sort());
    assert.deepEqual(backup.prefs, {
        size: 16,
        lh: 1.8,
        accent: '#af52de',
        lang: 'zh',
        tabs: normalizeTabs([
            { key: 'friends', on: true },
            { key: 'habit', on: false },
        ]),
    });
    assert.deepEqual(backup.friend, {
        code: 'ABCDEFGHJK',
        secret: 's'.repeat(43),
        name: 'Ning',
    });
    assert.ok(!JSON.stringify(backup).includes('ghp_secret'));
    assert.ok(!JSON.stringify(backup).includes('dida_secret'));
});

test('parseBackup：JSON 文本往返，文件内容原样保留', () => {
    const backup = buildBackup({
        files: FILES,
        prefs: { size: 15.5, lh: 1.6, accent: '#af52de' },
        friend: { code: 'ABCDEFGHJK', secret: 'x'.repeat(43), name: 'Ning' },
        exportedAt: '2026-12-01T12:00:00.000Z',
    });
    const parsed = parseBackup(JSON.stringify(backup));

    assert.deepEqual(parsed, backup);
    assert.equal(parsed.files['habit/2026-11.md'], FILES['habit/2026-11.md']);
});

test('parseBackup：坏 app / 版本 / 文件类型 / 路径穿越都拒绝', () => {
    const good = buildBackup({ files: FILES, exportedAt: '2026-12-01T00:00:00.000Z' });
    const bad = [
        'not json',
        null,
        { ...good, app: 'other' },
        { ...good, version: 99 },
        { ...good, files: 'nope' },
        { ...good, files: { 'habit/../x.md': '' } },
        { ...good, files: { 'habit/2026-12.md': 42 } },
        { ...good, exportedAt: 'nope' },
        { ...good, friend: { code: 'short', secret: 'x', name: 'Ning' } },
    ];

    for (const value of bad) {
        assert.throws(() => parseBackup(value), undefined, JSON.stringify(value));
    }
});

test('parseBackup：没有好友身份也合法（Git 用户可以不分享）', () => {
    const backup = buildBackup({ files: FILES, exportedAt: '2026-12-01T00:00:00.000Z' });
    const parsed = parseBackup(JSON.stringify(backup));
    assert.equal(parsed.friend, undefined);
    assert.deepEqual(parsed.prefs, {
        size: 15.5,
        lh: 1.6,
        accent: '#af52de',
        lang: 'en',
        tabs: defaultTabs(),
    });
});

test('backupFileName：按日期起名', () => {
    assert.equal(backupFileName('2026-12-01'), 'habitonia-backup-2026-12-01.json');
    assert.match(
        backupFileName(),
        /^habitonia-backup-\d{4}-\d{2}-\d{2}\.json$/,
    );
});
