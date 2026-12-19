/**
 * app.mjs — 组合根：加载数据、注册页面、全局事件。
 *
 * 页面渲染在 web/pages/*.mjs；共享状态和外壳在 web/runtime.mjs。
 */

import { loadDev } from './dev-data.mjs';
import { createRepo, memStorage, repoFromConfig } from './sync.mjs';
import { esc } from './core/markdown.mjs';
import {
    state,
    $,
    readHash,
    lastMonths,
    refreshDerived,
    todayISO,
    loadCfg,
    loadPrefs,
    savePrefs,
    applyPrefs,
    render,
    renderStatus,
    renderKeepScroll,
    flash,
    syncDidaAll,
    saveCfg,
    saveCfgDraft,
    clearCfg,
    saveDidaToken,
    clearDidaToken,
    focusSince,
    saveFocusSince,
    didaConf,
    openConnect,
    setPage,
    setLang,
    tr,
    ensureVisibleTabPage,
    firstVisibleTab,
    registerPage,
    setAfterRender,
} from './runtime.mjs';
import {
    MODE_GIT,
    MODE_LOCAL,
    collectFiles,
    loadLocal,
    loadMode,
    restoreFiles,
    saveMode,
} from './local.mjs';
import { backupFileName, buildBackup, parseBackup } from './core/backup.mjs';
import { emptyPianoConfig, parsePianoConfig } from './core/piano-config.mjs';
import {
    focusYears,
    rangeFor,
    shiftAnchor,
} from './core/focus-stats.mjs';
import { normalizeFriendCode } from './core/friend-identity.mjs';
import { ME_KEY } from './friends-api.mjs';
import {
    buildMyCard,
    friendsClient,
    loadFriendsCache,
    profileName,
    refreshFriends,
    refreshFriendsOnForeground,
    registerMe,
    saveProfileName,
    schedulePublish,
    startFriendsPolling,
    unregisterMe,
} from './friends-runtime.mjs';
import {
    renderHabits,
    toggleHabit,
    openStats,
    renderStats,
    openHabitStat,
    backToHabits,
    openHabitAbout,
    renderHabitStat,
    openDaySheet,
    habitMonths,
} from './pages/habits.mjs';
import {
    seedRows,
    configuredExercises,
    renderWorkout,
    renderWorkoutStat,
    openExerciseStat,
    backToWorkout,
    workoutMonths,
    recordWeight,
    syncWorkout,
    addWorkoutSet,
    exerciseMonths,
    exerciseSeries,
    resolveExercise,
    toggleHistoryWindow,
    showChartTip,
    hideChartTip,
    armChartTipHide,
} from './pages/workout.mjs';
import { renderNote, saveNoteText } from './pages/note.mjs';
import { openClockSheet } from './pages/clock.mjs';
import {
    renderConnect,
    persistConfig,
    removeExercise,
    removeHabit,
    openExerciseSheet,
    moveHabit,
    moveExercise,
    moveHistoryColumn,
    openHabitEdit,
    addHabit,
    setAccent,
    stepPref,
    moveTabPref,
    toggleTabPref,
} from './pages/settings.mjs';
import { renderPractice } from './pages/practice.mjs';
import { renderFocusStat } from './pages/focus-stat.mjs';
import {
    renderPiano,
    selectPianoPiece,
    togglePianoView,
    togglePianoEditing,
    pickPianoTarget,
    savePianoInput,
    cancelPianoInput,
    recordPianoError,
    recordPianoGapError,
    deletePianoRecord,
    openPianoPieceSheet,
    openPianoSystemSheet,
    openPianoMeasureSheet,
    removePianoPiece,
    removePianoSystem,
    removePianoMeasure,
    duplicatePianoSystem,
} from './pages/piano.mjs';
import { renderLevel } from './pages/level.mjs';
import { renderAddFriend, renderFriends } from './pages/friends.mjs';
import { checkApkUpdate, maybeShowReleaseNotes } from './pages/releases.mjs';
import {
    maybeShowAchievementQueue,
    openAchievementsSheet,
} from './pages/achievements.mjs';
import { maybeShowRealmPopup } from './pages/realm-popup.mjs';
import { maybeShowCavePopup } from './pages/cave-popup.mjs';
import { openCaveSheet } from './pages/cave.mjs';

let popupsArmed = false;

function checkPopups() {
    if (!popupsArmed) return;
    // 突破优先；收下后由 popup-closed 事件接着看洞府 / 成就
    if (maybeShowRealmPopup()) return;
    if (maybeShowCavePopup()) return;
    maybeShowAchievementQueue();
}

async function loadPreview() {
    const dev = await loadDev();
    state.mode = 'preview';
    state.repo = createRepo({ storage: memStorage() });
    state.config = dev.habits;
    state.habits = dev.habits.habits ?? dev.habits;
    state.months = dev.months;
    state.workouts = dev.workouts;
    state.dida = dev.dida ?? {};
    state.focus = dev.focus ?? {};
    state.refine = dev.refine ?? {};
    state.cave = dev.cave ?? {};
    state.piano = dev.piano ?? {};
    state.pianoCfg = dev.pianoCfg
        ? parsePianoConfig(JSON.stringify(dev.pianoCfg))
        : emptyPianoConfig();
    state.note = dev.note;
    refreshDerived();
}

/** 本地模式：复用同一个镜像格式，只是没有 transport；数据只在这台设备 */
async function loadLocalMode() {
    state.busy = true;
    const repo = createRepo({ storage: localStorage });
    const data = await loadLocal(repo, state.today);

    state.mode = 'local';
    state.repo = repo;
    state.config = data.config;
    state.habits = data.config.habits ?? [];
    state.months = data.months;
    state.workouts = data.workouts;
    state.dida = data.dida;
    state.focus = data.focus;
    state.refine = data.refine ?? {};
    state.cave = data.cave ?? {};
    state.piano = data.piano ?? {};
    state.pianoCfg = data.pianoCfg ?? emptyPianoConfig();
    if (!state.noteEditing) state.note = data.note;
    refreshDerived();
    state.rows = seedRows();
    state.busy = false;
    render();

    Promise.resolve(syncDidaAll())
        .catch(() => {})
        .finally(() => schedulePublish(1500));
}

/**
 * 原生壳里没有浏览器下载：写到缓存目录，再调系统分享面板。
 * 返回 'ok' | 'cancel' | 'failed' | false（false = 不是原生壳）。
 */
async function shareNativeBackup(text, filename) {
    const cap = globalThis.Capacitor;
    if (!cap?.isNativePlatform?.()) return false;
    const plugins = cap.Plugins;
    if (!plugins?.Filesystem || !plugins?.Share) return 'failed';
    try {
        await plugins.Filesystem.writeFile({
            path: filename,
            data: text,
            directory: 'CACHE',
            encoding: 'utf8',
        });
        const { uri } = await plugins.Filesystem.getUri({
            path: filename,
            directory: 'CACHE',
        });
        await plugins.Share.share({
            title: 'Habitonia backup',
            url: uri,
        });
        return 'ok';
    } catch (error) {
        return /cancel/i.test(String(error?.message || ''))
            ? 'cancel'
            : 'failed';
    }
}

function downloadBackup(text, filename) {
    try {
        const blob = new Blob([text], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
        navigator.clipboard?.writeText(text);
        flash(tr('Backup copied to clipboard'));
    }
}

/* 删除后的 5 秒撤销条；只对本地配置删除生效 */
let undoTimer = 0;

function hideUndo() {
    clearTimeout(undoTimer);
    const host = $('undo');
    if (host) host.hidden = true;
}

function showUndo(message, undo) {
    const host = $('undo');
    if (!host || typeof undo !== 'function') return;
    host.hidden = false;
    host.innerHTML = `<span>${esc(message)}</span><button type="button" id="undoBtn">${esc(
        tr('Undo'),
    )}</button>`;
    clearTimeout(undoTimer);
    host.querySelector('#undoBtn')?.addEventListener(
        'click',
        () => {
            hideUndo();
            undo();
        },
        { once: true },
    );
    undoTimer = setTimeout(hideUndo, 5000);
}

/**
 * 跨午夜：App 一直开着时也要把"今天"切到新的一天，
 * 否则第二天打卡会写到昨天。
 */
function checkDayRollover() {
    const today = todayISO();
    if (today === state.today) return false;

    const monthChanged = today.slice(0, 7) !== state.today.slice(0, 7);
    state.today = today;
    state.weightEditing = false;
    state.weightPick = null;
    if (monthChanged) state.woMonth = today.slice(0, 7);

    refreshDerived();
    state.rows = seedRows();
    render();
    renderStatus();
    return true;
}

async function exportBackup() {
    try {
        const text = JSON.stringify(
            buildBackup({
                files: collectFiles(localStorage),
                prefs: state.prefs,
                friend: friendsClient.me(),
                exportedAt: new Date().toISOString(),
            }),
            null,
            2,
        );
        const filename = backupFileName(state.today);

        const native = await shareNativeBackup(text, filename);
        if (native === 'ok') {
            flash(tr('Backup shared'));
            return;
        }
        if (native === 'cancel') return;
        if (native === 'failed') {
            flash(tr('Backup failed'), true);
            return;
        }

        const file =
            typeof File === 'function'
                ? new File([text], filename, { type: 'application/json' })
                : null;

        if (file && navigator.canShare?.({ files: [file] })) {
            try {
                await navigator.share({
                    files: [file],
                    title: 'Habitonia backup',
                    text: 'Keep this file safe — it restores your local data and friend identity.',
                });
                flash(tr('Backup shared'));
                return;
            } catch {
                /* 用户取消或分享不可用，退回下载 */
            }
        }
        downloadBackup(text, filename);
        flash(tr('Backup downloaded'));
    } catch (error) {
        flash(error?.message || tr('Backup failed'), true);
    }
}

async function importBackupFile(file) {
    if (!file) return;
    if (loadMode() !== MODE_LOCAL) {
        flash(tr('Restore is available in local mode only'), true);
        return;
    }
    try {
        const backup = parseBackup(await file.text());
        if (
            !confirm(
                tr('Restore this backup? It replaces the data on this device. Your Git and Dida tokens are not touched.'),
            )
        ) {
            return;
        }
        restoreFiles(localStorage, backup.files);
        state.prefs = { ...state.prefs, ...backup.prefs };
        savePrefs();
        applyPrefs();
        ensureVisibleTabPage();
        if (backup.friend) {
            localStorage.setItem(ME_KEY, JSON.stringify(backup.friend));
        }
        await reload();
        loadFriendsCache();
        refreshFriends({ force: true });
        schedulePublish(0);
        flash(tr('Backup restored'));
    } catch (error) {
        flash(error?.message || tr('Restore failed'), true);
    }
}

function makeLiveRepo(cfg) {
    return repoFromConfig(cfg, {
        onStatus: (s) => {
            state.status = s;
            if (!state.connectOpen) renderStatus();
        },
    });
}

/** 后台刷新时，本地刚改过的文件优先，别用远端覆盖 */
function localFirst(repo, path, texts) {
    return repo.isDirty(path) ? repo.getText(path) : texts[path] ?? '';
}

/**
 * 用 localStorage 镜像先画一屏，不发任何网络请求。
 * 条件不满足（首次安装 / 新月第一天还没有基线）返回 false，让调用方走完整加载。
 */
function loadLiveMirror(cfg) {
    const repo = makeLiveRepo(cfg);
    let cfgJson;
    try {
        cfgJson = JSON.parse(repo.getText('habits.json') || 'null');
    } catch {
        return false;
    }
    if (!cfgJson) return false;

    const month = state.today.slice(0, 7);
    const habitPaths = repo.mirrorPaths('habit');
    const workoutPaths = repo.mirrorPaths('workout');
    const didaPaths = repo.mirrorPaths('dida');
    const focusPaths = repo.mirrorPaths('focus');
    const refinePaths = repo.mirrorPaths('refine');
    const cavePaths = repo.mirrorPaths('cave');
    const pianoPaths = repo.mirrorPaths('piano');
    const habitCurrent = `habit/${month}.md`;
    const workoutCurrent = `workout/${month}.md`;
    const pianoCurrent = `piano/${month}.md`;

    // 当月文件必须有基线：否则首屏后立刻打卡会写不进去
    if (
        !habitPaths.includes(habitCurrent) ||
        !workoutPaths.includes(workoutCurrent) ||
        !pianoPaths.includes(pianoCurrent) ||
        !repo.hasBase(habitCurrent) ||
        !repo.hasBase(workoutCurrent) ||
        !repo.hasBase(pianoCurrent) ||
        !repo.hasBase('habits.json') ||
        !repo.hasBase('piano.json') ||
        !repo.hasBase('notes.md')
    ) {
        return false;
    }

    state.mode = 'live';
    state.repo = repo;
    state.config = cfgJson;
    state.habits = cfgJson.habits ?? [];
    state.months = {};
    for (const p of habitPaths) {
        const t = repo.getText(p);
        if (t) state.months[p.slice('habit/'.length, -3)] = t;
    }
    state.workouts = {};
    for (const p of workoutPaths) {
        const t = repo.getText(p);
        if (t) state.workouts[p.slice('workout/'.length, -3)] = t;
    }
    state.dida = {};
    for (const p of didaPaths) {
        const t = repo.getText(p);
        if (t) state.dida[p.slice('dida/'.length, -3)] = t;
    }
    state.focus = {};
    for (const p of focusPaths) {
        const t = repo.getText(p);
        if (t) state.focus[p.slice('focus/'.length, -3)] = t;
    }
    state.refine = {};
    for (const p of refinePaths) {
        const t = repo.getText(p);
        if (t) state.refine[p.slice('refine/'.length, -3)] = t;
    }
    state.cave = {};
    for (const p of cavePaths) {
        const t = repo.getText(p);
        if (t) state.cave[p.slice('cave/'.length, -3)] = t;
    }
    state.pianoCfg = parsePianoConfig(repo.getText('piano.json'));
    state.piano = {};
    for (const p of pianoPaths) {
        const t = repo.getText(p);
        if (t) state.piano[p.slice('piano/'.length, -3)] = t;
    }
    if (!state.noteEditing) state.note = repo.getText('notes.md');
    refreshDerived();
    return true;
}

async function loadLive(cfg, existing = null) {
    const repo = existing ?? makeLiveRepo(cfg);
    // 完整加载（换仓库 / 首次安装）：旧仓库的滴答 / 专注镜像不能带过来
    if (!existing) {
        state.dida = {};
        state.focus = {};
        state.piano = {};
        state.pianoCfg = emptyPianoConfig();
    }
    const month = state.today.slice(0, 7);

    // 累计天数要准，所以拉全部习惯月份，不只最近几个月（每月文件只有几 KB）。
    // 四个目录一次并行列出，别串行等四轮。
    const listOr = async (dir, fallback) => {
        try {
            return await repo.list(dir);
        } catch {
            return fallback;
        }
    };
    let [habitPaths, workoutPaths, refinePaths, cavePaths, pianoPaths] = await Promise.all([
        listOr('habit', []),
        listOr('workout', [`workout/${month}.md`]),
        listOr('refine', []),
        listOr('cave', []),
        listOr('piano', []),
    ]);
    if (habitPaths.length === 0) {
        habitPaths = lastMonths(month, 6).map((m) => `habit/${m}.md`);
    }
    if (workoutPaths.length === 0) workoutPaths = [`workout/${month}.md`];
    if (refinePaths.length === 0) refinePaths = [`refine/${month}.md`];
    if (cavePaths.length === 0) cavePaths = [`cave/${month}.md`];

    // 当月文件可能还不存在（每月第一天）：也要拉一次拿到空基线，
    // 否则 sync 里 base 为 null，新写的第一条不会被判成脏文件、永远推不上去
    if (!habitPaths.includes(`habit/${month}.md`)) habitPaths.push(`habit/${month}.md`);
    if (!workoutPaths.includes(`workout/${month}.md`)) workoutPaths.push(`workout/${month}.md`);
    if (!refinePaths.includes(`refine/${month}.md`)) refinePaths.push(`refine/${month}.md`);
    if (!cavePaths.includes(`cave/${month}.md`)) cavePaths.push(`cave/${month}.md`);
    if (!pianoPaths.includes(`piano/${month}.md`)) pianoPaths.push(`piano/${month}.md`);

    const paths = [
        'habits.json',
        'piano.json',
        'notes.md',
        ...habitPaths,
        ...workoutPaths,
        ...refinePaths,
        ...cavePaths,
        ...pianoPaths,
    ];
    const { texts, error } = await repo.load(paths);

    // 读不到 habits.json 只有两种可能：仓库是空的，或者 token 看不到这个仓库。
    // 这两种都必须显式报错，否则界面会安静地显示成"空的"，很难查。
    const cfgText = localFirst(repo, 'habits.json', texts);
    if (error && !cfgText) throw error;
    if (!cfgText) {
        throw new Error(
            'habits.json not found — check that the token can access this repository',
        );
    }

    let cfgJson;
    try {
        cfgJson = JSON.parse(cfgText);
    } catch {
        throw new Error('habits.json 不是合法 JSON');
    }

    state.mode = 'live';
    state.repo = repo;
    state.config = cfgJson;
    state.habits = cfgJson.habits ?? [];
    state.months = {};
    for (const p of habitPaths) {
        const t = localFirst(repo, p, texts);
        if (t) state.months[p.slice('habit/'.length, -3)] = t;
    }
    state.workouts = {};
    for (const p of workoutPaths) {
        const t = localFirst(repo, p, texts);
        if (t) state.workouts[p.slice('workout/'.length, -3)] = t;
    }
    state.refine = {};
    for (const p of refinePaths) {
        const t = localFirst(repo, p, texts);
        if (t) state.refine[p.slice('refine/'.length, -3)] = t;
    }
    state.cave = {};
    for (const p of cavePaths) {
        const t = localFirst(repo, p, texts);
        if (t) state.cave[p.slice('cave/'.length, -3)] = t;
    }
    state.pianoCfg = parsePianoConfig(localFirst(repo, 'piano.json', texts));
    state.piano = {};
    for (const p of pianoPaths) {
        const t = localFirst(repo, p, texts);
        if (t) state.piano[p.slice('piano/'.length, -3)] = t;
    }
    if (!state.noteEditing) {
        state.note = localFirst(repo, 'notes.md', texts);
    }
    refreshDerived();
}

async function reload() {
    state.connectOpen = false;
    state.busy = true;

    if (loadMode() === MODE_LOCAL) {
        try {
            await loadLocalMode();
        } catch (err) {
            state.busy = false;
            $('view').innerHTML = `
              <div class="card"><div class="empty">
                ${esc(tr('Could not load local data.'))}<br><span class="mono">${esc(err.message)}</span>
              </div></div>
              <div class="savebar">
                <button class="savebtn" id="retry">${esc(tr('Retry'))}</button>
                <button class="editbtn" id="openConnect">${esc(tr('Data settings'))}</button>
              </div>`;
        }
        return;
    }

    // 先用本地镜像秒开；首次安装 / 新月第一天没有基线时才显示 Loading
    if (state.cfg && loadLiveMirror(state.cfg)) {
        state.rows = seedRows();
        state.busy = false;
        state.status = {
            state: 'refreshing',
            pending: state.repo.dirtyPaths().size,
        };
        render();

        // 后台刷新：主数据 → 滴答日志 → 新任务；不挡当前界面
        loadLive(state.cfg, state.repo)
            .then(() => {
                state.rows = seedRows();
                const typing =
                    document.activeElement?.matches('input, textarea, select') ??
                    false;
                if (!state.connectOpen && !state.noteEditing && !typing) {
                    renderKeepScroll();
                }
            })
            .catch((err) => {
                state.status = {
                    state: 'error',
                    error: err?.message || 'refresh failed',
                    pending: state.repo?.dirtyPaths().size ?? 0,
                };
                renderStatus();
            })
            .finally(() => {
                Promise.resolve(syncDidaAll())
                    .catch(() => {})
                    .finally(() => schedulePublish(1500));
            });
        return;
    }

    $('view').innerHTML = '<div class="card"><div class="empty">Loading…</div></div>';
    try {
        if (state.cfg) {
            await loadLive(state.cfg);
            state.rows = seedRows();
            state.busy = false;
            render();
            schedulePublish(1500);
            Promise.resolve(syncDidaAll())
                .catch(() => {})
                .finally(() => schedulePublish(1500));
        } else {
            await loadPreview();
            state.rows = seedRows();
            state.busy = false;
            render();
        }
    } catch (err) {
        state.busy = false;

        // 部署到线上时没有本地 fixture：没配置就直接进连接页
        if (!state.cfg) {
            state.connectOpen = true;
            render();
            flash(tr('Connect your repository to start'), true);
            return;
        }

        $('view').innerHTML = `
          <div class="card"><div class="empty">
            ${esc(tr('Could not load data.'))}<br><span class="mono">${esc(err.message)}</span>
          </div></div>
          <div class="savebar">
            <button class="savebtn" id="retry">${esc(tr('Retry'))}</button>
            <button class="editbtn" id="openConnect">${esc(tr('Connection settings'))}</button>
          </div>`;
    }
}

/* ───────────── 交互 ───────────── */

/** 连接表单 → 配置对象；branch 只在其他字段有内容时才默认 main */
function cfgFromForm(host) {
    const owner = $('c-owner')?.value.trim() ?? '';
    const repo = $('c-repo')?.value.trim() ?? '';
    const token = $('c-token')?.value.trim() ?? '';
    const branch = $('c-branch')?.value.trim() ?? '';
    return {
        host: host || state.cfgHost || 'github',
        owner,
        repo,
        token,
        branch:
            owner || repo || token
                ? branch || (host === 'gitee' ? 'master' : 'main')
                : '',
    };
}

function bind() {
    $('tabbar').addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-page]');
        if (!btn) return;
        setPage(btn.dataset.page);
        if (btn.dataset.page === 'friends') refreshFriends({ force: true });
    });

    $('date').addEventListener('click', () => {
        if (state.page === 'stats') setPage('habit');
        else openStats();
    });

    $('topbar').addEventListener('click', (ev) => {
        if (ev.target.closest('#noteBtn')) {
            setPage('note');
            return;
        }
        if (ev.target.closest('#clockBtn')) {
            openClockSheet();
            return;
        }
        if (ev.target.closest('#addFriendTop')) {
            setPage('addfriend');
            return;
        }
        if (ev.target.closest('#achievementsBtn')) {
            openAchievementsSheet();
            return;
        }
        if (ev.target.closest('#focusStatsBtn')) {
            setPage('focus-stat');
            return;
        }
        if (ev.target.closest('#caveBtn')) {
            openCaveSheet();
            return;
        }
        if (ev.target.closest('#openSettings') || ev.target.closest('#syncdot')) {
            if (state.connectOpen) {
                state.connectOpen = false;
                state.settingsView = '';
                render();
            } else {
                openConnect();
            }
        }
    });

    $('view').addEventListener('click', (ev) => {
        if (ev.target.closest('#retry')) {
            reload();
            return;
        }
        if (ev.target.closest('#openConnect')) {
            openConnect();
            return;
        }

        if (state.connectOpen) {
            if (ev.target.closest('#settingsDone')) {
                state.connectOpen = false;
                state.settingsView = '';
                render();
                return;
            }
            if (ev.target.closest('#settingsBack')) {
                state.settingsView = ev.target.closest('#settingsBack').dataset.back || '';
                render();
                return;
            }
            const cfgHostBtn = ev.target.closest('[data-cfg-host]');
            if (cfgHostBtn) {
                const next = cfgHostBtn.dataset.cfgHost === 'gitee' ? 'gitee' : 'github';
                const previous = state.cfgHost || state.cfg?.host || 'github';
                if (next === previous) return;
                // 切换托管商：当前表单先记到原来那家，再显示新那家保存过的内容
                saveCfgDraft(cfgFromForm(previous));
                state.cfgHost = next;
                render();
                return;
            }
            const settingsRow = ev.target.closest('[data-settings]');
            if (settingsRow) {
                state.settingsView = settingsRow.dataset.settings;
                render();
                if (state.settingsView === 'friends') {
                    refreshFriends({ force: true }).then(() => {
                        if (state.connectOpen && state.settingsView === 'friends') {
                            render();
                        }
                    });
                }
                return;
            }
            const langBtn = ev.target.closest('[data-lang]');
            if (langBtn) {
                setLang(langBtn.dataset.lang);
                return;
            }
            const tabMove = ev.target.closest('[data-tab-move]');
            if (tabMove) {
                moveTabPref(tabMove.dataset.tabMove, Number(tabMove.dataset.dir));
                return;
            }
            if (ev.target.closest('#saveProfile')) {
                const name = saveProfileName($('profileName')?.value ?? '');
                render();
                flash(tr('Saved as {name}', { name }));
                return;
            }
            if (ev.target.closest('#settingsGoFriends')) {
                state.connectOpen = false;
                state.settingsView = '';
                setPage('friends');
                return;
            }
            if (ev.target.closest('#settingsFriendsRefresh')) {
                refreshFriends({ force: true }).then(() => {
                    if (state.connectOpen && state.settingsView === 'friends') {
                        render();
                    }
                });
                return;
            }
            const settingsFriendRemove = ev.target.closest(
                '[data-settings-friend-remove]',
            );
            if (settingsFriendRemove) {
                if (
                    !confirm(
                        tr('Remove this friend? They will disappear from both lists.'),
                    )
                ) {
                    return;
                }
                friendsClient
                    .remove(settingsFriendRemove.dataset.settingsFriendRemove)
                    .then(() => refreshFriends({ force: true }))
                    .then(() => {
                        if (state.connectOpen && state.settingsView === 'friends') {
                            render();
                            flash(tr('Friend removed'));
                        }
                    })
                    .catch((error) =>
                        flash(error?.message || tr('Could not remove friend'), true),
                    );
                return;
            }
            if (ev.target.closest('#c-cancel')) {
                state.settingsView = '';
                render();
                return;
            }
            if (ev.target.closest('#c-off')) {
                clearCfg();
                state.cfg = null;
                saveMode(MODE_LOCAL);
                reload();
                return;
            }
            if (ev.target.closest('#c-local')) {
                saveMode(MODE_LOCAL);
                reload();
                return;
            }
            if (ev.target.closest('#c-save')) {
                const cfg = cfgFromForm(state.cfgHost || state.cfg?.host || 'github');
                if (!cfg.owner || !cfg.repo || !cfg.token) {
                    flash(tr('Owner, repository and token are required'), true);
                    return;
                }
                if (
                    loadMode() === MODE_LOCAL &&
                    !confirm(
                        tr("Connect this repository? The app will load data from the repository. Export a local backup first if you need this device's data."),
                    )
                ) {
                    return;
                }
                saveCfg(cfg);
                state.cfg = cfg;
                state.cfgHost = cfg.host;
                saveMode(MODE_GIT);
                reload();
                return;
            }
            if (ev.target.closest('#exportBackup')) {
                exportBackup();
                return;
            }
            if (ev.target.closest('#restoreBackup')) {
                $('restoreFile')?.click();
                return;
            }

            if (ev.target.closest('#d-save')) {
                const token = $('d-token')?.value.trim() ?? '';
                if (!token) {
                    flash(tr('Dida API token is required'), true);
                    return;
                }
                saveDidaToken(token);
                // 专注从第一次保存 token 的当天开始，不补历史
                if (!focusSince()) saveFocusSince(state.today);
                didaConf();
                persistConfig();
                if (state.mode !== 'preview') {
                    Promise.resolve(syncDidaAll({ force: true })).then(() =>
                        schedulePublish(1500),
                    );
                } else flash(tr('Token saved · preview only'), true);
                return;
            }
            if (ev.target.closest('#d-off')) {
                clearDidaToken();
                state.didaProjects = [];
                state.didaStatus = { state: 'idle', at: 0, message: '' };
                state.focusStatus = {
                    state: 'idle',
                    at: 0,
                    message: '',
                    count: 0,
                };
                renderConnect();
                return;
            }
            if (ev.target.closest('#d-sync')) {
                if (state.mode === 'preview') {
                    flash(tr('Connect or use local mode first'), true);
                    return;
                }
                Promise.resolve(syncDidaAll({ force: true })).then(() =>
                    schedulePublish(1500),
                );
                return;
            }
            if (ev.target.closest('#d-add')) {
                const tag = $('d-newtag')?.value.trim() ?? '';
                const soul = $('d-newsoul')?.value ?? '';
                if (!tag) {
                    flash(tr('Tag is required'), true);
                    return;
                }
                const conf = didaConf();
                if (conf.tags.some((r) => r.tag === tag)) {
                    flash(tr('Tag already mapped'), true);
                    return;
                }
                conf.tags.push({ tag, soul });
                persistConfig();
                return;
            }
            const dTagDel = ev.target.closest('[data-dida-tag-del]');
            if (dTagDel) {
                const conf = didaConf();
                conf.tags = conf.tags.filter(
                    (r) => r.tag !== dTagDel.dataset.didaTagDel,
                );
                persistConfig();
                return;
            }
            const dSug = ev.target.closest('[data-dida-suggest]');
            if (dSug) {
                const input = $('d-newtag');
                if (input) input.value = dSug.dataset.didaSuggest;
                return;
            }

            const exDel = ev.target.closest('.exdel');
            if (exDel && exDel.dataset.ex) {
                const name = exDel.dataset.ex;
                if (
                    !confirm(
                        tr('Remove exercise "{name}"? Its history stays in the markdown files.', {
                            name,
                        }),
                    )
                ) {
                    return;
                }
                const undo = removeExercise(name);
                if (undo) showUndo(tr('Exercise removed'), undo);
                return;
            }
            if (exDel && exDel.dataset.habitDel) {
                const name = exDel.dataset.habitDel;
                if (
                    !confirm(
                        tr('Remove habit "{name}"? Its history stays in the markdown files.', {
                            name,
                        }),
                    )
                ) {
                    return;
                }
                const undo = removeHabit(name);
                if (undo) showUndo(tr('Habit removed'), undo);
                return;
            }
            if (ev.target.closest('#addEx')) {
                openExerciseSheet(null);
                return;
            }
            const exEdit = ev.target.closest('[data-ex-edit]');
            if (exEdit) {
                const ex = configuredExercises().find((e) => e.name === exEdit.dataset.exEdit);
                if (ex) openExerciseSheet(ex);
                return;
            }

            const hUp = ev.target.closest('[data-habit-up]');
            if (hUp) {
                moveHabit(hUp.dataset.habitUp, -1);
                return;
            }
            const hDown = ev.target.closest('[data-habit-down]');
            if (hDown) {
                moveHabit(hDown.dataset.habitDown, 1);
                return;
            }
            const exUp = ev.target.closest('[data-ex-up]');
            if (exUp) {
                moveExercise(exUp.dataset.exUp, -1);
                return;
            }
            const exDown = ev.target.closest('[data-ex-down]');
            if (exDown) {
                moveExercise(exDown.dataset.exDown, 1);
                return;
            }
            const hcolUp = ev.target.closest('[data-hcol-up]');
            if (hcolUp) {
                moveHistoryColumn(hcolUp.dataset.hcolUp, -1);
                return;
            }
            const hcolDown = ev.target.closest('[data-hcol-down]');
            if (hcolDown) {
                moveHistoryColumn(hcolDown.dataset.hcolDown, 1);
                return;
            }

            const hEdit = ev.target.closest('.hatedit');
            if (hEdit) {
                const habit = state.habits.find((x) => x.name === hEdit.dataset.habit);
                if (habit) openHabitEdit(habit);
                return;
            }
            if (ev.target.closest('#addHabit')) {
                addHabit();
                return;
            }

            const swatch = ev.target.closest('.swatch');
            if (swatch && swatch.dataset.accent) {
                setAccent(swatch.dataset.accent);
                return;
            }

            const step = ev.target.closest('.stepbtn');
            if (step) {
                stepPref(step.dataset.step, Number(step.dataset.dir));
                return;
            }
            return;
        }

        if (state.page === 'friends') {
            if (ev.target.closest('#openAddFriend')) {
                setPage('addfriend');
                return;
            }
            const accept = ev.target.closest('[data-friend-accept]');
            if (accept) {
                friendsClient
                    .accept(accept.dataset.friendAccept)
                    .then(() => refreshFriends({ force: true }))
                    .then(() => {
                        render();
                        flash(tr('Added'));
                    })
                    .catch((error) =>
                        flash(error?.message || tr('Could not accept'), true),
                    );
                return;
            }
            const decline = ev.target.closest('[data-friend-decline]');
            if (decline) {
                friendsClient
                    .decline(decline.dataset.friendDecline)
                    .then(() => refreshFriends({ force: true }))
                    .then(() => render())
                    .catch((error) =>
                        flash(error?.message || tr('Could not decline'), true),
                    );
                return;
            }
            const open = ev.target.closest('[data-friend-open]');
            if (open) {
                location.hash = `#f/${open.dataset.friendOpen}`;
                return;
            }
            return;
        }

        if (state.page === 'addfriend') {
            if (ev.target.closest('#backFriends')) {
                setPage('friends');
                return;
            }
            if (ev.target.closest('#createFriend')) {
                const name = profileName();
                const card = buildMyCard(name);
                registerMe({ name, card })
                    .then(() => {
                        render();
                        flash(tr('Friend code created'));
                    })
                    .catch((error) =>
                        flash(error?.message || tr('Could not create code'), true),
                    );
                return;
            }
            if (ev.target.closest('#copyFriendCode')) {
                const code = friendsClient.me()?.code ?? '';
                Promise.resolve(navigator.clipboard?.writeText(code))
                    .then(() => flash(tr('Code copied')))
                    .catch(() => flash(tr('Copy failed'), true));
                return;
            }
            if (ev.target.closest('#shareFriendCode')) {
                const code = friendsClient.me()?.code ?? '';
                if (navigator.share) {
                    navigator.share({
                        text: `Add me on Habitonia — my friend code: ${code}`,
                    }).catch(() => {});
                } else {
                    Promise.resolve(navigator.clipboard?.writeText(code))
                        .then(() => flash(tr('Code copied')))
                        .catch(() => flash(tr('Copy failed'), true));
                }
                return;
            }
            if (ev.target.closest('#friendRefresh')) {
                refreshFriends({ force: true }).then(() => render());
                return;
            }
            if (ev.target.closest('#addFriend')) {
                const code = normalizeFriendCode($('friendCodeInput')?.value ?? '');
                if (!code) {
                    flash(tr('Enter a 10-character friend code'), true);
                    return;
                }
                friendsClient
                    .request(code)
                    .then((res) => {
                        state.friendCodeDraft = '';
                        return refreshFriends({ force: true }).then(() => res);
                    })
                    .then((res) => {
                        render();
                        flash(
                            res.status === 'accepted'
                                ? 'You are now friends'
                                : res.status === 'friends'
                                  ? 'Already friends'
                                  : 'Request sent',
                        );
                    })
                    .catch((error) =>
                        flash(error?.message || 'Could not send request', true),
                    );
                return;
            }
            if (ev.target.closest('#friendOff')) {
                if (
                    !confirm(
                        tr('Stop sharing your friend code? Friends will no longer see your card.'),
                    )
                ) {
                    return;
                }
                unregisterMe()
                    .then(() => {
                        render();
                        flash(tr('Sharing stopped'));
                    })
                    .catch((error) =>
                        flash(error?.message || tr('Could not stop sharing'), true),
                    );
                return;
            }
            return;
        }

        if (state.page === 'level') {
            if (ev.target.closest('#toggleLevelSection')) {
                state.levelPickerOpen = !state.levelPickerOpen;
                if (!state.levelPickerOpen) state.levelSection = '';
                render();
                return;
            }
            const sec = ev.target.closest('[data-level-section]');
            if (sec) {
                const next = sec.dataset.levelSection;
                state.levelSection = state.levelSection === next ? '' : next;
                render();
                return;
            }
            const xpRange = ev.target.closest('[data-xp-range]');
            if (xpRange) {
                state.levelXpRange = xpRange.dataset.xpRange;
                render();
                return;
            }
            return;
        }

        if (state.page === 'practice') {
            if (ev.target.closest('#didaSync')) {
                syncDidaAll({ force: true });
                return;
            }
            if (
                ev.target.closest('#didaSettings') ||
                ev.target.closest('#focusSettings')
            ) {
                openConnect();
                return;
            }
            return;
        }

        if (state.page === 'focus-stat') {
            if (ev.target.closest('#backFocusStats')) {
                setPage('practice');
                return;
            }
            const period = ev.target.closest('[data-fstats-period]');
            if (period) {
                state.fstatsPeriod =
                    period.dataset.fstatsPeriod || 'day';
                if (state.fstatsPeriod !== 'custom') {
                    state.fstatsAnchor = state.today;
                }
                renderKeepScroll();
                return;
            }
            const nav = ev.target.closest('[data-fstats-nav]');
            if (nav) {
                const delta = Number(nav.dataset.fstatsNav) || 0;
                const anchor =
                    state.fstatsAnchor <= state.today
                        ? state.fstatsAnchor
                        : state.today;
                const next = shiftAnchor(
                    state.fstatsPeriod,
                    anchor,
                    delta,
                );
                const range = rangeFor(state.fstatsPeriod, next, {
                    start: state.fstatsCustomStart,
                    end: state.fstatsCustomEnd,
                });
                if (delta > 0 && range.start > state.today) return;
                state.fstatsAnchor = next;
                renderKeepScroll();
                return;
            }
            const yearBtn = ev.target.closest('[data-fstats-year]');
            if (yearBtn) {
                const years = focusYears(state.focusByDate, state.today);
                const minYear = years[0] ?? Number(state.today.slice(0, 4));
                const maxYear =
                    years.at(-1) ?? Number(state.today.slice(0, 4));
                const next = Math.max(
                    minYear,
                    Math.min(
                        maxYear,
                        Number(state.fstatsYear) +
                            Number(yearBtn.dataset.fstatsYear),
                    ),
                );
                state.fstatsYear = next;
                renderKeepScroll();
                return;
            }
            return;
        }

        if (state.page === 'piano') {
            if (ev.target.closest('#pianoViewToggle')) {
                togglePianoView();
                return;
            }
            if (ev.target.closest('[data-piano-edit-toggle]')) {
                togglePianoEditing();
                return;
            }
            if (ev.target.closest('#emptyAddPianoPiece')) {
                openPianoPieceSheet();
                return;
            }

            if (state.pianoEditing) {
                const pieceRename = ev.target.closest(
                    '[data-piano-piece-rename]',
                );
                if (pieceRename) {
                    openPianoPieceSheet(pieceRename.dataset.pianoPieceRename);
                    return;
                }
                const pieceDel = ev.target.closest('[data-piano-piece-del]');
                if (pieceDel) {
                    if (
                        !confirm(
                            tr(
                                'Remove this piece? Its BPM records stay in the markdown files but are hidden from stats.',
                            ),
                        )
                    ) {
                        return;
                    }
                    const undo = removePianoPiece(
                        pieceDel.dataset.pianoPieceDel,
                    );
                    if (undo) showUndo(tr('Piece removed'), undo);
                    return;
                }
                const sysAdd = ev.target.closest('[data-piano-sys-add]');
                if (sysAdd) {
                    openPianoSystemSheet({
                        pieceId: sysAdd.dataset.pianoSysAdd,
                    });
                    return;
                }
                const sysRename = ev.target.closest('[data-piano-sys-rename]');
                if (sysRename) {
                    openPianoSystemSheet({
                        systemId: sysRename.dataset.pianoSysRename,
                    });
                    return;
                }
                const sysDup = ev.target.closest('[data-piano-sys-dup]');
                if (sysDup) {
                    duplicatePianoSystem(sysDup.dataset.pianoSysDup);
                    return;
                }
                const sysDel = ev.target.closest('[data-piano-sys-del]');
                if (sysDel) {
                    if (
                        !confirm(
                            tr(
                                'Remove this system? Its BPM records stay in the markdown files but are hidden from stats.',
                            ),
                        )
                    ) {
                        return;
                    }
                    const undo = removePianoSystem(sysDel.dataset.pianoSysDel);
                    if (undo) showUndo(tr('System removed'), undo);
                    return;
                }
                const measureAdd = ev.target.closest(
                    '[data-piano-measure-add]',
                );
                if (measureAdd) {
                    openPianoMeasureSheet({
                        systemId: measureAdd.dataset.pianoMeasureAdd,
                    });
                    return;
                }
                const measureRename = ev.target.closest(
                    '[data-piano-measure-rename]',
                );
                if (measureRename) {
                    openPianoMeasureSheet({
                        measureId: measureRename.dataset.pianoMeasureRename,
                    });
                    return;
                }
                const measureDel = ev.target.closest(
                    '[data-piano-measure-del]',
                );
                if (measureDel) {
                    const undo = removePianoMeasure(
                        measureDel.dataset.pianoMeasureDel,
                    );
                    if (undo) showUndo(tr('Measure removed'), undo);
                    return;
                }
                return;
            }

            const del = ev.target.closest('[data-piano-del]');
            if (del) {
                const res = deletePianoRecord(del.dataset.pianoDel);
                if (res) {
                    showUndo(
                        tr(
                            res.kind === 'error'
                                ? 'Error mark removed'
                                : 'BPM record removed',
                        ),
                        res.undo,
                    );
                }
                return;
            }
            const gapBtn = ev.target.closest('[data-piano-gap-err]');
            if (gapBtn) {
                const res = recordPianoGapError({
                    pieceId: gapBtn.dataset.pianoPiece,
                    gapType: gapBtn.dataset.pianoGapErr,
                    systemId: gapBtn.dataset.pianoSystem || '',
                    afterId: gapBtn.dataset.pianoAfter || '',
                    beforeId: gapBtn.dataset.pianoBefore || '',
                });
                if (!res.ok) flash(res.error, true);
                return;
            }
            const errBtn = ev.target.closest('[data-piano-error]');
            if (errBtn) {
                const res = recordPianoError(
                    errBtn.dataset.pianoPiece,
                    errBtn.dataset.pianoSystem,
                    errBtn.dataset.pianoMeasure || '',
                );
                if (!res.ok) flash(res.error, true);
                return;
            }
            const pick = ev.target.closest('[data-piano-pick]');
            if (pick) {
                pickPianoTarget(
                    pick.dataset.pianoPiece,
                    pick.dataset.pianoSystem,
                    pick.dataset.pianoMeasure || '',
                );
                return;
            }
            if (ev.target.closest('[data-piano-save]')) {
                savePianoInput();
                return;
            }
            if (ev.target.closest('[data-piano-cancel]')) {
                cancelPianoInput();
                return;
            }
            return;
        }

        if (state.page === 'note') {
            if (ev.target.closest('#backNote')) {
                // 编辑中直接返回也要落盘，别把刚敲的字丢了
                if (state.noteEditing) {
                    state.noteEditing = false;
                    saveNoteText();
                }
                setPage('habit');
                return;
            }
            if (state.noteEditing) {
                if (ev.target.closest('#doneNote')) {
                    state.noteEditing = false;
                    saveNoteText();
                    renderNote();
                    renderStatus();
                }
                return;
            }
            if (ev.target.closest('#editNote')) {
                state.noteEditing = true;
                renderNote();
                const ta = $('noteText');
                if (ta) {
                    ta.focus();
                    ta.setSelectionRange(ta.value.length, ta.value.length);
                }
            }
            return;
        }

        // 统计页现在纯展示，格子点不动
        if (state.page === 'stats') return;

        if (state.page === 'habit') {
            const row = ev.target.closest('.row[data-name]');
            if (!row) return;
            // 圆点 = 打卡；行的其余部分 = 进这个习惯的月度页
            if (ev.target.closest('.tick')) toggleHabit(row.dataset.name);
            else openHabitStat(row.dataset.name);
            return;
        }

        if (state.page === 'habit-stat') {
            if (ev.target.closest('#backHabits')) {
                backToHabits();
                return;
            }
            if (ev.target.closest('#openHabitAbout')) {
                const h = state.habits.find((x) => x.name === state.habitName);
                if (h) openHabitAbout(h);
                return;
            }
            if (ev.target.closest('#swapStreak')) {
                state.hstatStreak = state.hstatStreak === 'best' ? 'current' : 'best';
                renderHabitStat();
                return;
            }
            const dayCell = ev.target.closest('.hcal-cell[data-date]');
            if (dayCell) {
                const h = state.habits.find((x) => x.name === state.habitName);
                if (h) openDaySheet(h, dayCell.dataset.date);
                return;
            }
            const mc = ev.target.closest('[data-mcal]');
            if (mc && !mc.disabled) {
                const months = habitMonths();
                const i = months.indexOf(state.hstatMonth) + Number(mc.dataset.mcal);
                if (months[i]) {
                    state.hstatMonth = months[i];
                    renderHabitStat();
                }
            }
            return;
        }

        if (state.page === 'workout-stat') {
            if (ev.target.closest('#backWorkout')) {
                backToWorkout();
                return;
            }
            if (ev.target.closest('#wstatWeight')) {
                state.wstatWeight = !state.wstatWeight;
                renderWorkoutStat();
                return;
            }
            const wm = ev.target.closest('[data-wmon]');
            if (wm && !wm.disabled) {
                const sums = exerciseMonths(
                    exerciseSeries(resolveExercise(state.exerciseName)),
                );
                const i = sums.indexOf(state.wstatMonth) + Number(wm.dataset.wmon);
                if (sums[i]) {
                    state.wstatMonth = sums[i];
                    renderWorkoutStat();
                }
            }
            return;
        }

        const exStat = ev.target.closest('[data-ex-stat]');
        if (exStat) {
            openExerciseStat(exStat.dataset.exStat);
            return;
        }

        const wcopy = ev.target.closest('[data-wcopy]');
        if (wcopy) {
            if (addWorkoutSet(wcopy.dataset.wcopy, true)) schedulePublish();
            return;
        }
        const wadd = ev.target.closest('[data-wadd]');
        if (wadd) {
            addWorkoutSet(wadd.dataset.wadd, false);
            return;
        }

        const wo = ev.target.closest('[data-wo]');
        if (wo && !wo.disabled) {
            const months = workoutMonths();
            const i = months.indexOf(state.woMonth ?? months[months.length - 1]) + Number(wo.dataset.wo);
            if (months[i]) {
                state.woMonth = months[i];
                renderWorkout();
            }
            return;
        }

        if (ev.target.closest('#historyMore')) {
            toggleHistoryWindow();
            return;
        }

        if (ev.target.closest('#recordWeight')) {
            state.weightEditing = true;
            renderWorkout();
            $('weightInput')?.focus();
            return;
        }
        if (ev.target.closest('#cancelWeight')) {
            state.weightEditing = false;
            renderWorkout();
            return;
        }
        if (ev.target.closest('#saveWeight')) {
            recordWeight($('weightInput')?.value ?? '');
            return;
        }
    });

    $('view').addEventListener('input', (ev) => {
        if (ev.target.id === 'noteText') {
            state.note = ev.target.value;
            return;
        }
        if (ev.target.id === 'friendCodeInput') {
            state.friendCodeDraft = ev.target.value;
            return;
        }
        const input = ev.target.closest('input[data-k]');
        if (!input) return;
        const row = state.rows[Number(input.dataset.i)];
        if (!row) return;
        const key = input.dataset.k;
        if (input.dataset.s !== undefined && row.sets) {
            const set = row.sets[Number(input.dataset.s)];
            if (!set) return;
            set[key] = input.value;
        } else {
            row[key] = input.value;
        }
        // 这一行有内容后，复制 / 新增按钮才可以点
        const slide = input.closest('.wrow-slide');
        if (slide) {
            const filled = [...slide.querySelectorAll('input[data-k]')].some(
                (el) => String(el.value).trim() !== '',
            );
            for (const btn of slide.querySelectorAll('.wact')) btn.disabled = !filled;
        }
        syncWorkout();
        schedulePublish();
    });

    // 图表：手指滑动 / 鼠标悬停看当天的数值
    $('view').addEventListener('pointerdown', (ev) => {
        const heatCell = ev.target.closest?.('.fsheatcell');
        if (heatCell && state.page === 'focus-stat') {
            hideChartTip();
            const caption = $('fsHeatCaption');
            if (caption) {
                caption.textContent = heatCell.dataset.caption || '';
            }
            return;
        }
        const svg = ev.target.closest?.('svg.wchart');
        if (svg) {
            showChartTip(svg, ev);
            return;
        }
        hideChartTip();
    });

    $('view').addEventListener('pointermove', (ev) => {
        const svg = ev.target.closest?.('svg.wchart');
        if (svg) showChartTip(svg, ev);
    });

    $('view').addEventListener('pointerup', (ev) => {
        if (ev.pointerType === 'touch' && ev.target.closest?.('svg.wchart')) {
            armChartTipHide();
        }
    });

    $('view').addEventListener('pointercancel', hideChartTip);

    $('view').addEventListener('pointerout', (ev) => {
        const svg = ev.target.closest?.('svg.wchart');
        if (!svg) return;
        if (ev.relatedTarget && svg.contains(ev.relatedTarget)) return;
        if (ev.pointerType !== 'touch') hideChartTip();
    });

    window.addEventListener('scroll', hideChartTip, { passive: true, capture: true });

    document.addEventListener(
        'pointerdown',
        (ev) => {
            if (!ev.target.closest?.('svg.wchart')) hideChartTip();
        },
        true,
    );

    $('view').addEventListener('change', async (ev) => {
        if (state.page === 'piano' && ev.target.id === 'pianoPieceSelect') {
            const value = ev.target.value;
            if (value === '__new__') {
                ev.target.value = state.pianoPieceId || '';
                openPianoPieceSheet();
            } else {
                selectPianoPiece(value);
            }
            return;
        }
        if (state.page === 'focus-stat') {
            if (ev.target.id === 'fstatsDim') {
                state.fstatsDim = ev.target.value || 'task';
                renderKeepScroll();
                return;
            }
            if (ev.target.id === 'fstatsHeat') {
                try {
                    const [dim, value] = JSON.parse(ev.target.value);
                    state.fstatsHeatDim = dim;
                    state.fstatsHeatValue = value ?? '';
                } catch {
                    state.fstatsHeatDim = 'all';
                    state.fstatsHeatValue = '';
                }
                renderKeepScroll();
                return;
            }
            if (
                ev.target.id === 'fstatsStart' ||
                ev.target.id === 'fstatsEnd'
            ) {
                let start =
                    ev.target.id === 'fstatsStart'
                        ? ev.target.value
                        : state.fstatsCustomStart;
                let end =
                    ev.target.id === 'fstatsEnd'
                        ? ev.target.value
                        : state.fstatsCustomEnd;
                if (!start || !end) return;
                if (start > end) [start, end] = [end, start];
                state.fstatsCustomStart = start > state.today ? state.today : start;
                state.fstatsCustomEnd = end > state.today ? state.today : end;
                state.fstatsPeriod = 'custom';
                renderKeepScroll();
                return;
            }
        }
        if (ev.target.id === 'restoreFile') {
            await importBackupFile(ev.target.files?.[0]);
            ev.target.value = '';
            return;
        }
        const tabToggle = ev.target.closest('[data-tab-on]');
        if (tabToggle) {
            toggleTabPref(tabToggle.dataset.tabOn, tabToggle.checked);
            return;
        }
        const sel = ev.target.closest('[data-dida-soul]');
        if (!sel) return;
        const conf = didaConf();
        const rule = conf.tags.find((r) => r.tag === sel.dataset.didaSoul);
        if (!rule) return;
        rule.soul = sel.value;
        persistConfig();
    });

    $('view').addEventListener('keydown', (ev) => {
        if (ev.target.matches('#pianoBpm')) {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                savePianoInput();
            } else if (ev.key === 'Escape') {
                ev.preventDefault();
                cancelPianoInput();
            }
            return;
        }
        if (
            ev.target.matches?.('[data-piano-pick]') &&
            (ev.key === 'Enter' || ev.key === ' ')
        ) {
            ev.preventDefault();
            pickPianoTarget(
                ev.target.dataset.pianoPiece,
                ev.target.dataset.pianoSystem,
                ev.target.dataset.pianoMeasure || '',
            );
            return;
        }
        if (ev.target.matches('#weightInput') && ev.key === 'Enter') {
            ev.preventDefault();
            recordWeight(ev.target.value);
        }
        if (ev.target.matches('#friendCodeInput') && ev.key === 'Enter') {
            ev.preventDefault();
            $('addFriend')?.click();
        }
    });

    function afterResume() {
        checkDayRollover();
        if (state.repo && state.mode !== 'preview') {
            state.repo.flush().then(renderStatus);
            // 从滴答切回来时希望立刻看到刚完成的任务 / 专注
            Promise.resolve(syncDidaAll({ force: true }))
                .then(() => schedulePublish(1500))
                .catch(() => {});
        }
        refreshFriendsOnForeground();
        friendsClient
            .flushOutbox()
            .then((res) => {
                if (res.ok && !res.skipped) {
                    schedulePublish(0);
                    return refreshFriends({ force: true });
                }
                return null;
            })
            .catch(() => {});
    }

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') afterResume();
    });

    window.addEventListener('online', afterResume);

    function closeTopOverlay() {
        const host = document.getElementById('overlay');
        if (!host || !host.childElementCount) return false;
        const btn = host.querySelector(
            '[id^="close"], [id$="Close"], [id$="close"], .frclose',
        );
        if (btn) {
            btn.click();
            return true;
        }
        // 没有关闭按钮的浮层（时钟面板等）点背板关
        const backdrop = host.firstElementChild;
        if (backdrop) {
            backdrop.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
        return true;
    }

    // Android 硬件返回键：浮层 → 详情页 → 第一个 Tab → 退出
    const capApp = globalThis.Capacitor?.Plugins?.App;
    if (capApp?.addListener) {
        capApp.addListener('backButton', () => {
            if (closeTopOverlay()) return;
            if (state.connectOpen) {
                state.connectOpen = false;
                render();
                return;
            }
            if (state.page === 'note') {
                if (state.noteEditing) {
                    state.noteEditing = false;
                    saveNoteText();
                }
                setPage('habit');
                return;
            }
            if (state.page === 'habit-stat') {
                backToHabits();
                return;
            }
            if (state.page === 'workout-stat') {
                backToWorkout();
                return;
            }
            if (state.page === 'focus-stat') {
                setPage('practice');
                return;
            }
            if (state.page === 'piano') {
                if (state.pianoTarget) {
                    cancelPianoInput();
                    return;
                }
                if (state.pianoEditing) {
                    togglePianoEditing();
                    return;
                }
            }
            if (state.page === 'stats') {
                backToHabits();
                return;
            }
            if (state.page === 'addfriend') {
                setPage('friends');
                return;
            }
            const first = firstVisibleTab();
            if (state.page !== first) {
                setPage(first);
                return;
            }
            capApp.exitApp();
        });
    }

    window.addEventListener('hashchange', () => {
        const { page, name } = readHash();
        const nextPage = page === 'friend' ? 'friends' : page;
        const nextFriend = page === 'friend' ? name : '';
        const current =
            nextPage === 'workout-stat'
                ? state.exerciseName
                : nextPage === 'habit-stat'
                  ? state.habitName
                  : nextFriend;
        if (
            nextPage === state.page &&
            nextFriend === (state.friendCode || '') &&
            !state.connectOpen
        ) {
            return;
        }
        const leavingNote = state.page === 'note' && state.noteEditing;
        const wasLevel = state.page === 'level';
        state.page = nextPage;
        state.pianoTarget = null;
        if (nextPage !== 'piano') state.pianoEditing = false;
        if (nextPage === 'level' && !wasLevel) {
            state.levelSection = '';
            state.levelPickerOpen = false;
            state.levelXpRange = 'all';
        }
        state.habitName = nextPage === 'habit-stat' ? name : '';
        if (nextPage === 'workout-stat' && name !== state.exerciseName) state.wstatMonth = null;
        state.exerciseName = nextPage === 'workout-stat' ? name : '';
        state.friendCode = nextFriend;
        state.connectOpen = false;
        if (leavingNote) saveNoteText();
        state.noteEditing = false;
        render();
        if (state.page === 'practice' || state.page === 'focus-stat') {
            Promise.resolve(syncDidaAll()).then(() => schedulePublish(1500));
        }
        if (state.page === 'friends') {
            refreshFriends();
        }
    });
}

async function boot() {
    state.cfg = loadCfg();
    state.prefs = loadPrefs();
    applyPrefs();
    ensureVisibleTabPage();
    bind();
    setAfterRender(checkPopups);
    document.addEventListener('habitonia:popup-closed', checkPopups);
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') checkPopups();
    });
    setInterval(checkDayRollover, 60_000);
    loadFriendsCache();
    startFriendsPolling();
    await reload();
    maybeShowReleaseNotes();
    checkApkUpdate();
    popupsArmed = true;
    checkPopups();
    Promise.resolve(syncDidaAll())
        .then(() => schedulePublish(1500))
        .catch(() => {});
    refreshFriends({ force: true });
    friendsClient
        .flushOutbox()
        .then((res) => {
            if (res.ok && !res.skipped) {
                schedulePublish(0);
                return refreshFriends({ force: true });
            }
            return null;
        })
        .catch(() => {});
}

/* ───────────── 注册页面 ───────────── */

registerPage('habit', renderHabits);
registerPage('habit-stat', renderHabitStat);
registerPage('workout', renderWorkout);
registerPage('workout-stat', renderWorkoutStat);
registerPage('stats', renderStats);
registerPage('practice', renderPractice);
registerPage('focus-stat', renderFocusStat);
registerPage('piano', renderPiano);
registerPage('level', renderLevel);
registerPage('friends', renderFriends);
registerPage('addfriend', renderAddFriend);
registerPage('note', renderNote);
registerPage('settings', renderConnect);


boot();
