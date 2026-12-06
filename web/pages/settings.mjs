/**
 * pages/settings.mjs — 连接设置、习惯 / 动作编辑、笔记显示偏好。
 */

import { esc } from '../core/markdown.mjs';
import { CORE_GUIDE, XP_GUIDE } from '../core/guides.mjs';
import { DIMENSIONS, realmOf } from '../core/cultivation.mjs';
import {
    moveItem,
    parseLauncher,
    updateHabit,
    weekendsOff,
} from '../core/habit-config.mjs';
import { earlyOn, earlyTargetOf } from '../core/clock.mjs';
import {
    normalizeExercises,
    parseExerciseNumber,
    serializeExercises,
    stripUnitSuffix,
    updateExercise,
    withUnitSuffix,
} from '../core/workout-config.mjs';
import {
    state,
    $,
    ACCENTS,
    ARROW_UP,
    ARROW_DOWN,
    ARROW_LEFT,
    ARROW_RIGHT,
    DEFAULT_EXERCISES,
    NOTE_LH_MAX,
    NOTE_LH_MIN,
    NOTE_SIZE_MAX,
    NOTE_SIZE_MIN,
    didaConf,
    dimLabel,
    realmLabel,
    didaRules,
    didaSince,
    didaStatusText,
    focusSince,
    focusStatusText,
    flash,
    loadCfgFor,
    loadDidaTags,
    loadDidaToken,
    renderStatus,
    savePrefs,
    applyPrefs,
    setTabs,
    soulChoices,
    statusText,
    tr,
} from '../runtime.mjs';
import {
    TAB_KEYS,
    TAB_LABELS,
    moveTab,
    normalizeTabs,
    setTabVisible,
    visibleTabs,
} from '../core/tab-prefs.mjs';
import { configuredExercises, historyColumns, seedRows } from './workout.mjs';
import { releaseHistorySection } from './releases.mjs';
import { CURRENT_VERSION } from '../core/releases.mjs';
import { SETUP_GUIDES } from '../core/setup-guides.mjs';
import { MODE_LOCAL, loadMode } from '../local.mjs';
import { LANGS } from '../core/i18n.mjs';
import {
    friendsClient,
    profileName,
    schedulePublish,
} from '../friends-runtime.mjs';

export function setAccent(color) {
    if (!ACCENTS.some(([, c]) => c === color)) return;
    state.prefs.accent = color;
    savePrefs();
    applyPrefs();

    const snap = snapshotForm();
    renderConnect();
    restoreForm(snap);
}

export function stepPref(key, dir) {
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

/** 设置里的 Tab 顺序：左右移动一格后立刻写偏好并重画 */
export function moveTabPref(key, dir) {
    setTabs(moveTab(state.prefs.tabs, key, dir));
    renderConnect();
}

/** 设置里的 Tab 显隐：最后一个可见项由 setTabVisible 兜底 */
export function toggleTabPref(key, on) {
    const next = setTabVisible(state.prefs.tabs, key, on);
    const applied = next.some((t) => t.key === key && t.on);
    setTabs(next);
    renderConnect();
    if (applied !== !!on) flash(tr('At least one tab stays visible'), true);
}

const SETTINGS_VIEWS = {
    profile: 'Profile',
    connection: 'Sync & backup',
    data: 'Data',
    dida: 'Dida',
    habits: 'Habits',
    workout: 'Workout',
    friends: 'Friends',
    appearance: 'Appearance',
    tabs: 'Tabs',
    language: 'Language',
    note: 'Note',
    releases: "What's new",
    'guide-core': 'Core gameplay',
    'guide-xp': 'Level & XP',
    'guide-github': 'GitHub setup',
    'guide-gitee': 'Gitee setup',
};

function formatCode(code) {
    return String(code ?? '')
        .match(/.{1,4}/g)
        ?.join(' ') ?? '';
}

function navRow(view, title, detail) {
    return `<button class="setrow" data-settings="${view}" type="button">
      <span class="setrow-main"><b>${esc(tr(title))}</b><i>${esc(tr(detail))}</i></span>
      <span class="setrow-arrow">›</span>
    </button>`;
}

function settingsHead(title, back = '') {
    const lang = state.prefs.lang === 'zh' ? 'zh' : 'en';
    const label = typeof title === 'string' ? tr(title) : title[lang];
    return `<div class="sethead">
      <button class="backbtn" id="settingsBack" data-back="${esc(back)}" aria-label="${esc(
          tr(back ? 'Back' : 'Back to settings'),
      )}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
             stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
      </button>
      <h1>${esc(label)}</h1>
    </div>`;
}

function profileSection() {
    const me = friendsClient.me();
    return `
      <div class="card setup">
        <label class="field"><span>${esc(tr('Display name'))}</span>
          <input id="profileName" maxlength="24" value="${esc(profileName())}"
                 autocapitalize="words" autocorrect="off">
        </label>
        <div class="savebar tight">
          <button class="savebtn" id="saveProfile" type="button">${esc(tr('Save name'))}</button>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Friends see this name in their Friends list and on your card. It is also used when you create a friend code.'))}
      </p>
      ${
          me
              ? `<p class="hint" style="padding:8px 4px 0">${esc(tr('Friend code: {code}', { code: formatCode(me.code) }))}</p>
                 <p class="hint" style="padding:4px 4px 0">${esc(tr('Changing the name publishes a new card the next time it syncs.'))}</p>`
              : `<p class="hint" style="padding:8px 4px 0">${esc(tr('Set this before creating your friend code.'))}</p>`
      }`;
}

function connectionSection() {
    // GitHub / Gitee 各有一份草稿：切到哪家就显示哪家的
    const host = state.cfgHost || state.cfg?.host || 'github';
    const saved = loadCfgFor(host) ?? {};
    // Gitee 网页端新建仓库默认分支是 master，空表单直接给对默认值
    const defaultBranch = host === 'gitee' ? 'master' : 'main';
    const c = {
        host,
        owner: saved.owner ?? '',
        repo: saved.repo ?? '',
        branch: saved.branch || defaultBranch,
        token: saved.token ?? '',
    };
    const local = loadMode() === MODE_LOCAL;

    return `
      <div class="card setup">
        ${
            local
                ? `<p class="hint" style="padding:8px 14px 2px">${esc(tr('Local mode · data is stored on this device. Connect a repository below to sync it.'))}</p>`
                : ''
        }
        <div class="hostpick">
          <div class="seg2" role="group" aria-label="${esc(tr('Host'))}">
            <button type="button" data-cfg-host="github" aria-pressed="${c.host === 'github'}" class="${c.host === 'github' ? 'on' : ''}">GitHub</button>
            <button type="button" data-cfg-host="gitee" aria-pressed="${c.host === 'gitee'}" class="${c.host === 'gitee' ? 'on' : ''}">Gitee</button>
          </div>
        </div>
        <label class="field"><span>${esc(tr('Owner'))}</span>
          <input id="c-owner" value="${esc(c.owner)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>${esc(tr('Repository'))}</span>
          <input id="c-repo" value="${esc(c.repo)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>${esc(tr('Branch'))}</span>
          <input id="c-branch" value="${esc(c.branch || 'main')}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="field"><span>${esc(tr('Token'))}</span>
          <input id="c-token" type="password" value="${esc(c.token ?? '')}" placeholder="${esc(tr('read/write, this repo only'))}" autocapitalize="off" autocorrect="off">
        </label>
      </div>
      <div class="savebar tight">
        <button class="savebtn" id="c-save">${esc(tr('Connect'))}</button>
        <button class="editbtn muted" id="c-cancel">${esc(tr('Back'))}</button>
        ${state.cfg && state.cfg.host === host ? `<button class="editbtn danger" id="c-off">${esc(tr('Disconnect'))}</button>` : ''}
      </div>
      ${
          local
              ? ''
              : `<div class="savebar tight"><button class="editbtn" id="c-local">${esc(tr('Use local mode'))}</button></div>`
      }
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('The token stays on this device and only needs read/write on this repository.'))}
      </p>

      <div class="section">${esc(tr('Setup guide'))}</div>
      <div class="card setnav">
        ${navRow('guide-github', 'GitHub', tr('How to create a token and connect'))}
        ${navRow('guide-gitee', 'Gitee', tr('How to create a token and connect'))}
      </div>`;
}

/** 正文里的 `代码` 和 **按钮** 转成标记；先转义再加标签，链接单独处理 */
function guideText(text) {
    return esc(text)
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
}

/** 教程正文：简介 + 步骤 + 注意事项，设置里的所有攻略共用 */
function guideBlocks(guide) {
    const lang = state.prefs.lang === 'zh' ? 'zh' : 'en';
    const t = (pair) => guideText(pair[lang]);
    const notes = guide.notes?.[lang] ?? [];

    return `
      <div class="card guide">
        ${guide.intro ? `<p class="guideintro">${t(guide.intro)}</p>` : ''}
        <ol class="guidesteps">
          ${guide.steps
              .map(
                  (step) => `<li>
                    <b class="guidesteptitle">${t(step.title)}</b>
                    <p class="guidestepbody">${t(step.body)}</p>
                    ${
                        step.link
                            ? `<a class="guidelink" href="${esc(step.link.href)}" target="_blank"
                                  rel="noopener noreferrer">${esc(step.link[lang])} ↗</a>`
                            : ''
                    }
                  </li>`,
              )
              .join('')}
        </ol>
      </div>
      ${
          notes.length > 0
              ? `<div class="card guide">
                   <div class="guidesub">${esc(tr('Notes'))}</div>
                   <ul class="guidenotes">
                     ${notes.map((note) => `<li>${guideText(note)}</li>`).join('')}
                   </ul>
                 </div>`
              : ''
      }`;
}

function guideSection(host) {
    return `${guideBlocks(SETUP_GUIDES[host])}
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('You can switch the host at any time; the other host’s settings are kept.'))}
      </p>`;
}

/** 核心玩法：先列方向，点进去再看具体内容 */
function coreGuideSection() {
    const lang = state.prefs.lang === 'zh' ? 'zh' : 'en';
    return `
      <div class="card guide">
        <p class="guideintro">${guideText(CORE_GUIDE.intro[lang])}</p>
      </div>
      <div class="card setnav">
        ${CORE_GUIDE.topics
            .map(
                (topic) => `<button class="setrow" data-settings="guide-core-${esc(
                    topic.id,
                )}" type="button">
              <span class="setrow-main"><b>${esc(topic.title[lang])}</b><i>${esc(
                  topic.desc[lang],
              )}</i></span>
              <span class="setrow-arrow">›</span>
            </button>`,
            )
            .join('')}
      </div>`;
}

function coreGuideTopicSection(id) {
    const topic = CORE_GUIDE.topics.find((item) => item.id === id);
    return topic ? guideBlocks(topic) : '';
}

function xpGuideSection() {
    return guideBlocks(XP_GUIDE);
}

function dataSection() {
    const local = loadMode() === MODE_LOCAL;
    return `
      <div class="card setup">
        <p class="hint" style="padding:8px 4px 10px">
          ${esc(tr('Backup packages every data file and display preference. Git and Dida tokens are never included; the friend identity is included so restore keeps your friends.'))}
        </p>
        <div class="savebar tight">
          <button class="savebtn" id="exportBackup">${esc(tr('Export backup'))}</button>
          ${local ? `<button class="editbtn" id="restoreBackup">${esc(tr('Restore'))}</button>` : ''}
        </div>
        <input id="restoreFile" type="file" accept="application/json,.json" hidden>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${
            local
                ? esc(tr('Local data can be cleared by the system; export a backup regularly.'))
                : esc(tr('To restore a backup, switch to local mode first so it never overwrites the Git repository.'))
        }
      </p>`;
}

/** 日志里出现过、但还没映射的标签（"Seen in Dida" 用） */
function didaDetectedTags(rules) {
    const seen = new Set();
    for (const t of state.didaById.values()) {
        for (const tag of t.tags) seen.add(tag);
    }
    for (const r of rules) seen.delete(r.tag);
    return [...seen].sort();
}

/** 下拉选项 = 滴答账号里已有的标签 + 日志里见过的（接口还没回来时也能选） */
function didaTagChoices(rules) {
    const out = (state.didaTags ?? []).map((t) => ({ ...t }));
    const known = new Set(out.map((t) => t.name));
    for (const tag of didaDetectedTags(rules)) {
        if (known.has(tag)) continue;
        known.add(tag);
        out.push({ name: tag, label: tag });
    }
    return out;
}

/** 有可选标签就给下拉，没有（还没连 / 账号里没标签）就退回手输 */
function didaTagPicker(choices) {
    if (choices.length === 0) {
        return `<input id="d-newtag" placeholder="${esc(tr('Tag'))}" autocapitalize="off" autocorrect="off">`;
    }
    return `<select id="d-newtag" aria-label="${esc(tr('Tag'))}">
        <option value="" selected disabled>${esc(tr('Choose a tag'))}</option>
        ${choices
            .map(
                (t) =>
                    `<option value="${esc(t.name)}">${esc(t.label)}</option>`,
            )
            .join('')}
      </select>`;
}

/** 标签拉回来后就地重画选择器，不整页重画，避免清掉正在输入的 token */
function refreshDidaTagPicker() {
    const slot = $('didaTagSlot');
    if (!slot) return;

    const before = $('d-newtag')?.value ?? '';
    slot.innerHTML = didaTagPicker(didaTagChoices(didaRules()));

    const picker = $('d-newtag');
    if (!picker || !before) return;
    if (picker.tagName !== 'SELECT') return;
    if (![...picker.options].some((o) => o.value === before)) {
        picker.insertAdjacentHTML(
            'beforeend',
            `<option value="${esc(before)}">${esc(before)}</option>`,
        );
    }
    picker.value = before;
}

function didaSection() {
    const token = loadDidaToken();
    const conf = didaConf();
    const rules = conf.tags;
    const souls = soulChoices();
    const defaultSoul = souls.includes('智慧') ? '智慧' : souls[0];
    const detected = didaDetectedTags(rules);
    const tagChoices = didaTagChoices(rules);

    return `
      <div class="card setup">
        <label class="field"><span>${esc(tr('API token'))}</span>
          <input id="d-token" type="password" value="${esc(token)}"
                 placeholder="${esc(tr('Dida → Settings → Account → API Token'))}"
                 autocapitalize="off" autocorrect="off">
        </label>
        <div class="savebar tight">
          <button class="savebtn" id="d-save">${token ? esc(tr('Save token')) : esc(tr('Connect'))}</button>
          ${token ? `<button class="editbtn muted" id="d-sync">${esc(tr('Sync now'))}</button>` : ''}
          ${token ? `<button class="editbtn danger" id="d-off">${esc(tr('Disconnect'))}</button>` : ''}
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Read-only: completed Dida tasks become +5 XP in the dimension of their tag. The token stays on this device. No tasks are created or checked.'))}
      </p>
      <p class="hint didastatus" id="dida-status">${esc(didaStatusText())}</p>
      <p class="hint didastatus" id="focus-status">${esc(focusStatusText())}</p>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Focus time is read-only and stored in focus/YYYY-MM.md. 25-min pomodoros earn Spirit stones, which are spent opening caves.'))}${
            focusSince()
                ? ` ${esc(tr('Focus sync starts {date}.', { date: focusSince() }))}`
                : ''
        }
      </p>

      <div class="section">${esc(tr('Tag map'))}</div>
      <div class="card">
        ${rules.length === 0 ? `<div class="empty didaempty">${esc(tr('No tags mapped yet'))}</div>` : ''}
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
                                }>${esc(dimLabel(s))}</option>`,
                        )
                        .join('')}
                  </select>
                  <button class="exdel" data-dida-tag-del="${esc(r.tag)}" aria-label="${esc(tr('Remove'))}">×</button>
                </div>`,
            )
            .join('')}
        <div class="exadd didaadd">
          <span class="didaTagSlot" id="didaTagSlot">${didaTagPicker(tagChoices)}</span>
          <select id="d-newsoul">
            ${souls
                .map(
                    (s) =>
                        `<option value="${esc(s)}"${
                            s === defaultSoul ? ' selected' : ''
                        }>${esc(dimLabel(s))}</option>`,
                )
                .join('')}
          </select>
          <button class="exaddbtn" id="d-add">${esc(tr('Add'))}</button>
        </div>
      </div>
      ${
          token && state.didaTagsError && tagChoices.length === 0
              ? `<p class="hint didastatus">${esc(tr('Could not load tags from Dida — type one instead.'))}</p>`
              : ''
      }
      ${
          detected.length > 0
              ? `<div class="card didaseen"><span class="didaseenlabel">${esc(tr('Seen in Dida'))}</span><span class="prmap">${detected
                    .slice(0, 16)
                    .map(
                        (tag) =>
                            `<button class="prchip" data-dida-suggest="${esc(tag)}" type="button">${esc(tag)}</button>`,
                    )
                    .join('')}</span></div>`
              : ''
      }
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Tasks can have several tags; the first matching row above wins. Unmapped tags are kept in the log but give 0 XP.'))}
      </p>`;
}

function habitsSection() {
    return `
      <div class="card">
        ${state.habits
            .map(
                (h, i) => `<div class="exrow">
                     <button class="exname hatedit" data-habit="${esc(h.name)}">${esc(h.name)}</button>
                     <button class="orderbtn" data-habit-up="${esc(h.name)}" aria-label="${esc(tr('Move up'))}"${
                         i === 0 ? ' disabled' : ''
                     }>${ARROW_UP}</button>
                     <button class="orderbtn" data-habit-down="${esc(h.name)}" aria-label="${esc(tr('Move down'))}"${
                         i === state.habits.length - 1 ? ' disabled' : ''
                     }>${ARROW_DOWN}</button>
                     <button class="exdel" data-habit-del="${esc(h.name)}" aria-label="${esc(tr('Remove'))}">×</button>
                   </div>`,
            )
            .join('')}
        <div class="exadd">
          <input id="newHabit" placeholder="${esc(tr('New habit'))}" autocapitalize="off" autocorrect="off">
          <button class="exaddbtn" id="addHabit">${esc(tr('Add'))}</button>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Tap a name to edit its dimension, minimum, launcher, annotation and weekends. ↑ ↓ reorder the Habits page; the old name is kept as an alias when you rename.'))}
      </p>`;
}

function workoutSection() {
    const exercises = configuredExercises();
    const columns = historyColumns(state.sessions);
    return `
      <div class="card">
        ${exercises
            .map(
                (e, i) => `
          <div class="exrow">
            <button class="exname hatedit" data-ex-edit="${esc(e.name)}" aria-label="Edit ${esc(
                e.name,
            )}">${esc(e.name)}<span class="exmeta">${
                e.type === 'simple' ? esc(tr('single')) : esc(tr('Weight + reps'))
            }</span></button>
            <button class="orderbtn" data-ex-up="${esc(e.name)}" aria-label="${esc(tr('Move up'))}"${
                i === 0 ? ' disabled' : ''
            }>${ARROW_UP}</button>
            <button class="orderbtn" data-ex-down="${esc(e.name)}" aria-label="${esc(tr('Move down'))}"${
                i === exercises.length - 1 ? ' disabled' : ''
            }>${ARROW_DOWN}</button>
            <button class="exdel" data-ex="${esc(e.name)}" aria-label="${esc(tr('Remove'))}">×</button>
          </div>`,
            )
            .join('')}
        <div class="exadd">
          <button class="exaddbtn wide" id="addEx">${esc(tr('Add exercise'))}</button>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Tap a name to edit it or switch between two inputs (weight + reps, one row per set) and one free field. ↑ ↓ reorders the Workout page.'))}
      </p>
      ${
          columns.length > 1
              ? `<div class="section">${esc(tr('History columns'))}</div>
        <div class="card">
          ${columns
              .map(
                  (name, i) => `
            <div class="exrow">
              <span class="exname">${esc(name)}</span>
              <button class="orderbtn" data-hcol-up="${esc(name)}" aria-label="${esc(tr('Move up'))}"${
                  i === 0 ? ' disabled' : ''
              }>${ARROW_UP}</button>
              <button class="orderbtn" data-hcol-down="${esc(name)}" aria-label="${esc(tr('Move down'))}"${
                  i === columns.length - 1 ? ' disabled' : ''
              }>${ARROW_DOWN}</button>
            </div>`,
              )
              .join('')}
        </div>
        <p class="hint" style="padding:8px 4px 0">
          ${esc(tr('↑ ↓ reorder the columns of the Workout history table; the Today list keeps its own order.'))}
        </p>`
              : ''
      }`;
}

function friendsSection() {
    const me = friendsClient.me();
    if (!me) {
        return `
          <div class="card"><div class="empty">${esc(tr('Create a friend code first from the Friends tab.'))}</div></div>
          <div class="savebar tight">
            <button class="editbtn" id="settingsGoFriends" type="button">${esc(tr('Open Friends'))}</button>
          </div>`;
    }

    const list = state.friends.list;
    const rows = list.length
        ? list
              .map((friend) => {
                  const name = friend.name || 'Friend';
                  const initial = [...name][0]?.toUpperCase() ?? '?';
                  const realm = realmLabel(realmOf(Number(friend.card?.xp) || 0).step);
                  return `
                    <div class="frrow">
                      <span class="frava">${esc(initial)}</span>
                      <span class="frmain">
                        <b>${esc(name)}</b>
                        <i>${esc(realm)}</i>
                      </span>
                      <button class="editbtn danger" data-settings-friend-remove="${esc(friend.code)}"
                              type="button">${esc(tr('Remove'))}</button>
                    </div>`;
              })
              .join('')
        : `<div class="empty">${esc(tr('No friends yet'))}</div>`;

    return `
      <div class="savebar tight">
        <button class="editbtn" id="settingsFriendsRefresh" type="button">${esc(tr('Refresh'))}</button>
      </div>
      <div class="card frlist">${rows}</div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Removing a friend deletes the connection on both sides. They can send a new request later.'))}
      </p>`;
}

function appearanceSection() {
    return `
      <div class="card">
        <div class="swatches">
          ${ACCENTS.map(
              ([label, c]) =>
                  `<button class="swatch${c === state.prefs.accent ? ' on' : ''}" data-accent="${c}" style="--s:${c}" aria-label="${esc(tr(label))}"></button>`,
          ).join('')}
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Drives done-without-a-mood dots, the progress bar, the weight chart and the training heatmap. No green on purpose — green means a 5/5 day.'))}
      </p>`;
}

function tabsSection() {
    const tabs = normalizeTabs(state.prefs.tabs);
    const visible = visibleTabs(tabs).length;

    return `
      <div class="card">
        ${tabs
            .map((t, i) => {
                const label = tr(TAB_LABELS[t.key]);
                const onlyOne = t.on && visible <= 1;
                return `<div class="exrow tabrow${t.on ? '' : ' off'}">
                  <span class="exname">${esc(label)}</span>
                  <button class="orderbtn" data-tab-move="${t.key}" data-dir="-1"
                          aria-label="${esc(tr('Move left'))}"${i === 0 ? ' disabled' : ''}>${ARROW_LEFT}</button>
                  <button class="orderbtn" data-tab-move="${t.key}" data-dir="1"
                          aria-label="${esc(tr('Move right'))}"${i === tabs.length - 1 ? ' disabled' : ''}>${ARROW_RIGHT}</button>
                  <label class="tabswitch" aria-label="${esc(tr('Show {name}', { name: label }))}">
                    <input type="checkbox" data-tab-on="${t.key}"${t.on ? ' checked' : ''}${onlyOne ? ' disabled' : ''}>
                  </label>
                </div>`;
            })
            .join('')}
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Choose which tabs appear at the bottom and their order. At least one tab stays visible.'))}
      </p>`;
}

function languageSection() {
    return `
      <div class="card setnav">
        ${LANGS.map(
            (lang) => `<button class="setrow" data-lang="${lang.code}" type="button">
              <span class="setrow-main"><b>${esc(lang.label)}</b></span>
              <span class="setrow-check">${
                  state.prefs.lang === lang.code ? '✓' : ''
              }</span>
            </button>`,
        ).join('')}
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Applies to the whole app on this device.'))}
      </p>`;
}

function noteSection() {
    return `
      <div class="card">
        <div class="field">
          <span>${esc(tr('Text size'))}</span>
          <div class="stepper">
            <button class="stepbtn" data-step="size" data-dir="-1" aria-label="${esc(tr('Smaller'))}">−</button>
            <b>${state.prefs.size}</b>
            <button class="stepbtn" data-step="size" data-dir="1" aria-label="${esc(tr('Larger'))}">+</button>
          </div>
        </div>
        <div class="field">
          <span>${esc(tr('Line spacing'))}</span>
          <div class="stepper">
            <button class="stepbtn" data-step="lh" data-dir="-1" aria-label="${esc(tr('Tighter'))}">−</button>
            <b>${state.prefs.lh.toFixed(1)}</b>
            <button class="stepbtn" data-step="lh" data-dir="1" aria-label="${esc(tr('Looser'))}">+</button>
          </div>
        </div>
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(tr('Text size and line spacing apply to this device only. Only the Edit button opens the editor.'))}
      </p>`;
}

function settingsHub() {
    const local = loadMode() === MODE_LOCAL;
    const connectionDetail = local
        ? 'Local mode'
        : state.cfg
          ? `${state.cfg.owner}/${state.cfg.repo}`
          : 'Not connected';
    const rules = didaRules();
    const didaDetail = loadDidaToken()
        ? rules.length
            ? tr('{n} tags mapped', { n: rules.length })
            : tr('Connected')
        : 'Not connected';

    return `
      <h1 class="settitle">${esc(tr('Settings'))}</h1>
      <p class="statusline">${esc(statusText())}</p>
      <div class="section" style="margin-top:0">${esc(tr('Account'))}</div>
      <div class="card setnav">
        ${navRow('profile', 'Profile', profileName())}
        ${navRow('connection', 'Sync & backup', connectionDetail)}
        ${navRow('data', 'Data', 'Backup & restore')}
      </div>
      <div class="section">${esc(tr('Friends'))}</div>
      <div class="card setnav">
        ${navRow('friends', 'Friends', tr('{n} friends', { n: state.friends.list.length }))}
      </div>
      <div class="section">${esc(tr('Tracking'))}</div>
      <div class="card setnav">
        ${navRow('habits', 'Habits', tr('{n} habits', { n: state.habits.length }))}
        ${navRow('workout', 'Workout', tr('{n} exercises', { n: configuredExercises().length }))}
        ${navRow('dida', 'Dida', didaDetail)}
      </div>
      <div class="section">${esc(tr('Display'))}</div>
      <div class="card setnav">
        ${navRow('appearance', 'Appearance', 'Accent colour')}
        ${navRow('tabs', 'Tabs', tr('{n} of {total} shown', { n: visibleTabs(state.prefs.tabs).length, total: TAB_KEYS.length }))}
        ${navRow('language', 'Language', LANGS.find((l) => l.code === state.prefs.lang)?.label ?? 'English')}
        ${navRow('note', 'Note', 'Text size & line spacing')}
      </div>
      <div class="section">${esc(tr('Guides'))}</div>
      <div class="card setnav">
        ${navRow('guide-core', 'Core gameplay', 'How the daily loop works')}
        ${navRow('guide-xp', 'Level & XP', 'How to earn XP faster')}
      </div>
      <div class="section">${esc(tr('About'))}</div>
      <div class="card setnav">
        ${navRow('releases', "What's new", `v${CURRENT_VERSION}`)}
      </div>
      <div class="savebar">
        <button class="savebtn" id="settingsDone" type="button">${esc(tr('Done'))}</button>
      </div>`;
}

function settingsSection(view) {
    if (view === 'profile') return profileSection();
    if (view === 'connection') return connectionSection();
    if (view === 'data') return dataSection();
    if (view === 'dida') return didaSection();
    if (view === 'habits') return habitsSection();
    if (view === 'workout') return workoutSection();
    if (view === 'friends') return friendsSection();
    if (view === 'appearance') return appearanceSection();
    if (view === 'tabs') return tabsSection();
    if (view === 'language') return languageSection();
    if (view === 'note') return noteSection();
    if (view === 'releases') return releaseHistorySection();
    if (view === 'guide-core') return coreGuideSection();
    if (view === 'guide-xp') return xpGuideSection();
    if (view.startsWith('guide-core-')) {
        return coreGuideTopicSection(view.slice('guide-core-'.length));
    }
    if (view === 'guide-github') return guideSection('github');
    if (view === 'guide-gitee') return guideSection('gitee');
    return settingsHub();
}

export function renderConnect() {
    const topic = state.settingsView.startsWith('guide-core-')
        ? CORE_GUIDE.topics.find(
              (item) =>
                  item.id === state.settingsView.slice('guide-core-'.length),
          )
        : null;
    const view =
        topic || SETTINGS_VIEWS[state.settingsView] ? state.settingsView : '';
    const title = topic ? topic.title : SETTINGS_VIEWS[view];
    const back =
        view === 'guide-github' || view === 'guide-gitee'
            ? 'connection'
            : view.startsWith('guide-core-')
              ? 'guide-core'
              : '';
    const body = view
        ? `${settingsHead(title, back)}${settingsSection(view)}`
        : settingsHub();
    $('view').innerHTML = `<div class="settings">${body}<p class="hint warn" id="hint"></p></div>`;

    // 标签映射要选滴答里已有的标签：进这一页时顺手拉一次列表
    if (view === 'dida') {
        loadDidaTags().then((updated) => {
            if (updated) refreshDidaTagPicker();
        });
    }
}

/** 改训练动作列表 → 写回 habits.json（唯一配置源） */
export function persistConfig() {
    if (!state.config) {
        flash(tr('Config not loaded'), true);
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
    schedulePublish();
}

export function persistWorkoutConfig(list) {
    if (!state.config) return;
    state.config.workout = {
        ...(state.config.workout ?? {}),
        exercises: serializeExercises(list),
    };
    persistConfig();
}

/* ── 习惯的新增 / 改名 / 删除 ── */

export function addHabit() {
    if (!state.config) return;
    const input = $('newHabit');
    const name = input ? input.value.trim() : '';
    if (!name) return;
    if (state.config.habits.some((h) => h.name.toLowerCase() === name.toLowerCase())) {
        flash(tr('Already in the list'), true);
        return;
    }
    state.config.habits.push({ name, weekendRest: 'off' });
    persistConfig();
}

export function moveHabit(name, delta) {
    if (!state.config) return;
    const i = state.config.habits.findIndex((h) => h.name === name);
    const next = moveItem(state.config.habits, i, delta);
    if (!next) return;
    state.config.habits = next;
    persistConfig();
}

export function moveExercise(name, delta) {
    const list = configuredExercises();
    const i = list.findIndex((e) => e.name === name);
    const next = moveItem(list, i, delta);
    if (!next) return;
    persistWorkoutConfig(next);
}

/** 调整历史表的列顺序；只写 historyOrder，不动 exercises（今日动作行顺序） */
export function moveHistoryColumn(name, delta) {
    if (!state.config) return;
    const list = historyColumns(state.sessions);
    const i = list.indexOf(name);
    const next = moveItem(list, i, delta);
    if (!next) return;

    state.config.workout = {
        ...(state.config.workout ?? {}),
        historyOrder: next,
    };
    persistConfig();
}

/** 设置里点习惯名：编辑定义级字段（最小要求 / 启动步骤 / 批注） */
export function openHabitEdit(habit) {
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
      <div class="sheet editsheet" role="dialog" aria-label="${esc(tr('Edit habit'))}">
        <div class="sheet-title">${esc(tr('Edit habit'))}</div>
        <div class="sheet-sub">${esc(tr("These describe the habit; today's check-in is unchanged."))}</div>
        <label class="sheetfield"><span>${esc(tr('Name'))}</span>
          <input id="ehName" value="${esc(habit.name)}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="sheetfield"><span>${esc(tr('Dimension'))}</span>
          <select id="ehSoul">
            <option value="">${esc(tr('None'))}</option>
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
        <label class="sheetfield"><span>${esc(tr('Minimum'))}</span>
          <input id="ehMin" value="${esc(habit.minimum ?? '')}" placeholder="${esc(tr('e.g. 10 min'))}" autocapitalize="off" autocorrect="off">
        </label>
        <label class="sheetfield"><span>${esc(tr('Launcher'))}</span>
          <textarea id="ehLauncher" rows="3" placeholder="${esc(tr('One step per line'))}">${esc(launcher)}</textarea>
        </label>
        <label class="sheetfield"><span>${esc(tr('Annotation'))}</span>
          <textarea id="ehAnnotation" rows="4" placeholder="${esc(tr('Markdown; shown in full on the Habits page'))}">${esc(habit.annotation ?? '')}</textarea>
        </label>
        <label class="sheetcheck">
          <span class="sheetcheck-text">
            <b>${esc(tr('Weekends off'))}</b>
            <i>${esc(tr('Streak and check-in rate skip Saturday and Sunday.'))}</i>
          </span>
          <input type="checkbox" id="ehWeekend"${weekendsOff(habit) ? ' checked' : ''}>
        </label>
        <label class="sheetcheck">
          <span class="sheetcheck-text">
            <b>${esc(tr('Early-rising habit'))}</b>
            <i>${esc(tr('The wake-time check-in checks this habit when you are not later than the target.'))}</i>
          </span>
          <input type="checkbox" id="ehEarly"${earlyOn(habit) ? ' checked' : ''}>
        </label>
        <label class="sheetfield" id="ehEarlyRow"${earlyOn(habit) ? '' : ' hidden'}>
          <span>${esc(tr('No later than'))}</span>
          <input type="time" id="ehEarlyTarget" value="${esc(earlyTargetOf(habit))}">
        </label>
        <p class="formerror" id="ehError"></p>
        <div class="sheet-actions">
          <button class="savebtn" id="saveHabitEdit">${esc(tr('Save'))}</button>
          <button class="editbtn muted" id="closeHabitEdit">${esc(tr('Cancel'))}</button>
        </div>
      </div>`;

    const close = () => wrap.remove();

    wrap.addEventListener('change', (ev) => {
        if (ev.target.id !== 'ehEarly') return;
        const row = wrap.querySelector('#ehEarlyRow');
        if (row) row.hidden = !ev.target.checked;
    });

    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#closeHabitEdit')) {
            close();
            return;
        }
        if (ev.target.closest('#saveHabitEdit')) {
            const name = wrap.querySelector('#ehName').value.trim();
            const err = wrap.querySelector('#ehError');
            if (!name) {
                err.textContent = tr('Name is required');
                return;
            }
            if (
                state.habits.some(
                    (h) => h.name !== habit.name && h.name.toLowerCase() === name.toLowerCase(),
                )
            ) {
                err.textContent = tr('A habit with that name already exists');
                return;
            }
            if (!state.config) {
                err.textContent = tr('Config not loaded');
                return;
            }
            const next = updateHabit(state.config.habits, habit.name, {
                name,
                soul: wrap.querySelector('#ehSoul').value,
                minimum: wrap.querySelector('#ehMin').value,
                launcher: parseLauncher(wrap.querySelector('#ehLauncher').value),
                annotation: wrap.querySelector('#ehAnnotation').value,
                weekendRest: wrap.querySelector('#ehWeekend').checked,
                early: wrap.querySelector('#ehEarly').checked,
                earlyTarget: wrap.querySelector('#ehEarlyTarget').value,
            });
            if (!next) {
                err.textContent = tr('Habit not found');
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

export function removeHabit(name) {
    if (!state.config) return null;
    const list = state.config.habits ?? [];
    const index = list.findIndex((h) => h.name === name);
    if (index < 0) return null;

    const [removed] = list.splice(index, 1);
    persistConfig();

    // 5 秒内可撤销：把定义放回原来的位置
    return () => {
        const next = [...(state.config.habits ?? [])];
        next.splice(Math.min(index, next.length), 0, removed);
        state.config.habits = next;
        persistConfig();
    };
}

export const FIELD_IDS = ['c-owner', 'c-repo', 'c-branch', 'c-token', 'd-token'];

export function snapshotForm() {
    const out = {};
    for (const id of FIELD_IDS) {
        const el = $(id);
        if (el) out[id] = el.value;
    }
    return out;
}

export function restoreForm(values) {
    for (const [id, v] of Object.entries(values)) {
        const el = $(id);
        if (el) el.value = v;
    }
}

/** 新增 / 编辑训练动作：名字 + 输入类型（两个字段 / 一个自由字段） */
export function openExerciseSheet(exercise) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const editing = !!exercise;
    let type = exercise?.type === 'simple' ? 'simple' : 'weighted';
    const hintFor = (t) =>
        t === 'simple'
            ? 'One field plus a unit you set here, e.g. 5 km or 30 min.'
            : 'Two fields per set: weight in kg and reps. Each row is one set; the buttons on the right copy it or add an empty one.';

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet editsheet" role="dialog" aria-label="${esc(tr(editing ? 'Edit exercise' : 'New exercise'))}">
        <div class="sheet-title">${esc(tr(editing ? 'Edit exercise' : 'New exercise'))}</div>
        <div class="sheet-sub">${esc(tr(
            editing
                ? "Renaming keeps the old name as an alias, so today's row and history still match."
                : 'Pick what the Workout page asks for each day.',
        ))}</div>
        <label class="sheetfield"><span>${esc(tr('Name'))}</span>
          <input id="eeName" value="${esc(exercise?.name ?? '')}" autocapitalize="off" autocorrect="off">
        </label>
        <div class="sheetfield"><span>${esc(tr('Type'))}</span>
          <div class="seg2" id="eeType">
            <button type="button" data-type="weighted" class="${
                type === 'weighted' ? 'on' : ''
            }">${esc(tr('Weight + reps'))}</button>
            <button type="button" data-type="simple" class="${
                type === 'simple' ? 'on' : ''
            }">${esc(tr('Single field'))}</button>
          </div>
          <p class="fieldhint" id="eeHint">${esc(tr(hintFor(type)))}</p>
        </div>
        <label class="sheetfield" id="eeUnitField"><span>${esc(tr('Unit'))}</span>
          <input id="eeUnit" value="${esc(exercise?.unit ?? '')}" placeholder="km / min / 次"
                 autocapitalize="off" autocorrect="off">
        </label>
        <p class="formerror" id="eeError"></p>
        <div class="sheet-actions">
          <button class="savebtn" id="saveExercise">${editing ? esc(tr('Save')) : esc(tr('Add'))}</button>
          <button class="editbtn muted" id="closeExercise">${esc(tr('Cancel'))}</button>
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
            wrap.querySelector('#eeHint').textContent = tr(hintFor(type));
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
                err.textContent = tr('Name is required');
                return;
            }
            const list = configuredExercises();
            const dup = list.some(
                (e) =>
                    e.name !== exercise?.name &&
                    [e.name, ...e.aliases].some((n) => n.toLowerCase() === name.toLowerCase()),
            );
            if (dup) {
                err.textContent = tr('An exercise with that name already exists');
                return;
            }
            if (!state.config) {
                err.textContent = tr('Config not loaded');
                return;
            }
            const unit = wrap.querySelector('#eeUnit').value.trim();

            if (editing) {
                const next = updateExercise(list, exercise.name, { name, type, unit });
                if (!next) {
                    err.textContent = tr('Exercise not found');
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

export function removeExercise(name) {
    const list = configuredExercises();
    const index = list.findIndex((e) => e.name === name);
    if (index < 0) return null;

    const removed = list[index];
    persistWorkoutConfig(list.filter((e) => e.name !== name));

    // 5 秒内可撤销：把定义放回原来的位置
    return () => {
        const next = configuredExercises();
        next.splice(Math.min(index, next.length), 0, removed);
        persistWorkoutConfig(next);
    };
}

