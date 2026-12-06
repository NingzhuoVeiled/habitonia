/**
 * pages/cave.mjs — 洞府入口、每週费用、挑战进度和入场。
 *
 * 费用按周 roll 一次并缓存在 localStorage；同一周跳过不会重 roll。
 * 入场写 cave/YYYY-MM.md；成功 XP 由 runtime 从日志现算。
 */

import { esc } from '../core/markdown.mjs';
import { realmOf } from '../core/cultivation.mjs';
import { clockOf } from '../core/clock.mjs';
import {
    appendCaveLine,
    caveDepth,
    caveLevelFor,
    caveLine,
    caveTypeFor,
    caveXp,
    rollCaveCosts,
    shiftIso,
    weekStart,
} from '../core/cave.mjs';
import {
    $,
    state,
    tr,
    dimensionRows,
    groupLabel,
    refreshDerived,
    render,
    xpFmt,
} from '../runtime.mjs';

const OFFER_KEY = 'lift:cave:offer';
const COND_LABEL = {
    focus: 'Focus day',
    sleep: 'Sleep record',
    sleepBefore: 'Sleep before 23:30',
    wakeBefore: 'Wake before 7:30',
    habit: 'Perfect day',
};
const COND_DESC = {
    focus: 'Each day: ≥4 pomodoros, or ≥100 minutes of focus.',
    sleep: 'Each day: a wake-up or sleep time is recorded.',
    sleepBefore: 'Go to sleep no later than 23:30.',
    wakeBefore: 'Wake up no later than 07:30.',
    habit: 'All habits due that day are done. Rest days do not count.',
};
const TYPE_LABEL = {
    focus: 'Focus cave',
    sleep: 'Sleep cave',
    habit: 'Habit cave',
};
const DEPTH_LABEL = { shallow: 'Shallow', mid: 'Mid', deep: 'Deep' };

let closeCave = null;

function readOffer() {
    try {
        return JSON.parse(localStorage.getItem(OFFER_KEY) || 'null');
    } catch {
        return null;
    }
}

function writeOffer(offer) {
    try {
        localStorage.setItem(OFFER_KEY, JSON.stringify(offer));
    } catch {
        /* 存不下就每次重新算 */
    }
}

/** 旧缓存可能不符合「浅 < 中 < 深」，发现就重新 roll */
function orderedCosts(costs) {
    const list = ['shallow', 'mid', 'deep'].map((id) => Number(costs?.[id]));
    return (
        list.every(Number.isFinite) &&
        list[0] > 0 &&
        list[0] < list[1] &&
        list[1] < list[2]
    );
}

function sleepRecordDays() {
    let days = 0;
    for (let i = 0; i < 7; i += 1) {
        const date = shiftIso(state.today, -i);
        const list = state.byDate.get(date) ?? [];
        const clock = clockOf(list.find((entry) => entry.name === 'clock'));
        if (clock.sleep || clock.wake) days += 1;
    }
    return days;
}

function offerFor(level) {
    const week = weekStart(state.today);
    const saved = readOffer();
    if (
        saved &&
        saved.week === week &&
        saved.level === level.name &&
        orderedCosts(saved.costs)
    ) {
        return saved;
    }
    const type = caveTypeFor(
        dimensionRows({ includeUnmapped: false }),
        sleepRecordDays(),
    );
    const costs = rollCaveCosts({
        week,
        level,
        balance: state.stoneBalance,
    });
    const next = { week, level: level.name, type, costs };
    writeOffer(next);
    return next;
}

function currentEntry(week) {
    const active = state.caveActive;
    if (active) return active;
    return state.caves.entries.find((entry) => entry.week === week) ?? null;
}

function conditionRowsHtml(conditions, progress = false) {
    return conditions
        .map((condition) => {
            const pct = progress
                ? Math.round(
                      (Math.min(condition.done, condition.need) /
                          condition.need) *
                          100,
                  )
                : 0;
            const ok = progress && condition.done >= condition.need;
            return `
      <div class="cavecond${ok ? ' ok' : ''}">
        <div class="cavecondhead">
          <b>${esc(tr(COND_LABEL[condition.kind]))}</b>
          <span>${
              progress
                  ? `${condition.done} / ${condition.need} ${esc(tr('days'))}`
                  : esc(tr('Need {n} days', { n: condition.need }))
          }</span>
        </div>
        <div class="caveconddesc">${esc(tr(COND_DESC[condition.kind]))}</div>
        ${
            progress
                ? `<div class="cavecondbar"><i style="width:${pct}%"></i></div>`
                : ''
        }
      </div>`;
        })
        .join('');
}

function entryHtml(entry) {
    const done = entry.conditions ?? [];
    const statusText =
        entry.status === 'success'
            ? tr('Success')
            : entry.status === 'fail'
              ? tr('Failed')
              : tr('Active');
    const line =
        entry.status === 'success'
            ? tr('Success: +{xp} XP already added.', {
                  xp: xpFmt(entry.xp),
              })
            : entry.status === 'fail'
              ? tr('Failed: the entry cost is gone. No XP, no realm loss, no streak reset.')
              : tr('{n} days left', {
                    n: entry.leftDays,
                });
    return `
      <div class="cavecurrent">
        <div class="cavecurrenthead">
          <b>${esc(groupLabel(entry.level))} · ${esc(
              tr(DEPTH_LABEL[entry.depth]),
          )}</b>
          <span class="cavestatus ${esc(entry.status)}">${esc(statusText)}</span>
        </div>
        <div class="cavemeta">${esc(tr(TYPE_LABEL[entry.type]))} · ${esc(
            tr('Cost {n} Spirit stones', { n: entry.cost }),
        )} · ${esc(
            tr('Spirit stones: {n}', { n: state.stoneBalance }),
        )}</div>
        <div class="cavewindow">${esc(
            tr('Window {n} days', { n: caveDepth(entry.depth)?.window ?? 0 }),
        )}</div>
        ${conditionRowsHtml(done, true)}
        <p class="cavehint">${esc(line)}</p>
      </div>`;
}

function offerHtml(offer) {
    const balances = state.stoneBalance ?? 0;
    return `
      <div class="cavehero">
        <span class="cavelevel">${esc(
            tr('{level} Cave', { level: groupLabel(offer.level) }),
        )}</span>
        <span class="cavebalance">${esc(
            tr('Spirit stones: {n}', { n: balances }),
        )}</span>
      </div>
      <p class="caveintro">${esc(
          tr('Pick a depth to open the cave. The cost is not refunded; the challenge is revealed after you choose.'),
      )}</p>
      <div class="caveopts">
        ${['shallow', 'mid', 'deep']
            .map((depthId) => {
                const cost = Number(offer.costs[depthId]) || 0;
                const affordable = balances >= cost;
                const allIn = affordable && cost > 0 && cost === balances;
                return `
          <button class="cavepick${affordable ? '' : ' dis'}"
                  data-cave-enter="${esc(depthId)}" type="button"${
                      affordable ? '' : ' disabled'
                  }>
            <span class="cavepickname">
              <b>${esc(tr(DEPTH_LABEL[depthId]))}</b>
              <i>${esc(tr('Blind box'))}</i>
            </span>
            <span class="cavepickcost${allIn ? ' allin' : ''}">${esc(
                tr('{n} Spirit stones', { n: cost }),
            )}${allIn ? ` · ${esc(tr('All-in'))}` : ''}</span>
          </button>`;
            })
            .join('')}
      </div>`;
}

function sheetBody() {
    const realm = realmOf(state.totalXp);
    const level = caveLevelFor(realm.step.group);
    if (!level) {
        return `<div class="caveempty">${esc(
            tr('Reach the Golden Core stage to open caves.'),
        )}</div>`;
    }
    if (realm.max) {
        return `<div class="caveempty">${esc(
            tr('You have reached the highest realm. No more caves.'),
        )}</div>`;
    }
    const week = weekStart(state.today);
    const entry = currentEntry(week);
    if (entry) return entryHtml(entry);
    return offerHtml(offerFor(level));
}

function renderSheet() {
    const body = $('caveBody');
    if (body) body.innerHTML = sheetBody();
}

function closeSheet() {
    closeCave?.();
}

function openSheet() {
    const host = $('overlay');
    if (!host) return;
    closeSheet();

    const wrap = document.createElement('div');
    wrap.className = 'overlay cavecover';
    wrap.innerHTML = `
      <div class="sheet cavesheet" role="dialog" aria-modal="true" aria-label="${esc(
          tr('Cave'),
      )}">
        <div class="cavehead">
          <b>${esc(tr('Cave'))}</b>
          <button class="frclose" id="caveClose" type="button" aria-label="${esc(
              tr('Close'),
          )}">×</button>
        </div>
        <div class="cavebody" id="caveBody">${sheetBody()}</div>
      </div>`;

    const close = () => {
        document.removeEventListener('keydown', onKey);
        if (closeCave === close) closeCave = null;
        wrap.remove();
    };
    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };

    closeCave = close;
    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#caveClose')) {
            close();
            return;
        }
        const enter = ev.target.closest('[data-cave-enter]');
        if (enter) {
            const realm = realmOf(state.totalXp);
            const level = caveLevelFor(realm.step.group);
            if (!level) return;
            enterCave(offerFor(level), enter.dataset.caveEnter);
        }
    });
    document.addEventListener('keydown', onKey);
    host.append(wrap);
}

function enterCave(offer, depthId) {
    const level = caveLevelFor(realmOf(state.totalXp).step.group);
    const depth = caveDepth(depthId);
    if (!level || !depth || !offer) return;
    const cost = Number(offer.costs[depthId]) || 0;
    if (cost <= 0 || cost > (state.stoneBalance ?? 0)) return;
    const start = state.today;
    const end = shiftIso(start, depth.window - 1);
    const month = start.slice(0, 7);
    const path = `cave/${month}.md`;
    const id = `c-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const line = caveLine({
        id,
        week: offer.week,
        level: level.name,
        depth: depthId,
        cost,
        xp: caveXp(level, depthId, cost),
        type: offer.type,
        start,
        end,
        date: start,
    });
    if (!line) return;

    state.cave[month] = appendCaveLine(state.cave[month] ?? '', line);
    state.repo?.set(path, state.cave[month]);
    refreshDerived();
    render();
    renderSheet();
}

export function openCaveSheet() {
    openSheet();
}

// 恭喜弹窗 / 成就弹窗关掉后，如果洞府 sheet 还开着，刷新一下状态
document.addEventListener('habitonia:popup-closed', () => {
    if ($('caveBody')) renderSheet();
});
document.addEventListener('habitonia:cave-progress', () => {
    if ($('caveBody')) renderSheet();
});