/**
 * pages/cave-popup.mjs — 洞府挑战完成后的恭喜弹窗。
 *
 * 洞府成功 XP 已经在 refreshDerived 里计入总修为；这个弹窗只负责
 * 把「具体奖励」告诉用户，并用 localStorage 记住已经庆祝过。
 */

import { esc } from '../core/markdown.mjs';
import {
    $,
    state,
    tr,
    groupLabel,
    xpFmt,
} from '../runtime.mjs';

const SEEN_KEY = 'lift:cave:celebrated';
const DEPTH_LABEL = { shallow: 'Shallow', mid: 'Mid', deep: 'Deep' };

function seenIds() {
    try {
        const list = JSON.parse(localStorage.getItem(SEEN_KEY) || '[]');
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

function markSeen(id) {
    try {
        const list = seenIds();
        if (!list.includes(id)) list.push(id);
        localStorage.setItem(SEEN_KEY, JSON.stringify(list.slice(-100)));
    } catch {
        /* 存不下就算了，下次可能再弹一次 */
    }
}

export function maybeShowCavePopup() {
    const host = $('overlay');
    if (!host) return false;
    const seen = new Set(seenIds());
    const won = state.caves.entries.find(
        (entry) => entry.status === 'success' && !seen.has(entry.id),
    );
    if (!won) return false;

    // 如果洞府 sheet 还开着，先让它刷新成「成功」，再盖恭喜弹窗
    document.dispatchEvent(new CustomEvent('habitonia:cave-progress'));

    const wrap = document.createElement('div');
    wrap.className = 'overlay cavewincover';
    wrap.innerHTML = `
      <div class="cavewincard" role="dialog" aria-modal="true" aria-label="${esc(
          tr('Cave cleared'),
      )}">
        <div class="cavewinkicker">${esc(tr('Cave cleared'))}</div>
        <div class="cavewintitle">${esc(groupLabel(won.level))} · ${esc(
            tr(DEPTH_LABEL[won.depth]),
        )}</div>
        <div class="cavewinxp">+${esc(xpFmt(won.xp))} XP</div>
        <div class="cavewinnote">${esc(
            tr('Added to total cultivation.'),
        )}</div>
        <button class="savebtn cavewinaccept" id="caveWinAccept" type="button">${esc(
            tr('Collect'),
        )}</button>
      </div>`;

    const close = () => {
        document.removeEventListener('keydown', onKey);
        markSeen(won.id);
        wrap.remove();
        document.dispatchEvent(new CustomEvent('habitonia:popup-closed'));
    };
    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#caveWinAccept')) close();
    });
    document.addEventListener('keydown', onKey);
    host.append(wrap);
    return true;
}