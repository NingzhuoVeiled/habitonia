/**
 * app.mjs — 五个页面：Habits / Workout / Note / Practice / Level。
 *
 * 两种模式：
 *  - preview：没有配置仓库，读本地 fixture，改动只在本页内存里（方便看界面）。
 *  - live：配好 GitHub/Gitee 之后，改什么就写什么，1.5s 防抖推上去；
 *          离线时攒在本地，恢复后自动补推。
 */

import {
    parse,
    ensureDay,
    setEntry,
    findEntry,
} from './core/habit-log.mjs';
import { loadDev } from './dev-data.mjs';
import { createRepo, repoFromConfig, memStorage } from './sync.mjs';
import { esc, mdToHtml } from './core/markdown.mjs';
import {
    habitMetaLines,
    moveItem,
    parseLauncher,
    updateHabit,
    findHabitByName,
    isRestDay,
    weekendsOff,
    streakOf,
    bestStreakOf,
} from './core/habit-config.mjs';
import {
    canonicalName,
    exerciseByName,
    normalizeExercises,
    parseExerciseNumber,
    serializeExercises,
    stripUnitSuffix,
    updateExercise,
    withUnitSuffix,
} from './core/workout-config.mjs';
import {
    DIMENSIONS,
    REALM_STEPS,
    XP_PER_HABIT,
    dayXp,
    habitXp,
    realmOf,
    soulForTags,
    soulOf,
    taskXp,
} from './core/cultivation.mjs';
import {
    createDidaClient,
    fetchCompletedAll,
} from './core/dida-api.mjs';
import {
    appendLine,
    indexDida,
    lineFromTask,
    removeById,
    taskWhen,
} from './core/dida-log.mjs';

const WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const SEP = '\u0000';
const DEL_W = 88;
const CFG_KEY = 'lift:cfg';
const PREF_KEY = 'lift:prefs';
const OLD_PREF_KEY = 'lift:notePrefs'; // 早先只存了笔记的字号 / 行距
const DIDA_KEY = 'lift:dida';
const DIDA_LAST_KEY = 'lift:dida:last';
const DIDA_THROTTLE = 10 * 60 * 1000;

/** 强调色：故意不给绿色，绿色留给"心情 5"，两者不能撞 */
const ACCENTS = [
    ['Purple', '#af52de'],
    ['Blue', '#0a84ff'],
    ['Teal', '#30b0c7'],
    ['Pink', '#ff2d55'],
    ['Orange', '#ff9f0a'],
    ['Graphite', '#636366'],
    ['Red', '#ff3b30'],
    ['Indigo', '#5856d6'],
    ['Cyan', '#32ade6'],
    ['Brown', '#a2845e'],
    ['Slate', '#64748b'],
    ['Magenta', '#c026d3'],
];

const DEFAULT_EXERCISES = [
    'Squat',
    'Bench Press',
    'Pull-up',
    'Lat Pulldown',
    'Lateral Raise',
    'Hanging Leg Raise',
];

/* 设置里的排序箭头：文字箭头在不同系统上粗细不一，用 SVG 保证一样粗 */
const ARROW_UP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>`;
const ARROW_DOWN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;

/* 最近 7 天全勤时跟在名字后面的闪电 */
const STREAK_BOLT = `<svg class="bolt" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>`;

const $ = (id) => document.getElementById(id);

/** 地址栏 → { page, name }；#h/<名字> 是单个习惯的月度页，#w/<名字> 是单个动作的统计页 */
function readHash() {
    const h = location.hash || '';
    if (h.startsWith('#h/')) {
        let name = h.slice(3);
        try {
            name = decodeURIComponent(name);
        } catch {
            /* 手输坏的转义就当没写 */
        }
        return { page: 'habit-stat', name };
    }
    if (h.startsWith('#w/')) {
        let name = h.slice(3);
        try {
            name = decodeURIComponent(name);
        } catch {
            /* 同上 */
        }
        return { page: 'workout-stat', name };
    }
    if (h === '#workout') return { page: 'workout', name: '' };
    if (h === '#note') return { page: 'note', name: '' };
    if (h === '#practice') return { page: 'practice', name: '' };
    if (h === '#level') return { page: 'level', name: '' };
    if (h === '#stats') return { page: 'stats', name: '' };
    return { page: 'habit', name: '' };
}

const START = readHash();

const state = {
    page: START.page,
    habitName: START.page === 'habit-stat' ? START.name : '',
    exerciseName: START.page === 'workout-stat' ? START.name : '',
    today: todayISO(),
    cfg: null,
    repo: null,
    mode: 'preview',
    config: null, // habits.json 的完整内容
    habits: [],
    months: {}, // habit 月文件
    workouts: {}, // workout 月文件
    dida: {}, // dida 月文件（滴答已完成任务）
    note: '',
    prefs: { size: 15.5, lh: 1.6, accent: ACCENTS[0][1] },
    byDate: new Map(),
    didaByDate: new Map(),
    didaById: new Map(),
    didaProjects: [],
    didaStatus: { state: 'idle', at: 0, message: '' },
    didaBusy: false,
    sessions: [],
    rows: [],
    woMonth: null,
    hstatMonth: null,
    hstatStreak: 'current',
    wstatMonth: null,
    wstatWeight: false,
    weightEditing: false,
    weightPick: null,
    noteEditing: false,
    connectOpen: false,
    status: { state: 'preview', pending: 0 },
    busy: false,
};

function todayISO(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function shiftDate(iso, delta) {
    const [y, m, d] = iso.split('-').map(Number);
    return todayISO(new Date(y, m - 1, d + delta));
}

function monthBefore(ym) {
    const [y, m] = ym.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 从某个月往前数 n 个月（含当月），新的在前 */
function lastMonths(ym, n) {
    const out = [];
    let cur = ym;
    for (let i = 0; i < n; i++) {
        out.push(cur);
        cur = monthBefore(cur);
    }
    return out;
}

/** 两个 YYYY-MM-DD 之间的月份（含首尾），给滴答日志建基线用 */
function monthKeysBetween(fromISO, toYM) {
    if (!fromISO) return [toYM];
    const [fy, fm] = fromISO.slice(0, 7).split('-').map(Number);
    const [ty, tm] = toYM.split('-').map(Number);
    const out = [];
    let y = fy;
    let m = fm;
    while (y < ty || (y === ty && m <= tm)) {
        out.push(`${y}-${String(m).padStart(2, '0')}`);
        m += 1;
        if (m > 12) {
            m = 1;
            y += 1;
        }
    }
    return out;
}


function stripUnit(w) {
    return String(w ?? '').replace(/\s*kg$/i, '');
}

/* ───────────── 配置 ───────────── */

function loadCfg() {
    try {
        const raw = localStorage.getItem(CFG_KEY);
        const cfg = raw ? JSON.parse(raw) : null;
        if (!cfg || !cfg.owner || !cfg.repo || !cfg.token) return null;
        return cfg;
    } catch {
        return null;
    }
}

function saveCfg(cfg) {
    try {
        localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
    } catch {
        /* ignore */
    }
}

function clearCfg() {
    try {
        localStorage.removeItem(CFG_KEY);
    } catch {
        /* ignore */
    }
}

/* ───────────── 滴答清单的 token 与规则 ───────────── */

function loadDidaToken() {
    try {
        const raw = localStorage.getItem(DIDA_KEY);
        return raw ? JSON.parse(raw)?.token ?? '' : '';
    } catch {
        return '';
    }
}

function saveDidaToken(token) {
    try {
        localStorage.setItem(DIDA_KEY, JSON.stringify({ token }));
    } catch {
        /* ignore */
    }
}

function clearDidaToken() {
    try {
        localStorage.removeItem(DIDA_KEY);
        localStorage.removeItem(DIDA_LAST_KEY);
    } catch {
        /* ignore */
    }
}

/** habits.json 里的 dida 段；第一次用时补默认值 */
function didaConf() {
    if (!state.config) return { since: state.today, tags: [] };
    if (!state.config.dida) state.config.dida = { since: state.today, tags: [] };
    if (!Array.isArray(state.config.dida.tags)) state.config.dida.tags = [];
    if (!state.config.dida.since) state.config.dida.since = state.today;
    return state.config.dida;
}

function didaRules() {
    const rules = state.config?.dida?.tags;
    return Array.isArray(rules) ? rules.filter((r) => r && r.tag) : [];
}

function didaSince() {
    return state.config?.dida?.since ?? null;
}

/** 设置里可选的维度：四个固定维度 + 配置里已有的自定义 soul */
function soulChoices() {
    const custom = [
        ...state.habits.map((h) => h.soul),
        ...didaRules().map((r) => r.soul),
    ].filter((s) => s && !DIMENSIONS.includes(s));
    return [...DIMENSIONS, ...new Set(custom)];
}

/* ───────────── 数据装配 ───────────── */

function indexMonths(months) {
    const byDate = new Map();
    for (const text of Object.values(months)) {
        for (const e of parse(text).entries) {
            if (!e.date) continue;
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push(e);
        }
    }
    return byDate;
}

function sessionsFromTexts(workouts) {
    const byDate = new Map();
    for (const text of Object.values(workouts)) {
        for (const e of parse(text).entries) {
            if (!e.date) continue;
            if (!byDate.has(e.date)) byDate.set(e.date, []);
            byDate.get(e.date).push({
                name: e.name,
                weight: e.tokens.find((t) => t.key === 'weight')?.value ?? null,
                reps: e.tokens.find((t) => t.key === 'reps')?.value ?? null,
            });
        }
    }
    return [...byDate.entries()]
        .map(([date, items]) => ({ date, items }))
        .sort((a, b) => a.date.localeCompare(b.date));
}

function entryOf(habit, date = state.today) {
    const list = state.byDate.get(date);
    if (!list) return null;
    for (const name of [habit.name, ...(habit.aliases ?? [])]) {
        const e = list.find((x) => x.name === name);
        if (e) return e;
    }
    return null;
}

function isChecked(habit, date = state.today) {
    return !!entryOf(habit, date)?.checked;
}

function refreshDerived() {
    state.byDate = indexMonths(state.months);
    state.sessions = sessionsFromTexts(state.workouts);
    const dida = indexDida(state.dida);
    state.didaByDate = dida.byDate;
    state.didaById = dida.byId;
}

/* ───────────── 加载 ───────────── */

async function loadPreview() {
    const dev = await loadDev();
    state.mode = 'preview';
    state.repo = createRepo({ storage: memStorage() });
    state.config = dev.habits;
    state.habits = dev.habits.habits ?? dev.habits;
    state.months = dev.months;
    state.workouts = dev.workouts;
    state.dida = dev.dida ?? {};
    state.note = dev.note;
    refreshDerived();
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
    const habitCurrent = `habit/${month}.md`;
    const workoutCurrent = `workout/${month}.md`;

    // 当月文件必须有基线：否则首屏后立刻打卡会写不进去
    if (
        !habitPaths.includes(habitCurrent) ||
        !workoutPaths.includes(workoutCurrent) ||
        !repo.hasBase(habitCurrent) ||
        !repo.hasBase(workoutCurrent) ||
        !repo.hasBase('habits.json') ||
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
    if (!state.noteEditing) state.note = repo.getText('notes.md');
    refreshDerived();
    return true;
}

async function loadLive(cfg, existing = null) {
    const repo = existing ?? makeLiveRepo(cfg);
    // 完整加载（换仓库 / 首次安装）：旧仓库的滴答镜像不能带过来
    if (!existing) state.dida = {};
    const month = state.today.slice(0, 7);

    // 累计天数要准，所以拉全部习惯月份，不只最近几个月（每月文件只有几 KB）
    let habitPaths = [];
    try {
        habitPaths = await repo.list('habit');
    } catch {
        habitPaths = [];
    }
    if (habitPaths.length === 0) {
        habitPaths = lastMonths(month, 6).map((m) => `habit/${m}.md`);
    }
    // 当月文件可能还不存在（每月第一天）：也要拉一次拿到空基线，
    // 否则 sync 里 base 为 null，新写的第一条不会被判成脏文件、永远推不上去
    if (!habitPaths.includes(`habit/${month}.md`)) habitPaths.push(`habit/${month}.md`);

    let workoutPaths = [];
    try {
        workoutPaths = await repo.list('workout');
    } catch {
        workoutPaths = [`workout/${month}.md`];
    }
    if (workoutPaths.length === 0) workoutPaths = [`workout/${month}.md`];
    if (!workoutPaths.includes(`workout/${month}.md`)) workoutPaths.push(`workout/${month}.md`);

    const paths = ['habits.json', 'notes.md', ...habitPaths, ...workoutPaths];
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
    if (!state.noteEditing) {
        state.note = localFirst(repo, 'notes.md', texts);
    }
    refreshDerived();
}

let didaLogsInflight = null;

function didaMonthPaths() {
    const since = didaSince() ?? state.today;
    const current = state.today.slice(0, 7);
    const paths = monthKeysBetween(since, current).map((m) => `dida/${m}.md`);
    if (!paths.includes(`dida/${current}.md`)) paths.push(`dida/${current}.md`);
    return paths;
}

/** 滴答日志单独加载：不挡首屏，也不依赖清单接口 */
async function loadDidaLogs() {
    if (state.mode !== 'live' || !state.repo) return;
    if (didaLogsInflight) return didaLogsInflight;

    const paths = didaMonthPaths();
    didaLogsInflight = (async () => {
        try {
            const loaded = await state.repo.load(paths);
            let changed = false;
            for (const p of paths) {
                const m = p.slice('dida/'.length, -3);
                const next = loaded.texts[p] ?? '';
                if (state.dida[m] !== next) {
                    state.dida[m] = next;
                    changed = true;
                }
            }
            if (changed) {
                refreshDerived();
                if (
                    !state.connectOpen &&
                    (state.page === 'practice' || state.page === 'level')
                ) {
                    renderKeepScroll();
                }
            }
        } catch {
            /* 保留镜像里的旧值，下一次再试 */
        } finally {
            didaLogsInflight = null;
        }
    })();
    return didaLogsInflight;
}

async function reload() {
    state.connectOpen = false;
    state.busy = true;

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
                loadDidaLogs()
                    .then(() => syncDida())
                    .catch(() => {});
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
            loadDidaLogs().then(() => syncDida());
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
            flash('Connect your repository to start', true);
            return;
        }

        $('view').innerHTML = `
          <div class="card"><div class="empty">
            Could not load data.<br><span class="mono">${esc(err.message)}</span>
          </div></div>
          <div class="savebar">
            <button class="savebtn" id="retry">Retry</button>
            <button class="editbtn" id="openConnect">Connection settings</button>
          </div>`;
    }
}

/* ───────────── 滴答清单同步 ───────────── */

let didaInflight = null;

function lastDidaSync() {
    try {
        const n = Number(localStorage.getItem(DIDA_LAST_KEY) || 0);
        return Number.isFinite(n) ? n : 0;
    } catch {
        return 0;
    }
}

/** 上次同步往前一天开始查，接住深夜完成 / 反勾选 */
function syncFromDate(since, last) {
    if (!last) return since;
    const d = new Date(last);
    if (Number.isNaN(d.getTime())) return since;
    const p = (n) => String(n).padStart(2, '0');
    const lastISO = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const from = shiftDate(lastISO, -1);
    return from > since ? from : since;
}

function didaStatusText() {
    const s = state.didaStatus;
    if (!loadDidaToken()) return 'Not connected';
    if (state.mode === 'preview') return 'Preview · not synced';
    if (s.state === 'syncing') return 'Syncing…';
    if (s.state === 'auth') return 'API token rejected';
    if (s.state === 'error') return `Sync failed: ${s.message}`;

    const at = s.at || lastDidaSync();
    if (!at) return 'Not synced yet';
    const d = new Date(at);
    const p = (n) => String(n).padStart(2, '0');
    return `Synced ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function refreshDidaStatus() {
    const el = $('dida-status');
    if (el) el.textContent = didaStatusText();
    if (state.connectOpen) return;
    if (state.page === 'practice' || state.page === 'level') renderKeepScroll();
}

/**
 * 拉滴答已完成任务 → 写进 dida/YYYY-MM.md。
 * 只读滴答，不创建 / 不勾选；token 只在 localStorage。
 */
async function syncDida({ force = false } = {}) {
    if (state.mode !== 'live' || !state.repo) return;
    if (didaInflight) return didaInflight;

    const token = loadDidaToken();
    const since = didaSince();
    if (!token || !since) return;

    const last = lastDidaSync();
    if (!force && Date.now() - last < DIDA_THROTTLE) return;

    didaInflight = (async () => {
        state.didaBusy = true;
        state.didaStatus = { state: 'syncing', at: 0, message: '' };
        refreshDidaStatus();

        try {
            // 先确保镜像里的滴答日志已经就位，再按 id 去重追加
            await loadDidaLogs();
            const client = createDidaClient({ token });

            // 清单名只影响日志可读性；拿不到也照常记任务
            if (state.didaProjects.length === 0) {
                try {
                    state.didaProjects = await client.listProjects();
                } catch {
                    state.didaProjects = [];
                }
            }
            const nameById = new Map(
                state.didaProjects.map((p) => [p.id, p.name]),
            );

            const from = syncFromDate(since, last);
            const tasks =
                from <= state.today
                    ? await fetchCompletedAll(client, {
                          from,
                          to: state.today,
                      })
                    : [];

            // 跨月写入前先把没加载过的月份拉一次，拿到基线
            const months = new Set();
            for (const task of tasks) {
                const when = taskWhen(task);
                if (when) months.add(when.date.slice(0, 7));
            }
            const missing = [...months].filter(
                (m) => state.dida[m] === undefined,
            );
            if (missing.length > 0) {
                const paths = missing.map((m) => `dida/${m}.md`);
                const loaded = await state.repo.load(paths);
                if (loaded.error) throw loaded.error;
                for (const m of missing) {
                    state.dida[m] = loaded.texts[`dida/${m}.md`] ?? '';
                }
                refreshDerived();
            }

            let changed = false;
            for (const task of tasks) {
                if (state.didaById.has(task.id)) continue;
                const when = taskWhen(task);
                if (!when) continue;

                const month = when.date.slice(0, 7);
                const line = lineFromTask(task, {
                    projectName: nameById.get(task.projectId) ?? '',
                });
                if (!line) continue;

                state.dida[month] = appendLine(
                    state.dida[month] ?? '',
                    line,
                );
                state.repo.set(`dida/${month}.md`, state.dida[month]);
                changed = true;
            }

            // 最近两天反勾选：API 不再返回该任务 → 把日志行删掉。
            // 窗口里一条都没返回时不回滚：可能只是今天还没做事，
            // 也可能接口临时抽风；宁可少扣，不要误删。
            if (tasks.length > 0) {
                const returned = new Set(tasks.map((t) => t.id));
                for (const date of [state.today, shiftDate(state.today, -1)]) {
                    if (date < from) continue;
                    for (const entry of state.didaByDate.get(date) ?? []) {
                        if (returned.has(entry.id)) continue;
                        const month = date.slice(0, 7);
                        const text = state.dida[month];
                        if (!text) continue;
                        const next = removeById(text, entry.id);
                        if (next !== text) {
                            state.dida[month] = next;
                            state.repo.set(`dida/${month}.md`, next);
                            changed = true;
                        }
                    }
                }
            }

            localStorage.setItem(DIDA_LAST_KEY, String(Date.now()));
            state.didaStatus = {
                state: 'synced',
                at: Date.now(),
                count: tasks.length,
            };

            if (changed) {
                refreshDerived();
                // 设置页正在输入时不要整页重画，只更新状态文字
                if (
                    !state.connectOpen &&
                    (state.page === 'practice' || state.page === 'level')
                ) {
                    renderKeepScroll();
                }
            }
        } catch (e) {
            state.didaStatus = {
                state: e?.status === 401 ? 'auth' : 'error',
                at: Date.now(),
                message: e?.message || 'sync failed',
            };
        } finally {
            state.didaBusy = false;
            didaInflight = null;
            refreshDidaStatus();
        }
    })();

    return didaInflight;
}

/* ───────────── 习惯页 ───────────── */

/* ───────────── 每个习惯的状态与心得 ───────────── */

const MOOD_COLOR = ['#ff5a5f', '#ff9f0a', '#ffd60a', '#8fd14f', '#34c759'];
const MOOD_EMOJI = ['😖', '😕', '😐', '🙂', '😄'];
const MOOD_LABEL = ['Bad', 'Meh', 'Okay', 'Good', 'Great'];

function tokenOf(habit, key, date = state.today) {
    return entryOf(habit, date)?.tokens.find((t) => t.key === key)?.value ?? null;
}

/** 这个习惯今天记的状态（1–5），没有就是 null */
function moodOf(habit, date = state.today) {
    const n = Number.parseInt(tokenOf(habit, 'mood', date) ?? '', 10);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

function noteOf(habit, date = state.today) {
    return tokenOf(habit, 'note', date) ?? '';
}

/** 状态必填、心得可选；都写在**这个习惯自己那一行**上 */
function saveState(habit, mood, note) {
    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    const clean = String(note ?? '')
        .replace(/\]/g, '）')
        .replace(/\s+/g, ' ')
        .trim();

    const parsed = parse(state.months[month] ?? '');
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, state.today, n);
        if (target) break;
    }
    if (!target) return;

    const before = state.months[month] ?? '';
    let text = before;
    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        valueKey: 'mood',
        value: mood ? String(mood) : null,
    });
    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        valueKey: 'note',
        value: clean || null,
    });

    if (text === before) return; // 什么都没改，不用写

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    renderHabits();
    renderStatus();
}

function openStateSheet(habit) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    let mood = moodOf(habit);

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(habit.name)}">
        <div class="sheet-title">${esc(habit.name)}</div>
        <div class="sheet-sub">How did it go?</div>
        <div class="moods">
          ${MOOD_COLOR.map(
              (c, i) =>
                  `<button class="mood" data-mood="${i + 1}" style="--m:${c}" aria-label="${MOOD_LABEL[i]}"><span>${MOOD_EMOJI[i]}</span></button>`,
          ).join('')}
        </div>
        <div class="moodlabels"><span>Bad</span><span>Great</span></div>
        <textarea id="stateNote" class="statenote" rows="3"
          placeholder="Note (optional)">${esc(noteOf(habit))}</textarea>
        <div class="sheet-actions">
          <button class="savebtn" id="saveState">Save</button>
          <button class="editbtn muted" id="closeState">Cancel</button>
        </div>
      </div>`;

    const paint = () => {
        for (const b of wrap.querySelectorAll('.mood')) {
            b.classList.toggle('sel', Number(b.dataset.mood) === mood);
        }
    };

    const close = () => wrap.remove();

    wrap.addEventListener('click', (ev) => {
        const m = ev.target.closest('.mood');
        if (m) {
            const n = Number(m.dataset.mood);
            mood = mood === n ? null : n; // 再点一次取消，两个都可选可不选
            paint();
            return;
        }
        if (ev.target.closest('#closeState')) {
            close();
            return;
        }
        if (ev.target.closest('#saveState')) {
            const note = wrap.querySelector('#stateNote').value;
            close();
            saveState(habit, mood, note);
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
    paint();
}

/* ───────────── 习惯统计 ───────────── */

function startOfWeek(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    return todayISO(dt);
}

function habitDone(habit, date) {
    return !!entryOf(habit, date)?.checked;
}

/** 这个习惯一共完成过多少天（按已加载的全部月份统计，含改名前的老名字） */
function habitTotalDays(habit) {
    const names = new Set([habit.name, ...(habit.aliases ?? [])]);
    let n = 0;
    for (const list of state.byDate.values()) {
        if (list.some((e) => e.checked && names.has(e.name))) n++;
    }
    return n;
}

/** 当前连击：今天还没打就从昨天往前数，打了就含今天；周末休息的习惯跳过周末 */
function habitStreak(habit) {
    return streakOf(habit, state.today, (date) => habitDone(habit, date));
}

/** 历史最长连击：把所有完成日排序，跨过休息日仍算连续 */
function habitBestStreak(habit) {
    const names = new Set([habit.name, ...(habit.aliases ?? [])]);
    const dates = [];
    for (const [date, list] of state.byDate) {
        if (list.some((e) => e.checked && names.has(e.name))) dates.push(date);
    }
    return bestStreakOf(habit, dates);
}

/** 有数据的月份，从最早到本月，新的在后 */
function habitMonths() {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const m of Object.keys(state.months)) {
        if (m < first) first = m;
    }
    const out = [cur];
    let m = cur;
    while (m > first && out.length < 240) {
        m = monthBefore(m);
        out.unshift(m);
    }
    return out;
}

/** 统计页要看整年，缺的月份按需补拉 */
async function ensureYearLoaded() {
    if (state.mode !== 'live') return false;

    const year = state.today.slice(0, 4);
    const months = [`${Number(year) - 1}-12`];
    for (let m = 1; m <= Number(state.today.slice(5, 7)); m++) {
        months.push(`${year}-${String(m).padStart(2, '0')}`);
    }

    const missing = months.filter((m) => state.months[m] === undefined);
    if (missing.length === 0) return false;

    const paths = missing.map((m) => `habit/${m}.md`);
    const { texts } = await state.repo.load(paths);
    for (const p of paths) {
        const m = p.slice('habit/'.length, -3);
        state.months[m] = texts[p] ?? '';
    }
    refreshDerived();
    return true;
}

async function openStats() {
    state.page = 'stats';
    state.connectOpen = false;
    location.hash = '#stats';
    render();
    if (await ensureYearLoaded()) {
        if (state.page === 'stats') render();
    }
}

function renderStats() {
    if (state.habits.length === 0) {
        $('view').innerHTML = '<div class="card"><div class="empty">No habits</div></div>';
        return;
    }

    const COLS = 20;
    const start = shiftDate(startOfWeek(state.today), -7 * (COLS - 1));

    const cards = state.habits
        .map((h) => {
            const cells = [];
            const labels = [];
            let lastMonth = null;

            for (let w = 0; w < COLS; w++) {
                for (let r = 0; r < 7; r++) {
                    const date = shiftDate(start, w * 7 + r);
                    if (date > state.today) {
                        cells.push('<span class="hcell blank"></span>');
                        continue;
                    }

                    // 只表达"做了 / 没做"，不跟随心情上色；休息日不画成缺勤
                    const checked = habitDone(h, date);
                    const rest = !checked && isRestDay(h, date);
                    cells.push(`<span class="hcell${checked ? ' on' : rest ? ' rest' : ''}"></span>`);

                    if (r === 0) {
                        const label = MONTH[Number(date.slice(5, 7)) - 1];
                        if (label !== lastMonth) {
                            labels.push({ w, label });
                            lastMonth = label;
                        }
                    }
                }
            }

            return `
      <div class="card hcard">
        <div class="hhead">
          <div class="hname">${esc(h.name)}</div>
        </div>
        <div class="hmapwrap">
          <div class="hmonths" style="grid-template-columns:repeat(${COLS},13px)">
            ${labels.map((l) => `<span style="grid-column:${l.w + 1}">${l.label}</span>`).join('')}
          </div>
          <div class="hmap" style="grid-template-columns:repeat(${COLS},13px)">
            ${cells.join('')}
          </div>
        </div>
        <div class="hfoot">
          <span><b>${habitTotalDays(h)}</b><i>total</i></span>
          <span><b>${habitStreak(h)}</b><i>streak</i></span>
        </div>
      </div>`;
        })
        .join('');

    $('view').innerHTML = cards;
}

/* ───────────── 单个习惯的月度页 ───────────── */

const HSTAT_ICONS = {
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    pct: '<path d="M5 19L19 5"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    trend: '<path d="M4 17l5-5 4 3 7-8"/><path d="M20 7h-4M20 7v4"/>',
};

const statIcon = (d) =>
    `<span class="sico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg></span>`;

/** Mon, Nov 16 */
function longDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return `${WEEKDAY[new Date(y, m - 1, d).getDay()]}, ${MONTH[m - 1]} ${d}`;
}

function openHabitStat(name) {
    state.page = 'habit-stat';
    state.habitName = name;
    state.hstatMonth = state.today.slice(0, 7);
    state.hstatStreak = 'current';
    state.connectOpen = false;
    location.hash = `#h/${encodeURIComponent(name)}`;
    render();
}

function backToHabits() {
    state.page = 'habit';
    state.habitName = '';
    location.hash = '';
    render();
}

/** 某天某习惯：补打卡 / 标未完成 / 改状态 / 改心得 */
function saveHabitDay(habit, date, { done, missed = false, mood, note }) {
    const month = date.slice(0, 7);
    const path = `habit/${month}.md`;
    const clean = String(note ?? '')
        .replace(/\]/g, '）')
        .replace(/\s+/g, ' ')
        .trim();

    // 这个月还没有文件也没关系：空文本进 ensureDay，会新起一份。
    // 整个 habit 传进去，ensureDay 才看得见 aliases——否则改名后补记这一天会多出一条新名字的重复行。
    let text = ensureDay(state.months[month] ?? '', {
        date,
        habits: [habit],
    });

    const parsed = parse(text);
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, date, n);
        if (target) break;
    }
    if (!target) return;

    text = setEntry(text, {
        date,
        name: target.name,
        checked: done,
        skip: !!missed,
        valueKey: 'mood',
        value: mood ? String(mood) : null,
    });
    text = setEntry(text, {
        date,
        name: target.name,
        checked: done,
        skip: !!missed,
        valueKey: 'note',
        value: clean || null,
    });

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    if (state.page === 'habit-stat') renderHabitStat();
    else renderHabits();
    renderStatus();
}

/** 点日历格子：改这一天的完成状态、状态表情和心得 */
function openDaySheet(habit, date) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    let done = habitDone(habit, date);
    let missed = !!entryOf(habit, date)?.skipped && !done;
    let mood = moodOf(habit, date);

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(date)}">
        <div class="sheet-title">${longDate(date)}</div>
        <div class="sheet-sub">${esc(habit.name)}</div>

        <div class="daytoggles">
          <button class="donetoggle" id="doneToggle">
            <span class="dtbox">✓</span>
            <span>Done</span>
          </button>
          <button class="donetoggle" id="missToggle">
            <span class="dtbox">✗</span>
            <span>Not done</span>
          </button>
        </div>

        <div class="moods">
          ${MOOD_COLOR.map(
              (c, i) =>
                  `<button class="mood" data-mood="${i + 1}" style="--m:${c}" aria-label="${MOOD_LABEL[i]}"><span>${MOOD_EMOJI[i]}</span></button>`,
          ).join('')}
        </div>
        <div class="moodlabels"><span>Bad</span><span>Great</span></div>
        <textarea id="stateNote" class="statenote" rows="3"
          placeholder="Note (optional)">${esc(noteOf(habit, date))}</textarea>
        <div class="sheet-actions">
          <button class="savebtn" id="saveState">Save</button>
          <button class="editbtn muted" id="closeState">Cancel</button>
        </div>
      </div>`;

    const paint = () => {
        for (const b of wrap.querySelectorAll('.mood')) {
            b.classList.toggle('sel', Number(b.dataset.mood) === mood);
        }
        wrap.querySelector('#doneToggle')?.classList.toggle('on', done);
        wrap.querySelector('#missToggle')?.classList.toggle('x', missed);
    };

    const close = () => wrap.remove();

    wrap.addEventListener('click', (ev) => {
        const m = ev.target.closest('.mood');
        if (m) {
            const n = Number(m.dataset.mood);
            mood = mood === n ? null : n;
            paint();
            return;
        }
        if (ev.target.closest('#doneToggle')) {
            done = !done;
            if (done) missed = false;
            paint();
            return;
        }
        if (ev.target.closest('#missToggle')) {
            missed = !missed;
            if (missed) done = false;
            paint();
            return;
        }
        if (ev.target.closest('#closeState')) {
            close();
            return;
        }
        if (ev.target.closest('#saveState')) {
            const note = wrap.querySelector('#stateNote').value;
            close();
            saveHabitDay(habit, date, { done, missed, mood, note });
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
    paint();
}

function renderHabitStat() {
    const habit = state.habits.find((h) => h.name === state.habitName);
    if (!habit) {
        // 链接里的名字对不上（习惯被改名或删了）→ 回列表，别停在空白页
        state.page = 'habit';
        state.habitName = '';
        renderHabits();
        return;
    }

    const months = habitMonths();
    const cur = state.today.slice(0, 7);
    if (!state.hstatMonth || !months.includes(state.hstatMonth)) state.hstatMonth = cur;
    const month = state.hstatMonth;

    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 周一开始
    const idx = months.indexOf(month);
    const sameYear = y === Number(state.today.slice(0, 4));
    const monthLabel = `${MONTH_FULL[m - 1]}${sameYear ? '' : ` ${y}`}`;

    // 日历铺满整周：前后带出相邻月份的日子，和参考图一样
    const trail = (7 - ((lead + daysInMonth) % 7)) % 7;
    const gridStart = shiftDate(`${month}-01`, -lead);
    const gridEnd = shiftDate(`${month}-${String(daysInMonth).padStart(2, '0')}`, trail);

    const cells = [];
    let doneCount = 0;
    let elapsed = 0;

    for (let date = gridStart; date <= gridEnd; date = shiftDate(date, 1)) {
        const inMonth = date.slice(0, 7) === month;
        const future = date > state.today;
        const checked = habitDone(habit, date);
        const rest = !checked && isRestDay(habit, date);
        const dayNum = Number(date.slice(8));

        // 月度完成率只算本月已经过去、且需要打卡的日子；休息日真打了卡也算一天
        if (inMonth && !future && (!rest || checked)) {
            elapsed++;
            if (checked) doneCount++;
        }

        if (future) {
            cells.push(`<span class="hcal-cell future">${dayNum}</span>`);
            continue;
        }

        // 明确标了「未完成」的那天用 ✗ 盖住日期；没记录的仍是普通灰圈；
        // 周末休息的日子是空心圈，不算缺勤
        const skipped = !!entryOf(habit, date)?.skipped && !checked && !rest;
        const cls = [
            'hcal-cell',
            checked ? 'on' : rest ? 'rest' : skipped ? 'skip' : 'off',
            date === state.today ? 'today' : '',
        ]
            .filter(Boolean)
            .join(' ');
        cells.push(
            `<button class="${cls}" data-date="${date}" aria-label="${date}">${
                skipped ? '✗' : dayNum
            }</button>`,
        );
    }

    const rate = elapsed ? Math.round((doneCount / elapsed) * 100) : 0;
    const isBest = state.hstatStreak === 'best';
    const streak = isBest ? habitBestStreak(habit) : habitStreak(habit);
    const total = habitTotalDays(habit);
    const hasMeta =
        !!String(habit.minimum ?? '').trim() ||
        !!String(habit.annotation ?? '').trim() ||
        (Array.isArray(habit.launcher)
            ? habit.launcher.length > 0
            : parseLauncher(habit.launcher).length > 0);

    // 这个月的打卡 / 状态 / 心得，从新到旧
    const items = [];
    for (let d = daysInMonth; d >= 1; d--) {
        const date = `${month}-${String(d).padStart(2, '0')}`;
        if (date > state.today) continue;
        const e = entryOf(habit, date);
        if (!e) continue;

        const done = !!e.checked;
        const missed = !!e.skipped && !done;
        const mood = moodOf(habit, date);
        const note = noteOf(habit, date).trim();
        if (!done && !missed && !mood && !note) continue;

        items.push(`
          <div class="mitem">
            <div class="mrow">
              <span class="mtick${done ? ' on' : missed ? ' miss' : ''}">${
                  missed ? '✗' : '✓'
              }</span>
              <span class="mdate">${longDate(date)}</span>
              <span class="memoji">${mood ? MOOD_EMOJI[mood - 1] : ''}</span>
            </div>
            ${note ? `<div class="mnote">${esc(note)}</div>` : ''}
          </div>`);
    }

    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backHabits" aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(habit.name)}</span>
        ${
            hasMeta
                ? `<button class="inforbtn" id="openHabitAbout" aria-label="About this habit">
                     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                          stroke-linecap="round" stroke-linejoin="round">
                       <circle cx="12" cy="12" r="9"/><path d="M12 11v5"/>
                       <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/>
                     </svg>
                   </button>`
                : '<span class="pushspacer"></span>'
        }
      </div>

      <div class="card hcalcard">
        <div class="hcalhead">
          <button class="hcalbtn" data-mcal="-1" aria-label="Previous month"${idx <= 0 ? ' disabled' : ''}>‹</button>
          <span class="hcallabel">${monthLabel}</span>
          <button class="hcalbtn" data-mcal="1" aria-label="Next month"${idx >= months.length - 1 ? ' disabled' : ''}>›</button>
        </div>
        <div class="hcalweek">${['M', 'T', 'W', 'T', 'F', 'S', 'S']
            .map((d) => `<span>${d}</span>`)
            .join('')}</div>
        <div class="hcal">${cells.join('')}</div>
      </div>

      <div class="card statcard">
        <div class="schead">Check-ins Statistics</div>
        <div class="sgrid">
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.check)}Monthly check-ins</div>
            <div class="svalue">${doneCount}<i>Days</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.cal)}Total check-ins</div>
            <div class="svalue">${total}<i>Days</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.pct)}Check-in rate</div>
            <div class="svalue">${rate}<i>%</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.trend)}${isBest ? 'Best Streak' : 'Streak'}
              <button class="swapbtn" id="swapStreak" aria-label="Switch between current and best streak">⇄</button>
            </div>
            <div class="svalue">${streak}<i>Days</i></div>
          </div>
        </div>
      </div>

      <div class="card mlist">
        <div class="schead">Habit Log · ${MONTH_FULL[m - 1]}</div>
        ${
            items.length
                ? items.join('')
                : '<div class="empty">No records this month</div>'
        }
      </div>
    `;

}

/** 月度页右上角的 About：最小要求 / 启动步骤 / 完整批注 */
function openHabitAbout(habit) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const minimum = String(habit.minimum ?? '').trim();
    const launcher = Array.isArray(habit.launcher)
        ? habit.launcher
        : parseLauncher(habit.launcher);
    const annotation = String(habit.annotation ?? '').trim();

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet aboutsheet" role="dialog" aria-label="About ${esc(habit.name)}">
        <div class="sheet-title">${esc(habit.name)}</div>
        <div class="sheet-sub">How to start</div>
        ${
            minimum
                ? `<div class="aboutrow"><span class="aboutlabel">Minimum</span><span class="aboutvalue">${esc(minimum)}</span></div>`
                : ''
        }
        ${
            launcher.length
                ? `<div class="aboutblock"><div class="aboutlabel">Launcher</div>
                     <ol class="launcherlist">${launcher
                         .map((step) => `<li>${esc(step)}</li>`)
                         .join('')}</ol>
                   </div>`
                : ''
        }
        ${
            annotation
                ? `<div class="aboutblock"><div class="aboutlabel">Annotation</div>
                     <div class="prose aboutmd">${mdToHtml(annotation)}</div>
                   </div>`
                : ''
        }
        <div class="sheet-actions">
          <button class="editbtn" id="closeAbout">Close</button>
        </div>
      </div>`;

    const close = () => wrap.remove();
    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#closeAbout') || ev.target === wrap) close();
    });
    host.appendChild(wrap);
}

function renderHabits() {
    const habits = state.habits;
    // 今天休息的习惯不算进分母；真做了照样算完成
    const counted = habits.filter((h) => isChecked(h) || !isRestDay(h, state.today));
    const done = counted.filter((h) => isChecked(h)).length;
    // 明确标了"未完成"也算处理过了，进度条往前走一格，但用另一种颜色
    const missed = counted.filter((h) => {
        const e = entryOf(h);
        return !!e?.skipped && !isChecked(h);
    }).length;
    const resolved = done + missed;
    const total = counted.length;

    const rows = habits
        .map((h) => {
            const on = isChecked(h);
            const e = entryOf(h);
            const value = e?.tokens.find(
                (t) => h.numeric && t.key === (h.valueKey ?? 'weight'),
            )?.value;

            // 行副标题是习惯自己的定义：最小要求、启动步骤、批注，
            // 按顺序显示成 - 列表；今天的心情 note 留在月度页的日志里
            const meta = habitMetaLines(h);
            // 今天在月度页被标成"未完成"：圆点显示成 ✗（只是展示，点一下仍是打卡）
            // 周末休息的习惯今天不用做，不算缺勤也不显示 ✗
            const rest = !on && isRestDay(h, state.today);
            const missed = !!e?.skipped && !on && !rest;
            // 右边只做展示；行里除了圆点都通到月度页
            const badge = `<span class="total"><b>${habitTotalDays(h)}</b><i>Total Days</i></span>`;

            return `
        <div class="row${on ? ' on' : ''}${missed ? ' missed' : ''}${rest ? ' rest' : ''}${
                meta.length ? ' with-meta' : ''
            }" role="button" tabindex="0" data-name="${esc(h.name)}">
          <span class="tick${missed ? ' x' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff"
            stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 12.5l5.5 5.5L20 6.5"/></svg>${
                missed
                    ? '<span class="xmark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></span>'
                    : ''
            }</span>
          <span class="names">
            <span class="name">${esc(h.name)}</span>
            ${
                meta.length
                    ? `<span class="habitmeta">${meta
                          .map((line) => `<span class="metaline">- ${esc(line)}</span>`)
                          .join('')}</span>`
                    : ''
            }
          </span>
          ${value ? `<span class="val">${esc(value)}</span>` : ''}
          ${badge}
        </div>`;
        })
        .join('');

    const days = [];
    for (let i = 6; i >= 0; i--) days.push(shiftDate(state.today, -i));

    const weekHead = `
      <div class="h7head">
        <span class="spacer"></span>
        <span class="h7days">${days
            .map((d) => `<span>${Number(d.slice(8))}</span>`)
            .join('')}</span>
      </div>`;

    const weekRows = habits
        .map((h) => {
            const dots = days
                .map((d) => {
                    // 和热力图一致：只表达做没做，不跟心情上色；休息日画空心
                    const on = habitDone(h, d);
                    const rest = !on && isRestDay(h, d);
                    return `<span class="dot${on ? ' on' : rest ? ' rest' : ''}"></span>`;
                })
                .join('');

            // 最近 7 天全勤（含周末休息）= 整行加连击特效
            const perfect = days.every((d) => habitDone(h, d) || isRestDay(h, d));

            return `
        <div class="h7row${perfect ? ' streak7' : ''}">
          <span class="h7name">${esc(h.name)}${perfect ? STREAK_BOLT : ''}</span>
          <span class="h7dots">${dots}</span>
        </div>`;
        })
        .join('');

    const pctDone = total ? (done / total) * 100 : 0;
    const pctMissed = total ? (missed / total) * 100 : 0;
    const doneAll = total > 0 && done === total;
    const countLabel =
        total === 0
            ? habits.length > 0
                ? 'Rest day'
                : 'No habits'
            : doneAll
              ? 'All done'
              : `${resolved} / ${total}`;
    $('view').innerHTML = `
      <div class="habitbar">
        <span class="habitcount${doneAll ? ' done' : ''}">${countLabel}</span>
        <div class="progress">
          <i class="p-done" style="width:${pctDone}%"></i>
          <i class="p-missed" style="width:${pctMissed}%"></i>
        </div>
      </div>
      <div class="card">${rows}</div>
      <div class="section">Last 7 days</div>
      <div class="card">${weekHead}${weekRows}</div>
    `;
}

function toggleHabit(name) {
    const habit = state.habits.find((h) => h.name === name);
    if (!habit) return;

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;

    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: state.habits,
    });

    const parsed = parse(text);
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, state.today, n);
        if (target) break;
    }
    if (!target) return;

    // 主页只负责"打勾/取消"；"未完成"这个标记只在月度页里给
    const next = { checked: !target.checked, skip: false };

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: next.checked,
        skip: next.skip,
    });

    const turningOn = next.checked;

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    renderHabits();
    renderStatus();

    // 每完成一个习惯，就单独问一次它的状态
    if (turningOn) openStateSheet(habit);
}

/* ───────────── 训练页 ───────────── */

/** 训练页显示哪些动作：由设置里的 workout.exercises 决定（统一成 {name,type,aliases}） */
function configuredExercises() {
    const list = normalizeExercises(state.config?.workout?.exercises);
    return list.length > 0 ? list : normalizeExercises(DEFAULT_EXERCISES);
}

/**
 * 今天的行：动作来自配置，数值来自今天的记录。
 * 没记录过的动作留空，等你自己填。
 */
function seedRows() {
    const todaySession = state.sessions.find((s) => s.date === state.today);
    const items = todaySession?.items ?? [];
    const exercises = configuredExercises();

    // 记录里的名字可能还是改名前的老名字，按现名对齐
    const done = new Map();
    for (const it of items) {
        const key = canonicalName(exercises, it.name);
        if (!done.has(key) || it.name === key) done.set(key, it);
    }

    const rows = exercises.map((e) => ({
        name: e.name,
        type: e.type,
        unit: e.unit,
        weight: stripUnit(done.get(e.name)?.weight ?? ''),
        // 单字段动作把单位存在配置里、写进 md 的值里，输入框只显示数字
        reps:
            e.type === 'simple'
                ? stripUnitSuffix(done.get(e.name)?.reps ?? '', e.unit)
                : done.get(e.name)?.reps ?? '',
    }));

    // 今天记录里有、但配置里已经删掉的动作，也显示出来，别把数据藏了
    const known = new Set(exercises.flatMap((e) => [e.name, ...e.aliases]));
    const seen = new Set(rows.map((r) => r.name));
    for (const it of items) {
        if (known.has(it.name) || seen.has(it.name)) continue;
        seen.add(it.name);
        rows.push({
            name: it.name,
            type: 'weighted',
            unit: '',
            weight: stripUnit(it.weight ?? ''),
            reps: it.reps ?? '',
        });
    }

    return rows;
}

function repsDisplay(reps) {
    if (!reps) return '';
    return String(reps).replace(/,/g, '/').replace(/x/gi, '×');
}

/* ───────────── 体重 ───────────── */

/** 从 habit 月文件里取所有带 weight 字段的条目（record weight） */
function weightPoints() {
    const byDate = new Map();
    for (const text of Object.values(state.months)) {
        for (const e of parse(text).entries) {
            const tok = e.tokens.find((t) => t.key === 'weight');
            if (!tok) continue;
            const v = Number.parseFloat(String(tok.value).replace(/kg/i, ''));
            if (!Number.isFinite(v) || v <= 0) continue;
            byDate.set(e.date, v); // 同一天有多条时保留最后一条
        }
    }
    return [...byDate.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, value]) => ({ date, value }));
}

function weightIndexAt(ev) {
    const svg = ev.target.closest?.('.wchart');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return null;

    const x = ((ev.clientX - rect.left) / rect.width) * 340;
    const n = state.weightPoints.length;
    if (n === 0) return null;
    if (n === 1) return 0;

    const step = (340 - 28) / (n - 1);
    const i = Math.round((x - 14) / step);
    return Math.max(0, Math.min(n - 1, i));
}

function weightSvg(points) {
    const W = 340;
    const H = 96;
    const P = 14;
    const vs = points.map((p) => p.value);
    const min = Math.min(...vs);
    const max = Math.max(...vs);
    const span = max - min || 1;
    const n = points.length;
    const x = (i) => (n === 1 ? W / 2 : P + (i * (W - P * 2)) / (n - 1));
    const y = (v) => H - P - ((v - min) / span) * (H - P * 2);

    const picked = state.weightPick
        ? points.findIndex((p) => p.date === state.weightPick)
        : -1;

    const line = points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`)
        .join(' ');
    const area =
        n > 1
            ? `${line} L${x(n - 1).toFixed(1)} ${H - P} L${x(0).toFixed(1)} ${H - P} Z`
            : '';

    return `
      <svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend">
        ${area ? `<path class="warea" d="${area}"/>` : ''}
        <path class="wline" d="${line}"/>
        <circle class="wdot" cx="${x(n - 1).toFixed(1)}" cy="${y(points[n - 1].value).toFixed(1)}" r="3.4"/>
        ${picked >= 0 ? `<circle class="wpickdot" cx="${x(picked).toFixed(1)}" cy="${y(points[picked].value).toFixed(1)}" r="5.5"/>` : ''}
      </svg>`;
}

function shortDate(iso) {
    const [, m, d] = iso.split('-').map(Number);
    return `${MONTH[m - 1]} ${d}`;
}

function renderWeightCard() {
    const points = weightPoints();
    state.weightPoints = points;
    const last = points.at(-1);
    const prev = points.at(-2);
    const picked = state.weightPick
        ? points.find((p) => p.date === state.weightPick)
        : null;

    if (state.weightEditing) {
        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">Weight</span>
          <span class="wdate">Today</span>
        </div>
        <div class="weightentry">
          <input id="weightInput" inputmode="decimal" value="${last ? last.value : ''}" placeholder="70.6" aria-label="Weight in kg">
          <span class="unit">kg</span>
          <button class="savebtn small" id="saveWeight">Save</button>
          <button class="editbtn muted" id="cancelWeight">Cancel</button>
        </div>
      </div>`;
    }

    let delta = '';
    if (last && prev) {
        const d = last.value - prev.value;
        const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
        delta = `<span class="wdelta">${sign}${Math.abs(d).toFixed(1)}</span>`;
    }

    return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">Weight</span>
          <button class="editbtn" id="recordWeight">Record</button>
        </div>
        <div class="weightbody">
          ${
              last
                  ? `<div class="wvalue">${last.value}<span class="wunit">kg</span>${delta}</div>
                     ${points.length > 1 ? weightSvg(points) : ''}
                     <div class="wcaption">${
                         picked
                             ? `${shortDate(picked.date)} · ${picked.value} kg`
                             : `${shortDate(points[0].date)} – ${shortDate(last.date)} · ${points.length} records`
                     }</div>`
                  : '<div class="empty">No weight yet</div>'
          }
        </div>
      </div>`;
}

function recordWeight(value) {
    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    const num = Number.parseFloat(String(value).replace(/kg/i, ''));

    if (!Number.isFinite(num) || num <= 0) {
        flash('Enter a valid weight', true);
        return;
    }

    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [{ name: 'record weight' }],
    });

    text = setEntry(text, {
        date: state.today,
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: `${num}kg`,
    });

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    state.weightEditing = false;
    state.weightPick = null;
    renderWorkout();
    renderStatus();
}

/* ───────────── 训练月度热力图 ───────────── */

/** 从最早一次训练到本月，逐月，新的在后 */
function workoutMonths() {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const s of state.sessions) {
        const m = s.date.slice(0, 7);
        if (m < first) first = m;
    }
    const out = [cur];
    let m = cur;
    while (m > first && out.length < 240) {
        m = monthBefore(m);
        out.unshift(m);
    }
    return out;
}

function sessionCounts(month) {
    const map = new Map();
    for (const s of state.sessions) {
        if (s.date.slice(0, 7) !== month) continue; // 一天练了几个动作就是几
        map.set(s.date, s.items.length);
    }
    return map;
}

function renderTrainingCard() {
    const months = workoutMonths();
    const cur = state.today.slice(0, 7);
    if (!state.woMonth || !months.includes(state.woMonth)) state.woMonth = cur;
    const month = state.woMonth;

    const [y, m] = month.split('-').map(Number);
    const total = new Date(y, m, 0).getDate();
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 周一开始
    const counts = sessionCounts(month);
    const max = Math.max(1, ...counts.values());
    // 体重记在 habit 月文件的 [weight::] 上；和训练同一天时一起显示
    const weights = new Map(weightPoints().map((p) => [p.date, p.value]));

    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="wocell"></span>');
    for (let d = 1; d <= total; d++) {
        const date = `${month}-${String(d).padStart(2, '0')}`;
        const n = counts.get(date) ?? 0;
        // 深浅按当月最满的一天做基准，这样练一个动作的一天也看得出来
        const lvl = n === 0 ? 0 : Math.max(1, Math.round((n / max) * 5));
        const cls = [
            'wocell',
            lvl ? `l${lvl}` : '',
            date > state.today ? 'future' : '',
            date === state.today ? 'today' : '',
        ]
            .filter(Boolean)
            .join(' ');
        const weight = weights.get(date);
        cells.push(
            `<span class="${cls}"><span class="woday">${d}</span><span class="woweight">${
                weight !== undefined ? weight : ''
            }</span></span>`,
        );
    }
    while (cells.length % 7 !== 0) cells.push('<span class="wocell"></span>');

    const idx = months.indexOf(month);
    const sessions = counts.size;
    const exercises = [...counts.values()].reduce((a, b) => a + b, 0);
    const sameYear = y === Number(state.today.slice(0, 4));
    const label = `${MONTH[m - 1]}${sameYear ? '' : ` ${y}`}`;
    const caption =
        sessions === 0
            ? 'No training this month'
            : `${sessions} ${sessions === 1 ? 'session' : 'sessions'} · ${exercises} exercises`;

    return `
      <div class="card wocard">
        <div class="weighthead">
          <span class="wlabel">Training</span>
          <div class="womonth">
            <button class="wobtn" data-wo="-1" aria-label="Previous month"${idx <= 0 ? ' disabled' : ''}>‹</button>
            <span class="wolabel">${label}</span>
            <button class="wobtn" data-wo="1" aria-label="Next month"${idx >= months.length - 1 ? ' disabled' : ''}>›</button>
          </div>
        </div>
        <div class="wobody">
          <div class="woweek">${['M', 'T', 'W', 'T', 'F', 'S', 'S']
              .map((d) => `<span>${d}</span>`)
              .join('')}</div>
          <div class="wogrid">${cells.join('')}</div>
          <div class="wocap">${caption}</div>
        </div>
      </div>`;
}

function renderWorkout() {
    const exercises = configuredExercises();
    const rowsHtml = state.rows
        .map(
            (r, i) => `
      <div class="wrow">
        <div class="wrow-slide">
          <button class="wname namebtn" data-ex-stat="${esc(r.name)}"
                  aria-label="Stats for ${esc(r.name)}">${esc(r.name)}</button>
          ${
              r.type === 'simple'
                  ? `<input class="win s" data-i="${i}" data-k="reps"
                            value="${esc(r.reps ?? '')}" placeholder="—"
                            aria-label="Value">
                     ${r.unit ? `<span class="unit">${esc(r.unit)}</span>` : ''}`
                  : `<input class="win w" data-i="${i}" data-k="weight" inputmode="decimal"
                            value="${esc(r.weight ?? '')}" placeholder="—" aria-label="Weight in kg">
                     <span class="unit">kg</span>
                     <input class="win r" data-i="${i}" data-k="reps"
                            value="${esc(r.reps ?? '')}" placeholder="—" aria-label="Reps">`
          }
        </div>
      </div>`,
        )
        .join('');

    const body =
        state.rows.length === 0
            ? '<div class="empty">No exercises yet — add them in Settings</div>'
            : rowsHtml;

    const sessions = state.sessions;
    let history = '';
    if (sessions.length > 0) {
        const cols = historyColumns(sessions);
        const recent = [...sessions].reverse();
        const head = `<tr><th>Date</th>${cols
            .map((c) => `<th>${esc(c)}</th>`)
            .join('')}</tr>`;
        const yearRow = (year) =>
            `<tr class="yearrow"><td>${year}</td>${cols.map(() => '<td></td>').join('')}</tr>`;

        const rows = [];
        let prevYear = null;
        for (const s of recent) {
            const year = s.date.slice(0, 4);
            if (prevYear !== null && year !== prevYear) rows.push(yearRow(prevYear));

            // 改过名的动作用现名归并到同一列
            const map = new Map();
            for (const it of s.items) {
                const key = canonicalName(exercises, it.name);
                if (!map.has(key) || it.name === key) map.set(key, it);
            }
            const cells = cols
                .map((c) => {
                    const it = map.get(c);
                    if (!it) return '<td class="miss">–</td>';
                    const v = [it.weight, repsDisplay(it.reps)]
                        .filter(Boolean)
                        .join(' ');
                    return `<td>${esc(v)}</td>`;
                })
                .join('');
            rows.push(`<tr><td>${s.date.slice(5)}</td>${cells}</tr>`);
            prevYear = year;
        }
        if (prevYear !== null) rows.push(yearRow(prevYear));
        const bodyRows = rows.join('');

        history = `
      <div class="section">History · all ${sessions.length}</div>
      <div class="card scroller">
        <table class="history"><thead>${head}</thead><tbody>${bodyRows}</tbody></table>
      </div>`;
    }

    $('view').innerHTML = `
      ${renderWeightCard()}
      ${renderTrainingCard()}
      <div class="section">Today</div>
      <div class="card">${body}</div>
      ${history}
    `;

}

function historyColumns(sessions) {
    const exercises = configuredExercises();
    const seen = [];
    for (const s of [...sessions].reverse()) {
        for (const it of s.items) {
            const name = canonicalName(exercises, it.name);
            if (!seen.includes(name)) seen.push(name);
        }
    }
    return seen;
}

/* ───────────── 单个动作的统计页 ───────────── */

function openExerciseStat(name) {
    state.page = 'workout-stat';
    state.exerciseName = name;
    state.wstatMonth = null; // 默认本月
    state.connectOpen = false;
    location.hash = `#w/${encodeURIComponent(name)}`;
    render();
}

function backToWorkout() {
    state.page = 'workout';
    state.exerciseName = '';
    location.hash = '#workout';
    render();
}

/** 配置里找不到（动作被删了）就从记录推一个类型出来，照常出图 */
function resolveExercise(name) {
    const exercises = configuredExercises();
    const found = exerciseByName(exercises, name);
    if (found) return found;

    const hasWeight = state.sessions.some((s) =>
        s.items.some(
            (it) =>
                canonicalName(exercises, it.name) === name && String(it.weight ?? '').trim(),
        ),
    );
    return { name, type: hasWeight ? 'weighted' : 'simple', unit: '', aliases: [] };
}

/**
 * 这个动作的历史：每天一条（同一天多条保留最后一条）。
 * 抗阻动作取 [weight::]，单字段动作取 reps 开头的数字。
 */
function exerciseSeries(exercise) {
    const exercises = configuredExercises();
    const byDate = new Map();
    for (const s of state.sessions) {
        for (const it of s.items) {
            if (canonicalName(exercises, it.name) !== exercise.name) continue;
            const value =
                exercise.type === 'weighted'
                    ? Number.parseFloat(String(it.weight ?? '').replace(/kg/i, ''))
                    : parseExerciseNumber(it.reps);
            if (!Number.isFinite(value)) continue;
            byDate.set(s.date, value);
        }
    }
    return [...byDate.entries()]
        .map(([date, value]) => ({ date, value }))
        .sort((a, b) => a.date.localeCompare(b.date));
}

/** 有数据的月份，从最早到本月 */
function exerciseMonths(points) {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const p of points) {
        const m = p.date.slice(0, 7);
        if (m < first) first = m;
    }

    const out = [];
    let [y, m] = first.split('-').map(Number);
    for (let guard = 0; guard < 600; guard++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        out.push(key);
        if (key === cur) break;
        m++;
        if (m > 12) {
            m = 1;
            y++;
        }
    }
    return out;
}

function dayNumber(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

function monthEnd(month) {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(last).padStart(2, '0')}`;
}

const fmtNum = (v) => String(Math.round(v * 10) / 10);

/**
 * 按日期画折线：横轴是真日期（有记录才有点），纵轴是值。
 * second 是第二条线（体重），自己有独立的纵轴刻度，画成虚线。
 */
function chartSvg({ points, second, start, end, ticks, height = 118, label }) {
    const W = 340;
    const H = height;
    const P = 10;
    const BOTTOM = H - 16;
    const span = Math.max(1, dayNumber(end) - dayNumber(start));
    const x = (date) => P + ((dayNumber(date) - dayNumber(start)) / span) * (W - P * 2);

    const scaleOf = (list) => {
        const vs = list.map((p) => p.value);
        const min = Math.min(...vs);
        const max = Math.max(...vs);
        const pad = (max - min || Math.max(1, Math.abs(max) * 0.15)) * 0.18;
        return { min: min - pad, max: max + pad };
    };
    const y = (v, s) => BOTTOM - ((v - s.min) / (s.max - s.min)) * (BOTTOM - P);
    const path = (list, s) =>
        list
            .map(
                (p, i) =>
                    `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)} ${y(p.value, s).toFixed(1)}`,
            )
            .join(' ');

    let body = '';
    if (points.length > 0) {
        const s = scaleOf(points);
        const line = path(points, s);
        if (points.length > 1) {
            body += `<path class="warea" d="${line} L${x(points.at(-1).date).toFixed(1)} ${BOTTOM} L${x(
                points[0].date,
            ).toFixed(1)} ${BOTTOM} Z"/>`;
        }
        body += `<path class="wline" d="${line}"/>`;
        // 点太密时只留最后一个，免得年度图糊成一团
        const dots = points.length <= 60 ? points : points.slice(-1);
        body += dots
            .map(
                (p) =>
                    `<circle class="wdot" cx="${x(p.date).toFixed(1)}" cy="${y(
                        p.value,
                        s,
                    ).toFixed(1)}" r="2.2"/>`,
            )
            .join('');
        const last = points.at(-1);
        body += `<circle class="wdot" cx="${x(last.date).toFixed(1)}" cy="${y(
            last.value,
            s,
        ).toFixed(1)}" r="3.6"/>`;
    }

    if (second && second.length > 0) {
        const s2 = scaleOf(second);
        body += `<path class="wline2" d="${path(second, s2)}"/>`;
        body += second
            .map(
                (p) =>
                    `<circle class="wdot2" cx="${x(p.date).toFixed(1)}" cy="${y(
                        p.value,
                        s2,
                    ).toFixed(1)}" r="1.8"/>`,
            )
            .join('');
    }

    const tickHtml = ticks
        .map(
            (t) =>
                `<text class="ctick" x="${x(t.date).toFixed(1)}" y="${H - 3}" text-anchor="${
                    t.anchor ?? 'middle'
                }">${esc(t.label)}</text>`,
        )
        .join('');

    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        label,
    )}">${body}${tickHtml}</svg>`;
}

function renderWorkoutStat() {
    const exercise = resolveExercise(state.exerciseName);
    const points = exerciseSeries(exercise);
    const isSimple = exercise.type === 'simple';
    const unit = isSimple ? exercise.unit : 'kg';

    const months = exerciseMonths(points);
    let month = state.wstatMonth && months.includes(state.wstatMonth)
        ? state.wstatMonth
        : state.today.slice(0, 7);
    if (!months.includes(month)) month = months.at(-1);
    state.wstatMonth = month;
    const [my] = month.split('-').map(Number);

    const weightsOn = isSimple && state.wstatWeight;
    const weight = weightsOn ? weightPoints() : null;

    const monthLabel = `${MONTH[Number(month.slice(5, 7)) - 1]}${
        my === Number(state.today.slice(0, 4)) ? '' : ` ${my}`
    }`;

    const monthCard = (() => {
        const list = points.filter((p) => p.date.startsWith(month));
        const monthWeight = weightsOn
            ? weight.filter((p) => p.date.startsWith(month))
            : null;
        const sum = list.reduce((a, p) => a + p.value, 0);
        const caption = list.length
            ? `${list.length} ${list.length === 1 ? 'session' : 'sessions'} · ${fmtNum(sum)}${unit}`
            : 'No records this month';
        const days = Number(monthEnd(month).slice(8));
        const ticks = [1, 10, 20, days]
            .filter((d, i, arr) => d <= days && arr.indexOf(d) === i)
            .map((d, i, arr) => ({
                date: `${month}-${String(d).padStart(2, '0')}`,
                label: String(d),
                anchor: i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle',
            }));
        const idx = months.indexOf(month);

        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">Monthly</span>
          <div class="womonth">
            <button class="wobtn" data-wmon="-1" aria-label="Previous month"${
                idx <= 0 ? ' disabled' : ''
            }>‹</button>
            <span class="wolabel">${monthLabel}</span>
            <button class="wobtn" data-wmon="1" aria-label="Next month"${
                idx >= months.length - 1 ? ' disabled' : ''
            }>›</button>
          </div>
        </div>
        <div class="weightbody">
          ${
              list.length
                  ? chartSvg({
                        points: list,
                        second: monthWeight,
                        start: `${month}-01`,
                        end: monthEnd(month),
                        ticks,
                        label: `${exercise.name}, ${monthLabel}`,
                    })
                  : '<div class="empty">No records this month</div>'
          }
          ${weightsOn && list.length ? legendHtml({ unit, points: list, second: monthWeight }) : ''}
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    const year = month.slice(0, 4);
    const yearCard = (() => {
        const list = points.filter((p) => p.date.startsWith(year));
        const yearWeight = weightsOn ? weight.filter((p) => p.date.startsWith(year)) : null;
        const sum = list.reduce((a, p) => a + p.value, 0);
        const caption = list.length
            ? `${list.length} ${list.length === 1 ? 'session' : 'sessions'} · ${fmtNum(sum)}${unit}`
            : 'No records this year';
        const ticks = [1, 4, 7, 10].map((m, i) => ({
            date: `${year}-${String(m).padStart(2, '0')}-01`,
            label: MONTH[m - 1],
            anchor: i === 0 ? 'start' : 'middle',
        }));

        return `
      <div class="card weightcard" style="margin-top:10px">
        <div class="weighthead">
          <span class="wlabel">Year · ${year}</span>
        </div>
        <div class="weightbody">
          ${
              list.length
                  ? chartSvg({
                        points: list,
                        second: yearWeight,
                        start: `${year}-01-01`,
                        end: `${year}-12-31`,
                        ticks,
                        height: 126,
                        label: `${exercise.name}, ${year}`,
                    })
                  : '<div class="empty">No records this year</div>'
          }
          ${weightsOn && list.length ? legendHtml({ unit, points: list, second: yearWeight }) : ''}
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    const allTimeCard = (() => {
        const first = points[0]?.date ?? state.today;
        const last = points.at(-1)?.date ?? state.today;
        const caption = points.length
            ? `${points.length} sessions · ${fmtNum(points[0].value)} → ${fmtNum(
                  points.at(-1).value,
              )}kg`
            : 'No records yet';
        const ticks = [
            { date: first, label: shortDate(first), anchor: 'start' },
            { date: last, label: shortDate(last), anchor: 'end' },
        ];
        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">All time</span>
        </div>
        <div class="weightbody">
          ${
              points.length
                  ? chartSvg({
                        points,
                        start: first,
                        end: last === first ? shiftDate(first, 1) : last,
                        ticks,
                        height: 132,
                        label: `${exercise.name}, all time`,
                    })
                  : '<div class="empty">No records yet</div>'
          }
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backWorkout" aria-label="Back">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(exercise.name)}</span>
        ${
            isSimple
                ? `<button class="kgbtn" id="wstatWeight" aria-pressed="${weightsOn}"
                           aria-label="Toggle bodyweight line">kg</button>`
                : '<span class="pushspacer"></span>'
        }
      </div>
      ${isSimple ? monthCard + yearCard : allTimeCard}
    `;
}

function legendHtml({ unit, points, second }) {
    const range = (list) => {
        if (!list || list.length === 0) return '';
        const vs = list.map((p) => p.value);
        const min = Math.min(...vs);
        const max = Math.max(...vs);
        return min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
    };
    const parts = [];
    const r1 = range(points);
    if (r1) parts.push(`<span><i class="sw sw1"></i>${esc(unit || 'value')} · ${r1}</span>`);
    const r2 = range(second);
    if (r2) parts.push(`<span><i class="sw sw2"></i>kg · ${r2}</span>`);
    return `<div class="elegend">${parts.join('')}</div>`;
}

/** 把某一天的训练行整块替换（同一天重复保存 = 覆盖） */
function upsertDay(text, date, lines) {
    const parsed = parse(text);
    const idx = [];
    for (const e of parsed.entries) if (e.date === date) idx.push(e.line);

    // 这天本来就没记录、现在也没有内容 → 什么都不做，别建空文件
    if (idx.length === 0 && lines.length === 0) return text;

    const arr = parsed.lines.slice();

    if (idx.length > 0) {
        const start = Math.min(...idx);
        for (const i of [...idx].sort((a, b) => b - a)) arr.splice(i, 1);
        arr.splice(start, 0, ...lines);
        const joined = arr.join('\n');
        return joined.trim() === '' ? '' : joined;
    }

    let out = arr.slice();
    if (out.length > 0 && out[out.length - 1] === '') out.pop();
    if (out.length > 0) out.push('');
    out.push(...lines);
    return `${out.join('\n')}\n`;
}

/**
 * 训练日志里有当天的动作行 = 这个习惯当天算完成。
 * 由 habits.json 的 workout.linkHabit 指定是哪个习惯（写老名字也认得）。
 * 只往 habit 文件里补完成标记，不动 mood/note，也不回头取消已有的勾。
 */
function markLinkedHabitDone() {
    const link = state.config?.workout?.linkHabit;
    if (!link) return;
    const habit = findHabitByName(state.habits, link);
    if (!habit || habitDone(habit, state.today)) return;

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [habit],
    });
    const parsed = parse(text);
    const target = [habit.name, ...(habit.aliases ?? [])]
        .map((name) => findEntry(parsed, state.today, name))
        .find(Boolean);
    if (!target) return;

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        skip: false,
    });
    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();

    // 正在训练页时不重绘，免把输入中的动作表冲掉；切回习惯页时自然是最新的
    if (state.page === 'habit') renderHabits();
    else if (state.page === 'habit-stat') renderHabitStat();
}

/** 训练页每次改动都直接写进今天的记录；推送的防抖交给 sync 层 */
function syncWorkout() {
    const month = state.today.slice(0, 7);
    const path = `workout/${month}.md`;

    const lines = state.rows
        .filter((r) => {
            const w = r.type === 'simple' ? '' : stripUnit(r.weight ?? '').trim();
            const reps = String(r.reps ?? '').trim();
            return r.name.trim() && (w || reps);
        })
        .map((r) => {
            const fields = [];
            const w = r.type === 'simple' ? '' : stripUnit(r.weight ?? '').trim();
            if (w) fields.push(`[weight:: ${w}kg]`);
            const raw = String(r.reps ?? '').trim();
            const reps = r.type === 'simple' ? withUnitSuffix(raw, r.unit) : raw;
            if (reps) fields.push(`[reps:: ${reps}]`);
            fields.push(`[date:: ${state.today}]`);
            return `- [x] ${r.name.trim()} ${fields.join(' ')}`;
        });

    const current = state.workouts[month] ?? '';
    const text = upsertDay(current, state.today, lines);
    if (text === current) return;

    state.workouts[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    if (lines.length > 0) markLinkedHabitDone();
    renderStatus();
}

function saveNoteText() {
    state.repo.set('notes.md', state.note);
}


/* ───────────── 笔记显示偏好 ───────────── */

const NOTE_SIZE_MIN = 13;
const NOTE_SIZE_MAX = 20;
const NOTE_LH_MIN = 1.2;
const NOTE_LH_MAX = 2.2;

function loadPrefs() {
    const base = { size: 15.5, lh: 1.6, accent: ACCENTS[0][1] };
    for (const key of [PREF_KEY, OLD_PREF_KEY]) {
        try {
            const p = JSON.parse(localStorage.getItem(key) ?? 'null');
            if (!p) continue;
            return {
                size: typeof p.size === 'number' ? p.size : base.size,
                lh: typeof p.lh === 'number' ? p.lh : base.lh,
                accent: ACCENTS.some(([, c]) => c === p.accent) ? p.accent : base.accent,
            };
        } catch {
            /* 坏数据就当没存过 */
        }
    }
    return base;
}

function savePrefs() {
    try {
        localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs));
    } catch {
        /* ignore */
    }
}

/** 强调色写在 :root 上，进度条 / 体重曲线 / 训练热力图 / 打卡圆点都会跟着变 */
function applyPrefs() {
    document.documentElement.style.setProperty('--accent', state.prefs.accent);
}

function setAccent(color) {
    if (!ACCENTS.some(([, c]) => c === color)) return;
    state.prefs.accent = color;
    savePrefs();
    applyPrefs();

    const snap = snapshotForm();
    renderConnect();
    restoreForm(snap);
}

function stepPref(key, dir) {
    const p = state.prefs;
    if (key === 'size') {
        p.size = Math.min(NOTE_SIZE_MAX, Math.max(NOTE_SIZE_MIN, +(p.size + dir * 0.5).toFixed(1)));
    } else {
        p.lh = Math.min(NOTE_LH_MAX, Math.max(NOTE_LH_MIN, +(p.lh + dir * 0.1).toFixed(1)));
    }
    savePrefs();

    const snap = snapshotForm();
    renderConnect();
    restoreForm(snap);
}

function renderNote() {
    const editing = state.noteEditing;

    const head = editing
        ? `<div class="notehead"><span class="pill">Markdown</span></div>`
        : `<div class="notehead"><button class="editbtn" id="editNote">Edit</button></div>`;

    const { size, lh } = state.prefs;

    const body = editing
        ? `<textarea id="noteText" class="noteedit" spellcheck="false"
             style="font-size:${size}px"
             placeholder="# Habit notes">${esc(state.note)}</textarea>
           <div class="savebar">
             <button class="savebtn" id="doneNote">Done</button>
             <span class="hint" id="hint">${state.mode === 'preview' ? 'Preview · not saved' : 'Saved with the next sync'}</span>
           </div>`
        : `<div class="card prose" style="font-size:${size}px;line-height:${lh}">${mdToHtml(state.note)}</div>`;

    $('view').innerHTML = head + body;
    applyShell();
}

/* ───────────── 连接设置 ───────────── */

function renderConnect() {
    const c =
        state.cfg ?? {
            host: 'github',
            owner: '',
            repo: '',
            branch: 'main',
            token: '',
        };
    const exercises = configuredExercises();

    $('view').innerHTML = `
      <p class="statusline">${esc(statusText())}</p>
      <div class="section" style="margin-top:0">Connection</div>
      <div class="card setup">
        <label class="field"><span>Host</span>
          <select id="c-host">
            <option value="github"${c.host === 'github' ? ' selected' : ''}>GitHub</option>
            <option value="gitee"${c.host === 'gitee' ? ' selected' : ''}>Gitee</option>
          </select>
        </label>
        <label class="field"><span>Owner</span>
          <input id="c-owner" value="${esc(c.owner)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>Repository</span>
          <input id="c-repo" value="${esc(c.repo)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>Branch</span>
          <input id="c-branch" value="${esc(c.branch || 'main')}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>Token</span>
          <input id="c-token" type="password" value="${esc(c.token ?? '')}" placeholder="read/write, this repo only" autocapitalize="off" autocorrect="off">
        </label>
      </div>
      <div class="savebar tight">
        <button class="savebtn" id="c-save">Connect</button>
        <button class="editbtn muted" id="c-cancel">Cancel</button>
        ${state.cfg ? '<button class="editbtn danger" id="c-off">Disconnect</button>' : ''}
      </div>
      <p class="hint" style="padding:8px 4px 0">
        The token stays on this device and only needs read/write on this repository.
      </p>
      <p class="hint warn" id="hint" style="padding:4px"></p>

      ${(() => {
          const token = loadDidaToken();
          const conf = didaConf();
          const rules = conf.tags;
          const souls = soulChoices();
          const defaultSoul = souls.includes('智慧') ? '智慧' : souls[0];
          const seen = new Set();
          for (const t of state.didaById.values()) {
              for (const tag of t.tags) seen.add(tag);
          }
          for (const r of rules) seen.delete(r.tag);
          const detected = [...seen].sort().slice(0, 16);

          return `
      <div class="section">Dida</div>
      <div class="card setup">
        <label class="field"><span>API token</span>
          <input id="d-token" type="password" value="${esc(token)}"
                 placeholder="Dida → Settings → Account → API Token"
                 autocapitalize="off" autocorrect="off">
        </label>
        <div class="savebar tight">
          <button class="savebtn" id="d-save">${token ? 'Save token' : 'Connect'}</button>
          ${token ? '<button class="editbtn muted" id="d-sync">Sync now</button>' : ''}
          ${token ? '<button class="editbtn danger" id="d-off">Disconnect</button>' : ''}
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        Read-only: completed Dida tasks become +5 XP in the dimension of their tag.
        The token stays on this device. No tasks are created or checked.
      </p>
      <p class="hint didastatus" id="dida-status">${esc(didaStatusText())}</p>

      <div class="section">Dida tag map</div>
      <div class="card">
        ${rules.length === 0 ? '<div class="empty didaempty">No tags mapped yet</div>' : ''}
        ${rules
            .map(
                (r) => `<div class="exrow didarow">
                  <span class="didaname">${esc(r.tag)}</span>
                  <span class="didaarrow">→</span>
                  <select class="didasoul" data-dida-soul="${esc(r.tag)}">
                    ${souls
                        .map(
                            (s) =>
                                `<option value="${esc(s)}"${
                                    s === r.soul ? ' selected' : ''
                                }>${esc(s)}</option>`,
                        )
                        .join('')}
                  </select>
                  <button class="exdel" data-dida-tag-del="${esc(r.tag)}" aria-label="Remove">×</button>
                </div>`,
            )
            .join('')}
        <div class="exadd didaadd">
          <input id="d-newtag" placeholder="Tag" autocapitalize="off" autocorrect="off">
          <select id="d-newsoul">
            ${souls
                .map(
                    (s) =>
                        `<option value="${esc(s)}"${
                            s === defaultSoul ? ' selected' : ''
                        }>${esc(s)}</option>`,
                )
                .join('')}
          </select>
          <button class="exaddbtn" id="d-add">Add</button>
        </div>
      </div>
      ${
          detected.length > 0
              ? `<div class="card didaseen"><span class="didaseenlabel">Seen in Dida</span><span class="prmap">${detected
                    .map(
                        (tag) =>
                            `<button class="prchip" data-dida-suggest="${esc(tag)}" type="button">${esc(tag)}</button>`,
                    )
                    .join('')}</span></div>`
              : ''
      }
      <p class="hint" style="padding:8px 4px 0">
        Tasks can have several tags; the first matching row above wins.
        Unmapped tags are kept in the log but give 0 XP.
      </p>`;
      })()}

      <div class="section">Habits</div>
      <div class="card">
        ${state.habits
            .map(
                (h, i) => `<div class="exrow">
                     <button class="exname hatedit" data-habit="${esc(h.name)}">${esc(h.name)}</button>
                     <button class="orderbtn" data-habit-up="${esc(h.name)}" aria-label="Move up"${
                         i === 0 ? ' disabled' : ''
                     }>${ARROW_UP}</button>
                     <button class="orderbtn" data-habit-down="${esc(h.name)}" aria-label="Move down"${
                         i === state.habits.length - 1 ? ' disabled' : ''
                     }>${ARROW_DOWN}</button>
                     <button class="exdel" data-habit-del="${esc(h.name)}" aria-label="Remove">×</button>
                   </div>`,
            )
            .join('')}
        <div class="exadd">
          <input id="newHabit" placeholder="New habit" autocapitalize="off" autocorrect="off">
          <button class="exaddbtn" id="addHabit">Add</button>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        Tap a name to edit its dimension, minimum, launcher, annotation and weekends. ↑ ↓ reorder
        the Habits page; the old name is kept as an alias when you rename.
      </p>

      <div class="section">Workout</div>
      <div class="card">
        ${exercises
            .map(
                (e, i) => `
          <div class="exrow">
            <button class="exname hatedit" data-ex-edit="${esc(e.name)}" aria-label="Edit ${esc(
                e.name,
            )}">${esc(e.name)}<span class="exmeta">${
                e.type === 'simple' ? 'single' : 'kg + reps'
            }</span></button>
            <button class="orderbtn" data-ex-up="${esc(e.name)}" aria-label="Move up"${
                i === 0 ? ' disabled' : ''
            }>${ARROW_UP}</button>
            <button class="orderbtn" data-ex-down="${esc(e.name)}" aria-label="Move down"${
                i === exercises.length - 1 ? ' disabled' : ''
            }>${ARROW_DOWN}</button>
            <button class="exdel" data-ex="${esc(e.name)}" aria-label="Remove">×</button>
          </div>`,
            )
            .join('')}
        <div class="exadd">
          <button class="exaddbtn wide" id="addEx">Add exercise</button>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        Tap a name to edit it or switch between two inputs (kg + reps) and one free field.
        ↑ ↓ reorders the Workout page.
      </p>

      <div class="section">Colour</div>
      <div class="card">
        <div class="swatches">
          ${ACCENTS.map(
              ([label, c]) =>
                  `<button class="swatch${c === state.prefs.accent ? ' on' : ''}" data-accent="${c}" style="--s:${c}" aria-label="${label}"></button>`,
          ).join('')}
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        Drives done-without-a-mood dots, the progress bar, the weight chart and the training
        heatmap. No green on purpose — green means a 5/5 day.
      </p>

      <div class="section">Note</div>
      <div class="card">
        <div class="field">
          <span>Text size</span>
          <div class="stepper">
            <button class="stepbtn" data-step="size" data-dir="-1" aria-label="Smaller">−</button>
            <b>${state.prefs.size}</b>
            <button class="stepbtn" data-step="size" data-dir="1" aria-label="Larger">+</button>
          </div>
        </div>
        <div class="field">
          <span>Line spacing</span>
          <div class="stepper">
            <button class="stepbtn" data-step="lh" data-dir="-1" aria-label="Tighter">−</button>
            <b>${state.prefs.lh.toFixed(1)}</b>
            <button class="stepbtn" data-step="lh" data-dir="1" aria-label="Looser">+</button>
          </div>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        Text size and line spacing apply to this device only. Only the Edit button opens the editor.
      </p>
    `;
}

/** 改训练动作列表 → 写回 habits.json（唯一配置源） */
function persistConfig() {
    if (!state.config) {
        flash('Config not loaded', true);
        return;
    }
    // 重画设置页会清空正在输入的 token，先存一下再还原
    const snap = snapshotForm();

    state.repo.set('habits.json', `${JSON.stringify(state.config, null, 2)}\n`);
    state.habits = state.config.habits ?? state.habits;
    state.rows = seedRows();

    renderConnect();
    restoreForm(snap);
    renderStatus();
}

function persistWorkoutConfig(list) {
    if (!state.config) return;
    state.config.workout = {
        ...(state.config.workout ?? {}),
        exercises: serializeExercises(list),
    };
    persistConfig();
}

/* ── 习惯的新增 / 改名 / 删除 ── */

function addHabit() {
    if (!state.config) return;
    const input = $('newHabit');
    const name = input ? input.value.trim() : '';
    if (!name) return;
    if (state.config.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) {
        flash('Already in the list', true);
        return;
    }
    state.config.habits.push({ name, weekendRest: 'off' });
    persistConfig();
}

function moveHabit(name, delta) {
    if (!state.config) return;
    const i = state.config.habits.findIndex((h) => h.name === name);
    const next = moveItem(state.config.habits, i, delta);
    if (!next) return;
    state.config.habits = next;
    persistConfig();
}

function moveExercise(name, delta) {
    const list = configuredExercises();
    const i = list.findIndex((e) => e.name === name);
    const next = moveItem(list, i, delta);
    if (!next) return;
    persistWorkoutConfig(next);
}

/** 设置里点习惯名：编辑定义级字段（最小要求 / 启动步骤 / 批注） */
function openHabitEdit(habit) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const launcher = Array.isArray(habit.launcher)
        ? habit.launcher.join('\n')
        : String(habit.launcher ?? '');
    const dimensions = [
        ...DIMENSIONS,
        ...(habit.soul && !DIMENSIONS.includes(habit.soul) ? [habit.soul] : []),
    ];

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet editsheet" role="dialog" aria-label="Edit habit">
        <div class="sheet-title">Edit habit</div>
        <div class="sheet-sub">These describe the habit; today's check-in is unchanged.</div>
        <label class="sheetfield"><span>Name</span>
          <input id="ehName" value="${esc(habit.name)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="sheetfield"><span>Dimension</span>
          <select id="ehSoul">
            <option value="">None</option>
            ${dimensions
                .map(
                    (d) =>
                        `<option value="${esc(d)}"${d === habit.soul ? ' selected' : ''}>${esc(
                            d,
                        )}</option>`,
                )
                .join('')}
          </select>
        </label>
        <label class="sheetfield"><span>Minimum</span>
          <input id="ehMin" value="${esc(habit.minimum ?? '')}" placeholder="e.g. 10 min" autocapitalize="off" autocorrect="off">
        </label>
        <label class="sheetfield"><span>Launcher</span>
          <textarea id="ehLauncher" rows="3" placeholder="One step per line">${esc(launcher)}</textarea>
        </label>
        <label class="sheetfield"><span>Annotation</span>
          <textarea id="ehAnnotation" rows="4" placeholder="Markdown; shown in full on the Habits page">${esc(habit.annotation ?? '')}</textarea>
        </label>
        <label class="sheetcheck">
          <span class="sheetcheck-text">
            <b>Weekends off</b>
            <i>Streak and check-in rate skip Saturday and Sunday.</i>
          </span>
          <input type="checkbox" id="ehWeekend"${weekendsOff(habit) ? ' checked' : ''}>
        </label>
        <p class="formerror" id="ehError"></p>
        <div class="sheet-actions">
          <button class="savebtn" id="saveHabitEdit">Save</button>
          <button class="editbtn muted" id="closeHabitEdit">Cancel</button>
        </div>
      </div>`;

    const close = () => wrap.remove();

    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#closeHabitEdit')) {
            close();
            return;
        }
        if (ev.target.closest('#saveHabitEdit')) {
            const name = wrap.querySelector('#ehName').value.trim();
            const err = wrap.querySelector('#ehError');
            if (!name) {
                err.textContent = 'Name is required';
                return;
            }
            if (
                state.habits.some(
                    (h) => h.name !== habit.name && h.name.toLowerCase() === name.toLowerCase(),
                )
            ) {
                err.textContent = 'A habit with that name already exists';
                return;
            }
            if (!state.config) {
                err.textContent = 'Config not loaded';
                return;
            }
            const next = updateHabit(state.config.habits, habit.name, {
                name,
                soul: wrap.querySelector('#ehSoul').value,
                minimum: wrap.querySelector('#ehMin').value,
                launcher: parseLauncher(wrap.querySelector('#ehLauncher').value),
                annotation: wrap.querySelector('#ehAnnotation').value,
                weekendRest: wrap.querySelector('#ehWeekend').checked,
            });
            if (!next) {
                err.textContent = 'Habit not found';
                return;
            }
            close();
            state.config.habits = next;
            persistConfig();
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
}

function removeHabit(name) {
    if (!state.config) return;
    state.config.habits = state.config.habits.filter((h) => h.name !== name);
    persistConfig();
}

const FIELD_IDS = ['c-host', 'c-owner', 'c-repo', 'c-branch', 'c-token', 'd-token'];

function snapshotForm() {
    const out = {};
    for (const id of FIELD_IDS) {
        const el = $(id);
        if (el) out[id] = el.value;
    }
    return out;
}

function restoreForm(values) {
    for (const [id, v] of Object.entries(values)) {
        const el = $(id);
        if (el) el.value = v;
    }
}

/** 新增 / 编辑训练动作：名字 + 输入类型（两个字段 / 一个自由字段） */
function openExerciseSheet(exercise) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const editing = !!exercise;
    let type = exercise?.type === 'simple' ? 'simple' : 'weighted';
    const hintFor = (t) =>
        t === 'simple'
            ? 'One field plus a unit you set here, e.g. 5 km or 30 min.'
            : 'Two fields: weight in kg, then sets × reps (5x5) or per-set reps (7,5,5).';

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet editsheet" role="dialog" aria-label="${editing ? 'Edit exercise' : 'New exercise'}">
        <div class="sheet-title">${editing ? 'Edit exercise' : 'New exercise'}</div>
        <div class="sheet-sub">${
            editing
                ? "Renaming keeps the old name as an alias, so today's row and history still match."
                : 'Pick what the Workout page asks for each day.'
        }</div>
        <label class="sheetfield"><span>Name</span>
          <input id="eeName" value="${esc(exercise?.name ?? '')}" autocapitalize="off" autocorrect="off">
        </label>
        <div class="sheetfield"><span>Type</span>
          <div class="seg2" id="eeType">
            <button type="button" data-type="weighted" class="${
                type === 'weighted' ? 'on' : ''
            }">kg + reps</button>
            <button type="button" data-type="simple" class="${
                type === 'simple' ? 'on' : ''
            }">Single field</button>
          </div>
          <p class="fieldhint" id="eeHint">${hintFor(type)}</p>
        </div>
        <label class="sheetfield" id="eeUnitField"><span>Unit</span>
          <input id="eeUnit" value="${esc(exercise?.unit ?? '')}" placeholder="km / min / 次"
                 autocapitalize="off" autocorrect="off">
        </label>
        <p class="formerror" id="eeError"></p>
        <div class="sheet-actions">
          <button class="savebtn" id="saveExercise">${editing ? 'Save' : 'Add'}</button>
          <button class="editbtn muted" id="closeExercise">Cancel</button>
        </div>
      </div>`;

    const close = () => wrap.remove();

    // 只有单字段动作才有单位：和重量一样，单位是动作定义的一部分
    const unitField = wrap.querySelector('#eeUnitField');
    const syncUnitRow = () => {
        unitField.style.display = type === 'simple' ? '' : 'none';
    };
    syncUnitRow();

    wrap.addEventListener('click', (ev) => {
        const seg = ev.target.closest('#eeType button[data-type]');
        if (seg) {
            type = seg.dataset.type === 'simple' ? 'simple' : 'weighted';
            for (const b of wrap.querySelectorAll('#eeType button')) {
                b.classList.toggle('on', b.dataset.type === type);
            }
            wrap.querySelector('#eeHint').textContent = hintFor(type);
            syncUnitRow();
            return;
        }
        if (ev.target.closest('#closeExercise')) {
            close();
            return;
        }
        if (ev.target.closest('#saveExercise')) {
            const name = wrap.querySelector('#eeName').value.trim();
            const err = wrap.querySelector('#eeError');
            if (!name) {
                err.textContent = 'Name is required';
                return;
            }
            const list = configuredExercises();
            const dup = list.some(
                (e) =>
                    e.name !== exercise?.name &&
                    [e.name, ...e.aliases].some((n) => n.toLowerCase() === name.toLowerCase()),
            );
            if (dup) {
                err.textContent = 'An exercise with that name already exists';
                return;
            }
            if (!state.config) {
                err.textContent = 'Config not loaded';
                return;
            }
            const unit = wrap.querySelector('#eeUnit').value.trim();

            if (editing) {
                const next = updateExercise(list, exercise.name, { name, type, unit });
                if (!next) {
                    err.textContent = 'Exercise not found';
                    return;
                }
                close();
                persistWorkoutConfig(next);
            } else {
                close();
                persistWorkoutConfig([...list, { name, type, unit, aliases: [] }]);
            }
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
}

function removeExercise(name) {
    const list = configuredExercises().filter((e) => e.name !== name);
    persistWorkoutConfig(list);
}

/* ───────────── 等级（修仙） ───────────── */

const xpFmt = (n) => Math.round(n).toLocaleString('en-US');

/** 把连续的 REALM_STEPS 按大境界分组，做境界表的九行 */
function realmGroups() {
    const out = [];
    for (const step of REALM_STEPS) {
        let group = out.find((g) => g.name === step.group);
        if (!group) {
            group = { name: step.group, start: step.at, stages: [] };
            out.push(group);
        }
        group.stages.push(step.stage);
    }
    return out;
}

/**
 * 从日志现算修为，不存计数器。
 * - 每天：每个完成 +10；当天该做的习惯全做了再 +50
 * - 单维：自己的完成天数 × 10 + 命中该维的任务 XP
 * - 滴答任务：每个命中标签映射的 +5，没有每日上限
 * - since 之前的记录不算，所以换系统/重置只改配置里的日期
 */
function cultivationNow() {
    const since = state.config?.cultivation?.since ?? state.today;
    const taskSince = didaSince() ?? since;
    const rules = didaRules();
    const habits = state.habits;
    const byHabit = new Map(habits.map((h) => [h.name, 0]));
    const byTaskSoul = new Map();
    const todayTaskBySoul = new Map();
    const todayDone = new Set();
    const todayActive = habits.filter((h) => !isRestDay(h, state.today)).length;

    let totalXp = 0;
    let habitXpTotal = 0;
    let taskXpTotal = 0;
    let todayHabitXp = 0;
    let todayTaskXp = 0;
    let todayTaskCount = 0;
    let todayTaskCounted = 0;
    let todayPerfect = false;
    let perfectDays = 0;

    const dates = new Set([
        ...state.byDate.keys(),
        ...state.didaByDate.keys(),
    ]);

    for (const date of dates) {
        if (date > state.today) continue;

        // 习惯：只从 cultivation.since 起算
        if (date >= since) {
            const active = habits.filter((h) => !isRestDay(h, date));
            const done = [];
            for (const h of habits) {
                const e = entryOf(h, date);
                if (e?.checked && !e.skipped) {
                    done.push(h.name);
                    byHabit.set(h.name, byHabit.get(h.name) + 1);
                }
            }

            const perfect =
                active.length > 0 &&
                active.every((h) => done.includes(h.name));
            const day = dayXp(done.length, perfect);
            totalXp += day.xp;
            habitXpTotal += day.xp;
            if (day.perfect) perfectDays += 1;

            if (date === state.today) {
                todayHabitXp = day.xp;
                todayPerfect = day.perfect;
                for (const name of done) todayDone.add(name);
            }
        }

        // 任务：从 dida.since 起算，自己一条时间线
        if (date >= taskSince) {
            const tasks = state.didaByDate.get(date) ?? [];
            const task = taskXp(tasks, rules);
            totalXp += task.xp;
            taskXpTotal += task.xp;

            for (const t of tasks) {
                const soul = soulForTags(t.tags, rules);
                if (!soul) continue;
                byTaskSoul.set(soul, (byTaskSoul.get(soul) ?? 0) + 5);
                if (date === state.today) {
                    todayTaskBySoul.set(
                        soul,
                        (todayTaskBySoul.get(soul) ?? 0) + 5,
                    );
                }
            }

            if (date === state.today) {
                todayTaskXp = task.xp;
                todayTaskCount = tasks.length;
                todayTaskCounted = task.counted;
            }
        }
    }

    return {
        since,
        taskSince,
        totalXp,
        habitXpTotal,
        taskXpTotal,
        perfectDays,
        todayXp: todayHabitXp + todayTaskXp,
        todayHabitXp,
        todayTaskXp,
        todayTaskCount,
        todayTaskCounted,
        todayPerfect,
        todayDone,
        todayActive,
        todayDoneCount: habits.filter((h) => todayDone.has(h.name)).length,
        byHabit,
        byTaskSoul,
        todayTaskBySoul,
    };
}

function renderPractice() {
    const rules = didaRules();
    const connected = !!loadDidaToken();
    const c = cultivationNow();
    const since = didaSince();
    const sinceLabel = since
        ? `${Number(since.slice(5, 7))}/${Number(since.slice(8, 10))}`
        : '—';
    const today = state.didaByDate.get(state.today) ?? [];
    const counted = today.filter((t) => soulForTags(t.tags, rules));
    const uncounted = today.filter((t) => !soulForTags(t.tags, rules));

    if (state.habits.length === 0) {
        $('view').innerHTML =
            '<div class="card"><div class="empty">No habits</div></div>';
        return;
    }

    const status = `
      <p class="hint prstatus" id="dida-status">${esc(
          state.mode === 'preview'
              ? 'Preview · sample Dida data'
              : didaStatusText(),
      )}</p>`;

    const hero = `
      <div class="card prhero">
        <div class="prhero-top">
          <span class="prxp">+${xpFmt(c.todayTaskXp)}<i>today</i></span>
          <button class="prrefresh" id="didaSync" type="button"
                  aria-label="Sync Dida"${state.didaBusy ? ' disabled' : ''}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round">
              <path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>
            </svg>
          </button>
        </div>
        <div class="prsub">${
            c.todayTaskCount > 0
                ? `${c.todayTaskCounted} / ${c.todayTaskCount} counted`
                : 'No tasks completed yet'
        } · total +${xpFmt(c.taskXpTotal)} · since ${sinceLabel}</div>
      </div>`;

    const row = (t) => {
        const soul = soulForTags(t.tags, rules);
        const tags = t.tags.length > 0 ? t.tags.join(' · ') : 'no tag';
        const meta = [tags, soul || 'not counted', t.time]
            .filter(Boolean)
            .join(' · ');
        return `
        <div class="prrow${soul ? '' : ' muted'}">
          <span class="prdot${soul ? ' on' : ''}"></span>
          <span class="prmain">
            <span class="prtitle">${esc(t.name)}</span>
            <span class="prmeta">${esc(meta)}</span>
          </span>
          <span class="prgain">${soul ? '+5' : '0'}</span>
        </div>`;
    };

    const todayCard =
        today.length > 0
            ? `<div class="card prlist">${counted.map(row).join('')}${uncounted
                  .map(row)
                  .join('')}</div>`
            : `<div class="card prempry"><div class="empty">${
                  connected
                      ? 'Complete a tagged task in Dida, then come back.'
                      : 'Connect Dida in Settings to turn completed tasks into XP.'
              }</div>${
                  connected
                      ? ''
                      : '<div class="savebar"><button class="savebtn" id="didaSettings">Open Settings</button></div>'
              }</div>`;

    // 最近 7 天：高度按这 7 天里最大的一天归一
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(shiftDate(state.today, -i));
    const xps = days.map((d) =>
        since && d < since
            ? 0
            : taskXp(state.didaByDate.get(d) ?? [], rules).xp,
    );
    const max = Math.max(10, ...xps);
    const week = `
      <div class="card prweek">
        <div class="prweekgrid">
          ${days
              .map((d, i) => {
                  const xp = xps[i];
                  const h = Math.max(
                      xp > 0 ? 8 : 0,
                      Math.round((xp / max) * 100),
                  );
                  const [y, m, day] = d.split('-').map(Number);
                  const dow = new Date(y, m - 1, day).getDay();
                  return `
            <span class="prday${d === state.today ? ' today' : ''}">
              <span class="prbar" style="--h:${h}%"></span>
              <b>${xp > 0 ? `+${xp}` : '·'}</b>
              <i>${WEEKDAY[dow]}</i>
            </span>`;
              })
              .join('')}
        </div>
      </div>`;

    $('view').innerHTML = `
      ${hero}
      ${status}
      <div class="section">Today</div>
      ${todayCard}
      <div class="section">Last 7 days</div>
      ${week}
    `;
}

function renderLevel() {
    if (state.habits.length === 0) {
        $('view').innerHTML = '<div class="card"><div class="empty">No habits</div></div>';
        return;
    }

    const c = cultivationNow();
    const realm = realmOf(c.totalXp);

    // 维度是固定的四种分类；习惯和滴答任务都往同一维里加，不能按习惯一个一行，
    // 否则两个习惯映射到同一维时，滴答那部分会被重复计算。
    const groupsByDim = DIMENSIONS.map((name) => ({
        name,
        habits: state.habits.filter((h) => h.soul === name),
    }));
    const customSouls = [
        ...new Set(
            state.habits
                .map((h) => h.soul)
                .filter((s) => s && !DIMENSIONS.includes(s)),
        ),
    ];
    for (const name of customSouls) {
        groupsByDim.push({
            name,
            habits: state.habits.filter((h) => h.soul === name),
        });
    }
    const unmapped = state.habits.filter((h) => !h.soul);
    if (unmapped.length) groupsByDim.push({ name: '未映射', habits: unmapped });

    const dims = groupsByDim.map(({ name, habits }) => {
        const days = habits.reduce(
            (sum, h) => sum + (c.byHabit.get(h.name) ?? 0),
            0,
        );
        const xp = habitXp(days) + (c.byTaskSoul.get(name) ?? 0);
        return { name, habits, xp, tier: soulOf(xp) };
    });
    // 维度按当前阶数从高到低排；同阶时 XP 高的在前，未映射（0 阶）自然沉底。
    dims.sort((a, b) => b.tier.index - a.tier.index || b.xp - a.xp);
    const groups = realmGroups();
    const currentGroup = realm.step.group;
    const habitFuture = c.since > state.today;
    const future = habitFuture && c.taskSince > state.today;
    const sinceLabel = `${Number(c.since.slice(5, 7))}/${Number(c.since.slice(8, 10))}`;
    const pct = Math.round(realm.progress * 1000) / 10;

    const gap = realm.next
        ? `还差 ${xpFmt(realm.left)} → ${esc(realm.next.name)}`
        : '已至最高境界';
    const todayBits = [];
    if (c.todayHabitXp > 0) todayBits.push(`习惯 +${xpFmt(c.todayHabitXp)}`);
    if (c.todayTaskXp > 0) todayBits.push(`任务 +${xpFmt(c.todayTaskXp)}`);
    const todayLine = future
        ? `修行从 ${sinceLabel} 开始`
        : c.todayXp > 0
          ? `今日 +${xpFmt(c.todayXp)}${
                c.todayTaskXp > 0 ? `（${todayBits.join(' · ')}）` : ''
            }`
          : habitFuture
            ? `修行从 ${sinceLabel} 开始`
            : c.todayActive > 0
              ? `今日 0/${c.todayActive}`
              : '今天休息';
    const bonusLine =
        habitFuture || c.todayActive === 0
            ? ''
            : c.todayPerfect
              ? '全勤 +50 已到手'
              : `再完成 ${Math.max(0, c.todayActive - c.todayDoneCount)} 个 → +50 全勤`;

    const chips = dims
        .map((d) => {
            const done = d.habits.filter((h) => c.todayDone.has(h.name)).length;
            const gained =
                done * XP_PER_HABIT + (c.todayTaskBySoul.get(d.name) ?? 0);
            return `<span class="${gained > 0 ? 'on' : ''}">${esc(d.name)} ${
                gained > 0 ? `+${gained}` : '0'
            }</span>`;
        })
        .join('');

    const hero = `
      <div class="card lvlhero">
        <div class="lvlrealm">${esc(realm.step.name)}</div>
        <div class="lvlxpline"><b>${xpFmt(c.totalXp)}</b><span>/ ${
            realm.next ? xpFmt(realm.next.at) : 'MAX'
        }</span></div>
        <div class="progress lvlbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${pct}" aria-label="Cultivation progress">
          <i style="--w:${pct}%;width:${pct}%"></i>
        </div>
        <div class="lvlnext">${gap}</div>
        <div class="lvlmeta"><span>${todayLine}</span>${
            bonusLine ? `<span>${bonusLine}</span>` : ''
        }</div>
        <div class="lvltoday">${chips}</div>
      </div>`;

    const dimCards = dims
        .map((d) => {
            const pips = Array.from({ length: 9 }, (_, i) => i)
                .map((i) => `<i class="${i <= d.tier.index ? 'on' : ''}"></i>`)
                .join('');
            const badge = [...d.name][0] ?? '·';
            const names = d.habits.map((h) => h.name).join(' · ') || '—';
            return `
        <div class="dimrow">
          <span class="dimbadge">${esc(badge)}</span>
          <span class="dimmain">
            <span class="dimname">${esc(d.name)}<i>${esc(names)}</i></span>
            <span class="dimpips" aria-hidden="true">${pips}</span>
          </span>
          <span class="dimright">
            <b>${esc(d.tier.step.name)}</b>
            <i>${xpFmt(d.xp)}${d.tier.next ? ` / ${xpFmt(d.tier.next.at)}` : ' MAX'}</i>
          </span>
        </div>`;
        })
        .join('');

    const ladder = groups
        .slice()
        .reverse()
        .map((g) => {
            const range =
                g.stages.length > 4
                    ? `${g.stages[0]} – ${g.stages.at(-1)}`
                    : g.stages.join(' / ');
            const stages =
                g.name === currentGroup ? `现在 ${realm.step.stage} · ${range}` : range;
            return `
        <div class="ladderrow${g.name === currentGroup ? ' now' : ''}">
          <span class="laddername">${esc(g.name)}</span>
          <span class="ladderstages">${esc(stages)}</span>
          <span class="ladderxp">${xpFmt(g.start)}</span>
        </div>`;
        })
        .join('');

    $('view').innerHTML = `
      ${hero}
      <div class="section">四维</div>
      <div class="card dims">${dimCards}</div>
      <div class="section">境界</div>
      <div class="card ladder">${ladder}</div>
    `;
}

/* ───────────── 外壳 ───────────── */

function renderHeader() {
    const [y, m, d] = state.today.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    const stats = state.page === 'stats';
    const date = $('date');
    date.textContent = `${stats ? '‹ ' : ''}${WEEKDAY[dow]}, ${MONTH[m - 1]} ${d}`;
    date.dataset.stats = String(stats);
    date.setAttribute('aria-label', stats ? 'Back to habits' : 'Open stats');

    const active =
        state.connectOpen || state.page === 'stats' || state.page === 'habit-stat'
            ? null
            : state.page;
    for (const b of $('tabbar').querySelectorAll('button[data-page]')) {
        if (b.dataset.page === active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    }
    $('openSettings').setAttribute('aria-pressed', String(state.connectOpen));

    const title = state.connectOpen
        ? 'Settings'
        : state.page === 'habit'
          ? 'Habits'
          : state.page === 'habit-stat'
            ? state.habitName
            : state.page === 'workout-stat'
              ? state.exerciseName
              : state.page === 'workout'
                ? 'Workout'
                : state.page === 'practice'
                  ? 'Practice'
                  : state.page === 'level'
                    ? 'Level'
                    : state.page === 'stats'
                      ? 'Stats'
                      : 'Note';
    $('pageTitle').textContent = title;
    document.title = title;
}

function statusText() {
    if (state.mode === 'preview') return 'Preview · not connected';
    const s = state.status;
    const n = s.pending ?? 0;
    if (s.state === 'offline') return `Offline · ${n} pending`;
    if (s.state === 'error') return `Sync error · ${n} pending`;
    if (s.state === 'saving') return 'Saving…';
    if (s.state === 'refreshing') return 'Refreshing…';
    if (s.state === 'pending' || n > 0) return `${n} pending`;
    if (s.ms != null) return `Synced · ${(s.ms / 1000).toFixed(1)}s`;
    return 'Synced';
}

function renderStatus() {
    const dot = $('syncdot');
    if (!dot) return;
    const text = statusText();
    let tone = 'ok';
    if (state.mode === 'preview') tone = 'idle';
    else if (state.status.state === 'error') tone = 'error';
    else if (
        state.status.state === 'offline' ||
        state.status.state === 'saving' ||
        state.status.state === 'refreshing'
    ) {
        tone = 'warn';
    } else if (state.status.state === 'pending' || (state.status.pending ?? 0) > 0) {
        tone = 'warn';
    }
    dot.dataset.tone = tone;
    dot.setAttribute('aria-label', `Sync status: ${text}`);
    dot.title = text;
}

function applyShell() {
    // 习惯月度页 / 动作统计页是"推进去"的一层：顶栏和底部 Tab 都让位给返回键 + 名字；
    // 从这些页打开设置时，设置页仍是普通页面，外壳要回来
    const pushed =
        (state.page === 'habit-stat' || state.page === 'workout-stat') && !state.connectOpen;
    const editingNote =
        !state.connectOpen && state.page === 'note' && state.noteEditing;
    $('topbar').style.display = pushed ? 'none' : '';
    $('tabbar').style.display = pushed || editingNote ? 'none' : '';
}

function render() {
    applyShell();
    renderHeader();
    renderStatus();
    if (state.connectOpen) renderConnect();
    else if (state.page === 'habit') renderHabits();
    else if (state.page === 'habit-stat') renderHabitStat();
    else if (state.page === 'workout-stat') renderWorkoutStat();
    else if (state.page === 'workout') renderWorkout();
    else if (state.page === 'stats') renderStats();
    else if (state.page === 'practice') renderPractice();
    else if (state.page === 'level') renderLevel();
    else renderNote();
}

/** 后台数据到达时重画，但不把用户滚到页面顶部 */
function renderKeepScroll() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
}

function setPage(page) {
    state.page = page;
    state.connectOpen = false;
    state.noteEditing = false;
    location.hash =
        page === 'workout'
            ? '#workout'
            : page === 'note'
              ? '#note'
              : page === 'practice'
                ? '#practice'
                : page === 'level'
                  ? '#level'
                  : page === 'stats'
                    ? '#stats'
                    : '';
    render();
    if (page === 'practice') syncDida();
}

function openConnect() {
    state.connectOpen = true;
    render();
}

function flash(text, warn = false) {
    const hint = $('hint');
    if (!hint) return;
    hint.textContent = text;
    hint.classList.toggle('warn', warn);
    setTimeout(() => {
        if ($('hint') === hint) hint.textContent = '';
    }, 2400);
}

/* ───────────── 交互 ───────────── */

function bind() {
    $('tabbar').addEventListener('click', (ev) => {
        const btn = ev.target.closest('button[data-page]');
        if (btn) setPage(btn.dataset.page);
    });

    $('date').addEventListener('click', () => {
        if (state.page === 'stats') setPage('habit');
        else openStats();
    });

    $('topbar').addEventListener('click', (ev) => {
        if (ev.target.closest('#openSettings') || ev.target.closest('#syncdot')) {
            openConnect();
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
            if (ev.target.closest('#c-cancel')) {
                state.connectOpen = false;
                render();
                return;
            }
            if (ev.target.closest('#c-off')) {
                clearCfg();
                state.cfg = null;
                reload();
                return;
            }
            if (ev.target.closest('#c-save')) {
                const cfg = {
                    host: $('c-host').value,
                    owner: $('c-owner').value.trim(),
                    repo: $('c-repo').value.trim(),
                    branch: $('c-branch').value.trim() || 'main',
                    token: $('c-token').value.trim(),
                };
                if (!cfg.owner || !cfg.repo || !cfg.token) {
                    flash('Owner, repository and token are required', true);
                    return;
                }
                saveCfg(cfg);
                state.cfg = cfg;
                reload();
                return;
            }

            if (ev.target.closest('#d-save')) {
                const token = $('d-token')?.value.trim() ?? '';
                if (!token) {
                    flash('Dida API token is required', true);
                    return;
                }
                saveDidaToken(token);
                didaConf();
                persistConfig();
                if (state.mode === 'live') syncDida({ force: true });
                else flash('Token saved · preview only', true);
                return;
            }
            if (ev.target.closest('#d-off')) {
                clearDidaToken();
                state.didaProjects = [];
                state.didaStatus = { state: 'idle', at: 0, message: '' };
                renderConnect();
                return;
            }
            if (ev.target.closest('#d-sync')) {
                if (state.mode !== 'live') {
                    flash('Connect your repository first', true);
                    return;
                }
                syncDida({ force: true });
                return;
            }
            if (ev.target.closest('#d-add')) {
                const tag = $('d-newtag')?.value.trim() ?? '';
                const soul = $('d-newsoul')?.value ?? '';
                if (!tag) {
                    flash('Tag is required', true);
                    return;
                }
                const conf = didaConf();
                if (conf.tags.some((r) => r.tag === tag)) {
                    flash('Tag already mapped', true);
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
                removeExercise(exDel.dataset.ex);
                return;
            }
            if (exDel && exDel.dataset.habitDel) {
                removeHabit(exDel.dataset.habitDel);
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

        if (state.page === 'practice') {
            if (ev.target.closest('#didaSync')) {
                syncDida({ force: true });
                return;
            }
            if (ev.target.closest('#didaSettings')) {
                openConnect();
                return;
            }
            return;
        }

        if (state.page === 'note') {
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

        const wi = weightIndexAt(ev);
        if (wi !== null) {
            const p = state.weightPoints?.[wi];
            if (p) {
                state.weightPick = state.weightPick === p.date ? null : p.date;
                renderWorkout();
            }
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
        const input = ev.target.closest('input[data-k]');
        if (!input) return;
        const row = state.rows[Number(input.dataset.i)];
        if (!row) return;
        row[input.dataset.k] = input.value;
        syncWorkout();
    });

    $('view').addEventListener('change', (ev) => {
        const sel = ev.target.closest('[data-dida-soul]');
        if (!sel) return;
        const conf = didaConf();
        const rule = conf.tags.find((r) => r.tag === sel.dataset.didaSoul);
        if (!rule) return;
        rule.soul = sel.value;
        persistConfig();
    });

    $('view').addEventListener('keydown', (ev) => {
        if (ev.target.matches('#weightInput') && ev.key === 'Enter') {
            ev.preventDefault();
            recordWeight(ev.target.value);
        }
    });

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && state.repo?.live) {
            state.repo.flush().then(renderStatus);
            // 从滴答切回来时希望立刻看到刚完成的任务；每次回前台只多一个请求
            syncDida({ force: true });
        }
    });

    window.addEventListener('online', () => {
        if (state.repo?.live) {
            state.repo.flush().then(renderStatus);
            syncDida({ force: true });
        }
    });

    window.addEventListener('hashchange', () => {
        const { page, name } = readHash();
        const current = page === 'workout-stat' ? state.exerciseName : state.habitName;
        if (page === state.page && name === current && !state.connectOpen) return;
        state.page = page;
        state.habitName = page === 'habit-stat' ? name : '';
        if (page === 'workout-stat' && name !== state.exerciseName) state.wstatMonth = null;
        state.exerciseName = page === 'workout-stat' ? name : '';
        state.connectOpen = false;
        state.noteEditing = false;
        render();
        if (state.page === 'practice') syncDida();
    });
}

async function boot() {
    state.cfg = loadCfg();
    state.prefs = loadPrefs();
    applyPrefs();
    bind();
    await reload();
    syncDida();
}

boot();
