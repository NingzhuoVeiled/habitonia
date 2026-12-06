/**
 * pages/focus-stat.mjs — 专注统计页。
 *
 * 只读：从 focus/ 和 dida/ 现算，不写任何日志。
 * 入口在 Practice 顶栏洞府按钮左边。
 */

import { esc } from '../core/markdown.mjs';
import {
    EMPTY_LIST,
    EMPTY_TAG,
    EMPTY_TASK,
    OTHER_KEY,
    donutGroups,
    entriesInRange,
    focusSummary,
    focusYears,
    groupFocus,
    heatmapOptions,
    heatmapYear,
    rangeFor,
    shiftAnchor,
} from '../core/focus-stats.mjs';
import { $, MONTH, WEEKDAY, state, tr } from '../runtime.mjs';

/** 专注分钟 → 可读时长 */
function durationText(total) {
    const m = Math.max(0, Math.round(Number(total) || 0));
    if (m < 60) return tr('{m}m', { m });
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? tr('{h}h {m}m', { h, m: rest }) : tr('{h}h', { h });
}

function sessionsText(n) {
    return n === 1 ? tr('1 session') : tr('{n} sessions', { n });
}

function pctText(percent) {
    const n = Number(percent);
    if (!Number.isFinite(n)) return '0.0%';
    return `${(Math.round(n * 10) / 10).toFixed(1)}%`;
}

function yearOf(iso) {
    return Number(String(iso).slice(0, 4));
}

function dayLabel(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    const currentYear = yearOf(state.today);
    if (state.prefs.lang === 'zh') {
        return `${m}月${d}日${y === currentYear ? '' : ` ${y}`}`;
    }
    return `${MONTH[m - 1]} ${d}${y === currentYear ? '' : `, ${y}`}`;
}

function monthLabel(iso) {
    const [y, m] = String(iso).split('-').map(Number);
    return `${MONTH[m - 1]}${y === yearOf(state.today) ? '' : ` ${y}`}`;
}

function periodLabel(period, range) {
    if (period === 'day') {
        return range.start === state.today
            ? tr('Today')
            : dayLabel(range.start);
    }
    if (period === 'week') {
        const current = rangeFor('week', state.today);
        if (range.start === current.start) return tr('This week');
        return `${dayLabel(range.start)} – ${dayLabel(range.end)}`;
    }
    if (period === 'month') {
        const current = rangeFor('month', state.today);
        if (range.start === current.start) return tr('This month');
        return monthLabel(range.start);
    }
    return `${dayLabel(range.start)} – ${dayLabel(range.end)}`;
}

function groupLabel(key, dimension = '') {
    if (key === EMPTY_TASK) return tr('No task');
    if (key === EMPTY_LIST) return tr('Unclassified');
    if (key === EMPTY_TAG) return tr('Untagged');
    if (key === OTHER_KEY) return tr('Other');
    return key;
}

function dimensionLabel(dimension) {
    if (dimension === 'list') return tr('List');
    if (dimension === 'tag') return tr('Tag');
    return tr('Task');
}

function colorClass(index) {
    return Number.isInteger(index) && index >= 0 ? `fs-c${index}` : 'fs-cmuted';
}

function truncate(text, max) {
    const s = String(text ?? '');
    return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/* ───────────── 环形图 ───────────── */

function donutSvg(donut, dimension) {
    const W = 340;
    const H = 226;
    const CX = 170;
    const CY = 108;
    const R = 62;
    const STROKE = 22;
    const CIRC = 2 * Math.PI * R;
    const denom =
        dimension === 'tag' ? donut.attributed : donut.actual;
    if (!(denom > 0) || donut.segments.length === 0) {
        return `<div class="empty fsnodonut">${esc(
            tr('No focus in this period'),
        )}</div>`;
    }

    let offset = 0;
    const arcs = [];
    const labels = [];

    for (const segment of donut.segments) {
        const fraction = segment.minutes / denom;
        const length = fraction * CIRC;
        if (!(length > 0)) continue;

        const dash = Math.max(0, length - 1.5);
        const gap = Math.max(0, CIRC - dash);
        arcs.push(
            `<circle class="fsseg ${colorClass(segment.colorIndex)}" cx="${CX}" cy="${CY}" r="${R}" stroke-width="${STROKE}" stroke-dasharray="${dash.toFixed(
                2,
            )} ${gap.toFixed(
                2,
            )}" stroke-dashoffset="${(-offset).toFixed(
                2,
            )}" transform="rotate(-90 ${CX} ${CY})"/>`,
        );

        if (
            segment.key !== OTHER_KEY &&
            fraction >= 0.08 &&
            labels.length < 3
        ) {
            labels.push({
                segment,
                angle: (offset + length / 2) / CIRC * Math.PI * 2 - Math.PI / 2,
            });
        }
        offset += length;
    }

    const positioned = labels
        .map((item) => {
            const cos = Math.cos(item.angle);
            const sin = Math.sin(item.angle);
            return {
                ...item,
                right: cos >= 0,
                x: cos >= 0 ? W - 8 : 8,
                y: Math.max(18, Math.min(H - 18, CY + sin * (R + 34))),
            };
        })
        .sort((a, b) => a.y - b.y);

    let lastY = -Infinity;
    for (const item of positioned) {
        item.ly = Math.max(item.y, lastY + 26);
        lastY = item.ly;
    }
    const overflow = (positioned.at(-1)?.ly ?? 0) - (H - 18);
    if (overflow > 0) {
        for (const item of positioned) item.ly -= overflow;
    }

    const leaders = positioned
        .map((item) => {
            const sx = CX + Math.cos(item.angle) * (R + 2);
            const sy = CY + Math.sin(item.angle) * (R + 2);
            const elbow = item.right ? item.x - 12 : item.x + 12;
            const end = item.right ? item.x - 3 : item.x + 3;
            return (
                `<path class="fsleader ${colorClass(
                    item.segment.colorIndex,
                )}" d="M${sx.toFixed(1)} ${sy.toFixed(
                    1,
                )} L${elbow.toFixed(1)} ${item.ly.toFixed(
                    1,
                )} L${end.toFixed(1)} ${item.ly.toFixed(1)}"/>` +
                `<text class="fsdonutlabel" x="${item.x}" y="${item.ly.toFixed(
                    1,
                )}" text-anchor="${item.right ? 'end' : 'start'}">` +
                `<tspan class="fsdlval">${esc(
                    durationText(item.segment.minutes),
                )}</tspan>` +
                `<tspan class="fsdlname" x="${item.x}" dy="12">${esc(
                    truncate(groupLabel(item.segment.key, dimension), 18),
                )}</tspan></text>`
            );
        })
        .join('');

    const totalText = durationText(donut.actual);
    const totalClass =
        totalText.length >= 6 ? 'fsdonutval small' : 'fsdonutval';
    return `<svg class="fsdonut" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        tr('Focus breakdown'),
    )}">
      ${arcs.join('')}
      ${leaders}
      <text class="${totalClass}" x="${CX}" y="${CY + 5}" text-anchor="middle">${esc(
          totalText,
      )}</text>
      <text class="fsdonutsub" x="${CX}" y="${CY + 22}" text-anchor="middle">${esc(
          tr('Total'),
      )}</text>
    </svg>`;
}

/* ───────────── 年度热力图 ───────────── */

function heatmapSvg(heat) {
    const CELL = 5.4;
    const GAP = 1.1;
    const LEFT = 24;
    const TOP = 16;
    const W = LEFT + heat.weeks * (CELL + GAP) + 4;
    const H = TOP + 7 * (CELL + GAP) + 14;

    const months = heat.months
        .map((item) => {
            const x = LEFT + item.week * (CELL + GAP);
            return `<text class="fsheatmonth" x="${x.toFixed(
                1,
            )}" y="9">${esc(MONTH[item.month - 1])}</text>`;
        })
        .join('');

    const weekdays = [0, 2, 4]
        .map((row) => {
            const y = TOP + row * (CELL + GAP) + CELL / 2 + 2;
            return `<text class="fsheatday" x="${
                LEFT - 4
            }" y="${y.toFixed(1)}" text-anchor="end">${esc(
                WEEKDAY[row + 1],
            )}</text>`;
        })
        .join('');

    const cells = heat.cells
        .map((column, week) =>
            column
                .map((cell, row) => {
                    if (!cell) return '';
                    const x = LEFT + week * (CELL + GAP);
                    const y = TOP + row * (CELL + GAP);
                    const title = `${dayLabel(cell.date)} · ${durationText(
                        cell.minutes,
                    )} · ${sessionsText(cell.sessions)}`;
                    return `<rect class="fsheatcell l${
                        cell.level
                    }${cell.future ? ' future' : ''}" x="${x.toFixed(
                        2,
                    )}" y="${y.toFixed(2)}" width="${CELL}" height="${CELL}" rx="1.2" data-date="${esc(
                        cell.date,
                    )}" data-min="${cell.minutes.toFixed(
                        2,
                    )}" data-sessions="${cell.sessions}" data-caption="${esc(
                        title,
                    )}"><title>${esc(title)}</title></rect>`;
                })
                .join(''),
        )
        .join('');

    return `<svg class="fsheat" viewBox="0 0 ${W.toFixed(
        1,
    )} ${H}" role="img" aria-label="${esc(tr('Year heatmap'))}">
      ${months}${weekdays}${cells}
    </svg>`;
}

function heatFilterHtml(options, selectedDim, selectedValue) {
    const allSelected = selectedDim === 'all';
    const parts = [
        `<option value="${esc(JSON.stringify(['all', '']))}"${
            allSelected ? ' selected' : ''
        }>${esc(tr('All focus'))}</option>`,
    ];
    for (const dimension of ['list', 'tag', 'task']) {
        const list = options[dimension] ?? [];
        if (list.length === 0) continue;
        parts.push(`<optgroup label="${esc(dimensionLabel(dimension))}">`);
        for (const item of list) {
            const value = JSON.stringify([dimension, item.value]);
            const selected =
                selectedDim === dimension && selectedValue === item.value;
            parts.push(
                `<option value="${esc(value)}"${
                    selected ? ' selected' : ''
                }>${esc(
                    `${dimensionLabel(dimension)}: ${groupLabel(
                        item.value,
                        dimension,
                    )}`,
                )}</option>`,
            );
        }
        parts.push('</optgroup>');
    }
    return parts.join('');
}

/* ───────────── 页面 ───────────── */

export function renderFocusStat() {
    const today = state.today;
    const summary = focusSummary(state.focusByDate, today);
    const anchor =
        state.fstatsAnchor && state.fstatsAnchor <= today
            ? state.fstatsAnchor
            : today;
    const customStart =
        state.fstatsCustomStart && state.fstatsCustomStart <= today
            ? state.fstatsCustomStart
            : today;
    const customEnd =
        state.fstatsCustomEnd && state.fstatsCustomEnd <= today
            ? state.fstatsCustomEnd
            : today;
    const range = rangeFor(state.fstatsPeriod, anchor, {
        start: customStart,
        end: customEnd,
    });
    const entries = entriesInRange(state.focusByDate, range, today);
    const grouped = groupFocus(entries, state.fstatsDim, {
        didaByDate: state.didaByDate,
    });
    const donut = donutGroups(grouped.groups, grouped.total, {
        dimension: state.fstatsDim,
    });

    const periodTabs = [
        ['day', tr('Day')],
        ['week', tr('Week')],
        ['month', tr('Month')],
        ['custom', tr('Custom')],
    ]
        .map(
            ([id, label]) =>
                `<button class="fstperiod${
                    state.fstatsPeriod === id ? ' on' : ''
                }" data-fstats-period="${id}" type="button" aria-pressed="${
                    state.fstatsPeriod === id
                }">${esc(label)}</button>`,
        )
        .join('');

    const nextAnchor = shiftAnchor(state.fstatsPeriod, anchor, 1);
    const nextRange = rangeFor(state.fstatsPeriod, nextAnchor, {
        start: customStart,
        end: customEnd,
    });
    const canNext =
        state.fstatsPeriod !== 'custom' && nextRange.start <= today;

    const nav =
        state.fstatsPeriod === 'custom'
            ? `<div class="fstcustom">
                 <input type="date" id="fstatsStart" value="${esc(
                     range.start,
                 )}" max="${esc(today)}" aria-label="${esc(
                     tr('Start date'),
                 )}">
                 <span>→</span>
                 <input type="date" id="fstatsEnd" value="${esc(
                     range.end,
                 )}" max="${esc(today)}" aria-label="${esc(tr('End date'))}">
               </div>`
            : `<div class="fstnav">
                 <button data-fstats-nav="-1" type="button" aria-label="${esc(
                     tr('Previous period'),
                 )}">‹</button>
                 <span>${esc(periodLabel(state.fstatsPeriod, range))}</span>
                 <button data-fstats-nav="1" type="button" aria-label="${esc(
                     tr('Next period'),
                 )}"${canNext ? '' : ' disabled'}>›</button>
               </div>`;

    const rankingRows = grouped.groups.length
        ? grouped.groups
              .map((group) => {
                  const bar = Math.max(0, Math.min(100, group.percent));
                  return `<div class="fsrankrow">
                    <div class="fsrankhead">
                      <span class="fsrankname">${esc(
                          groupLabel(group.key, state.fstatsDim),
                      )}</span>
                      <span class="fsrankmeta">${esc(
                          durationText(group.minutes),
                      )} · ${esc(pctText(group.percent))}</span>
                    </div>
                    <div class="fsrankbar"><i class="${colorClass(
                        group.colorIndex,
                    )}" style="width:${bar.toFixed(1)}%"></i></div>
                  </div>`;
              })
              .join('')
        : `<div class="empty">${esc(tr('No focus in this period'))}</div>`;

    const dimensionSelect = `
      <select class="fsdimselect" id="fstatsDim" aria-label="${esc(
          tr('Group by'),
      )}">
        <option value="list"${
            state.fstatsDim === 'list' ? ' selected' : ''
        }>${esc(tr('List'))}</option>
        <option value="tag"${
            state.fstatsDim === 'tag' ? ' selected' : ''
        }>${esc(tr('Tag'))}</option>
        <option value="task"${
            state.fstatsDim === 'task' ? ' selected' : ''
        }>${esc(tr('Task'))}</option>
      </select>`;

    const tagHint =
        state.fstatsDim === 'tag'
            ? `<p class="hint fsttaghint">${esc(
                  tr('Tags can overlap; percentages use actual focus time, and the ring is normalized to tagged time.'),
              )}</p>`
            : '';

    const fourCards = [
        {
            label: tr("Today's Spirit stones"),
            value: summary.todayStones,
            unit: '',
            sub: sessionsText(summary.todaySessions),
        },
        {
            label: tr('Total Spirit stones'),
            value: summary.totalStones,
            unit: '',
            sub: sessionsText(summary.totalSessions),
        },
        {
            label: tr('Today focus'),
            value: durationText(summary.todayMin),
            unit: '',
            sub: sessionsText(summary.todaySessions),
        },
        {
            label: tr('Total focus'),
            value: durationText(summary.totalMin),
            unit: '',
            sub: sessionsText(summary.totalSessions),
        },
    ]
        .map(
            (card) => `<div class="fstcard">
              <span class="fstlabel">${esc(card.label)}</span>
              <span class="fstvalue">${esc(card.value)}${
                  card.unit ? `<i>${esc(card.unit)}</i>` : ''
              }</span>
              <span class="fstsub">${esc(card.sub)}</span>
            </div>`,
        )
        .join('');

    const years = focusYears(state.focusByDate, today);
    const currentYear = yearOf(today);
    const minYear = years[0] ?? currentYear;
    const maxYear = years.at(-1) ?? currentYear;
    const year = Math.max(
        minYear,
        Math.min(maxYear, Number(state.fstatsYear) || currentYear),
    );
    if (state.fstatsYear !== year) state.fstatsYear = year;
    const options = heatmapOptions(state.focusByDate, year, {
        today,
        didaByDate: state.didaByDate,
    });
    let heatDim = state.fstatsHeatDim;
    let heatValue = state.fstatsHeatValue;
    const validFilter =
        heatDim === 'all' ||
        (options[heatDim] ?? []).some((item) => item.value === heatValue);
    if (!validFilter) {
        heatDim = 'all';
        heatValue = '';
        state.fstatsHeatDim = 'all';
        state.fstatsHeatValue = '';
    }
    const heat = heatmapYear(
        state.focusByDate,
        year,
        { dim: heatDim, value: heatValue },
        { today, didaByDate: state.didaByDate },
    );

    const heatFilter = heatFilterHtml(options, heatDim, heatValue);
    const heatSummary = `${durationText(heat.totalMinutes)} · ${heat.activeDays} ${tr(
        'days',
    )}`;
    const heatEmpty = heat.totalMinutes
        ? ''
        : `<div class="empty fsheatempty">${esc(tr('No focus data'))}</div>`;
    const heatTagHint =
        heatDim === 'tag'
            ? `<p class="hint fsttaghint">${esc(
                  tr('Tags can overlap; the heatmap counts full sessions.'),
              )}</p>`
            : '';

    const legend = ['0', '<30m', '<1h', '<2h', '<4h', '4h+']
        .map(
            (label, level) =>
                `<i class="fsheatsw l${level}" title="${esc(label)}"></i>`,
        )
        .join('');

    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backFocusStats" type="button" aria-label="${esc(
            tr('Back'),
        )}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(tr('Focus Statistics'))}</span>
        <span class="pushspacer"></span>
      </div>

      <div class="fstgrid">${fourCards}</div>

      <div class="card fsdetails">
        <div class="fsdetailhead">
          <span class="fsdetailtitle">${esc(tr('Details'))}</span>
          ${nav}
        </div>
        <div class="fstperiods">${periodTabs}</div>
        <div class="fsdonutwrap">${donutSvg(donut, state.fstatsDim)}</div>
        <div class="fsrankheadline">
          <span>${esc(tr('Focus Ranking'))}</span>
          ${dimensionSelect}
        </div>
        ${tagHint}
        <div class="fsranking">${rankingRows}</div>
      </div>

      <div class="card fsheatcard">
        <div class="fsheathead">
          <span class="fsheattitle">${esc(tr('Year heatmap'))}</span>
          <div class="fsyearnav">
            <button data-fstats-year="-1" type="button" aria-label="${esc(
                tr('Previous year'),
            )}"${year <= minYear ? ' disabled' : ''}>‹</button>
            <span>${year}</span>
            <button data-fstats-year="1" type="button" aria-label="${esc(
                tr('Next year'),
            )}"${year >= maxYear ? ' disabled' : ''}>›</button>
          </div>
        </div>
        <div class="fsheatfilter">
          <select id="fstatsHeat" aria-label="${esc(tr('Heatmap filter'))}">
            ${heatFilter}
          </select>
        </div>
        <div class="fsheatsum">${esc(heatSummary)}</div>
        ${heatmapSvg(heat)}
        ${heatEmpty}
        <div class="fsheatcaption" id="fsHeatCaption">${esc(
            tr('Tap a day'),
        )}</div>
        ${heatTagHint}
        <div class="fsheatlegend">
          <span>${esc(tr('Less'))}</span>${legend}<span>${esc(
              tr('More'),
          )}</span>
        </div>
      </div>`;
}