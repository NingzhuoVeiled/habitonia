/**
 * pages/achievements.mjs — 成就展示柜和连弹窗口。
 *
 * 页面按固定家族顺序排，一家一行横向展示柜；柜内一张张卡牌按等级从高到低排。
 * 没有卡牌的家族（目前只有标签专精会空）名字显示 ???。
 *
 * 弹窗只弹最近 7 天新解锁的，全部连弹；左下角稍后看，右下角下一张 / 完成。
 * 已弹过的记在 localStorage，换设备只补最近 7 天。
 */

import { esc } from '../core/markdown.mjs';
import { FAMILIES, FAMILY_INDEX, RARITIES } from '../core/achievements.mjs';
import {
    $,
    longDate,
    shiftDate,
    state,
    tr,
} from '../runtime.mjs';

const POPPED_KEY = 'lift:ach:popped';
const ACKED_KEY = 'lift:ach:acked';

const FAMILY_BY_ID = new Map(FAMILIES.map((f) => [f.id, f]));

let queue = [];
let qi = 0;
let queueEl = null;
let queuePersist = true;
let showAllTags = false;

/* ───────────── 小工具 ───────────── */

function pick(zh, en) {
    return state.prefs.lang === 'zh' ? zh : en;
}

function rarityLabel(rarity) {
    const r = RARITIES[rarity] ?? RARITIES.common;
    return pick(r.label, r.en);
}

function familyLabel(id) {
    const f = FAMILY_BY_ID.get(id);
    return f ? pick(f.label, f.en) : id;
}

function readSet(key) {
    try {
        const raw = localStorage.getItem(key);
        const list = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(list) ? list.map(String) : []);
    } catch {
        return new Set();
    }
}

function writeSet(key, set) {
    try {
        localStorage.setItem(key, JSON.stringify([...set]));
    } catch {
        /* 存储满时不影响页面，最多下次再弹一次 */
    }
}

/** 卡牌：等级高的在前，同等级按门槛低的在前 */
function cardSort(a, b) {
    const ra = RARITIES[a.rarity]?.order ?? 0;
    const rb = RARITIES[b.rarity]?.order ?? 0;
    return rb - ra || (a.target ?? 0) - (b.target ?? 0);
}

/** 连弹：小的先弹，大的最后收尾 */
function queueSort(a, b) {
    const ra = RARITIES[a.rarity]?.order ?? 0;
    const rb = RARITIES[b.rarity]?.order ?? 0;
    return (
        ra - rb ||
        (FAMILY_INDEX.get(a.family) ?? 0) - (FAMILY_INDEX.get(b.family) ?? 0) ||
        (a.target ?? 0) - (b.target ?? 0)
    );
}

/* ───────────── 卡牌 ───────────── */

function cardHtml(node, newIds) {
    const rarity = node.rarity || 'common';
    const isNew = newIds?.has?.(node.id);
    const when =
        node.kind !== 'meta' && Number(node.count) > 1
            ? `${node.date} · ×${node.count}`
            : node.date;
    return `
      <div class="achcard r-${rarity} on" title="${esc(node.desc || '')}">
        ${isNew ? '<i class="achnewdot"></i>' : ''}
        <span class="achcardname">${esc(node.name)}</span>
        <span class="achcarddesc">${esc(node.desc || '')}</span>
        <span class="achcardfoot">
          <span class="achcarddate">${esc(when)}</span>
          <span class="achcardrar">${esc(rarityLabel(rarity))}</span>
        </span>
      </div>`;
}

function shelfHtml(nodes, newIds) {
    const list = (nodes ?? []).filter((n) => n && n.unlocked);
    if (list.length === 0) return '';
    list.sort(cardSort);
    return `<div class="achshelf">${list
        .map((n) => cardHtml(n, newIds))
        .join('')}</div>`;
}

function tagShelfHtml(tag, newIds) {
    const nodes = (tag.nodes ?? []).filter((n) => n.unlocked);
    if (nodes.length === 0) return '';
    const hours = Math.floor((Number(tag.minutes) || 0) / 60);
    return `
      <div class="achtag">
        <div class="achtaghead">
          <span>${esc(tag.name)}</span>
          <span>${hours}h · ${tag.unlocked}/${tag.nodes.length}</span>
        </div>
        ${shelfHtml(nodes, newIds)}
      </div>`;
}

function tagFamilyHtml(family, newIds) {
    const tags = (state.achievements.tags ?? []).filter((t) => t.unlocked > 0);
    const hidden = tags.length === 0;
    const name = hidden ? '???' : pick(family.label, family.en);
    const shown = showAllTags ? tags : tags.slice(0, 5);
    const more =
        tags.length > 5 && !showAllTags
            ? `<button class="achtagmore" id="achMoreTags" type="button">${esc(
                  tr('View all'),
              )}</button>`
            : '';
    return `
      <section class="achfamily">
        <div class="achfamhead">
          <span class="achfamname${hidden ? ' hidden' : ''}">${esc(name)}</span>
          ${
              hidden
                  ? ''
                  : `<span class="achfamcount">${family.unlocked}/${family.nodes.length}</span>`
          }
        </div>
        ${
            hidden
                ? ''
                : shown.map((tag) => tagShelfHtml(tag, newIds)).join('') + more
        }
      </section>`;
}

function familyHtml(family, newIds) {
    if (family.id === 'tag') return tagFamilyHtml(family, newIds);
    const hidden = family.unlocked === 0;
    const name = hidden ? '???' : pick(family.label, family.en);
    return `
      <section class="achfamily">
        <div class="achfamhead">
          <span class="achfamname${hidden ? ' hidden' : ''}">${esc(name)}</span>
          ${
              hidden
                  ? ''
                  : `<span class="achfamcount">${family.unlocked}/${family.nodes.length}</span>`
          }
        </div>
        ${hidden ? '' : shelfHtml(family.nodes, newIds)}
      </section>`;
}

/* ───────────── 成就页 ───────────── */

function paintSheet(wrap) {
    const ach = state.achievements;
    if (!ach?.ready) return;
    const acked = readSet(ACKED_KEY);
    const newIds = new Set(
        ach.nodes
            .filter((n) => n.unlocked && !acked.has(n.id))
            .map((n) => n.id),
    );
    wrap.innerHTML = `
      <div class="sheet achsheet" role="dialog" aria-modal="true"
           aria-label="${esc(tr('Achievements'))}">
        <div class="achsheethead">
          <div>
            <div class="sheet-title">${esc(tr('Achievements'))}</div>
            <div class="sheet-sub">${esc(
                tr('Unlocked {n}/{total}', {
                    n: ach.unlocked,
                    total: ach.total,
                }),
            )}</div>
          </div>
          <button class="achclose" id="achClose" type="button"
                  aria-label="${esc(tr('Close'))}">×</button>
        </div>
        <div class="achsheetbody">
          ${ach.families.map((f) => familyHtml(f, newIds)).join('')}
        </div>
      </div>`;

    // 打开成就页就算看过了；NEW 点保留到下次重开
    const next = readSet(ACKED_KEY);
    const popped = readSet(POPPED_KEY);
    for (const n of ach.nodes) {
        if (!n.unlocked) continue;
        next.add(n.id);
        popped.add(n.id);
    }
    writeSet(ACKED_KEY, next);
    writeSet(POPPED_KEY, popped);
    updateAchievementBadge();
}

export function openAchievementsSheet() {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();
    showAllTags = false;
    const wrap = document.createElement('div');
    wrap.className = 'overlay achsheetcover';
    host.appendChild(wrap);
    paintSheet(wrap);
    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#achMoreTags')) {
            showAllTags = true;
            paintSheet(wrap);
            return;
        }
        if (ev.target === wrap || ev.target.closest('#achClose')) {
            wrap.remove();
            document.dispatchEvent(
                new CustomEvent('habitonia:popup-closed'),
            );
        }
    });
}

/* ───────────── 连弹窗口 ───────────── */

function acknowledge(id) {
    if (!queuePersist) return;
    const acked = readSet(ACKED_KEY);
    if (!acked.has(id)) {
        acked.add(id);
        writeSet(ACKED_KEY, acked);
    }
}

function queueCardHtml(node, index, total) {
    const hidden = !!node.hidden && !node.unlocked;
    const name = hidden ? '???' : node.name;
    const desc = hidden
        ? tr('Unlock 10 achievements to reveal.')
        : node.desc || '';
    const rarity = node.rarity || 'common';
    const last = index + 1 >= total;
    return `
      <div class="achcardbig r-${rarity}${total > 1 ? '' : ' solo'}" role="document">
        ${
            total > 1
                ? `<div class="achbigtop">
                     <span class="achbigcount">${index + 1} / ${total}</span>
                   </div>`
                : ''
        }
        <div class="achbigfam">${esc(familyLabel(node.family))}</div>
        <div class="achbigname">${esc(name)}</div>
        <div class="achbigdesc">${esc(desc)}</div>
        <div class="achbigfoot">
          <span class="achbigdate">${
              node.date ? esc(longDate(node.date)) : ''
          }</span>
          <span class="achbigrar">${esc(rarityLabel(rarity))}</span>
        </div>
        <div class="achbigactions">
          <button class="achlater" id="achLater" type="button">${esc(
              tr('Later'),
          )}</button>
          <button class="achnext" id="achNext" type="button">${esc(
              tr(last ? 'Done' : 'Next'),
          )}</button>
        </div>
      </div>`;
}

function closeQueue() {
    if (queueEl) queueEl.remove();
    queueEl = null;
    queue = [];
    qi = 0;
    queuePersist = true;
    updateAchievementBadge();
    document.dispatchEvent(new CustomEvent('habitonia:popup-closed'));
}

function onQueueClick(ev) {
    if (ev.target.closest('#achLater') || ev.target === queueEl) {
        closeQueue();
        return;
    }
    if (ev.target.closest('#achNext')) {
        if (qi + 1 < queue.length) {
            qi += 1;
            renderQueue();
        } else {
            closeQueue();
        }
    }
}

function renderQueue() {
    const node = queue[qi];
    if (!node) {
        closeQueue();
        return;
    }
    if (!queueEl || !queueEl.isConnected) {
        queueEl = document.createElement('div');
        queueEl.className = 'overlay achcover';
        queueEl.setAttribute('role', 'dialog');
        queueEl.setAttribute('aria-modal', 'true');
        queueEl.setAttribute('aria-label', tr('Achievements'));
        queueEl.addEventListener('click', onQueueClick);
        $('overlay').appendChild(queueEl);
    }
    queueEl.innerHTML = queueCardHtml(node, qi, queue.length);
    acknowledge(node.id);
    updateAchievementBadge();
}

/**
 * 展示一组成就。正常解锁时 persist=true；e2e / 预览传 false，不污染本地已读记录。
 */
export function showAchievementQueue(list, { persist = true } = {}) {
    if (!Array.isArray(list) || list.length === 0) return;
    const host = $('overlay');
    if (!host) return;
    if (host.childElementCount > 0) return;
    queue = [...list].sort(queueSort);
    qi = 0;
    queuePersist = persist;
    if (persist) {
        const popped = readSet(POPPED_KEY);
        for (const n of queue) popped.add(n.id);
        writeSet(POPPED_KEY, popped);
    }
    renderQueue();
}

/* ───────────── 新解锁检查 ───────────── */

export function updateAchievementBadge() {
    const ach = state.achievements;
    const acked = readSet(ACKED_KEY);
    const cutoff = shiftDate(state.today, -7);
    const has =
        !!ach?.ready &&
        ach.nodes.some(
            (n) => n.unlocked && n.date >= cutoff && !acked.has(n.id),
        );
    state.achievementBadge = has;
    const btn = $('achievementsBtn');
    if (btn) btn.dataset.badge = has ? '1' : '0';
}

function checkAchievements() {
    const ach = state.achievements;
    if (!ach?.ready) return;
    const host = $('overlay');
    if (host?.childElementCount) return;

    const popped = readSet(POPPED_KEY);
    const acked = readSet(ACKED_KEY);
    const cutoff = shiftDate(state.today, -7);
    const unlocked = ach.nodes.filter((n) => n.unlocked && n.date);
    let dirty = false;

    // 超过 7 天的只补记录，不弹；换设备也不会把历史全放一遍
    for (const n of unlocked) {
        if (n.date < cutoff) {
            if (!popped.has(n.id)) {
                popped.add(n.id);
                dirty = true;
            }
            if (!acked.has(n.id)) {
                acked.add(n.id);
                dirty = true;
            }
        }
    }

    const fresh = unlocked
        .filter((n) => n.date >= cutoff && !popped.has(n.id))
        .sort(queueSort);

    if (fresh.length > 0) {
        for (const n of unlocked) popped.add(n.id);
        writeSet(POPPED_KEY, popped);
        writeSet(ACKED_KEY, acked);
        showAchievementQueue(fresh);
    } else if (dirty) {
        writeSet(POPPED_KEY, popped);
        writeSet(ACKED_KEY, acked);
    }

    updateAchievementBadge();
}

/** 每次 render 后检查；弹窗、设置、笔记编辑中不打断 */
export function maybeShowAchievementQueue() {
    if (!state.achievements?.ready) return;
    if (state.connectOpen) return;
    if (state.page === 'note' && state.noteEditing) return;
    if (state.page === 'addfriend') return;
    if (document.visibilityState && document.visibilityState !== 'visible') {
        return;
    }
    if (queueEl && !queueEl.isConnected) queueEl = null;
    if (queueEl) return;
    const host = $('overlay');
    if (host?.childElementCount) return;
    checkAchievements();
}