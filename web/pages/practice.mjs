/**
 * pages/practice.mjs — Practice（滴答已完成任务）页。
 */

import { esc } from '../core/markdown.mjs';
import { soulForTags } from '../core/cultivation.mjs';
import {
    clockMinutes,
    nightText,
    nightValue,
    sleepDuration,
    wakeNightValue,
} from '../core/clock.mjs';
import { focusMinutes, focusMonthMinutes } from '../core/focus-log.mjs';
import {
    state,
    $,
    MONTH,
    WEEKDAY,
    shiftDate,
    didaRules,
    didaSince,
    loadDidaToken,
    didaStatusText,
    focusStatusText,
    tr,
} from '../runtime.mjs';
import { clockTimes } from './clock.mjs';
import { stoneCardHtml } from './stones.mjs';

/** 专注分钟 → 可读时长 */
function durationText(total) {
    const m = Math.max(0, Math.round(Number(total) || 0));
    if (m < 60) return tr('{m}m', { m });
    const h = Math.floor(m / 60);
    const rest = m % 60;
    return rest ? tr('{h}h {m}m', { h, m: rest }) : tr('{h}h', { h });
}

/* ───────────── 起床 / 睡觉 合并折线（修炼页最下方） ───────────── */

/** 一天显示成"一夜"：昨晚入睡（上）→ 今早起床（下），中间填充睡眠时长 */
function nightsOfMonth() {
    const month = state.today.slice(0, 7);
    const [yy, mm] = month.split('-').map(Number);
    const daysInMonth = new Date(yy, mm, 0).getDate();
    const todayDay = Number(state.today.slice(8, 10));
    const nights = [];
    let lastData = 0;

    // 扫完整月：真实使用只会有今天以前的数据；测试数据填到月底时，
    // 横轴也跟着延到最后一个有数据的日子。
    for (let day = 1; day <= daysInMonth; day++) {
        const date = `${month}-${String(day).padStart(2, '0')}`;
        const times = clockTimes(date);

        // 配对"昨晚"的入睡：昨天晚上的记录（late = 次日凌晨补记）优先；
        // 昨天没记，才用今天凌晨的普通记录（旧数据没有 late 标记）
        let bed = '';
        const prev = clockTimes(shiftDate(date, -1));
        if (prev.sleep && (prev.late || clockMinutes(prev.sleep) >= 12 * 60)) {
            bed = prev.sleep;
        } else if (
            !times.late &&
            times.sleep &&
            clockMinutes(times.sleep) < 12 * 60
        ) {
            bed = times.sleep;
        }

        if (!bed && !times.wake) continue;
        lastData = day;
        nights.push({
            date,
            bed,
            wake: times.wake,
            bedValue: bed ? nightValue(bed) : null,
            wakeValue: times.wake ? wakeNightValue(times.wake) : null,
            span: bed && times.wake ? sleepDuration(times.wake, bed) : null,
        });
    }

    return {
        month,
        endDay: Math.min(daysInMonth, Math.max(todayDay, lastData)),
        nights,
    };
}

function dayLabel(date) {
    const [, m, d] = date.split('-').map(Number);
    return state.prefs.lang === 'zh'
        ? `${m}月${d}日`
        : `${MONTH[m - 1]} ${d}`;
}

/** 一晚的 tooltip：上一行日期（昨天 → 今天），下一行时间 + 睡眠时长 */
function nightDetail(night) {
    if (!night.bed) return night.wake ?? '';
    if (!night.wake) return night.bed;
    const span = night.span;
    return `${night.bed} → ${night.wake}\n${
        span ? tr('Slept {duration}', { duration: durationText(span) }) : ''
    }`.trim();
}

/** 两条线 + 中间填充；纵轴是按"夜"排的时钟刻度，晚上在上、早上在下 */
function sleepChart({ nights, endDay }) {
    const W = 340;
    const H = 190;
    const LEFT = 42;
    const RIGHT = 10;
    const TOP = 10;
    const BOTTOM = H - 18;
    const spanX = Math.max(1, endDay - 1);
    const x = (date) => {
        const day = Number(date.slice(8, 10));
        return LEFT + ((day - 1) / spanX) * (W - LEFT - RIGHT);
    };

    const values = [];
    for (const n of nights) {
        if (n.bedValue != null) values.push(n.bedValue);
        if (n.wakeValue != null) values.push(n.wakeValue);
    }
    const bedNights = nights.filter((n) => n.bedValue != null);
    const wakeNights = nights.filter((n) => n.wakeValue != null);

    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = 20;
    // 纵轴上端至少画到 23:00：睡觉时间再晚也压在 0:00 上方，不会和起床线交叉；
    // 有更早的入睡（比如 22:00）时上端跟着继续往上。
    const NIGHT_TOP = 11 * 60; // 23:00 在夜轴上的值
    // 纵轴值以中午为 0 点；起床过了中午会排在 1440 之后，上限跟着放宽
    const AXIS_MAX = 1440 + 12 * 60;
    let lo = Math.max(0, Math.floor((min - pad) / 30) * 30);
    if (bedNights.length) lo = Math.min(lo, NIGHT_TOP);
    let hi = Math.min(AXIS_MAX, Math.ceil((max + pad) / 30) * 30);
    if (hi - lo < 120) hi = Math.min(AXIS_MAX, lo + 120);
    const y = (v) => TOP + ((v - lo) / (hi - lo)) * (BOTTOM - TOP);

    const pathOf = (list, key) =>
        list
            .map(
                (n, i) =>
                    `${i === 0 ? 'M' : 'L'}${x(n.date).toFixed(1)} ${y(
                        n[key],
                    ).toFixed(1)}`,
            )
            .join(' ');

    // 两条线都有的连续段才填色；单天没有横向宽度，不画
    let band = '';
    let run = [];
    const flush = () => {
        if (run.length >= 2) {
            const top = run.map(
                (n) =>
                    `${x(n.date).toFixed(1)} ${y(n.bedValue).toFixed(1)}`,
            );
            const bottom = run
                .slice()
                .reverse()
                .map(
                    (n) =>
                        `${x(n.date).toFixed(1)} ${y(n.wakeValue).toFixed(1)}`,
                );
            band += `M${top[0]}L${top.slice(1).join('L')}L${bottom.join('L')}Z`;
        }
        run = [];
    };
    for (const n of nights) {
        if (n.bedValue != null && n.wakeValue != null) run.push(n);
        else flush();
    }
    flush();

    let body = '';
    if (band) body += `<path class="sleepband" d="${band}"/>`;
    if (bedNights.length) {
        body += `<path class="wline bed" d="${pathOf(
            bedNights,
            'bedValue',
        )}"/>`;
        body += bedNights
            .map(
                (n) =>
                    `<circle class="wdot bed" cx="${x(n.date).toFixed(
                        1,
                    )}" cy="${y(n.bedValue).toFixed(1)}" r="2.2"/>`,
            )
            .join('');
    }
    if (wakeNights.length) {
        body += `<path class="wline wake" d="${pathOf(
            wakeNights,
            'wakeValue',
        )}"/>`;
        body += wakeNights
            .map(
                (n) =>
                    `<circle class="wdot wake" cx="${x(n.date).toFixed(
                        1,
                    )}" cy="${y(n.wakeValue).toFixed(1)}" r="2.2"/>`,
            )
            .join('');
    }

    // 2 小时一根横线；刻度取晚上/凌晨的整点，首尾补上轴端点
    // （离整点太近的端点不补，避免两个刻度文字叠在一起）
    let ticks = [];
    for (let v = Math.ceil(lo / 120) * 120; v <= hi; v += 120) ticks.push(v);
    for (const v of [lo, hi]) {
        if (!ticks.includes(v) && ticks.every((t) => Math.abs(t - v) >= 45)) {
            ticks.push(v);
        }
    }
    ticks.sort((a, b) => a - b);
    if (ticks.length < 2) ticks = [lo, (lo + hi) / 2, hi];
    const grid = ticks
        .map(
            (v) =>
                `<line class="ygrid" x1="${LEFT}" y1="${y(v).toFixed(
                    1,
                )}" x2="${W - RIGHT}" y2="${y(v).toFixed(1)}"/>` +
                `<text class="ytick" x="${LEFT - 6}" y="${(
                    y(v) + 3.5
                ).toFixed(1)}" text-anchor="end">${nightText(v)}</text>`,
        )
        .join('');

    const xDays = [...new Set([1, 10, 20, endDay])].filter(
        (d) => d <= endDay,
    );
    const xTicks = xDays
        .map((d) => {
            const date = `${state.today.slice(0, 7)}-${String(d).padStart(
                2,
                '0',
            )}`;
            const anchor =
                d === 1 && d !== endDay
                    ? 'start'
                    : d === endDay && d !== 1
                      ? 'end'
                      : 'middle';
            return `<text class="ctick" x="${x(date).toFixed(
                1,
            )}" y="${H - 3}" text-anchor="${anchor}">${d}</text>`;
        })
        .join('');

    const detail = {};
    const title = {};
    const points = nights.map((n) => {
        const yValue =
            n.bedValue != null && n.wakeValue != null
                ? (n.bedValue + n.wakeValue) / 2
                : n.bedValue ?? n.wakeValue;
        detail[n.date] = nightDetail(n);
        title[n.date] = `${dayLabel(shiftDate(n.date, -1))} → ${dayLabel(
            n.date,
        )}`;
        return {
            d: n.date,
            v: n.span ?? 0,
            x: +x(n.date).toFixed(1),
            y: +y(yValue).toFixed(1),
        };
    });

    const label = tr('Sleep & wake-up');
    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        label,
    )}" data-chart="${esc(
        JSON.stringify({ h: H, unit: '', points, detail, title }),
    )}">${grid}${body}${xTicks}</svg>`;
}

function clockSection() {
    const data = nightsOfMonth();
    if (data.nights.length === 0) return '';

    const m = Number(data.month.slice(5, 7));
    const y = Number(data.month.slice(0, 4));
    const thisYear = Number(state.today.slice(0, 4));
    const monthLabel = `${MONTH[m - 1]}${y === thisYear ? '' : ` ${y}`}`;

    // 本月平均（只算有这一项数据的夜晚）
    const avg = (key) => {
        const list = data.nights.filter((n) => n[key] != null);
        return list.length
            ? list.reduce((sum, n) => sum + n[key], 0) / list.length
            : null;
    };
    const wakeAvg = avg('wakeValue');
    const bedAvg = avg('bedValue');
    const spanAvg = avg('span');
    const stat = (label, value) =>
        `<span class="clockstat"><i>${esc(tr(label))}</i><b>${esc(
            value,
        )}</b></span>`;
    const stats = [
        stat(
            'Avg wake-up',
            wakeAvg == null ? '—' : nightText(Math.round(wakeAvg)),
        ),
        stat('Avg sleep', bedAvg == null ? '—' : nightText(Math.round(bedAvg))),
        stat(
            'Avg duration',
            spanAvg == null ? '—' : durationText(Math.round(spanAvg)),
        ),
    ].join('');

    return `
      <div class="section">${esc(tr('Sleep & wake-up'))} · ${esc(
          monthLabel,
      )}</div>
      <div class="card clockchartcard">
        <div class="clockcharthead">
          <span class="clockstats">${stats}</span>
          <span class="clocklegend">
            <span><i class="sleep"></i>${esc(tr('Sleep time'))}</span>
            <span><i class="wake"></i>${esc(tr('Wake-up time'))}</span>
          </span>
        </div>
        ${sleepChart({ nights: data.nights, endDay: data.endDay })}
      </div>`;
}

/* ───────────── 专注 7 日图：分钟柱 + 有映射任务量折线 ───────────── */

/**
 * 柱和线各占一条带子：任务折线的最低点也高于最高柱，任何数值都不会相交。
 * 悬停数据点看当天任务；有映射的用绿色，未映射的用灰色。
 */
function focusWeekChart({ days, minutes, tasksByDay }) {
    const W = 340;
    const H = 150;
    const LEFT = 10;
    const RIGHT = 10;
    const BASE = 116;
    const BAR_MAX = 52;
    const LINE_TOP = 10;
    const LINE_BOTTOM = 46; // 最高柱顶 = 64，和折线最低点留 18px
    const spanX = Math.max(1, days.length - 1);
    const x = (i) => LEFT + (i / spanX) * (W - LEFT - RIGHT);

    const focusMax = Math.max(1, ...minutes);
    const mapped = days.map(
        (d) => tasksByDay[d].filter((t) => t.on).length,
    );
    const taskMax = Math.max(1, ...mapped);
    const barW = 18;
    const yTask = (n) =>
        LINE_BOTTOM - (n / taskMax) * (LINE_BOTTOM - LINE_TOP);

    const heights = minutes.map((m) =>
        m > 0 ? Math.max(4, (m / focusMax) * BAR_MAX) : 0,
    );
    const bars = days
        .map((d, i) => {
            if (!heights[i]) return '';
            return `<rect class="fbar${d === state.today ? ' today' : ''}" x="${(
                x(i) -
                barW / 2
            ).toFixed(1)}" y="${(BASE - heights[i]).toFixed(
                1,
            )}" width="${barW}" height="${heights[i].toFixed(
                1,
            )}" rx="4"/>`;
        })
        .join('');
    const barLabels = days
        .map((d, i) =>
            heights[i]
                ? `<text class="fval" x="${x(i).toFixed(1)}" y="${(
                      BASE -
                      heights[i] -
                      4
                  ).toFixed(1)}" text-anchor="middle">${minutes[i]}</text>`
                : '',
        )
        .join('');

    const taskPoints = days.map((d, i) => ({
        d,
        v: mapped[i],
        x: +x(i).toFixed(1),
        y: +yTask(mapped[i]).toFixed(1),
    }));
    const line = taskPoints
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`)
        .join(' ');
    const dots = taskPoints
        .map(
            (p) =>
                `<circle class="ftaskdot" cx="${p.x}" cy="${p.y}" r="2.6"/>`,
        )
        .join('');

    const xTicks = days
        .map((d, i) => {
            const [y, m, day] = d.split('-').map(Number);
            const dow = new Date(y, m - 1, day).getDay();
            return `<text class="ctick" x="${x(i).toFixed(
                1,
            )}" y="${H - 4}" text-anchor="middle">${WEEKDAY[dow]}</text>`;
        })
        .join('');

    const detail = {};
    const title = {};
    const rows = {};
    days.forEach((d, i) => {
        const list = tasksByDay[d];
        const done = list.filter((t) => t.on).length;
        title[d] = dayLabel(d);
        detail[d] =
            list.length > 0
                ? tr('Focus {duration} · Tasks {done}/{total}', {
                      duration: durationText(minutes[i]),
                      done,
                      total: list.length,
                  })
                : tr('Focus {duration} · No completed tasks', {
                      duration: durationText(minutes[i]),
                  });
        rows[d] = list;
    });

    const label = tr('Focus · last 7 days');
    return `<svg class="wchart focuschart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        label,
    )}" data-chart="${esc(
        JSON.stringify({
            h: H,
            unit: '',
            points: taskPoints,
            detail,
            title,
            rows,
        }),
    )}">
      <line class="fbase" x1="${LEFT}" y1="${BASE}" x2="${
          W - RIGHT
      }" y2="${BASE}"/>
      ${bars}
      <path class="ftaskline" d="${line}"/>
      ${dots}
      ${barLabels}
      ${xTicks}
    </svg>`;
}

export function renderPractice() {
    const rules = didaRules();
    const connected = !!loadDidaToken();
    const since = didaSince();
    const today = state.didaByDate.get(state.today) ?? [];
    const counted = today.filter((t) => soulForTags(t.tags, rules));
    const uncounted = today.filter((t) => !soulForTags(t.tags, rules));

    const focusToday = state.focusByDate.get(state.today) ?? [];
    const focusTodayMin = focusMinutes(focusToday);
    const focusMonthMin = focusMonthMinutes(
        state.focusByDate,
        state.today.slice(0, 7),
    );
    const focusPomo = focusToday.filter((e) => e.type === 'pomodoro').length;
    const focusTiming = focusToday.filter((e) => e.type === 'timing').length;

    // 最近 7 天：专注和任务 XP 两张图共用
    const days = [];
    for (let i = 6; i >= 0; i--) days.push(shiftDate(state.today, -i));
    const focusWeekMin = days.map((d) =>
        focusMinutes(state.focusByDate.get(d) ?? []),
    );

    if (state.habits.length === 0) {
        $('view').innerHTML =
            '<div class="card"><div class="empty">' + tr('No habits') + '</div></div>';
        return;
    }

    const status = `
      <div class="prstatusrow">
        <p class="hint prstatus" id="dida-status">${esc(
            state.mode === 'preview'
                ? tr('Preview · sample Dida data')
                : didaStatusText(),
        )}</p>
        <button class="prrefresh" id="didaSync" type="button"
                aria-label="${esc(tr('Sync Dida'))}"${
                    state.didaBusy || state.focusBusy ? ' disabled' : ''
                }>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>
          </svg>
        </button>
      </div>`;

    const row = (t) => {
        const soul = soulForTags(t.tags, rules);
        const tags = t.tags.length > 0 ? t.tags.join(' · ') : tr('no tag');
        const meta = [tags, soul || tr('not counted'), t.time]
            .filter(Boolean)
            .join(' · ');
        return `
        <div class="prrow${soul ? '' : ' muted'}">
          <span class="prdot${soul ? ' on' : ''}"></span>
          <span class="prmain">
            <span class="prtitle">${esc(t.name)}</span>
            <span class="prmeta">${esc(meta)}</span>
          </span>
          <span class="prgain">${soul ? '+5' : '0'}</span>
        </div>`;
    };

    const todayCard =
        today.length > 0
            ? `<div class="card prlist">${counted.map(row).join('')}${uncounted
                  .map(row)
                  .join('')}</div>`
            : `<div class="card prempry"><div class="empty">${
                  connected
                      ? esc(tr('Complete a tagged task in Dida, then come back.'))
                      : esc(tr('Connect Dida in Settings to turn completed tasks into XP.'))
              }</div>${
                  connected
                      ? ''
                      : `<div class="savebar"><button class="savebtn" id="didaSettings">${esc(tr('Open Settings'))}</button></div>`
              }</div>`;

    const focusRows = focusToday.length
        ? focusToday
              .map((e) => {
                  const label = e.tasks.join(' · ') || e.note || tr('Focus');
                  const meta = [
                      e.type === 'pomodoro' ? tr('Pomodoro') : tr('Timing'),
                      e.tasks.length > 0 && e.note ? e.note : '',
                  ]
                      .filter(Boolean)
                      .join(' · ');
                  const time =
                      e.start && e.end ? `${e.start}–${e.end}` : e.start || '';
                  return `
        <div class="focusrow">
          <span class="focustime">${esc(time)}</span>
          <span class="focusmain">
            <span class="focustitle">${esc(label)}</span>
            <span class="focusmetaline">${esc(meta)}</span>
          </span>
          <span class="focusmin">${esc(durationText(e.min))}</span>
        </div>`;
              })
              .join('')
        : `<div class="empty focusempty">${esc(
              connected
                  ? tr('No focus sessions yet')
                  : tr('Connect Dida in Settings to sync focus time.'),
          )}</div>${
              connected
                  ? ''
                  : `<div class="savebar"><button class="savebtn" id="focusSettings">${esc(tr('Open Settings'))}</button></div>`
          }`;

    const focusSplit = [
        focusPomo ? `${tr('Pomodoro')} ${focusPomo}` : '',
        focusTiming ? `${tr('Timing')} ${focusTiming}` : '',
    ]
        .filter(Boolean)
        .join(' · ');

    // 最近 7 天：专注分钟柱 + 有映射任务量折线
    const tasksByDay = {};
    for (const d of days) {
        const list = since && d < since ? [] : (state.didaByDate.get(d) ?? []);
        tasksByDay[d] = list.map((t) => ({
            text: [t.time, t.name].filter(Boolean).join(' '),
            on: !!soulForTags(t.tags, rules),
        }));
    }

    const focusWeek = `
      <div class="focusweek">
        <div class="focusweekhead">
          <span>${esc(tr('Focus · last 7 days'))}</span>
          <span class="focuslegend">
            <span><i class="lgbar"></i>${esc(tr('min'))}</span>
            <span><i class="lgline"></i>${esc(tr('Tasks'))}</span>
          </span>
        </div>
        ${focusWeekChart({ days, minutes: focusWeekMin, tasksByDay })}
      </div>`;

    const focusCard = `
      <div class="card focuscard">
        <div class="focushead">
          <span class="focustotal">${esc(durationText(focusTodayMin))}<i>${esc(tr('Today focus'))}</i></span>
          <span class="focuscount">${
              focusToday.length
                  ? esc(
                        focusToday.length === 1
                            ? tr('1 session')
                            : tr('{n} sessions', {
                                  n: focusToday.length,
                              }),
                    )
                  : ''
          }</span>
        </div>
        ${focusSplit ? `<div class="focussplit">${esc(focusSplit)}</div>` : ''}
        ${focusRows}
        ${focusWeek}
        <div class="focusfoot">
          <span>${esc(tr('This month'))} ${esc(durationText(focusMonthMin))}</span>
          <span id="focus-status">${esc(focusStatusText())}</span>
        </div>
      </div>`;

    $('view').innerHTML = `
      ${clockSection()}
      ${status}
      ${focusCard}
      ${stoneCardHtml()}
      <div class="section">${esc(tr('Today'))}</div>
      ${todayCard}
    `;
}

