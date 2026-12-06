/**
 * pages/level.mjs — Level（修仙）页。
 */

import { esc } from '../core/markdown.mjs';
import { REALM_STEPS, XP_PER_HABIT, realmOf } from '../core/cultivation.mjs';
import { dayStones } from '../core/stone.mjs';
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
              : entry.kind === 'streak'
                ? tr('Streak')
                : entry.kind === 'refine'
                  ? tr('Refine')
                  : entry.kind === 'cave'
                    ? tr('Cave')
                    : tr('Bonus');
    const depthName =
        entry.depth === 'shallow'
            ? tr('Shallow')
            : entry.depth === 'mid'
              ? tr('Mid')
              : tr('Deep');
    const name =
        entry.kind === 'bonus'
            ? tr('Perfect day double')
            : entry.kind === 'refine'
              ? tr('{n} Spirit stones', { n: entry.amount ?? 0 })
              : entry.kind === 'cave'
                ? `${groupLabel(entry.level ?? '')} · ${depthName}`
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

function xpRangeHtml(range) {
    return `<div class="xprange" id="xpRange" role="tablist" aria-label="${esc(
        tr('Range'),
    )}">
      ${XP_RANGES.map(
          ({ key, label }) => `
        <button type="button" data-xp-range="${key}" role="tab"
                aria-selected="${key === range}"
                class="${key === range ? 'on' : ''}">${esc(tr(label))}</button>`,
      ).join('')}
    </div>`;
}

function xpLogCard(range) {
    return `<div class="card xplogcard" id="levelXpLog">
      ${xpRangeHtml(range)}
      <div class="xplogscroll">${xpLogBody(cultivationLedger(), range)}</div>
    </div>`;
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
    const habitBits = c.todayHabitXp - c.todayStreakXp;
    if (habitBits > 0) todayBits.push(tr('Habits +{n}', { n: xpFmt(habitBits) }));
    if (c.todayStreakXp > 0) todayBits.push(tr('Streak +{n}', { n: xpFmt(c.todayStreakXp) }));
    if (c.todayTaskXp > 0) todayBits.push(tr('Tasks +{n}', { n: xpFmt(c.todayTaskXp) }));
    if (c.todayCaveXp > 0) todayBits.push(tr('Cave +{n}', { n: xpFmt(c.todayCaveXp) }));
    if (c.todayRefineXp > 0) todayBits.push(tr('Refined +{n}', { n: xpFmt(c.todayRefineXp) }));
    const todayLine = future
        ? tr('Cultivation starts {date}', { date: sinceLabel })
        : c.todayXp > 0
          ? todayBits.length > 0
              ? tr('Today +{n} ({bits})', {
                    n: xpFmt(c.todayXp),
                    bits: todayBits.join(' · '),
                })
              : tr('Today +{n}', { n: xpFmt(c.todayXp) })
          : habitFuture
            ? tr('Cultivation starts {date}', { date: sinceLabel })
            : c.todayActive > 0
              ? tr('Today +{n}', { n: xpFmt(0) })
              : tr('Rest day');

    const todayGain = new Map(
        dims.map((d) => {
            const done = d.habits.filter((h) => c.todayDone.has(h.name))
                .length;
            return [
                d.name,
                done * XP_PER_HABIT + (c.todayTaskBySoul.get(d.name) ?? 0),
            ];
        }),
    );
    const todayStone = dayStones(state.stones, state.today).stone;
    const xpRange = XP_RANGES.some((item) => item.key === state.levelXpRange)
        ? state.levelXpRange
        : XP_RANGE_DEFAULT;

    const section = state.levelSection;
    const pickerOpen = !!state.levelPickerOpen;
    const sectionToggle = `
      <button class="lvlsecbtn${pickerOpen ? ' open' : ''}" id="toggleLevelSection"
              type="button" aria-expanded="${pickerOpen}" aria-controls="levelSectionPick"
              aria-label="${esc(
                  tr(pickerOpen ? 'Close section picker' : 'Choose a section'),
              )}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M6 9l6 6 6-6"/>
        </svg>
      </button>`;
    const picker = pickerOpen
        ? `<div class="lvlsecpick" id="levelSectionPick">
             <button class="lvlsecopt${section === 'dims' ? ' on' : ''}"
                     data-level-section="dims" type="button"
                     aria-pressed="${section === 'dims'}">${esc(
                         tr('Dimensions'),
                     )}</button>
             <button class="lvlsecopt${section === 'realms' ? ' on' : ''}"
                     data-level-section="realms" type="button"
                     aria-pressed="${section === 'realms'}">${esc(
                         tr('Realms'),
                     )}</button>
             <button class="lvlsecopt${section === 'ledger' ? ' on' : ''}"
                     data-level-section="ledger" type="button"
                     aria-pressed="${section === 'ledger'}">${esc(
                         tr('XP log'),
                     )}</button>
           </div>`
        : '';

    const hero = `
      <div class="card lvlhero">
        <div class="lvlhead">
          <div class="lvlrealm">${esc(realmLabel(realm.step))}</div>
        </div>
        <div class="lvlxpline"><b>${xpFmt(c.totalXp)}</b><span>/ ${
            realm.next ? xpFmt(realm.next.at) : 'MAX'
        }</span></div>
        <div class="progress lvlbar" role="progressbar" aria-valuemin="0" aria-valuemax="100"
             aria-valuenow="${pct}" aria-label="${esc(tr('Cultivation progress'))}">
          <i style="--w:${pct}%;width:${pct}%"></i>
        </div>
        <div class="lvlnext">${gap}</div>
        <div class="lvlmeta"><span class="lvltodayline">${todayLine}<b class="lvlstone${
            todayStone > 0 ? ' on' : ''
        }">${esc(tr('Stones +{n}', { n: todayStone }))}</b></span>${sectionToggle}</div>
        ${picker}
      </div>`;

    const dimCards = dims
        .map((d) => {
            const pips = Array.from({ length: 9 }, (_, i) => i)
                .map((i) => `<i class="${i <= d.tier.index ? 'on' : ''}"></i>`)
                .join('');
            const names = d.habits.map((h) => h.name).join(' · ') || '—';
            const gained = todayGain.get(d.name) ?? 0;
            return `
        <div class="dimrow">
          <span class="dimmain">
            <span class="dimname">${esc(dimLabel(d.name))}<b class="dimtoday${
                gained > 0 ? ' on' : ''
            }">+${gained}</b><i>${esc(names)}</i></span>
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
      ${
          section === 'dims'
              ? `<div class="card dims" id="levelDims">${dimCards}</div>`
              : ''
      }
      ${
          section === 'realms'
              ? `<div class="card ladder" id="levelRealms">${ladder}</div>`
              : ''
      }
      ${section === 'ledger' ? xpLogCard(xpRange) : ''}
    `;
}

