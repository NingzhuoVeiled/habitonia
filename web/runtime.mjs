/**
 * runtime.mjs — 共享状态、数据派生、显示偏好、修为计算和外壳。
 *
 * 页面模块（web/pages/*.mjs）只依赖这里；这里不反向 import 页面。
 * app.mjs 负责注册页面渲染器、加载数据和全局事件。
 */

import { parse } from './core/habit-log.mjs';
import { isRestDay, streakOf } from './core/habit-config.mjs';
import {
    DIMENSIONS,
    STREAK_MIN,
    XP_PER_STREAK,
    dayXp,
    habitXp,
    soulForTags,
    soulOf,
    taskXp,
    xpLedger,
} from './core/cultivation.mjs';
import { detectLang, normalizeLang, translate } from './core/i18n.mjs';
import {
    TAB_KEYS,
    TAB_LABELS,
    isTabVisible,
    normalizeTabs,
    visibleTabs,
} from './core/tab-prefs.mjs';
import {
    CFG_KEY as GIT_CFG_KEY,
    clearActiveCfg,
    loadActiveCfg,
    loadCfgForHost,
    normalizeHost,
    saveActiveCfg,
    saveCfgDraft as saveCfgDraftToStorage,
} from './core/git-config.mjs';
import {
    createDidaClient,
    fetchCompletedAll,
    fetchFocusAll,
    normalizeTags,
} from './core/dida-api.mjs';
import {
    appendLine,
    indexDida,
    lineFromTask,
    reconcileDidaTitles,
    removeById,
    taskWhen,
} from './core/dida-log.mjs';
import {
    focusKey,
    focusLists,
    focusWhen,
    indexFocus,
    lineFromFocus,
    patchFocusLists,
    reconcileFocusTasks,
    removeFocusByKey,
    replaceFocusByKey,
} from './core/focus-log.mjs';
import {
    buildTaskTitleMap,
    focusTitleObservations,
    liveTitleObservations,
    observeTaskTitles,
} from './core/dida-names.mjs';
import {
    indexRefine,
    stoneBalance,
    stoneTotals,
} from './core/stone.mjs';
import {
    caveProgress,
    indexCave,
} from './core/cave.mjs';
import { emptyPianoConfig } from './core/piano-config.mjs';
import { indexPiano } from './core/piano-log.mjs';
import { computeAchievements } from './core/achievements.mjs';

const EN_WEEKDAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ZH_WEEKDAY = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const EN_MONTH = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ZH_MONTH = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const EN_MONTH_FULL = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
];
const ZH_MONTH_FULL = ZH_MONTH;

/** 日期数组按当前语言取；数字索引和 map 都会走 Proxy */
function localizedList(en, zh) {
    return new Proxy(en, {
        get(target, prop, receiver) {
            if (typeof prop === 'string' && /^\d+$/.test(prop)) {
                const list = state.prefs.lang === 'zh' ? zh : en;
                return list[Number(prop)];
            }
            return Reflect.get(target, prop, receiver);
        },
    });
}

export const WEEKDAY = localizedList(EN_WEEKDAY, ZH_WEEKDAY);
export const MONTH = localizedList(EN_MONTH, ZH_MONTH);
export const MONTH_FULL = localizedList(EN_MONTH_FULL, ZH_MONTH_FULL);
export const SEP = '\u0000';
export const DEL_W = 88;
export const CFG_KEY = GIT_CFG_KEY;
export const PREF_KEY = 'lift:prefs';
export const OLD_PREF_KEY = 'lift:notePrefs'; // 早先只存了笔记的字号 / 行距
export const DIDA_KEY = 'lift:dida';
export const DIDA_LAST_KEY = 'lift:dida:last';
export const DIDA_FOCUS_LAST_KEY = 'lift:dida:focus:last';
export const DIDA_FOCUS_SINCE_KEY = 'lift:dida:focus:since';
export const DIDA_FOCUS_LISTS_KEY = 'lift:dida:focus:lists';
export const DIDA_TITLES_KEY = 'lift:dida:titles';
export const DIDA_RENAME_KEY = 'lift:dida:rename:last';
const FOCUS_LISTS_VERSION = '1';
const DIDA_RENAME_THROTTLE = 24 * 60 * 60 * 1000;
export const DIDA_THROTTLE = 10 * 60 * 1000;
export const DIDA_FOCUS_THROTTLE = 10 * 60 * 1000;
// 标签列表只在打开设置时拉：一分钟内反复进出不重复请求
export const DIDA_TAGS_THROTTLE = 60 * 1000;

/** 强调色：故意不给绿色，绿色留给"心情 5"，两者不能撞 */
export const ACCENTS = [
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

export const DEFAULT_EXERCISES = [
    'Squat',
    'Bench Press',
    'Pull-up',
    'Lat Pulldown',
    'Lateral Raise',
    'Hanging Leg Raise',
];

/* 设置里的排序箭头：文字箭头在不同系统上粗细不一，用 SVG 保证一样粗 */
export const ARROW_UP = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>`;
export const ARROW_DOWN = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>`;
export const ARROW_LEFT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>`;
export const ARROW_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8"
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>`;

/* 最近 7 天全勤时跟在名字后面的闪电 */
export const STREAK_BOLT = `<svg class="bolt" viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h6l-1 8 9-12h-6l1-8z"/></svg>`;

export const $ = (id) => document.getElementById(id);

/** 地址栏 → { page, name }；#h/<名字> 是单个习惯的月度页，#w/<名字> 是单个动作的统计页 */
export function readHash() {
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
    if (h.startsWith('#f/')) {
        let code = h.slice(3);
        try {
            code = decodeURIComponent(code);
        } catch {
            /* 同上 */
        }
        return { page: 'friend', name: code };
    }
    if (h === '#workout') return { page: 'workout', name: '' };
    if (h === '#note') return { page: 'note', name: '' };
    if (h === '#practice') return { page: 'practice', name: '' };
    if (h === '#focus') return { page: 'focus-stat', name: '' };
    if (h === '#piano') return { page: 'piano', name: '' };
    if (h === '#piano-pieces') return { page: 'piano-pieces', name: '' };
    if (h === '#level') return { page: 'level', name: '' };
    if (h === '#friends') return { page: 'friends', name: '' };
    if (h === '#addfriend') return { page: 'addfriend', name: '' };
    if (h === '#stats') return { page: 'stats', name: '' };
    return { page: 'habit', name: '' };
}

export const START = readHash();

export const state = {
    page: START.page === 'friend' ? 'friends' : START.page,
    habitName: START.page === 'habit-stat' ? START.name : '',
    exerciseName: START.page === 'workout-stat' ? START.name : '',
    friendCode: START.page === 'friend' ? START.name : '',
    today: todayISO(),
    cfg: null,
    cfgHost: '', // 设置页正在看的托管商；切换时只换这一份
    repo: null,
    mode: 'preview',
    config: null, // habits.json 的完整内容
    habits: [],
    months: {}, // habit 月文件
    workouts: {}, // workout 月文件
    dida: {}, // dida 月文件（滴答已完成任务）
    focus: {}, // focus 月文件（滴答专注记录）
    refine: {}, // refine 月文件（灵石炼化记录）
    cave: {}, // cave 月文件（洞府记录）
    piano: {}, // piano 月文件（BPM 练习记录）
    pianoCfg: emptyPianoConfig(), // piano.json 曲目结构
    note: '',
    prefs: {
        size: 15.5,
        lh: 1.6,
        accent: ACCENTS[0][1],
        lang: 'en',
        tabs: normalizeTabs(),
    },
    byDate: new Map(),
    didaByDate: new Map(),
    didaById: new Map(),
    didaProjects: [],
    didaTags: [], // 设置 → 滴答标签映射的下拉选项
    didaTagsAt: 0,
    didaTagsError: '',
    didaStatus: { state: 'idle', at: 0, message: '' },
    didaBusy: false,
    focusByDate: new Map(),
    focusByKey: new Map(),
    focusStatus: { state: 'idle', at: 0, message: '', count: 0 },
    focusBusy: false,
    refineByDate: new Map(),
    refineById: new Map(),
    stones: { stone: 0, sessions: 0, byDate: new Map() },
    refined: { stone: 0, xp: 0 },
    stoneBalance: 0,
    caveById: new Map(),
    caveByDate: new Map(),
    caves: { entries: [], cost: 0 },
    caveActive: null,
    caveSpent: 0,
    pianoByDate: new Map(),
    pianoById: new Map(),
    pianoEntries: [],
    pianoOpen: null, // 展开的曲目 id 列表；null = 还没按今日记录初始化
    pianoTarget: null, // 当前录 BPM 的目标 { pieceId, systemId, measureId }
    pianoFilter: 'all', // 统计表曲目筛选：all 或 pieceId
    achievements: {
        nodes: [],
        families: [],
        tags: [],
        unlocked: 0,
        total: 0,
        ready: false,
    },
    achievementBadge: false,
    totalXp: 0,
    sessions: [],
    rows: [],
    woMonth: null,
    hstatMonth: null,
    hstatStreak: 'current',
    wstatMonth: null,
    levelSection: '', // '' | 'dims' | 'realms' | 'ledger'；每次进入 Level 都重置
    levelPickerOpen: false,
    levelXpRange: 'all', // XP 收支的时间范围
    wstatWeight: false,
    weightEditing: false,
    weightPick: null,
    fstatsPeriod: 'day', // day | week | month | custom
    fstatsAnchor: todayISO(),
    fstatsCustomStart: shiftDate(todayISO(), -6),
    fstatsCustomEnd: todayISO(),
    fstatsDim: 'task', // task | list | tag
    fstatsYear: Number(todayISO().slice(0, 4)),
    fstatsHeatDim: 'all', // all | task | list | tag
    fstatsHeatValue: '',
    noteEditing: false,
    connectOpen: false,
    settingsView: '', // '' = 设置导航页；其余是子页 key
    status: { state: 'preview', pending: 0 },
    busy: false,
    friends: {
        me: null, // 服务端返回的 me（含卡片）；本机 code/secret 在 friends-api 里
        list: [],
        requests: [],
        sent: [],
        at: 0,
        state: 'idle', // idle | loading | ready | error
        error: '',
    },
    friendCodeDraft: '',
};

export function todayISO(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function shiftDate(iso, delta) {
    const [y, m, d] = iso.split('-').map(Number);
    return todayISO(new Date(y, m - 1, d + delta));
}

/** 当前语言下的文案；中文表没有的条目原样保留英文 */
export const tr = (text, vars) => translate(state.prefs.lang, text, vars);

export function topDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    if (state.prefs.lang === 'zh') {
        return `${MONTH[m - 1]}${d}日 ${WEEKDAY[dow]}`;
    }
    return `${WEEKDAY[dow]}, ${MONTH[m - 1]} ${d}`;
}

export function longDate(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay();
    if (state.prefs.lang === 'zh') {
        return `${y}年${MONTH[m - 1]}${d}日 ${WEEKDAY[dow]}`;
    }
    return `${WEEKDAY[dow]}, ${MONTH[m - 1]} ${d}, ${y}`;
}

export function setLang(lang) {
    state.prefs.lang = normalizeLang(lang);
    savePrefs();
    applyPrefs();
    render();
}

/* ───────────── 底部 Tab 偏好 ───────────── */

export function firstVisibleTab() {
    return visibleTabs(state.prefs.tabs)[0]?.key ?? 'habit';
}

/** 当前页的 Tab 被隐藏时，落到第一个可见 Tab；非 Tab 页面（统计 / 详情）不动 */
export function ensureVisibleTabPage() {
    if (!TAB_KEYS.includes(state.page)) return;
    if (isTabVisible(state.prefs.tabs, state.page)) return;
    state.page = firstVisibleTab();
    try {
        const hash = state.page === 'habit' ? '' : `#${state.page}`;
        // replaceState 不触发 hashchange，所以在设置页里改顺序不会把设置关掉
        history.replaceState(null, '', `${location.pathname}${location.search}${hash}`);
    } catch {
        /* replaceState 不可用时保留旧 hash，重新打开应用时会再纠正 */
    }
}

export function setTabs(next) {
    state.prefs.tabs = normalizeTabs(next);
    savePrefs();
    ensureVisibleTabPage();
    renderTabbar();
}

/** 按偏好重新排列 / 隐藏底部按钮；inline grid 列数跟着可见数量走 */
export function renderTabbar() {
    const bar = $('tabbar');
    if (!bar) return;
    const buttons = new Map(
        [...bar.querySelectorAll('button[data-page]')].map((b) => [b.dataset.page, b]),
    );
    const shown = [];
    for (const { key, on } of normalizeTabs(state.prefs.tabs)) {
        const btn = buttons.get(key);
        if (!btn) continue;
        btn.hidden = !on;
        if (on) shown.push(btn);
        else bar.appendChild(btn);
    }
    for (const btn of shown) bar.appendChild(btn);
    bar.style.gridTemplateColumns = `repeat(${Math.max(1, shown.length)}, 1fr)`;
}

export function monthBefore(ym) {
    const [y, m] = ym.split('-').map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

/** 从某个月往前数 n 个月（含当月），新的在前 */
export function lastMonths(ym, n) {
    const out = [];
    let cur = ym;
    for (let i = 0; i < n; i++) {
        out.push(cur);
        cur = monthBefore(cur);
    }
    return out;
}

/** 两个 YYYY-MM-DD 之间的月份（含首尾），给滴答日志建基线用 */
export function monthKeysBetween(fromISO, toYM) {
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


export function stripUnit(w) {
    return String(w ?? '').replace(/\s*kg$/i, '');
}

/* ───────────── 配置 ───────────── */

export function loadCfg() {
    return loadActiveCfg(localStorage);
}

/** 设置页用：某一家保存过的配置（草稿也算） */
export function loadCfgFor(host) {
    return loadCfgForHost(host, localStorage);
}

export function saveCfg(cfg) {
    saveActiveCfg(cfg, localStorage);
}

/** 切 Host 时暂存表单：只写这一家，不改变当前连接 */
export function saveCfgDraft(cfg) {
    saveCfgDraftToStorage(cfg, localStorage);
}

export function clearCfg() {
    clearActiveCfg(localStorage);
}

/* ───────────── 滴答清单的 token 与规则 ───────────── */

export function loadDidaToken() {
    try {
        const raw = localStorage.getItem(DIDA_KEY);
        return raw ? JSON.parse(raw)?.token ?? '' : '';
    } catch {
        return '';
    }
}

let didaTitleCache = null;
let didaRenameSeen = false;
let didaRenameInflight = null;

function resetDidaTitleState() {
    didaTitleCache = null;
    didaRenameSeen = false;
}

function loadTitleCache() {
    if (didaTitleCache) return didaTitleCache;
    try {
        const raw = localStorage.getItem(DIDA_TITLES_KEY);
        const parsed = raw ? JSON.parse(raw) : {};
        didaTitleCache = parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        didaTitleCache = {};
    }
    return didaTitleCache;
}

function saveTitleCache() {
    try {
        localStorage.setItem(
            DIDA_TITLES_KEY,
            JSON.stringify(didaTitleCache ?? {}),
        );
    } catch {
        /* ignore */
    }
}

/** 同步时用拿到的任务名更新缓存；发现已有任务改名就标一下，交给全量对账 */
function observeDidaTitles(observations) {
    const result = observeTaskTitles(loadTitleCache(), observations);
    didaTitleCache = result.cache;
    if (result.renamed) didaRenameSeen = true;
    // 有改名待对账时先不落盘，避免对账失败后丢掉"标题变了"这个信号
    if (!didaRenameSeen) saveTitleCache();
}

export function saveDidaToken(token) {
    const next = String(token ?? '').trim();
    const previous = loadDidaToken();
    try {
        localStorage.setItem(DIDA_KEY, JSON.stringify({ token: next }));
    } catch {
        /* ignore */
    }
    if (next !== previous) {
        state.didaTags = [];
        state.didaTagsAt = 0;
        state.didaTagsError = '';
        state.didaProjects = [];
        didaProjectsInflight = null;
        resetDidaTitleState();
        try {
            localStorage.removeItem(DIDA_FOCUS_LISTS_KEY);
            localStorage.removeItem(DIDA_TITLES_KEY);
            localStorage.removeItem(DIDA_RENAME_KEY);
        } catch {
            /* ignore */
        }
    }
}

export function clearDidaToken() {
    resetDidaTitleState();
    try {
        localStorage.removeItem(DIDA_KEY);
        localStorage.removeItem(DIDA_LAST_KEY);
        localStorage.removeItem(DIDA_FOCUS_LAST_KEY);
        localStorage.removeItem(DIDA_FOCUS_SINCE_KEY);
        localStorage.removeItem(DIDA_FOCUS_LISTS_KEY);
        localStorage.removeItem(DIDA_TITLES_KEY);
        localStorage.removeItem(DIDA_RENAME_KEY);
    } catch {
        /* ignore */
    }
    state.didaTags = [];
    state.didaTagsAt = 0;
    state.didaTagsError = '';
    state.didaProjects = [];
    didaProjectsInflight = null;
}

let didaTagsInflight = null; // { token, promise }

/**
 * 拉账号里已有的标签，给设置里的标签映射下拉用。
 * 返回 true 表示这次真的发了请求（调用方据此重画那一个下拉框）。
 * 失败不弹错：保留上次的列表，输入框兜底。
 */
export async function loadDidaTags({ force = false } = {}) {
    const token = loadDidaToken();
    if (!token) {
        state.didaTags = [];
        state.didaTagsAt = 0;
        state.didaTagsError = '';
        return false;
    }
    // 同一个 token 正在拉就复用；期间断开 / 换 token 则开新请求
    if (didaTagsInflight?.token === token) return didaTagsInflight.promise;
    if (!force && Date.now() - state.didaTagsAt < DIDA_TAGS_THROTTLE) {
        return false;
    }

    const promise = (async () => {
        try {
            const client = createDidaClient({ token });
            const tags = await client.listTags();
            // 请求期间 token 被清掉 / 换掉：丢弃这次结果
            if (loadDidaToken() !== token) return false;
            state.didaTags = normalizeTags(tags);
            state.didaTagsError = '';
        } catch (error) {
            if (loadDidaToken() !== token) return false;
            state.didaTagsError = error?.message || 'failed';
        }
        state.didaTagsAt = Date.now();
        return true;
    })();
    didaTagsInflight = { token, promise };
    try {
        return await promise;
    } finally {
        if (didaTagsInflight?.promise === promise) didaTagsInflight = null;
    }
}

let didaProjectsInflight = null;

/** 清单名只影响日志可读性；拿不到也照常记任务 */
async function loadDidaProjects(client) {
    if (state.didaProjects.length > 0) return state.didaProjects;
    if (didaProjectsInflight) return didaProjectsInflight;

    const token = loadDidaToken();
    const promise = (async () => {
        try {
            const list = await client.listProjects();
            if (loadDidaToken() !== token) return [];
            state.didaProjects = Array.isArray(list) ? list : [];
        } catch {
            if (loadDidaToken() === token) state.didaProjects = [];
        }
        return state.didaProjects;
    })();
    didaProjectsInflight = promise;
    try {
        return await promise;
    } finally {
        if (didaProjectsInflight === promise) didaProjectsInflight = null;
    }
}

/* ───────────── 滴答专注的同步游标 ───────────── */

export function focusSince() {
    try {
        const v = localStorage.getItem(DIDA_FOCUS_SINCE_KEY) || '';
        return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
    } catch {
        return '';
    }
}

export function saveFocusSince(iso) {
    try {
        localStorage.setItem(DIDA_FOCUS_SINCE_KEY, iso);
    } catch {
        /* ignore */
    }
}

export function lastFocusSync() {
    try {
        const n = Number(localStorage.getItem(DIDA_FOCUS_LAST_KEY) || 0);
        return Number.isFinite(n) ? n : 0;
    } catch {
        return 0;
    }
}

/** 上次同步往前一天开始查，接住深夜记录 / 滴答里删改 */
export function focusSyncFrom(since, last) {
    if (!last) return since;
    const d = new Date(last);
    if (Number.isNaN(d.getTime())) return since;
    const p = (n) => String(n).padStart(2, '0');
    const lastISO = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const from = shiftDate(lastISO, -1);
    return from > since ? from : since;
}

/** 一次性的清单补全：只给已存在的 focus 行补 [list::]，不新增/删除会话 */
function focusListsBackfillNeeded() {
    try {
        return (
            localStorage.getItem(DIDA_FOCUS_LISTS_KEY) !== FOCUS_LISTS_VERSION
        );
    } catch {
        return false;
    }
}

function markFocusListsBackfilled() {
    try {
        localStorage.setItem(DIDA_FOCUS_LISTS_KEY, FOCUS_LISTS_VERSION);
    } catch {
        /* ignore */
    }
}

/** habits.json 里的 dida 段；第一次用时补默认值 */
export function didaConf() {
    if (!state.config) return { since: state.today, tags: [] };
    if (!state.config.dida) state.config.dida = { since: state.today, tags: [] };
    if (!Array.isArray(state.config.dida.tags)) state.config.dida.tags = [];
    if (!state.config.dida.since) state.config.dida.since = state.today;
    return state.config.dida;
}

export function didaRules() {
    const rules = state.config?.dida?.tags;
    return Array.isArray(rules) ? rules.filter((r) => r && r.tag) : [];
}

export function didaSince() {
    return state.config?.dida?.since ?? null;
}

/** 设置里可选的维度：四个固定维度 + 配置里已有的自定义 soul */
export function soulChoices() {
    const custom = [
        ...state.habits.map((h) => h.soul),
        ...didaRules().map((r) => r.soul),
    ].filter((s) => s && !DIMENSIONS.includes(s));
    return [...DIMENSIONS, ...new Set(custom)];
}

/* ───────────── 数据装配 ───────────── */

export function indexMonths(months) {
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

export function sessionsFromTexts(workouts) {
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

export function entryOf(habit, date = state.today) {
    const list = state.byDate.get(date);
    if (!list) return null;
    for (const name of [habit.name, ...(habit.aliases ?? [])]) {
        const e = list.find((x) => x.name === name);
        if (e) return e;
    }
    return null;
}

export function isChecked(habit, date = state.today) {
    return !!entryOf(habit, date)?.checked;
}

/** 和 isChecked 同义；训练页的 linkHabit 用的是这个老名字 */
export function habitDone(habit, date = state.today) {
    return isChecked(habit, date);
}

export function refreshDerived() {
    state.byDate = indexMonths(state.months);
    state.sessions = sessionsFromTexts(state.workouts);
    const dida = indexDida(state.dida);
    state.didaByDate = dida.byDate;
    state.didaById = dida.byId;
    const focus = indexFocus(state.focus);
    state.focusByDate = focus.byDate;
    state.focusByKey = focus.byKey;
    const refine = indexRefine(state.refine);
    state.refineByDate = refine.byDate;
    state.refineById = refine.byId;
    const piano = indexPiano(state.piano);
    state.pianoByDate = piano.byDate;
    state.pianoById = piano.byId;
    state.pianoEntries = piano.all;
    state.refined = {
        stone: refine.stone,
        xp: refine.xp,
    };
    const caves = indexCave(state.cave);
    const caveEntries = caves.entries.map((entry) => ({
        ...entry,
        ...caveProgress(entry, {
            habits: state.habits,
            byDate: state.byDate,
            focusByDate: state.focusByDate,
            today: state.today,
        }),
    }));
    state.caveById = new Map(caveEntries.map((entry) => [entry.id, entry]));
    state.caves = { entries: caveEntries, cost: caves.cost };
    state.caveActive =
        caveEntries.find((entry) => entry.status === 'active') ?? null;
    state.caveSpent = caves.cost;
    const caveByDate = new Map();
    for (const entry of caveEntries) {
        if (entry.status !== 'success') continue;
        if (!caveByDate.has(entry.date)) caveByDate.set(entry.date, []);
        caveByDate.get(entry.date).push(entry);
    }
    state.caveByDate = caveByDate;
    state.stones = stoneTotals(state.focusByDate);
    state.stoneBalance = stoneBalance(state.stones, {
        stone: state.refined.stone + caves.cost,
    });
    state.achievements = {
        ...computeAchievements({
            habits: state.habits,
            byDate: state.byDate,
            didaByDate: state.didaByDate,
            focusByDate: state.focusByDate,
            today: state.today,
        }),
        ready: true,
    };
    // 境界突破弹窗只需要一个总修为；顺手在这里算好，避免每次渲染再扫一遍
    state.totalXp = cultivationNow().totalXp;
}

/* ───────────── 加载 ───────────── */

export let didaLogsInflight = null;

export function didaMonthPaths() {
    const since = didaSince() ?? state.today;
    const current = state.today.slice(0, 7);
    const paths = monthKeysBetween(since, current).map((m) => `dida/${m}.md`);
    if (!paths.includes(`dida/${current}.md`)) paths.push(`dida/${current}.md`);
    return paths;
}

/** 滴答日志单独加载：不挡首屏，也不依赖清单接口 */
export async function loadDidaLogs() {
    if (state.mode === 'preview' || !state.repo) return;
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
                    (state.page === 'practice' ||
                        state.page === 'level' ||
                        state.page === 'focus-stat')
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

/* ───────────── 专注日志加载 ───────────── */

export let focusLogsInflight = null;
let focusListedKey = '';

export function focusMonthPaths() {
    const current = state.today.slice(0, 7);
    const paths = new Set(state.repo?.mirrorPaths('focus') ?? []);
    const since = focusSince();
    if (since) {
        for (const m of monthKeysBetween(since, current)) {
            paths.add(`focus/${m}.md`);
        }
    }
    paths.add(`focus/${current}.md`);
    return [...paths].sort();
}

/** 专注日志单独加载：加载所有已存在的月份，不挡首屏 */
export async function loadFocusLogs() {
    if (state.mode === 'preview' || !state.repo) return;
    if (focusLogsInflight) return focusLogsInflight;

    focusLogsInflight = (async () => {
        try {
            const paths = new Set(focusMonthPaths());
            // 每个仓库每个会话只列一次目录；当月路径本来就会推导出来
            const repoKey =
                state.repo.live && state.cfg
                    ? `${state.cfg.owner}/${state.cfg.repo}`
                    : 'local';
            if (focusListedKey !== repoKey) {
                try {
                    for (const p of await state.repo.list('focus')) {
                        paths.add(p);
                    }
                    focusListedKey = repoKey;
                } catch {
                    /* 列目录失败就用镜像和 since 推出的路径 */
                }
            }

            const list = [...paths].sort();
            const loaded = await state.repo.load(list);
            let changed = false;
            for (const p of list) {
                const m = p.slice('focus/'.length, -3);
                const next = loaded.texts[p] ?? '';
                if (state.focus[m] !== next) {
                    state.focus[m] = next;
                    changed = true;
                }
            }
            if (changed) {
                refreshDerived();
                if (
                    !state.connectOpen &&
                    (state.page === 'practice' ||
                        state.page === 'focus-stat')
                ) {
                    renderKeepScroll();
                }
            }
        } catch {
            /* 保留镜像里的旧值，下一次再试 */
        } finally {
            focusLogsInflight = null;
        }
    })();
    return focusLogsInflight;
}

/* ───────────── 滴答清单同步 ───────────── */

export let didaInflight = null;

export function lastDidaSync() {
    try {
        const n = Number(localStorage.getItem(DIDA_LAST_KEY) || 0);
        return Number.isFinite(n) ? n : 0;
    } catch {
        return 0;
    }
}

/** 上次同步往前一天开始查，接住深夜完成 / 反勾选 */
export function syncFromDate(since, last) {
    if (!last) return since;
    const d = new Date(last);
    if (Number.isNaN(d.getTime())) return since;
    const p = (n) => String(n).padStart(2, '0');
    const lastISO = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    const from = shiftDate(lastISO, -1);
    return from > since ? from : since;
}

export function didaStatusText() {
    const s = state.didaStatus;
    if (!loadDidaToken()) return tr('Not connected');
    if (state.mode === 'preview') return tr('Preview · not synced');
    if (s.state === 'syncing') return tr('Syncing…');
    if (s.state === 'auth') return tr('API token rejected');
    if (s.state === 'error') return tr('Sync failed: {message}', { message: s.message });

    const at = s.at || lastDidaSync();
    if (!at) return tr('Not synced yet');
    const d = new Date(at);
    const p = (n) => String(n).padStart(2, '0');
    return tr('Synced {time}', { time: `${p(d.getHours())}:${p(d.getMinutes())}` });
}

export function refreshDidaStatus() {
    const el = $('dida-status');
    if (el) el.textContent = didaStatusText();
    if (state.connectOpen) return;
    if (state.page === 'practice' || state.page === 'level') renderKeepScroll();
}

export function focusStatusText() {
    const s = state.focusStatus;
    if (state.mode === 'preview') return tr('Preview · not synced');
    if (!loadDidaToken()) return tr('Not connected');
    if (s.state === 'syncing') return tr('Syncing focus…');
    if (s.state === 'auth') return tr('API token rejected');
    if (s.state === 'unsupported') return tr('Focus API not available');
    if (s.state === 'error') {
        return tr('Focus sync failed: {message}', { message: s.message });
    }

    const at = s.at || lastFocusSync();
    if (!at) return tr('Focus not synced yet');
    const d = new Date(at);
    const p = (n) => String(n).padStart(2, '0');
    return tr('Focus synced {time}', {
        time: `${p(d.getHours())}:${p(d.getMinutes())}`,
    });
}

export function refreshFocusStatus() {
    const el = $('focus-status');
    if (el) el.textContent = focusStatusText();
    if (state.connectOpen) return;
    if (state.page === 'practice') renderKeepScroll();
}

/**
 * 拉滴答已完成任务 → 写进 dida/YYYY-MM.md。
 * 只读滴答，不创建 / 不勾选；token 只在 localStorage。
 */
export async function syncDida({ force = false } = {}) {
    if (state.mode === 'preview' || !state.repo) return;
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
            const projects = await loadDidaProjects(client);
            const nameById = new Map(
                projects.map((p) => [p.id, p.name]),
            );

            const from = syncFromDate(since, last);
            const tasks =
                from <= state.today
                    ? await fetchCompletedAll(client, {
                          from,
                          to: state.today,
                      })
                    : [];
            if (tasks.length > 0) {
                observeDidaTitles(liveTitleObservations(tasks));
            }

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
                    (state.page === 'practice' ||
                        state.page === 'level' ||
                        state.page === 'focus-stat')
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

export let focusInflight = null;

/**
 * 拉滴答专注记录 → 写进 focus/YYYY-MM.md。
 * 番茄钟 / 正计时都拉；只读，不写滴答。
 */
export async function syncDidaFocus({ force = false } = {}) {
    if (state.mode === 'preview' || !state.repo) return;
    if (focusInflight) return focusInflight;

    const token = loadDidaToken();
    if (!token) return;

    let since = focusSince();
    if (!since) {
        since = state.today;
        saveFocusSince(since);
    }

    const last = lastFocusSync();
    const backfill = focusListsBackfillNeeded();
    if (!force && !backfill && Date.now() - last < DIDA_FOCUS_THROTTLE) return;

    focusInflight = (async () => {
        state.focusBusy = true;
        state.focusStatus = { state: 'syncing', at: 0, message: '', count: 0 };
        refreshFocusStatus();

        try {
            // 先确保镜像里的专注日志已经就位，再按 type:id 去重追加
            await loadFocusLogs();
            // 清单兜底要用同日已完成任务；任务日志也先就位
            await loadDidaLogs();
            const client = createDidaClient({ token });
            const projects = await loadDidaProjects(client);
            const nameById = new Map(
                projects.map((p) => [p.id, p.name]),
            );
            const projectByTaskId = new Map();
            for (const [id, entry] of state.didaById ?? []) {
                if (entry?.project) projectByTaskId.set(id, entry.project);
            }
            const recentFrom = focusSyncFrom(since, last);
            const from = backfill ? since : recentFrom;
            const { records, unsupportedTypes } =
                from <= state.today
                    ? await fetchFocusAll(client, {
                          from,
                          to: state.today,
                      })
                    : { records: [], unsupportedTypes: [] };
            if (records.length > 0) {
                observeDidaTitles(focusTitleObservations(records));
            }

            // 两种类型都 404：账号 / 接口不支持专注；不影响任务同步
            if (unsupportedTypes.length === 2) {
                if (backfill) markFocusListsBackfilled();
                localStorage.setItem(
                    DIDA_FOCUS_LAST_KEY,
                    String(Date.now()),
                );
                state.focusStatus = {
                    state: 'unsupported',
                    at: Date.now(),
                    message: '',
                    count: 0,
                };
                return;
            }

            // 跨月写入前先把没加载过的月份拉一次，拿到基线
            const months = new Set();
            for (const record of records) {
                const when = focusWhen(record);
                if (when) months.add(when.date.slice(0, 7));
            }
            const missing = [...months].filter(
                (m) => state.focus[m] === undefined,
            );
            if (missing.length > 0) {
                const paths = missing.map((m) => `focus/${m}.md`);
                const loaded = await state.repo.load(paths);
                if (loaded.error) throw loaded.error;
                for (const m of missing) {
                    state.focus[m] = loaded.texts[`focus/${m}.md`] ?? '';
                }
                refreshDerived();
            }

            let changed = false;
            const returned = new Set();
            const returnedCounts = { pomodoro: 0, timing: 0 };
            for (const record of records) {
                const kind = Number(record?.type) === 1 ? 'timing' : 'pomodoro';
                returnedCounts[kind] += 1;
                const key = focusKey(record, kind);
                if (key) returned.add(key);
                if (!key) continue;

                const when = focusWhen(record);
                if (!when) continue;

                const month = when.date.slice(0, 7);
                const existing = state.focusByKey.get(key);
                // 历史补全只更新旧行；最近同步窗口里新出现的记录仍然照常追加入账
                if (backfill && !existing && when.date < recentFrom) continue;

                const oldBackfill =
                    backfill && existing && when.date < recentFrom;
                const oldMonth = existing?.date?.slice(0, 7) || '';
                const line = oldBackfill
                    ? // 旧行只补清单，任务 / 时间 / 备注 / 标签都不动
                      patchFocusLists(
                          existing.raw,
                          focusLists(record, {
                              projectNameById: nameById,
                              projectByTaskId,
                          }),
                      )
                    : lineFromFocus(record, {
                          type: kind,
                          projectNameById: nameById,
                          projectByTaskId,
                      });
                if (!line) continue;

                if (existing) {
                    if (existing.raw === line) continue;

                    // 老数据 / 滴答里改过：同一 type:id 替换成最新的一行。
                    // 历史补全只改清单，日期不会跟着 API 移动。
                    if (!oldBackfill && oldMonth && oldMonth !== month) {
                        const oldText = state.focus[oldMonth];
                        if (oldText) {
                            const next = removeFocusByKey(oldText, key);
                            if (next !== oldText) {
                                state.focus[oldMonth] = next;
                                state.repo.set(`focus/${oldMonth}.md`, next);
                                changed = true;
                            }
                        }
                    }

                    const targetMonth = oldBackfill ? oldMonth || month : month;
                    const text = state.focus[targetMonth] ?? '';
                    const next = replaceFocusByKey(text, key, line);
                    if (next !== text) {
                        state.focus[targetMonth] = next;
                        state.repo.set(`focus/${targetMonth}.md`, next);
                        changed = true;
                    } else if (!oldBackfill && oldMonth !== month) {
                        // 日期变了：旧月份已删，新月份还没这行 → 追加
                        state.focus[month] = appendLine(text, line);
                        state.repo.set(`focus/${month}.md`, state.focus[month]);
                        changed = true;
                    }
                    continue;
                }

                state.focus[month] = appendLine(
                    state.focus[month] ?? '',
                    line,
                );
                state.repo.set(`focus/${month}.md`, state.focus[month]);
                changed = true;
            }

            // 最近两天删记录：API 不再返回已同步的 key → 删行。
            // 一种类型查询失败或窗口里一条都没返回时不回滚。
            // 历史补全不跑这段：只补清单，不改变已有会话。
            if (!backfill && records.length > 0 && unsupportedTypes.length === 0) {
                for (const date of [state.today, shiftDate(state.today, -1)]) {
                    if (date < from) continue;
                    for (const entry of state.focusByDate.get(date) ?? []) {
                        if (returned.has(entry.key)) continue;
                        // 这一类这次一条都没返回：可能只是没有，先不回滚
                        if (!returnedCounts[entry.type]) continue;
                        const month = date.slice(0, 7);
                        const text = state.focus[month];
                        if (!text) continue;
                        const next = removeFocusByKey(text, entry.key);
                        if (next !== text) {
                            state.focus[month] = next;
                            state.repo.set(`focus/${month}.md`, next);
                            changed = true;
                        }
                    }
                }
            }

            if (backfill) markFocusListsBackfilled();
            localStorage.setItem(DIDA_FOCUS_LAST_KEY, String(Date.now()));
            state.focusStatus = {
                state: 'synced',
                at: Date.now(),
                count: records.length,
                unsupported: unsupportedTypes,
            };

            if (changed) {
                refreshDerived();
                if (
                    !state.connectOpen &&
                    (state.page === 'practice' ||
                        state.page === 'focus-stat')
                ) {
                    renderKeepScroll();
                }
            }
        } catch (e) {
            state.focusStatus = {
                state: e?.status === 401 ? 'auth' : 'error',
                at: Date.now(),
                message: e?.message || 'sync failed',
                count: 0,
            };
        } finally {
            state.focusBusy = false;
            focusInflight = null;
            refreshFocusStatus();
        }
    })();

    return focusInflight;
}

export function lastDidaRenameSync() {
    try {
        const n = Number(localStorage.getItem(DIDA_RENAME_KEY) || 0);
        return Number.isFinite(n) ? n : 0;
    } catch {
        return 0;
    }
}

/**
 * 任务改名对账：用任务 id 把旧日志里的任务名换成现在的名字。
 *
 * 滴答专注记录存的是会话当时的任务名快照，改名后旧行不会自己变；
 * 所以定期（或发现标题变化时）拉一次完整历史和当前任务名：
 *  - 已完成任务 + 各清单当前任务提供当前名字（覆盖快照）
 *  - 完整专注记录提供每条会话关联的 taskId
 *  - 只改 dida / focus 行的任务名，不动时间 / 清单 / 标签 / 备注
 */
export async function reconcileDidaNames({ force = false } = {}) {
    if (state.mode === 'preview' || !state.repo) return;
    if (didaRenameInflight) return didaRenameInflight;

    const token = loadDidaToken();
    if (!token) return;

    const last = lastDidaRenameSync();
    if (!didaRenameSeen) {
        if (force) {
            if (last && Date.now() - last < 5000) return;
        } else if (Date.now() - last < DIDA_RENAME_THROTTLE) {
            return;
        }
    }

    didaRenameInflight = (async () => {
        try {
            await loadDidaLogs();
            await loadFocusLogs();

            const client = createDidaClient({ token });
            const didaStart = didaSince() ?? state.today;
            const completed = await fetchCompletedAll(client, {
                from: didaStart,
                to: state.today,
            });

            const projects = await loadDidaProjects(client);
            const projectTasks = [];
            for (const project of Array.isArray(projects) ? projects : []) {
                if (!project?.id) continue;
                try {
                    const data = await client.projectData(project.id);
                    if (Array.isArray(data?.tasks)) {
                        projectTasks.push(...data.tasks);
                    }
                } catch (e) {
                    if (e?.status === 401) throw e;
                    // 单个清单拿不到不影响其他清单
                }
            }

            const focusStart = focusSince();
            let records = [];
            if (focusStart && focusStart <= state.today) {
                const res = await fetchFocusAll(client, {
                    from: focusStart,
                    to: state.today,
                });
                records = res.records;
            }

            if (loadDidaToken() !== token) return;

            const now = Date.now();
            const observations = [
                ...focusTitleObservations(records),
                ...liveTitleObservations(completed, { now }),
                ...liveTitleObservations(projectTasks, { now }),
            ];
            const observed = observeTaskTitles(
                loadTitleCache(),
                observations,
            );
            const titleMap = buildTaskTitleMap({
                cache: loadTitleCache(),
                completedTasks: completed,
                projectTasks,
                records,
            });

            let changed = false;
            const didaRes = reconcileDidaTitles(state.dida, titleMap);
            for (const [month, text] of Object.entries(didaRes.months)) {
                if (state.dida[month] === text) continue;
                state.dida[month] = text;
                state.repo.set(`dida/${month}.md`, text);
                changed = true;
            }

            const focusRes = reconcileFocusTasks(
                state.focus,
                records,
                titleMap,
            );
            for (const [month, text] of Object.entries(focusRes.months)) {
                if (state.focus[month] === text) continue;
                state.focus[month] = text;
                state.repo.set(`focus/${month}.md`, text);
                changed = true;
            }

            didaTitleCache = observed.cache;
            saveTitleCache();
            didaRenameSeen = false;
            try {
                localStorage.setItem(DIDA_RENAME_KEY, String(Date.now()));
            } catch {
                /* ignore */
            }

            if (changed) {
                refreshDerived();
                if (
                    !state.connectOpen &&
                    (state.page === 'practice' ||
                        state.page === 'level' ||
                        state.page === 'focus-stat')
                ) {
                    renderKeepScroll();
                }
            }
        } catch {
            // 保留 didaRenameSeen / 上次时间，下次同步再试
        } finally {
            didaRenameInflight = null;
        }
    })();

    return didaRenameInflight;
}

/** 任务 + 专注一起同步；任一失败不影响另一个 */
export async function syncDidaAll({ force = false } = {}) {
    await Promise.allSettled([
        loadDidaLogs(),
        loadFocusLogs(),
        syncDida({ force }),
        syncDidaFocus({ force }),
    ]);
    await reconcileDidaNames({ force });
}

/* ───────────── 笔记显示偏好 ───────────── */

export const NOTE_SIZE_MIN = 13;
export const NOTE_SIZE_MAX = 20;
export const NOTE_LH_MIN = 1.2;
export const NOTE_LH_MAX = 2.2;

export function loadPrefs() {
    const base = {
        size: 15.5,
        lh: 1.6,
        accent: ACCENTS[0][1],
        lang: normalizeLang(detectLang()),
        tabs: normalizeTabs(),
    };
    for (const key of [PREF_KEY, OLD_PREF_KEY]) {
        try {
            const p = JSON.parse(localStorage.getItem(key) ?? 'null');
            if (!p) continue;
            return {
                size: typeof p.size === 'number' ? p.size : base.size,
                lh: typeof p.lh === 'number' ? p.lh : base.lh,
                accent: ACCENTS.some(([, c]) => c === p.accent) ? p.accent : base.accent,
                lang: normalizeLang(p.lang ?? base.lang),
                tabs: normalizeTabs(p.tabs),
            };
        } catch {
            /* 坏数据就当没存过 */
        }
    }
    return base;
}

export function savePrefs() {
    try {
        localStorage.setItem(PREF_KEY, JSON.stringify(state.prefs));
    } catch {
        /* ignore */
    }
}

/** 强调色写在 :root 上，进度条 / 体重曲线 / 训练热力图 / 打卡圆点都会跟着变 */
export function applyPrefs() {
    document.documentElement.style.setProperty('--accent', state.prefs.accent);
    document.documentElement.lang = state.prefs.lang === 'zh' ? 'zh-CN' : 'en';
}

export const xpFmt = (n) => Math.round(n).toLocaleString('en-US');

/**
 * 从日志现算修为，不存计数器。
 * - 每天：每个完成 +10；当天该做的习惯全做了，习惯 XP 翻倍
 * - 单维：自己的完成天数 × 10 + 命中该维的任务 XP
 * - 滴答任务：每个命中标签映射的 +5，没有每日上限
 * - since 之前的记录不算，所以换系统/重置只改配置里的日期
 */
export function cultivationNow() {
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
    let todayStreakXp = 0;
    let todayRefineXp = 0;
    let todayCaveXp = 0;
    let todayTaskCount = 0;
    let todayTaskCounted = 0;
    let perfectDays = 0;
    let refineXpTotal = 0;
    let caveXpTotal = 0;
    const weekStart = shiftDate(state.today, -6);
    let weekXp = 0;

    const dates = new Set([
        ...state.byDate.keys(),
        ...state.didaByDate.keys(),
        ...state.refineByDate.keys(),
        ...state.caveByDate.keys(),
    ]);

    for (const date of dates) {
        if (date > state.today) continue;

        // 习惯：只从 cultivation.since 起算
        if (date >= since) {
            const active = habits.filter((h) => !isRestDay(h, date));
            const done = [];
            let streakCount = 0;
            for (const h of habits) {
                const e = entryOf(h, date);
                if (e?.checked && !e.skipped) {
                    done.push(h.name);
                    byHabit.set(h.name, byHabit.get(h.name) + 1);

                    // 当天结束时这个习惯的连续天数；≥7 天当天额外 +5
                    const streak = streakOf(h, date, (day) => {
                        const hit = entryOf(h, day);
                        return !!hit?.checked && !hit.skipped;
                    });
                    if (streak >= STREAK_MIN) streakCount += 1;
                }
            }

            const perfect =
                active.length > 0 &&
                active.every((h) => done.includes(h.name));
            const day = dayXp(done.length, perfect, streakCount);
            const streakXp = streakCount * XP_PER_STREAK;
            totalXp += day.xp;
            habitXpTotal += day.xp;
            if (date >= weekStart) weekXp += day.xp;
            if (day.perfect) perfectDays += 1;

            if (date === state.today) {
                todayHabitXp = day.xp;
                todayStreakXp = streakXp;
                for (const name of done) todayDone.add(name);
            }
        }

        // 任务：从 dida.since 起算，自己一条时间线
        if (date >= taskSince) {
            const tasks = state.didaByDate.get(date) ?? [];
            const task = taskXp(tasks, rules);
            totalXp += task.xp;
            taskXpTotal += task.xp;
            if (date >= weekStart) weekXp += task.xp;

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

        // 炼化：买来的修为，只加总修为，不进四维、不参与全勤
        if (date >= since) {
            for (const refine of state.refineByDate.get(date) ?? []) {
                const xp = Number(refine?.xp) || 0;
                if (xp <= 0) continue;
                totalXp += xp;
                refineXpTotal += xp;
                if (date >= weekStart) weekXp += xp;
                if (date === state.today) todayRefineXp += xp;
            }
        }

        // 洞府：只有成功的挑战才发 XP，只加总修为
        if (date >= since) {
            for (const cave of state.caveByDate.get(date) ?? []) {
                const xp = Number(cave?.xp) || 0;
                if (xp <= 0) continue;
                totalXp += xp;
                caveXpTotal += xp;
                if (date >= weekStart) weekXp += xp;
                if (date === state.today) todayCaveXp += xp;
            }
        }
    }

    return {
        since,
        taskSince,
        totalXp,
        habitXpTotal,
        taskXpTotal,
        refineXpTotal,
        caveXpTotal,
        perfectDays,
        weekXp,
        todayXp:
            todayHabitXp + todayTaskXp + todayRefineXp + todayCaveXp,
        todayHabitXp,
        todayTaskXp,
        todayStreakXp,
        todayRefineXp,
        todayCaveXp,
        todayTaskCount,
        todayTaskCounted,
        todayDone,
        todayActive,
        byHabit,
        byTaskSoul,
        todayTaskBySoul,
    };
}

/* ───────────── 页面注册与渲染 ───────────── */

/**
 * Level 页的 XP 收支明细。规则和 cultivationNow 完全一致，
 * 只是把总数拆回成一条条可读的收入。
 */
export function cultivationLedger() {
    const c = cultivationNow();
    return xpLedger({
        habits: state.habits,
        byDate: state.byDate,
        didaByDate: state.didaByDate,
        refineByDate: state.refineByDate,
        caveByDate: state.caveByDate,
        rules: didaRules(),
        since: c.since,
        taskSince: c.taskSince,
        today: state.today,
    });
}


/**
 * 四维（含自定义维度）的当前 XP 和阶数，按阶数从高到低。
 * Level 页和好友卡共用，避免两套算法算出不同段位。
 */
export function dimensionRows({ includeUnmapped = false } = {}) {
    const c = cultivationNow();
    const groups = DIMENSIONS.map((name) => ({
        name,
        habits: state.habits.filter((h) => h.soul === name),
    }));
    const custom = [
        ...new Set(
            state.habits
                .map((h) => h.soul)
                .filter((s) => s && !DIMENSIONS.includes(s)),
        ),
    ];
    for (const name of custom) {
        groups.push({
            name,
            habits: state.habits.filter((h) => h.soul === name),
        });
    }
    if (includeUnmapped) {
        const unmapped = state.habits.filter((h) => !h.soul);
        if (unmapped.length) groups.push({ name: '未映射', habits: unmapped });
    }

    return groups
        .map(({ name, habits }) => {
            const days = habits.reduce(
                (sum, h) => sum + (c.byHabit.get(h.name) ?? 0),
                0,
            );
            const xp = habitXp(days) + (c.byTaskSoul.get(name) ?? 0);
            return { name, habits, xp, tier: soulOf(xp) };
        })
        .sort((a, b) => b.tier.index - a.tier.index || b.xp - a.xp);
}


const EN_GROUP = {
    练气: 'Qi Refining',
    筑基: 'Foundation Establishment',
    金丹: 'Golden Core',
    元婴: 'Nascent Soul',
    化神: 'Spirit Transformation',
    炼虚: 'Void Refining',
    合体: 'Body Integration',
    大乘: 'Mahayana',
    渡劫: 'Tribulation',
};
const EN_STAGE = {
    一层: 'First Layer',
    二层: 'Second Layer',
    三层: 'Third Layer',
    四层: 'Fourth Layer',
    五层: 'Fifth Layer',
    六层: 'Sixth Layer',
    七层: 'Seventh Layer',
    八层: 'Eighth Layer',
    九层: 'Ninth Layer',
    初期: 'Early',
    中期: 'Middle',
    后期: 'Late',
    渡劫: 'Tribulation',
    大圆满: 'Great Perfection',
};
const EN_DIM = {
    肉身: 'Body',
    韧性: 'Resilience',
    智慧: 'Wisdom',
    灵魂: 'Soul',
    未映射: 'Unmapped',
};

export function groupLabel(group) {
    return state.prefs.lang === 'zh' ? group : EN_GROUP[group] ?? group;
}

export function stageLabel(stage) {
    return state.prefs.lang === 'zh' ? stage : EN_STAGE[stage] ?? stage;
}

export function realmLabel(step) {
    if (state.prefs.lang === 'zh') return step.name;
    if (step.group === '渡劫' && step.stage === '渡劫') return 'Tribulation';
    if (['初期', '中期', '后期'].includes(step.stage)) {
        return `${stageLabel(step.stage)} ${groupLabel(step.group)}`;
    }
    return `${groupLabel(step.group)} ${stageLabel(step.stage)}`;
}

export function tierLabel(index) {
    return state.prefs.lang === 'zh' ? `${index + 1}阶` : `Tier ${index + 1}`;
}

export function dimLabel(name) {
    return state.prefs.lang === 'zh' ? name : EN_DIM[name] ?? name;
}

export const pageRenderers = new Map();

/** app.mjs 在启动时把每个页面的 render 函数注册进来 */
export function registerPage(name, fn) {
    pageRenderers.set(name, fn);
}

/* ───────────── 外壳 ───────────── */

export function renderHeader() {
    renderTabbar();
    const stats = state.page === 'stats';
    const date = $('date');
    date.textContent = `${stats ? '‹ ' : ''}${topDate(state.today)}`;
    date.dataset.stats = String(stats);
    date.setAttribute(
        'aria-label',
        stats ? tr('Back to habits') : tr('Open stats'),
    );

    const clockBtn = $('clockBtn');
    if (clockBtn) clockBtn.hidden = state.page !== 'habit' || state.connectOpen;

    // 笔记从顶栏进：只在习惯页显示，位置在打卡按钮左边
    const noteBtn = $('noteBtn');
    if (noteBtn) {
        noteBtn.hidden = state.page !== 'habit' || state.connectOpen;
        noteBtn.setAttribute('aria-label', tr('Note'));
    }

    // 成就入口只在 Level 页，放在同步状态点左边
    const achBtn = $('achievementsBtn');
    if (achBtn) {
        achBtn.hidden = state.page !== 'level' || state.connectOpen;
        achBtn.setAttribute('aria-label', tr('Achievements'));
        achBtn.dataset.badge = state.achievementBadge ? '1' : '0';
    }

    // 专注统计入口只在 Practice 页，放在洞府按钮左边
    const focusBtn = $('focusStatsBtn');
    if (focusBtn) {
        focusBtn.hidden = state.page !== 'practice' || state.connectOpen;
        focusBtn.setAttribute('aria-label', tr('Focus Statistics'));
    }

    // 洞府入口只在 Practice 页，放在同步状态点左边
    const caveBtn = $('caveBtn');
    if (caveBtn) {
        caveBtn.hidden = state.page !== 'practice' || state.connectOpen;
        caveBtn.setAttribute('aria-label', tr('Cave'));
        caveBtn.dataset.badge = state.caveActive ? '1' : '0';
    }

    const tabText = TAB_LABELS;
    const active =
        state.connectOpen ||
        state.page === 'stats' ||
        state.page === 'habit-stat' ||
        state.page === 'focus-stat' ||
        state.page === 'piano-pieces' ||
        state.page === 'addfriend'
            ? null
            : state.page;
    for (const b of $('tabbar').querySelectorAll('button[data-page]')) {
        const span = b.querySelector('span');
        if (span) span.textContent = tr(tabText[b.dataset.page] ?? '');
        if (b.dataset.page === active) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
    }
    $('openSettings').setAttribute('aria-pressed', String(state.connectOpen));
    $('openSettings').setAttribute('aria-label', tr('Settings'));
    $('syncdot').setAttribute('aria-label', tr('Sync status: {text}', { text: statusText() }));

    const addFriendTop = $('addFriendTop');
    if (addFriendTop) {
        addFriendTop.hidden = !(state.page === 'friends' && !state.connectOpen);
        addFriendTop.setAttribute('aria-label', tr('Add friend'));
    }

    const friendTab = $('tabbar').querySelector('button[data-page="friends"]');
    if (friendTab) {
        friendTab.dataset.badge = String(state.friends.requests.length || 0);
    }

    const title = state.connectOpen
        ? tr('Settings')
        : state.page === 'habit'
          ? tr('Habits')
          : state.page === 'habit-stat'
            ? state.habitName
            : state.page === 'workout-stat'
              ? state.exerciseName
              : state.page === 'workout'
                ? tr('Workout')
                : state.page === 'practice'
                  ? tr('Practice')
                  : state.page === 'focus-stat'
                    ? tr('Focus Statistics')
                    : state.page === 'piano'
                      ? tr('Piano')
                      : state.page === 'piano-pieces'
                        ? tr('Manage pieces')
                        : state.page === 'level'
                          ? tr('Profile')
                          : state.page === 'friends'
                          ? tr('Friends')
                          : state.page === 'addfriend'
                            ? tr('Add friend')
                            : state.page === 'stats'
                              ? tr('Stats')
                              : tr('Note');
    $('pageTitle').textContent = title;
    document.title = title;
}

export function statusText() {
    const s = state.status;
    const n = s.pending ?? 0;
    if (s.storageFull) return tr('Storage full · {n} unsaved', { n });
    if (state.mode === 'preview') return tr('Preview · not connected');
    if (state.mode === 'local') return tr('Local · saved on this device');
    if (s.state === 'offline') return tr('Offline · {n} pending', { n });
    if (s.state === 'error') return tr('Sync error · {n} pending', { n });
    if (s.state === 'saving') return tr('Saving…');
    if (s.state === 'refreshing') return tr('Refreshing…');
    if (s.state === 'pending' || n > 0) return tr('{n} pending', { n });
    if (s.ms != null) return tr('Synced · {time}s', { time: (s.ms / 1000).toFixed(1) });
    return tr('Synced');
}

export function renderStatus() {
    const dot = $('syncdot');
    if (!dot) return;
    const text = statusText();
    let tone = 'ok';
    if (state.status.storageFull) tone = 'error';
    else if (state.mode === 'preview' || state.mode === 'local') tone = 'idle';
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
    dot.setAttribute('aria-label', tr('Sync status: {text}', { text }));
    dot.title = text;

    const warn = $('storageWarn');
    if (warn) {
        const full = !!state.status.storageFull;
        warn.hidden = !full;
        if (full) {
            warn.textContent = tr(
                'Storage is full — some changes are not saved on this device. Export a backup from Settings → Data, then free some space.',
            );
        }
    }
}

export function applyShell() {
    // 习惯月度页 / 动作统计页 / 笔记页是"推进去"的一层：顶栏和底部 Tab 都让位给返回键 + 名字；
    // 从这些页打开设置时，设置页仍是普通页面，外壳要回来
    const pushed =
        (state.page === 'habit-stat' ||
            state.page === 'workout-stat' ||
            state.page === 'focus-stat' ||
            state.page === 'piano-pieces' ||
            state.page === 'note' ||
            state.page === 'addfriend') &&
        !state.connectOpen;
    $('topbar').style.display = pushed ? 'none' : '';
    $('tabbar').style.display = pushed ? 'none' : '';
}

export function render() {
    applyShell();
    renderHeader();
    renderStatus();
    const key = state.connectOpen ? 'settings' : state.page;
    const fn = pageRenderers.get(key) ?? pageRenderers.get('note');
    if (fn) fn();
    if (afterRender) afterRender();
}

let afterRender = null;

/** app.mjs 注册渲染后的检查（成就弹窗）；runtime 不反向 import 页面 */
export function setAfterRender(fn) {
    afterRender = fn;
}

/** 后台数据到达时重画，但不把用户滚到页面顶部 */
export function renderKeepScroll() {
    const y = window.scrollY;
    render();
    window.scrollTo(0, y);
}

export function setPage(page) {
    state.page = page;
    if (page === 'level') {
        state.levelSection = '';
        state.levelPickerOpen = false;
    }
    if (page !== 'piano') state.pianoTarget = null;
    state.friendCode = '';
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
                  : page === 'friends'
                    ? '#friends'
                    : page === 'addfriend'
                      ? '#addfriend'
                      : page === 'stats'
                        ? '#stats'
                        : page === 'focus-stat'
                          ? '#focus'
                          : page === 'piano'
                            ? '#piano'
                            : page === 'piano-pieces'
                              ? '#piano-pieces'
                              : '';
    render();
    if (page === 'practice' || page === 'focus-stat') syncDidaAll();
}

export function openConnect() {
    state.cfgHost = normalizeHost(state.cfg?.host || state.cfgHost);
    state.connectOpen = true;
    state.settingsView = '';
    render();
}

export function flash(text, warn = false) {
    const hint = $('hint');
    if (!hint) return;
    hint.textContent = text;
    hint.classList.toggle('warn', warn);
    setTimeout(() => {
        if ($('hint') === hint) hint.textContent = '';
    }, 2400);
}

