/**
 * pages/level.mjs — Level（修仙）页。
 */

import { esc } from '../core/markdown.mjs';
import { REALM_STEPS, XP_PER_HABIT, realmOf } from '../core/cultivation.mjs';
import {
    state,
    $,
    cultivationLedger,
    cultivationNow,
    dimensionRows,
    dimLabel,
    groupLabel,
    longDate,
    realmLabel,
    shiftDate,
    stageLabel,
    tierLabel,
    topDate,
    tr,
    xpFmt,
} from '../runtime.mjs';

/** 把连续的 REALM_STEPS 按大境界分组，做境界表的九行 */
export function realmGroups() {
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

/* ───────────── XP 收支明细 ───────────── */

/** XP 收支的时间范围；默认看全部 */
const XP_RANGES = [
    { key: 'today', label: 'Today' },
    { key: 'week', label: 'Last 7 days' },
    { key: 'all', label: 'All time' },
];
const XP_RANGE_DEFAULT = 'all';

function signedXp(n) {
    if (!n) return '0';
    return `${n < 0 ? '−' : '+'}${xpFmt(Math.abs(n))}`;
}

function ledgerDayLabel(date) {
    if (date === state.today) return tr('Today');
    if (date.slice(0, 4) === state.today.slice(0, 4)) return topDate(date);
    return longDate(date);
}

function xpEntryRow(entry) {
    const kind =
        entry.kind === 'habit'
            ? tr('Habit')
            : entry.kind === 'task'
              ? tr('Task')
              : tr('Bonus');
    const name =
        entry.kind === 'bonus'
            ? tr('Perfect day double')
            : entry.name || tr('Task');
    const soul = entry.soul ? dimLabel(entry.soul) : '';
    return `<div class="xpentry ${entry.kind}">
      <span class="xpkind">${esc(kind)}</span>
      <span class="xpname">${esc(name)}</span>
      ${soul ? `<span class="xpsoul">${esc(soul)}</span>` : ''}
      <b>+${xpFmt(entry.xp)}</b>
    </div>`;
}

function xpDay(day) {
    return `<div class="xpday">
      <div class="xpdayhead">
        <span>${esc(ledgerDayLabel(day.date))}</span>
        <b>+${xpFmt(day.total)}</b>
      </div>
      <div class="xpentries">${day.entries.map(xpEntryRow).join('')}</div>
    </div>`;
}

function rangeDays(ledger, range) {
    if (range === 'today') {
        return ledger.days.filter((day) => day.date === state.today);
    }
    if (range === 'week') {
        // 含今天在内往前数 7 天
        const from = shiftDate(state.today, -6);
        return ledger.days.filter((day) => day.date >= from && day.date <= state.today);
    }
    return ledger.days;
}

function xpLogBody(ledger, range) {
    const days = rangeDays(ledger, range);
    if (days.length === 0) {
        return `<div class="empty">${esc(tr('No XP yet'))}</div>`;
    }
    const income = days.reduce((sum, day) => sum + day.total, 0);
    const expenses = 0;

    return `
      <div class="xpsum">
        <span>${esc(tr('Income'))} <b>${signedXp(income)}</b></span>
        <span>${esc(tr('Expense'))} <b>${signedXp(-expenses)}</b></span>
        <span>${esc(tr('Net'))} <b>${signedXp(income - expenses)}</b></span>
      </div>
      ${days.map(xpDay).join('')}
      <p class="xpnote">${esc(
          tr('XP is recalculated from your logs. Unchecking a habit removes its entry instead of recording a separate expense.'),
      )}</p>`;
}

/** 境界卡右上角入口：底部弹出 XP 收支明细 */
export function openXpLog() {
    const host = $('overlay');
    if (!host) return;

    const ledger = cultivationLedger();
    let range = XP_RANGE_DEFAULT;
    host.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet frsheet xpsheet" role="dialog" aria-modal="true"
           aria-label="${esc(tr('XP log'))}">
        <div class="frsheethead">
          <b>${esc(tr('XP log'))}</b>
          <button class="frclose" id="xpLogClose" type="button" aria-label="${esc(
              tr('Close'),
          )}">×</button>
        </div>
        <div class="xprange" id="xpRange" role="tablist" aria-label="${esc(tr('Range'))}">
          ${XP_RANGES.map(
              ({ key, label }) => `
            <button type="button" data-range="${key}" role="tab"
                    aria-selected="${key === range}"
                    class="${key === range ? 'on' : ''}">${esc(tr(label))}</button>`,
          ).join('')}
        </div>
        <div class="frsheetbody" id="xpLogBody"></div>
      </div>`;

    const body = wrap.querySelector('#xpLogBody');
    const renderBody = (reset = false) => {
        const scroll = body.scrollTop;
        body.innerHTML = xpLogBody(ledger, range);
        body.scrollTop = reset ? 0 : scroll;
    };
    renderBody();

    const close = () => {
        document.removeEventListener('keydown', onKey);
        wrap.remove();
    };
    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#xpLogClose')) {
            close();
            return;
        }
        const rangeBtn = ev.target.closest('[data-range]');
        if (rangeBtn) {
            const next = rangeBtn.dataset.range;
            if (next === range) return;
            range = next;
            for (const btn of wrap.querySelectorAll('[data-range]')) {
                const on = btn.dataset.range === range;
                btn.classList.toggle('on', on);
                btn.setAttribute('aria-selected', String(on));
            }
            renderBody(true);
        }
    });
    document.addEventListener('keydown', onKey);
    host.append(wrap);
}

export function renderLevel() {
    if (state.habits.length === 0) {
        $('view').innerHTML = '<div class="card"><div class="empty">No habits</div></div>';
        return;
    }

    const c = cultivationNow();
    const realm = realmOf(c.totalXp);

    // 维度是固定的四种分类；习惯和滴答任务都往同一维里加，不能按习惯一个一行，
    // 否则两个习惯映射到同一维时，滴答那部分会被重复计算。
    const dims = dimensionRows({ includeUnmapped: true });
    const groups = realmGroups();
    const currentGroup = realm.step.group;
    const habitFuture = c.since > state.today;
    const future = habitFuture && c.taskSince > state.today;
    const sinceLabel = `${Number(c.since.slice(5, 7))}/${Number(c.since.slice(8, 10))}`;
    const pct = Math.round(realm.progress * 1000) / 10;

    const gap = realm.next
        ? esc(tr('{left} to go → {next}', { left: xpFmt(realm.left), next: realmLabel(realm.next) }))
        : esc(tr('Highest realm reached'));
    const todayBits = [];
    if (c.todayHabitXp > 0) todayBits.push(tr('Habits +{n}', { n: xpFmt(c.todayHabitXp) }));
    if (c.todayTaskXp > 0) todayBits.push(tr('Tasks +{n}', { n: xpFmt(c.todayTaskXp) }));
    const todayLine = future
        ? tr('Cultivation starts {date}', { date: sinceLabel })
        : c.todayXp > 0
          ? c.todayTaskXp > 0
              ? tr('Today +{n} ({bits})', {
                    n: xpFmt(c.todayXp),
                    bits: todayBits.join(' · '),
                })
              : tr('Today +{n}', { n: xpFmt(c.todayXp) })
          : habitFuture
            ? tr('Cultivation starts {date}', { date: sinceLabel })
            : c.todayActive > 0
              ? tr('Today 0/{n}', { n: c.todayActive })
              : tr('Rest day');
    const bonusLine =
        habitFuture || c.todayActive === 0
            ? ''
            : c.todayPerfect
              ? tr('Perfect day double +{n} earned', {
                    n: xpFmt(c.todayDoneCount * XP_PER_HABIT),
                })
              : tr('{n} more → perfect day double', {
                    n: Math.max(0, c.todayActive - c.todayDoneCount),
                });

    const chips = dims
        .map((d) => {
            const done = d.habits.filter((h) => c.todayDone.has(h.name)).length;
            const gained =
                done * XP_PER_HABIT + (c.todayTaskBySoul.get(d.name) ?? 0);
            return `<span class="${gained > 0 ? 'on' : ''}">${esc(dimLabel(d.name))} ${
                gained > 0 ? `+${gained}` : '0'
            }</span>`;
        })
        .join('');

    const hero = `
      <div class="card lvlhero">
        <div class="lvlhead">
          <div class="lvlrealm">${esc(realmLabel(realm.step))}</div>
          <button class="lvlxplog" id="openXpLog" type="button">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 6h14M5 12h14M5 18h9"/>
            </svg>
            <span>${esc(tr('XP log'))}</span>
          </button>
        </div>
        <div class="lvlxpline"><b>${xpFmt(c.totalXp)}</b><span>/ ${
            realm.next ? xpFmt(realm.next.at) : 'MAX'
        }</span></div>
        <div class="progress lvlbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${pct}" aria-label="${esc(tr('Cultivation progress'))}">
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
            const badge = [...dimLabel(d.name)][0] ?? '·';
            const names = d.habits.map((h) => h.name).join(' · ') || '—';
            return `
        <div class="dimrow">
          <span class="dimbadge">${esc(badge)}</span>
          <span class="dimmain">
            <span class="dimname">${esc(dimLabel(d.name))}<i>${esc(names)}</i></span>
            <span class="dimpips" aria-hidden="true">${pips}</span>
          </span>
          <span class="dimright">
            <b>${esc(tierLabel(d.tier.index))}</b>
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
                    ? `${stageLabel(g.stages[0])} – ${stageLabel(g.stages.at(-1))}`
                    : g.stages.map(stageLabel).join(' / ');
            const stages =
                g.name === currentGroup
                    ? tr('Now {stage} · {range}', {
                          stage: stageLabel(realm.step.stage),
                          range,
                      })
                    : range;
            return `
        <div class="ladderrow${g.name === currentGroup ? ' now' : ''}">
          <span class="laddername">${esc(groupLabel(g.name))}</span>
          <span class="ladderstages">${esc(stages)}</span>
          <span class="ladderxp">${xpFmt(g.start)}</span>
        </div>`;
        })
        .join('');

    $('view').innerHTML = `
      ${hero}
      <div class="section">${esc(tr('Four dimensions'))}</div>
      <div class="card dims">${dimCards}</div>
      <div class="section">${esc(tr('Realms'))}</div>
      <div class="card ladder">${ladder}</div>
    `;
}

