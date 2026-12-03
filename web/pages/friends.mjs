/**
 * pages/friends.mjs — Friends 列表、添加好友页和好友详情底部面板。
 *
 * 好友详情是 3/4 屏高的 sheet：下拉把手 / 点背景 / 点 × 都能关。
 * My code 和添加好友收进独立的 #addfriend 页，由 Friends 顶栏的 + 打开。
 */

import { esc } from '../core/markdown.mjs';
import { XP_PER_HABIT, realmOf, soulOf } from '../core/cultivation.mjs';
import { CARD_STATE } from '../core/friend-card.mjs';
import {
    render,
    state,
    $,
    STREAK_BOLT,
    dimLabel,
    realmLabel,
    tierLabel,
    tr,
    xpFmt,
} from '../runtime.mjs';
import {
    friendsClient,
    friendByCode,
    friendWeek,
    pendingCount,
    profileName,
    refreshFriends,
} from '../friends-runtime.mjs';

function formatCode(code) {
    return String(code ?? '')
        .match(/.{1,4}/g)
        ?.join(' ') ?? '';
}

function initial(name) {
    return [...String(name ?? '?')][0]?.toUpperCase() ?? '?';
}

function realmName(xp) {
    return realmLabel(realmOf(Number(xp) || 0).step);
}

function ago(stale) {
    const days = Number(stale) || 0;
    if (days <= 0) return tr('updated today');
    return tr('updated {n}d ago', { n: days });
}

function dot(value) {
    const cls =
        value === CARD_STATE.DONE
            ? ' on'
            : value === CARD_STATE.REST
              ? ' rest'
              : value === CARD_STATE.UNKNOWN
                ? ' unknown'
                : '';
    return `<span class="dot${cls}"></span>`;
}

function dayAggregate(week, index) {
    const states = week.rows.map((row) => row.states[index]);
    if (states.includes(CARD_STATE.DONE)) {
        const active = states.filter(
            (s) => s !== CARD_STATE.REST && s !== CARD_STATE.UNKNOWN,
        );
        return active.every((s) => s === CARD_STATE.DONE) ? 'on' : 'part';
    }
    if (states.includes(CARD_STATE.REST)) return 'rest';
    if (states.every((s) => s === CARD_STATE.UNKNOWN)) return 'unknown';
    return '';
}

function miniWeek(week) {
    if (!week) return '';
    return week.days
        .map((_, index) => {
            const kind = dayAggregate(week, index);
            return `<span class="frminidot${kind ? ` ${kind}` : ''}"></span>`;
        })
        .join('');
}

function friendRow(friend) {
    const week = friendWeek(friend);
    const name = friend.name || week?.card.name || tr('Friend');
    const xp = week?.card.xp ?? friend.card?.xp ?? 0;
    return `
      <button class="frrow frfriend" data-friend-open="${esc(friend.code)}" type="button">
        <span class="frava">${esc(initial(name))}</span>
        <span class="frmain">
          <b>${esc(name)}</b>
          <i>${esc(realmName(xp))} · ${ago(week?.stale ?? 0)}</i>
        </span>
        <span class="frweek" aria-hidden="true">${miniWeek(week)}</span>
        <span class="frarrow">›</span>
      </button>`;
}

function requestRow(request) {
    const preview = request.preview;
    const name = request.name || preview?.name || tr('Friend');
    const xp = preview?.xp ?? 0;
    return `
      <div class="frrow frrequest">
        <span class="frava">${esc(initial(name))}</span>
        <span class="frmain">
          <b>${esc(name)}</b>
          <i>${esc(realmName(xp))} · ${esc(tr('wants to be friends'))}</i>
        </span>
        <button class="savebtn frack" data-friend-accept="${esc(request.code)}" type="button">Accept</button>
        <button class="editbtn frdec" data-friend-decline="${esc(request.code)}" type="button">Decline</button>
      </div>`;
}

function pushhead(title) {
    return `
      <div class="pushhead">
        <button class="backbtn" id="backFriends" aria-label="${esc(tr('Back'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(title)}</span>
      </div>`;
}

function myCodeCard(me) {
    return `
      <div class="card frmecard">
        <div class="frmetop">
          <span class="frmelabel">${esc(tr('My code'))}</span>
          <button class="editbtn" id="friendRefresh" type="button">${esc(tr('Refresh'))}</button>
        </div>
        <div class="frcode">${esc(formatCode(me.code))}</div>
        <div class="frbtns">
          <button class="savebtn" id="copyFriendCode" type="button">${esc(tr('Copy'))}</button>
          <button class="editbtn" id="shareFriendCode" type="button">${esc(tr('Share'))}</button>
        </div>
        <p class="hint">
          ${esc(tr('Friends see you as {name} · change it in Settings → Profile.', { name: profileName() }))}
        </p>
        <p class="hint">
          ${esc(tr('Anyone with this code can send a request; you choose who to accept.'))}
        </p>
      </div>`;
}

/** Friends 列表：只有请求和好友；My code / 添加好友在 #addfriend 页 */
export function renderFriends() {
    const me = friendsClient.me();
    const { list, requests } = state.friends;
    const pending = pendingCount();

    if (!me) {
        $('view').innerHTML = `
          <div class="card frintro">
            <div class="frhero">${esc(tr('Friends'))}</div>
            <p class="frlead">
              ${esc(tr("Add a friend with their code. You can see each other's realm and last 7 days; notes, mood, Dida tasks and workout stay private."))}
            </p>
            <button class="savebtn" id="openAddFriend" type="button">${esc(tr('Create my code'))}</button>
          </div>
          <p class="hint" id="hint"></p>`;
        removeFriendSheet();
        return;
    }

    const statusLine =
        state.friends.state === 'error'
            ? `<p class="hint warn frerror">${esc(
                  state.friends.error || tr('Could not reach the friend server'),
              )}</p>`
            : state.friends.state === 'loading' && list.length === 0
              ? `<p class="hint frerror">${esc(tr('Refreshing…'))}</p>`
              : '';

    const friendRows = list.length
        ? list.map(friendRow).join('')
        : `<div class="empty">${esc(tr('No friends yet — tap + to add one'))}</div>`;

    $('view').innerHTML = `
      ${statusLine}
      ${
          requests.length
              ? `<div class="section">${
                    pending > 0
                        ? esc(tr('Requests · {n}', { n: pending }))
                        : esc(tr('Requests'))
                }</div><div class="card">${requests.map(requestRow).join('')}</div>`
              : ''
      }
      <div class="section">${esc(tr('Friends'))}</div>
      <div class="card frlist">${friendRows}</div>
      <p class="hint" id="hint"></p>`;

    if (state.friendCode) openFriendSheet(state.friendCode);
    else removeFriendSheet();
}

/** 添加好友 / 我的码页：Friends 顶栏的 + 进入 */
export function renderAddFriend() {
    const me = friendsClient.me();

    if (!me) {
        const preview = state.mode === 'preview';
        const displayName = profileName();
        $('view').innerHTML = `
          ${pushhead(tr('Add friend'))}
          <div class="card frintro">
            <div class="frhero">${esc(tr('Create my code'))}</div>
            <p class="frlead">
              ${esc(tr('Friends will see you as {name}. Change it in Settings → Profile.', { name: displayName }))}
            </p>
            <div class="savebar tight">
              <button class="savebtn" id="createFriend"${preview ? ' disabled' : ''}>${esc(tr('Create my code'))}</button>
            </div>
          </div>
          <p class="hint">
            ${
                preview
                    ? esc(tr('Preview mode — friend sync needs the deployed app.'))
                    : esc(tr('Only the card is uploaded. Requests are mutual: after they accept, you both see each other.'))
            }
          </p>
          <p class="hint" id="hint"></p>`;
        return;
    }

    const sentLine = state.friends.sent.length
        ? `<p class="hint frsent">${esc(tr('Waiting for {names}', {
              names: state.friends.sent
                  .map((s) => s.name || s.code)
                  .join(' · '),
          }))}</p>`
        : '';

    $('view').innerHTML = `
      ${pushhead(tr('Add friend'))}
      ${myCodeCard(me)}
      <div class="section">${esc(tr('Add friend'))}</div>
      <div class="card fradd">
        <input id="friendCodeInput" value="${esc(state.friendCodeDraft)}"
               placeholder="ABCD EFGH JK" maxlength="14" autocapitalize="characters"
               autocorrect="off" spellcheck="false" aria-label="Friend code">
        <button class="savebtn" id="addFriend" type="button">${esc(tr('Send request'))}</button>
      </div>
      ${sentLine}
      <div class="savebar tight">
        <button class="editbtn danger" id="friendOff" type="button">${esc(tr('Stop sharing'))}</button>
      </div>
      <p class="hint" id="hint"></p>`;
}

/* ───────────── 好友详情 sheet ───────────── */

/** 四维行；好友详情默认收进悬浮窗里 */
function dimRows(card) {
    return card.dims
        .map((dim) => {
            const tier = soulOf(dim.xp);
            const pips = Array.from({ length: 9 }, (_, i) => i)
                .map((i) => `<i class="${i <= tier.index ? 'on' : ''}"></i>`)
                .join('');
            return `
              <div class="dimrow">
                <span class="dimbadge">${esc([...dim.name][0] ?? '·')}</span>
                <span class="dimmain">
                  <span class="dimname">${esc(dimLabel(dim.name))}</span>
                  <span class="dimpips" aria-hidden="true">${pips}</span>
                </span>
                <span class="dimright">
                  <b>${esc(tierLabel(tier.index))}</b>
                  <i>${xpFmt(dim.xp)}</i>
                </span>
              </div>`;
        })
        .join('');
}

/** 好友总修为卡底部：四维今天各加了多少 XP（好友卡最后一天） */
function todayChips(card) {
    if (!card.today) return '';
    const index = card.days.length - 1;
    const taskXp = new Map((card.today.tasks ?? []).map((task) => [task.name, task.xp]));
    return card.dims
        .map((dim) => {
            const done = card.habits.filter(
                (habit) =>
                    habit.soul === dim.name &&
                    habit.states[index] === CARD_STATE.DONE,
            ).length;
            const gained = done * XP_PER_HABIT + (taskXp.get(dim.name) ?? 0);
            return `<span class="${gained > 0 ? 'on' : ''}">${esc(dimLabel(dim.name))} ${
                gained > 0 ? `+${gained}` : '0'
            }</span>`;
        })
        .join('');
}

function levelBody(friend) {
    const week = friendWeek(friend);
    if (!week) {
        return `<div class="empty">${esc(tr('This friend card is invalid.'))}</div>`;
    }

    const card = week.card;
    const name = friend.name || card.name;
    const realm = realmOf(card.xp);
    const pct = Math.round(realm.progress * 1000) / 10;
    const gap = realm.next
        ? esc(tr('{left} to go → {next}', { left: xpFmt(realm.left), next: realmLabel(realm.next) }))
        : esc(tr('Highest realm reached'));
    const chips = todayChips(card);

    const dimsBtn = card.dims.length
        ? `<button class="lvlxplog" id="friendDims" type="button"
                   aria-label="${esc(tr('Four dimensions'))}">
             <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
               <circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/>
               <circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>
             </svg>
             <span>${esc(tr('Dimensions'))}</span>
           </button>`
        : '';

    const head = `
      <div class="h7head">
        <span class="spacer"></span>
        <span class="h7days">${week.days
            .map((day) => `<span>${Number(day.slice(8))}</span>`)
            .join('')}</span>
      </div>`;

    const rows = week.rows
        .map((row) => {
            const perfect =
                row.states.some((s) => s === CARD_STATE.DONE) &&
                row.states.every(
                    (s) => s === CARD_STATE.DONE || s === CARD_STATE.REST,
                );
            const hot = row.streak >= 7 || perfect;
            return `
              <div class="h7row${hot ? ' streak7' : ''}">
                <span class="h7name">${esc(row.name)}${hot ? STREAK_BOLT : ''}</span>
                <span class="h7dots">${row.states.map(dot).join('')}</span>
              </div>`;
        })
        .join('');

    const staleNote =
        week.stale > 7
            ? `<span class="warn">${esc(tr('updated {n}d ago — ask them to open Habitonia', { n: week.stale }))}</span>`
            : `<span>${esc(ago(week.stale))}</span>`;

    return `
      <div class="card lvlhero frherocard">
        <div class="lvlhead">
          <div class="lvlrealm">${esc(realmLabel(realm.step))}</div>
          ${dimsBtn}
        </div>
        <div class="lvlxpline"><b>${xpFmt(card.xp)}</b><span>/ ${
            realm.next ? xpFmt(realm.next.at) : 'MAX'
        }</span></div>
        <div class="progress lvlbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${pct}" aria-label="${esc(tr('Cultivation progress'))}">
          <i style="--w:${pct}%;width:${pct}%"></i>
        </div>
        <div class="lvlnext">${gap}</div>
        <div class="lvlmeta">${staleNote}</div>
        ${chips ? `<div class="lvltoday">${chips}</div>` : ''}
      </div>
      <div class="section">${esc(tr('Last 7 days'))}</div>
      <div class="card">${head}${rows}</div>
      <p class="hint">${esc(name)} · ${esc(tr('code {code}', { code: formatCode(friend.code) }))}</p>`;
}

function sheetBody(code) {
    const friend = friendByCode(code);
    if (!friend) {
        return `<div class="empty">${
            state.friends.state === 'loading'
                ? esc(tr('Loading…'))
                : esc(tr('Friend not found. Ask them for a new request.'))
        }</div>`;
    }
    return levelBody(friend);
}

/** 四维悬浮窗：盖在好友详情上面，关掉它不会关掉详情 */
let closeFriendPopup = null;

function openFriendDims() {
    const host = $('overlay');
    if (!host) return;
    const week = friendWeek(friendByCode(state.friendCode));
    if (!week) return;

    closeFriendPopup?.();

    const wrap = document.createElement('div');
    wrap.className = 'overlay frdimcover';
    wrap.innerHTML = `
      <div class="frpop" role="dialog" aria-modal="true" aria-label="${esc(tr('Four dimensions'))}">
        <div class="frpophead">
          <b>${esc(tr('Four dimensions'))}</b>
          <button class="frclose" id="friendPopupClose" type="button" aria-label="${esc(tr('Close'))}">×</button>
        </div>
        <div class="frdims">${dimRows(week.card)}</div>
      </div>`;

    const close = () => {
        document.removeEventListener('keydown', onKey);
        if (closeFriendPopup === close) closeFriendPopup = null;
        wrap.remove();
    };
    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };

    closeFriendPopup = close;
    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#friendPopupClose')) close();
    });
    document.addEventListener('keydown', onKey);
    host.append(wrap);
}

function updateFriendSheet() {
    const wrap = document.querySelector('#overlay .frcover');
    if (!wrap || !state.friendCode) return;
    const sheet = wrap.querySelector('.frsheet');
    if (sheet?.dataset.code !== state.friendCode) return;

    const friend = friendByCode(state.friendCode);
    const name = friend?.name || friendWeek(friend)?.card.name || tr('Friend');
    const nameEl = wrap.querySelector('#friendSheetName');
    if (nameEl) nameEl.textContent = name;
    const body = wrap.querySelector('#friendSheetBody');
    if (!body) return;
    const scroll = body.scrollTop;
    body.innerHTML = sheetBody(state.friendCode);
    body.scrollTop = scroll;
}

export function removeFriendSheet() {
    closeFriendPopup?.();
    const host = $('overlay');
    if (host) host.replaceChildren();
}

export function closeFriendSheet({ animate = false } = {}) {
    const wrap = document.querySelector('#overlay .frcover');
    const sheet = wrap?.querySelector('.frsheet');
    state.friendCode = '';

    const finish = () => {
        removeFriendSheet();
        if (location.hash.startsWith('#f/')) {
            history.replaceState(null, '', '#friends');
        }
        render();
    };

    if (!wrap || !sheet || !animate) {
        finish();
        return;
    }
    sheet.style.transition = 'transform 0.2s ease';
    sheet.style.transform = 'translateY(100%)';
    setTimeout(finish, 200);
}

function bindFriendSheet(wrap, code) {
    const sheet = wrap.querySelector('.frsheet');
    const grab = wrap.querySelector('#friendGrab');
    const body = wrap.querySelector('#friendSheetBody');
    const close = () => closeFriendSheet();

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap) {
            close();
            return;
        }
        if (ev.target.closest('#friendSheetClose')) {
            close();
            return;
        }
        if (ev.target.closest('#friendDims')) {
            openFriendDims();
            return;
        }
        if (ev.target.closest('#friendSheetRefresh')) {
            refreshFriends({ force: true }).then(() => {
                if (state.friendCode === code) updateFriendSheet();
            });
            return;
        }
    });

    let startY = 0;
    let dy = 0;
    let dragging = false;
    let startedAt = 0;

    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        sheet.style.transition = '';
        const velocity = dy / Math.max(1, performance.now() - startedAt);
        if (dy > sheet.offsetHeight * 0.16 || velocity > 0.5) {
            closeFriendSheet({ animate: true });
        } else {
            sheet.style.transform = '';
        }
    };

    grab?.addEventListener('pointerdown', (ev) => {
        dragging = true;
        dy = 0;
        startY = ev.clientY;
        startedAt = performance.now();
        sheet.style.transition = 'none';
        grab.setPointerCapture?.(ev.pointerId);
    });
    grab?.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        dy = Math.max(0, ev.clientY - startY);
        sheet.style.transform = `translateY(${dy}px)`;
        if (body) body.style.overflowY = 'hidden';
    });
    grab?.addEventListener('pointerup', () => {
        if (body) body.style.overflowY = '';
        endDrag();
    });
    grab?.addEventListener('pointercancel', () => {
        if (body) body.style.overflowY = '';
        endDrag();
    });
}

export function openFriendSheet(code) {
    const host = $('overlay');
    if (!host) return;

    const existing = host.querySelector('.frcover .frsheet');
    if (existing?.dataset.code === code) {
        updateFriendSheet();
        return;
    }
    if (existing) host.replaceChildren();

    const friend = friendByCode(code);
    const name = friend?.name || friendWeek(friend)?.card.name || tr('Friend');

    const wrap = document.createElement('div');
    wrap.className = 'overlay frcover';
    wrap.innerHTML = `
      <div class="sheet frsheet" data-code="${esc(code)}" role="dialog"
           aria-modal="true" aria-label="${esc(name)}">
        <div class="frgrab" id="friendGrab" aria-hidden="true"><span></span></div>
        <div class="frsheethead">
          <b id="friendSheetName">${esc(name)}</b>
          <button class="editbtn" id="friendSheetRefresh" type="button">${esc(tr('Refresh'))}</button>
          <button class="frclose" id="friendSheetClose" type="button" aria-label="${esc(tr('Close'))}">×</button>
        </div>
        <div class="frsheetbody" id="friendSheetBody">${sheetBody(code)}</div>
      </div>`;
    host.append(wrap);
    bindFriendSheet(wrap, code);
}
