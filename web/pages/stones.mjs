/**
 * pages/stones.mjs — 灵石卡片与炼化面板。
 *
 * 灵石从 focus/*.md 现算：只有 25 分钟番茄钟算 1 个。炼化写 refine/*.md，
 * XP 由 level / 好友卡从那里现算；删掉炼化行就能撤销。
 */

import { esc } from '../core/markdown.mjs';
import {
    appendRefineLine,
    dayStones,
    refineLine,
    refineXp,
    removeRefineById,
} from '../core/stone.mjs';
import {
    $,
    flash,
    refreshDerived,
    render,
    renderStatus,
    state,
    tr,
} from '../runtime.mjs';
import { schedulePublish } from '../friends-runtime.mjs';

function signed(n) {
    const v = Number(n) || 0;
    return v < 0 ? `−${Math.abs(v)}` : String(v);
}

function newRefineId() {
    try {
        return `r-${crypto.randomUUID()}`;
    } catch {
        return `r-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    }
}

/** 灵石卡片（Practice 页） */
export function stoneCardHtml() {
    const balance = state.stoneBalance ?? 0;
    const today = dayStones(state.stones, state.today);
    const debt = balance < 0;
    return `
      <div class="card stonecard${debt ? ' debt' : ''}">
        <div class="stonehead">
          <span class="stonetitle">${esc(tr('Focus rewards'))}</span>
          <span class="stonehint">${esc(tr('Each ≥25 min Pomodoro = 1 Spirit stone'))}</span>
        </div>
        <div class="stonerow">
          <span class="stonebal"><b>${esc(signed(balance))}</b><i>${esc(tr('Spirit stones'))}</i></span>
          ${
              today.stone
                  ? `<span class="stonetoday">${esc(tr('Today +{n}', { n: today.stone }))}</span>`
                  : ''
          }
        </div>
        <div class="stonemeta">
          <span>${esc(tr('Deep focus {n}', { n: state.stones.sessions }))}</span>
          <span>${esc(tr('Earned {n} Spirit stones', { n: state.stones.stone }))}</span>
          <span>${esc(tr('Cave spent {n}', { n: state.caveSpent ?? 0 }))}</span>
        </div>
      </div>`;
}

function refineHistoryHtml() {
    const entries = [...(state.refineById?.values?.() ?? [])]
        .sort((a, b) =>
            b.date.localeCompare(a.date) || b.id.localeCompare(a.id),
        )
        .slice(0, 8);
    if (entries.length === 0) {
        return `<div class="empty refineempty">${esc(tr('No refines yet'))}</div>`;
    }
    return entries
        .map(
            (entry) => `
          <div class="refinerow">
            <span class="refinedate">${esc(entry.date)}</span>
            <span class="refinemain">${esc(tr('{n} Spirit stones → {xp} XP', {
                n: entry.amount,
                xp: entry.xp,
            }))}</span>
            <button class="refinedel" data-refine-del="${esc(entry.id)}"
                    type="button" aria-label="${esc(tr('Undo'))}">×</button>
          </div>`,
        )
        .join('');
}

function refineBody() {
    const balance = state.stoneBalance ?? 0;
    const options =
        balance > 0
            ? [...new Set([1, 5, balance])]
                  .filter((n) => n > 0 && n <= balance)
                  .sort((a, b) => a - b)
            : [];
    return `
      <div class="refinebal">
        <span><b>${esc(signed(balance))}</b><i>${esc(tr('Spirit stones'))}</i></span>
        <span><b>${state.stones.stone}</b><i>${esc(tr('Earned'))}</i></span>
        <span><b>${state.refined.xp}</b><i>${esc(tr('Refined XP'))}</i></span>
      </div>
      ${
          options.length
              ? `<div class="refineopts">${options
                    .map(
                        (n) => `
                  <button class="refineopt" data-refine="${n}" type="button">
                    <b>${n} ${esc(tr('Spirit stones'))}</b>
                    <span>+${refineXp(n)} XP</span>
                  </button>`,
                    )
                    .join('')}</div>`
              : `<p class="hint refinestate">${esc(
                    balance < 0
                        ? tr('Balance is negative. Earn stones back or undo a refine first.')
                        : tr('No stones to refine yet. Focus 25 minutes to earn one.'),
                )}</p>`
      }
      <div class="section">${esc(tr('Recent refines'))}</div>
      <div class="refinehist">${refineHistoryHtml()}</div>`;
}

/** 打开炼化面板 */
export function openRefineSheet() {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'overlay';

    const paint = () => {
        wrap.innerHTML = `
          <div class="sheet refinesheet" role="dialog" aria-label="${esc(tr('Refine'))}">
            <div class="sheet-title">${esc(tr('Refine'))}</div>
            <div class="sheet-sub">${esc(tr('1 Spirit stone = 5 XP · total cultivation only'))}</div>
            <div id="refineBody">${refineBody()}</div>
            <div class="sheet-actions">
              <button class="editbtn" id="closeRefine" type="button">${esc(tr('Close'))}</button>
            </div>
          </div>`;
    };

    const close = () => {
        wrap.remove();
        document.dispatchEvent(new CustomEvent('habitonia:popup-closed'));
    };

    const persist = () => {
        refreshDerived();
        render();
        renderStatus();
        schedulePublish();
    };

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#closeRefine')) {
            close();
            return;
        }
        const opt = ev.target.closest('[data-refine]');
        if (opt) {
            const amount = Number(opt.dataset.refine);
            const balance = state.stoneBalance ?? 0;
            if (!(amount > 0) || amount > balance) return;
            const month = state.today.slice(0, 7);
            const path = `refine/${month}.md`;
            const id = newRefineId();
            const xp = refineXp(amount);
            const line = refineLine({ id, amount, xp, date: state.today });
            const text = state.refine[month] ?? '';
            const next = appendRefineLine(text, line);
            state.refine[month] = next;
            state.repo?.set(path, next);
            persist();
            close();
            flash(tr('Refined +{n} XP', { n: xp }));
            return;
        }
        const del = ev.target.closest('[data-refine-del]');
        if (del) {
            const id = del.dataset.refineDel;
            const entry = state.refineById?.get(id);
            if (!entry) return;
            const month = entry.month;
            const path = `refine/${month}.md`;
            const text = state.refine[month] ?? '';
            const next = removeRefineById(text, id);
            if (next === text) return;
            state.refine[month] = next;
            state.repo?.set(path, next);
            persist();
            paint();
            flash(tr('Refine undone'));
        }
    });

    paint();
    host.appendChild(wrap);
}