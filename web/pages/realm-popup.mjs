/**
 * pages/realm-popup.mjs — 境界突破悬浮窗。
 *
 * 境界仍然从总修为现算；这里只记“上次看到过的境界”：
 *  - 第一次打开只记当前境界，不补历史
 *  - 修为涨过一层就弹一次，连跨多层显示“连破 N 境”
 *  - 修为掉回去静默把记录降下来，之后再突破还会再弹
 *
 * 和成就弹窗共用一个 afterRender 管道：突破优先，收下后再轮到成就。
 */

import { esc } from '../core/markdown.mjs';
import { REALM_STEPS, realmOf } from '../core/cultivation.mjs';
import { $, longDate, state, tr, xpFmt } from '../runtime.mjs';

const SEEN_KEY = 'lift:realm:seen';

let el = null;
let pending = null;

function readSeen() {
    try {
        const raw = localStorage.getItem(SEEN_KEY);
        if (raw === null) return null;
        const n = Number(raw);
        return Number.isInteger(n) && n >= 0 ? n : null;
    } catch {
        return null;
    }
}

function writeSeen(index) {
    try {
        localStorage.setItem(SEEN_KEY, String(index));
    } catch {
        /* 存储满时不影响页面，最多下次再弹一次 */
    }
}

function notifyClosed() {
    document.dispatchEvent(new CustomEvent('habitonia:popup-closed'));
}

function closeRealm() {
    if (el) el.remove();
    el = null;
    if (pending && pending.current != null) writeSeen(pending.current);
    pending = null;
    notifyClosed();
}

function realmCardHtml(info) {
    const count = Math.max(1, Number(info.count) || 1);
    const meta =
        count > 1
            ? tr('Broke through {n} realms', { n: count })
            : tr('Cultivation {xp}', { xp: xpFmt(info.totalXp) });
    return `
      <div class="realmcard" role="document">
        <div class="realmkicker">${esc(tr('Realm breakthrough'))}</div>
        <div class="realmfrom">${esc(info.from)}</div>
        <div class="realmto">${esc(info.to)}</div>
        <div class="realmmeta">${esc(meta)}</div>
        <div class="realmdate">${esc(longDate(state.today))}</div>
        <button class="realmaccept" id="realmAccept" type="button">${esc(
            tr('Accept'),
        )}</button>
      </div>`;
}

function openRealm(info) {
    const host = $('overlay');
    if (!host) return;
    pending = info;
    el = document.createElement('div');
    el.className = 'overlay realmcover';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', tr('Realm breakthrough'));
    el.innerHTML = realmCardHtml(info);
    el.addEventListener('click', (ev) => {
        if (ev.target === el || ev.target.closest('#realmAccept')) {
            closeRealm();
        }
    });
    host.appendChild(el);
}

/**
 * 有突破就打开悬浮窗并返回 true；没有返回 false。
 * 成就弹窗和它在同一个 afterRender 管道里，突破优先。
 */
export function maybeShowRealmPopup() {
    if (!state.achievements?.ready) return false;
    if (state.connectOpen) return false;
    if (state.page === 'note' && state.noteEditing) return false;
    if (state.page === 'addfriend') return false;
    if (document.visibilityState && document.visibilityState !== 'visible') {
        return false;
    }
    if (el && !el.isConnected) el = null;
    if (el) return true;
    const host = $('overlay');
    if (host?.childElementCount) return false;

    const totalXp = Number(state.totalXp) || 0;
    const current = realmOf(totalXp).index;
    const seen = readSeen();
    if (seen === null) {
        writeSeen(current);
        return false;
    }
    if (current < seen) {
        // 删了记录 / 改了 since，境界掉回去：静默记下，不弹
        writeSeen(current);
        return false;
    }
    if (current === seen) return false;

    openRealm({
        from: REALM_STEPS[seen]?.name ?? '',
        to: REALM_STEPS[current]?.name ?? '',
        count: current - seen,
        totalXp,
        current,
    });
    return true;
}