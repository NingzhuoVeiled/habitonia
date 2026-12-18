/**
 * local.mjs — 本地模式：不连 Git 也把数据存在这台设备上。
 *
 * 复用 sync.mjs 的镜像格式（lift:file:<path>），所以页面、解析、
 * 修为计算和 Git 模式完全一样；只是没有 transport。
 */

import { allowedBackupPath } from './core/backup.mjs';
import { parsePianoConfig } from './core/piano-config.mjs';

export const MODE_KEY = 'lift:mode';
export const MODE_LOCAL = 'local';
export const MODE_GIT = 'git';

const FILE_PREFIX = 'lift:file:';

export function loadMode(storage = globalThis.localStorage) {
    try {
        const mode = storage.getItem(MODE_KEY);
        return mode === MODE_LOCAL || mode === MODE_GIT ? mode : '';
    } catch {
        return '';
    }
}

export function saveMode(mode, storage = globalThis.localStorage) {
    try {
        if (mode === MODE_LOCAL || mode === MODE_GIT) {
            storage.setItem(MODE_KEY, mode);
        } else {
            storage.removeItem(MODE_KEY);
        }
    } catch {
        /* ignore */
    }
}

export function seedConfig(today = new Date().toISOString().slice(0, 10)) {
    return {
        version: 2,
        logDir: 'habit',
        cultivation: { since: today },
        dida: { since: today, tags: [] },
        workout: { file: 'workout', exercises: [] },
        habits: [],
    };
}

/** 从本地镜像加载全部数据；第一次进入时写一份空配置 */
export async function loadLocal(repo, today = new Date().toISOString().slice(0, 10)) {
    let text = repo.getText('habits.json');
    if (!text.trim()) {
        const seed = seedConfig(today);
        text = `${JSON.stringify(seed, null, 2)}\n`;
        repo.set('habits.json', text);
    }

    let config;
    try {
        config = JSON.parse(text);
    } catch {
        throw new Error('habits.json 不是合法 JSON');
    }

    const paths = [
        'notes.md',
        'piano.json',
        ...repo.mirrorPaths('habit'),
        ...repo.mirrorPaths('workout'),
        ...repo.mirrorPaths('dida'),
        ...repo.mirrorPaths('focus'),
        ...repo.mirrorPaths('refine'),
        ...repo.mirrorPaths('cave'),
        ...repo.mirrorPaths('piano'),
    ];
    const { texts } = await repo.load(paths);

    const months = {};
    const workouts = {};
    const dida = {};
    const focus = {};
    const refine = {};
    const cave = {};
    const piano = {};
    for (const [path, value] of Object.entries(texts)) {
        if (path.startsWith('habit/')) {
            months[path.slice('habit/'.length, -3)] = value;
        } else if (path.startsWith('workout/')) {
            workouts[path.slice('workout/'.length, -3)] = value;
        } else if (path.startsWith('dida/')) {
            dida[path.slice('dida/'.length, -3)] = value;
        } else if (path.startsWith('focus/')) {
            focus[path.slice('focus/'.length, -3)] = value;
        } else if (path.startsWith('refine/')) {
            refine[path.slice('refine/'.length, -3)] = value;
        } else if (path.startsWith('cave/')) {
            cave[path.slice('cave/'.length, -3)] = value;
        } else if (path.startsWith('piano/')) {
            piano[path.slice('piano/'.length, -3)] = value;
        }
    }

    return {
        config,
        months,
        workouts,
        dida,
        focus,
        refine,
        cave,
        piano,
        pianoCfg: parsePianoConfig(texts['piano.json'] ?? ''),
        note: texts['notes.md'] ?? '',
    };
}

/** 备份用：收集镜像里的所有文件原文 */
export function collectFiles(storage = globalThis.localStorage) {
    const files = {};
    try {
        const keys = [];
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && key.startsWith(FILE_PREFIX)) keys.push(key);
        }
        for (const key of keys) {
            const path = key.slice(FILE_PREFIX.length);
            const text = storage.getItem(key);
            if (typeof text === 'string') files[path] = text;
        }
    } catch {
        /* ignore */
    }
    return files;
}

/** 恢复用：清掉所有数据文件，再写入白名单文件；token / 配置不动 */
export function restoreFiles(storage, files) {
    const keys = [];
    try {
        for (let i = 0; i < storage.length; i++) {
            const key = storage.key(i);
            if (key && key.startsWith(FILE_PREFIX)) keys.push(key);
        }
        for (const key of keys) storage.removeItem(key);

        for (const [path, text] of Object.entries(files ?? {})) {
            if (!allowedBackupPath(path) || typeof text !== 'string') continue;
            storage.setItem(`${FILE_PREFIX}${path}`, text);
        }
    } catch {
        /* 配额满就让调用方重新加载；已经写进去的不会丢 */
    }
}
