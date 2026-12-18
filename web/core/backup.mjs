/**
 * backup.mjs — 本地模式的备份/恢复（纯函数）。
 *
 * 备份只装数据文件原文和显示偏好，外加可选的好友身份。
 * Git / 滴答 token 永远不进备份；路径白名单同时挡住路径穿越。
 */

import { normalizeLang } from './i18n.mjs';
import { normalizeTabs } from './tab-prefs.mjs';

export const BACKUP_APP = 'habitonia';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_FILES = 2000;
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

const MONTH_FILE = /^(habit|workout|dida|focus|refine|cave|piano)\/\d{4}-(0[1-9]|1[0-2])\.md$/;
const FRIEND_CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{10}$/;
const ACCENT = /^#[0-9a-f]{6}$/i;

const DEFAULT_PREFS = Object.freeze({
    size: 15.5,
    lh: 1.6,
    accent: '#af52de',
    lang: 'en',
    tabs: normalizeTabs(),
});

/** 只允许这几种数据文件；habits.json / piano.json 是配置，notes.md 是笔记 */
export function allowedBackupPath(path) {
    const p = String(path ?? '');
    return (
        p === 'habits.json' ||
        p === 'piano.json' ||
        p === 'notes.md' ||
        MONTH_FILE.test(p)
    );
}

function normalizePrefs(prefs) {
    const p = prefs && typeof prefs === 'object' ? prefs : {};
    const size = Number(p.size);
    const lh = Number(p.lh);
    const accent = String(p.accent ?? '');
    return {
        size: Number.isFinite(size) && size >= 10 && size <= 30 ? size : DEFAULT_PREFS.size,
        lh: Number.isFinite(lh) && lh >= 1 && lh <= 3 ? lh : DEFAULT_PREFS.lh,
        accent: ACCENT.test(accent) ? accent : DEFAULT_PREFS.accent,
        lang: normalizeLang(p.lang),
        tabs: normalizeTabs(p.tabs),
    };
}

function normalizeFriend(friend) {
    if (!friend || typeof friend !== 'object') return null;
    const code = String(friend.code ?? '').trim().toUpperCase();
    const secret = String(friend.secret ?? '');
    const name = String(friend.name ?? '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 24);
    if (!FRIEND_CODE.test(code)) return null;
    if (secret.length < 16 || secret.length > 200) return null;
    if (!name) return null;
    return { code, secret, name };
}

/** 由文件表生成备份对象；不合规的文件和 token 会被静默丢掉 */
export function buildBackup({
    files = {},
    prefs = DEFAULT_PREFS,
    friend = null,
    exportedAt = new Date().toISOString(),
} = {}) {
    const safeFiles = {};
    let bytes = 0;
    let count = 0;

    for (const [path, text] of Object.entries(files ?? {})) {
        if (!allowedBackupPath(path) || typeof text !== 'string') continue;
        bytes += path.length + text.length;
        count += 1;
        if (count > MAX_BACKUP_FILES || bytes > MAX_BACKUP_BYTES) {
            throw new Error('backup: too much data');
        }
        safeFiles[path] = text;
    }

    const backup = {
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        exportedAt: String(exportedAt),
        files: safeFiles,
        prefs: normalizePrefs(prefs),
    };

    const me = normalizeFriend(friend);
    if (me) backup.friend = me;
    return backup;
}

/** 读备份：坏版本、坏路径、坏时间都直接报错，避免恢复一半 */
export function parseBackup(input) {
    let raw = input;
    if (typeof raw === 'string') {
        try {
            raw = JSON.parse(raw);
        } catch {
            throw new Error('backup: not valid JSON');
        }
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new Error('backup: must be an object');
    }
    if (raw.app !== BACKUP_APP) {
        throw new Error('backup: not a Habitonia backup');
    }
    if (Number(raw.version) !== BACKUP_VERSION) {
        throw new Error('backup: unsupported version');
    }

    const exportedAt = String(raw.exportedAt ?? '');
    if (Number.isNaN(new Date(exportedAt).getTime())) {
        throw new Error('backup: invalid exportedAt');
    }

    if (!raw.files || typeof raw.files !== 'object' || Array.isArray(raw.files)) {
        throw new Error('backup: files must be an object');
    }

    const entries = Object.entries(raw.files);
    if (entries.length > MAX_BACKUP_FILES) {
        throw new Error('backup: too many files');
    }

    const files = {};
    let bytes = 0;
    for (const [path, text] of entries) {
        if (!allowedBackupPath(path)) {
            throw new Error(`backup: path not allowed: ${path}`);
        }
        if (typeof text !== 'string') {
            throw new Error(`backup: file must be text: ${path}`);
        }
        bytes += path.length + text.length;
        if (bytes > MAX_BACKUP_BYTES) {
            throw new Error('backup: too much data');
        }
        files[path] = text;
    }

    const backup = {
        app: BACKUP_APP,
        version: BACKUP_VERSION,
        exportedAt,
        files,
        prefs: normalizePrefs(raw.prefs),
    };

    if (raw.friend !== undefined && raw.friend !== null) {
        const me = normalizeFriend(raw.friend);
        if (!me) throw new Error('backup: invalid friend identity');
        backup.friend = me;
    }

    return backup;
}

export function backupFileName(today = new Date().toISOString().slice(0, 10)) {
    const iso = /^\d{4}-\d{2}-\d{2}$/.test(String(today))
        ? String(today)
        : new Date().toISOString().slice(0, 10);
    return `habitonia-backup-${iso}.json`;
}
