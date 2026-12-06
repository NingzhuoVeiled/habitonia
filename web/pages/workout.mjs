/**
 * pages/workout.mjs — Workout 页、体重卡、训练热力图、单个动作统计页。
 */

import { parse, ensureDay, setEntry, findEntry } from '../core/habit-log.mjs';
import { esc } from '../core/markdown.mjs';
import { historyCellHtml, historyCellText } from '../core/history-cell.mjs';
import {
    canonicalName,
    exerciseByName,
    normalizeExercises,
    orderColumns,
    parseExerciseNumber,
    splitReps,
    stripUnitSuffix,
    withUnitSuffix,
} from '../core/workout-config.mjs';
import { findHabitByName } from '../core/habit-config.mjs';
import {
    state,
    $,
    MONTH,
    WEEKDAY,
    DEFAULT_EXERCISES,
    todayISO,
    shiftDate,
    monthBefore,
    stripUnit,
    habitDone,
    refreshDerived,
    render,
    renderStatus,
    flash,
    tr,
} from '../runtime.mjs';

/** 训练页显示哪些动作：由设置里的 workout.exercises 决定（统一成 {name,type,aliases}） */
export function configuredExercises() {
    const list = normalizeExercises(state.config?.workout?.exercises);
    return list.length > 0 ? list : normalizeExercises(DEFAULT_EXERCISES);
}

/**
 * 今天的行：动作来自配置，数值来自今天的记录。
 * 抗阻动作一行一组（weight + reps），没记录时留一条空组。
 */
export function seedRows() {
    const todaySession = state.sessions.find((s) => s.date === state.today);
    const items = todaySession?.items ?? [];
    const exercises = configuredExercises();

    // 记录里的名字可能还是改名前的老名字，按现名归组；同一动作可以有多行（多组）
    const done = new Map();
    for (const it of items) {
        const key = canonicalName(exercises, it.name);
        if (!done.has(key)) done.set(key, []);
        done.get(key).push(it);
    }

    const rows = exercises.map((e) => {
        const list = done.get(e.name) ?? [];
        if (e.type === 'simple') {
            const last = list.at(-1);
            return {
                name: e.name,
                type: e.type,
                unit: e.unit,
                // 单字段动作把单位存在配置里、写进 md 的值里，输入框只显示数字
                reps: stripUnitSuffix(last?.reps ?? '', e.unit),
            };
        }
        const sets = list.flatMap((it) =>
            splitReps(it.reps ?? '', stripUnit(it.weight ?? '')),
        );
        return {
            name: e.name,
            type: e.type,
            unit: e.unit,
            sets: sets.length > 0 ? sets : [{ weight: '', reps: '' }],
        };
    });

    // 今天记录里有、但配置里已经删掉的动作，也显示出来，别把数据藏了
    const known = new Set(exercises.flatMap((e) => [e.name, ...e.aliases]));
    const seen = new Set(rows.map((r) => r.name));
    for (const [key, list] of done) {
        if (known.has(key) || seen.has(key)) continue;
        seen.add(key);
        rows.push({
            name: key,
            type: 'weighted',
            unit: '',
            sets: list.flatMap((it) =>
                splitReps(it.reps ?? '', stripUnit(it.weight ?? '')),
            ),
        });
    }

    return rows;
}

/* 抗阻动作每一组右侧的复制 / 新增按钮 */
const COPY_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"
     stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <rect x="9" y="9" width="11" height="11" rx="2.5"/>
  <path d="M5 15V5.5A2.5 2.5 0 0 1 7.5 3H17"/>
</svg>`;
const PLUS_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
     stroke-linecap="round" aria-hidden="true">
  <path d="M12 5v14M5 12h14"/>
</svg>`;

function setFilled(set) {
    return !!String(set?.weight ?? '').trim() || !!String(set?.reps ?? '').trim();
}

/* ───────────── 体重 ───────────── */

/** 从 habit 月文件里取所有带 weight 字段的条目（record weight） */
export function weightPoints() {
    const byDate = new Map();
    for (const text of Object.values(state.months)) {
        for (const e of parse(text).entries) {
            const tok = e.tokens.find((t) => t.key === 'weight');
            if (!tok) continue;
            const v = Number.parseFloat(String(tok.value).replace(/kg/i, ''));
            if (!Number.isFinite(v) || v <= 0) continue;
            byDate.set(e.date, v); // 同一天有多条时保留最后一条
        }
    }
    return [...byDate.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([date, value]) => ({ date, value }));
}

export function weightIndexAt(ev) {
    const svg = ev.target.closest?.('.wchart');
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return null;

    const x = ((ev.clientX - rect.left) / rect.width) * 340;
    const n = state.weightPoints.length;
    if (n === 0) return null;
    if (n === 1) return 0;

    const step = (340 - 28) / (n - 1);
    const i = Math.round((x - 14) / step);
    return Math.max(0, Math.min(n - 1, i));
}

export function weightSvg(points) {
    const W = 340;
    const H = 96;
    const P = 14;
    const vs = points.map((p) => p.value);
    const min = Math.min(...vs);
    const max = Math.max(...vs);
    const span = max - min || 1;
    const n = points.length;
    const x = (i) => (n === 1 ? W / 2 : P + (i * (W - P * 2)) / (n - 1));
    const y = (v) => H - P - ((v - min) / span) * (H - P * 2);

    const picked = state.weightPick
        ? points.findIndex((p) => p.date === state.weightPick)
        : -1;

    const line = points
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`)
        .join(' ');
    const area =
        n > 1
            ? `${line} L${x(n - 1).toFixed(1)} ${H - P} L${x(0).toFixed(1)} ${H - P} Z`
            : '';
    const chart = {
        h: H,
        unit: 'kg',
        points: points.map((p, i) => ({
            d: p.date,
            v: p.value,
            x: +x(i).toFixed(1),
            y: +y(p.value).toFixed(1),
        })),
    };

    return `
      <svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend"
           data-chart="${esc(JSON.stringify(chart))}">
        ${area ? `<path class="warea" d="${area}"/>` : ''}
        <path class="wline" d="${line}"/>
        <circle class="wdot" cx="${x(n - 1).toFixed(1)}" cy="${y(points[n - 1].value).toFixed(1)}" r="3.4"/>
        ${picked >= 0 ? `<circle class="wpickdot" cx="${x(picked).toFixed(1)}" cy="${y(points[picked].value).toFixed(1)}" r="5.5"/>` : ''}
      </svg>`;
}

export function shortDate(iso) {
    const [, m, d] = iso.split('-').map(Number);
    if (state.prefs.lang === 'zh') return `${m}月${d}日`;
    return `${MONTH[m - 1]} ${d}`;
}

/* ───────────── 图表 tooltip（手指滑动 / 鼠标悬停） ───────────── */

let chartTipTimer = 0;

function chartOf(svg) {
    if (svg.__chart !== undefined) return svg.__chart;
    try {
        svg.__chart = JSON.parse(svg.dataset.chart ?? '');
    } catch {
        svg.__chart = null;
    }
    return svg.__chart;
}

function clearChartCursor() {
    for (const el of document.querySelectorAll('.chartcursor')) el.remove();
}

export function hideChartTip() {
    clearTimeout(chartTipTimer);
    const tip = $('charttip');
    if (tip) tip.hidden = true;
    clearChartCursor();
}

/** 手指抬起后多留 4 秒，方便看清数值 */
export function armChartTipHide() {
    clearTimeout(chartTipTimer);
    chartTipTimer = setTimeout(hideChartTip, 4000);
}

export function showChartTip(svg, ev) {
    const data = chartOf(svg);
    const tip = $('charttip');
    if (!data?.points?.length || !tip) return;

    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const W = svg.viewBox?.baseVal?.width || 340;
    const px = ((ev.clientX - rect.left) / rect.width) * W;

    let point = data.points[0];
    for (const p of data.points) {
        if (Math.abs(p.x - px) < Math.abs(point.x - px)) point = p;
    }

    const detail = data.detail?.[point.d];
    const second = data.second?.find((p) => p.d === point.d);
    const title = data.title?.[point.d] ?? shortDate(point.d);
    const rows = data.rows?.[point.d] ?? [];
    const shownRows = rows.slice(0, 8);
    const extra = rows.length - shownRows.length;
    const hasOn = rows.some((r) => r.on);
    const hasOff = rows.some((r) => !r.on);
    const rowsHtml = rows.length
        ? `<span class="charttiprows">${shownRows
              .map(
                  (r) =>
                      `<span class="charttiprow${r.on ? ' on' : ' off'}"><i></i><span class="charttiprowname">${esc(
                          r.text,
                      )}</span></span>`,
              )
              .join('')}${
              extra > 0
                  ? `<span class="charttiprow off"><i></i><span class="charttiprowname">${esc(
                        tr('+{n} more', { n: extra }),
                    )}</span></span>`
                  : ''
          }</span>`
        : '';
    const legendHtml =
        hasOn && hasOff
            ? `<span class="charttiplegend"><span><i class="on"></i>${esc(
                  tr('counted'),
              )}</span><span><i></i>${esc(tr('not counted'))}</span></span>`
            : '';
    tip.innerHTML = `<b>${esc(title)}</b><span>${esc(
        detail || `${fmtNum(point.v)}${data.unit ?? ''}`,
    )}</span>${rowsHtml}${legendHtml}${
        second ? `<i>${esc(tr('Weight'))} ${esc(fmtNum(second.v))}kg</i>` : ''
    }`;
    tip.hidden = false;

    const nodeLeft = rect.left + (point.x / W) * rect.width;
    const top = rect.top + (point.y / data.h) * rect.height;
    // 靠近左右边界时把提示框往图中间挪，虚线仍然指着节点
    const inset = Math.min(rect.width * 0.28, 120);
    let left = nodeLeft;
    if (left < rect.left + inset) left = rect.left + inset;
    else if (left > rect.right - inset) left = rect.right - inset;
    const half = Math.max(50, tip.offsetWidth / 2);
    tip.style.left = `${Math.max(half + 8, Math.min(window.innerWidth - half - 8, left))}px`;
    tip.style.top = `${Math.max(8, top)}px`;
    tip.style.transform =
        top < 96 ? 'translate(-50%, 14px)' : 'translate(-50%, -115%)';

    clearChartCursor();
    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('class', 'chartcursor');
    g.innerHTML = `<line x1="${point.x}" y1="0" x2="${point.x}" y2="${data.h}"/><circle cx="${point.x}" cy="${point.y}" r="4"/>${
        second ? `<circle class="c2" cx="${point.x}" cy="${second.y}" r="3"/>` : ''
    }`;
    svg.appendChild(g);
    clearTimeout(chartTipTimer);
}

const sessionsWord = (n) =>
    n === 1 ? tr('1 session') : tr('{n} sessions', { n });
const exercisesWord = (n) =>
    n === 1 ? tr('1 exercise') : tr('{n} exercises', { n });

export function renderWeightCard() {
    const points = weightPoints();
    state.weightPoints = points;
    const last = points.at(-1);
    const prev = points.at(-2);
    const picked = state.weightPick
        ? points.find((p) => p.date === state.weightPick)
        : null;

    if (state.weightEditing) {
        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('Weight'))}</span>
          <span class="wdate">${esc(tr('Today'))}</span>
        </div>
        <div class="weightentry">
          <input id="weightInput" inputmode="decimal" value="${last ? last.value : ''}" placeholder="70.6" aria-label="${esc(tr('Weight in kg'))}">
          <span class="unit">kg</span>
          <button class="savebtn small" id="saveWeight">${esc(tr('Save'))}</button>
          <button class="editbtn muted" id="cancelWeight">${esc(tr('Cancel'))}</button>
        </div>
      </div>`;
    }

    let delta = '';
    if (last && prev) {
        const d = last.value - prev.value;
        const sign = d > 0 ? '+' : d < 0 ? '−' : '±';
        delta = `<span class="wdelta">${sign}${Math.abs(d).toFixed(1)}</span>`;
    }

    return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('Weight'))}</span>
          <button class="editbtn" id="recordWeight">${esc(tr('Record'))}</button>
        </div>
        <div class="weightbody">
          ${
              last
                  ? `<div class="wvalue">${last.value}<span class="wunit">kg</span>${delta}</div>
                     ${points.length > 1 ? weightSvg(points) : ''}
                     <div class="wcaption">${
                         picked
                             ? `${shortDate(picked.date)} · ${picked.value} kg`
                             : `${shortDate(points[0].date)} – ${shortDate(last.date)} · ${points.length} ${esc(tr('records'))}`
                     }</div>`
                  : `<div class="empty">${esc(tr('No weight yet'))}</div>`
          }
        </div>
      </div>`;
}

export function recordWeight(value) {
    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    const num = Number.parseFloat(String(value).replace(/kg/i, ''));

    if (!Number.isFinite(num) || num <= 0) {
        flash(tr('Enter a valid weight'), true);
        return;
    }

    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [{ name: 'record weight' }],
    });

    text = setEntry(text, {
        date: state.today,
        name: 'record weight',
        checked: true,
        valueKey: 'weight',
        value: `${num}kg`,
    });

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    state.weightEditing = false;
    state.weightPick = null;
    renderWorkout();
    renderStatus();
}

/* ───────────── 训练月度热力图 ───────────── */

/** 从最早一次训练到本月，逐月，新的在后 */
export function workoutMonths() {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const s of state.sessions) {
        const m = s.date.slice(0, 7);
        if (m < first) first = m;
    }
    const out = [cur];
    let m = cur;
    while (m > first && out.length < 240) {
        m = monthBefore(m);
        out.unshift(m);
    }
    return out;
}

export function sessionCounts(month) {
    const map = new Map();
    for (const s of state.sessions) {
        if (s.date.slice(0, 7) !== month) continue; // 一天练了几个动作就是几
        map.set(s.date, s.items.length);
    }
    return map;
}

export function renderTrainingCard() {
    const months = workoutMonths();
    const cur = state.today.slice(0, 7);
    if (!state.woMonth || !months.includes(state.woMonth)) state.woMonth = cur;
    const month = state.woMonth;

    const [y, m] = month.split('-').map(Number);
    const total = new Date(y, m, 0).getDate();
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 周一开始
    const counts = sessionCounts(month);
    const max = Math.max(1, ...counts.values());
    // 体重记在 habit 月文件的 [weight::] 上；和训练同一天时一起显示
    const weights = new Map(weightPoints().map((p) => [p.date, p.value]));

    const cells = [];
    for (let i = 0; i < lead; i++) cells.push('<span class="wocell"></span>');
    for (let d = 1; d <= total; d++) {
        const date = `${month}-${String(d).padStart(2, '0')}`;
        const n = counts.get(date) ?? 0;
        // 深浅按当月最满的一天做基准，这样练一个动作的一天也看得出来
        const lvl = n === 0 ? 0 : Math.max(1, Math.round((n / max) * 5));
        const cls = [
            'wocell',
            lvl ? `l${lvl}` : '',
            date > state.today ? 'future' : '',
            date === state.today ? 'today' : '',
        ]
            .filter(Boolean)
            .join(' ');
        const weight = weights.get(date);
        cells.push(
            `<span class="${cls}"><span class="woday">${d}</span><span class="woweight">${
                weight !== undefined ? weight : ''
            }</span></span>`,
        );
    }
    while (cells.length % 7 !== 0) cells.push('<span class="wocell"></span>');

    const idx = months.indexOf(month);
    const sessions = counts.size;
    const exercises = [...counts.values()].reduce((a, b) => a + b, 0);
    const sameYear = y === Number(state.today.slice(0, 4));
    const label = `${MONTH[m - 1]}${sameYear ? '' : ` ${y}`}`;
    const caption =
        sessions === 0
            ? tr('No training this month')
            : `${sessionsWord(sessions)} · ${exercisesWord(exercises)}`;

    return `
      <div class="card wocard">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('Training'))}</span>
          <div class="womonth">
            <button class="wobtn" data-wo="-1" aria-label="${esc(tr('Previous month'))}"${idx <= 0 ? ' disabled' : ''}>‹</button>
            <span class="wolabel">${label}</span>
            <button class="wobtn" data-wo="1" aria-label="${esc(tr('Next month'))}"${idx >= months.length - 1 ? ' disabled' : ''}>›</button>
          </div>
        </div>
        <div class="wobody">
          <div class="woweek">${(state.prefs.lang === 'zh'
              ? ['一', '二', '三', '四', '五', '六', '日']
              : ['M', 'T', 'W', 'T', 'F', 'S', 'S']
          )
              .map((d) => `<span>${d}</span>`)
              .join('')}</div>
          <div class="wogrid">${cells.join('')}</div>
          <div class="wocap">${caption}</div>
        </div>
      </div>`;
}

export function renderWorkout() {
    hideChartTip();
    const exercises = configuredExercises();
    const rowsHtml = state.rows
        .map((r, i) => {
            if (r.type === 'simple') {
                return `
      <div class="wrow">
        <div class="wrow-slide">
          <button class="wname namebtn" data-ex-stat="${esc(r.name)}"
                  aria-label="${esc(tr('Stats for {name}', { name: r.name }))}">${esc(r.name)}</button>
          <input class="win s" data-i="${i}" data-k="reps"
                 value="${esc(r.reps ?? '')}" placeholder="—"
                 aria-label="${esc(tr('Value'))}">
          ${r.unit ? `<span class="unit">${esc(r.unit)}</span>` : ''}
        </div>
      </div>`;
            }

            return (r.sets ?? [])
                .map((set, s) => {
                    const filled = setFilled(set);
                    return `
      <div class="wrow${s > 0 ? ' wsubset' : ''}">
        <div class="wrow-slide">
          ${
              s === 0
                  ? `<button class="wname namebtn" data-ex-stat="${esc(r.name)}"
                             aria-label="${esc(tr('Stats for {name}', { name: r.name }))}">${esc(r.name)}</button>`
                  : `<span class="wsetno" aria-label="${esc(tr('Set {n}', { n: s + 1 }))}">${s + 1}</span>`
          }
          <input class="win w" data-i="${i}" data-s="${s}" data-k="weight" inputmode="decimal"
                 value="${esc(set.weight ?? '')}" placeholder="—" aria-label="${esc(tr('Weight in kg'))}">
          <span class="unit">kg</span>
          <input class="win r" data-i="${i}" data-s="${s}" data-k="reps"
                 value="${esc(set.reps ?? '')}" placeholder="—" aria-label="${esc(tr('Reps'))}">
          <button class="wact" data-wcopy="${i}:${s}" type="button"
                  aria-label="${esc(tr('Copy this set'))}"${filled ? '' : ' disabled'}>${COPY_ICON}</button>
          <button class="wact" data-wadd="${i}:${s}" type="button"
                  aria-label="${esc(tr('Add an empty set below'))}"${filled ? '' : ' disabled'}>${PLUS_ICON}</button>
        </div>
      </div>`;
                })
                .join('');
        })
        .join('');

    const body =
        state.rows.length === 0
            ? `<div class="empty">${esc(tr('No exercises yet — add them in Settings'))}</div>`
            : rowsHtml;

    $('view').innerHTML = `
      ${renderWeightCard()}
      <div id="wtrain">${renderTrainingCard()}</div>
      <div class="section">${esc(tr('Today'))}</div>
      <div class="card">${body}</div>
      <div id="whistory">${historyBlockHtml()}</div>
    `;

}

const HISTORY_WINDOW_MONTHS = 6;
let historyAll = false;
let historyTimer = 0;

/** 默认窗口的起点：当月往前 6 个月的 1 号 */
function historyCutoff() {
    const [y, m] = state.today.split('-').map(Number);
    const d = new Date(y, m - 1 - HISTORY_WINDOW_MONTHS, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function visibleSessions() {
    const sessions = state.sessions;
    if (historyAll) return sessions;
    const cutoff = historyCutoff();
    return sessions.filter((s) => s.date >= cutoff);
}

function historyTitle(shown) {
    const total = state.sessions.length;
    return shown === total
        ? tr('History · all {n}', { n: total })
        : tr('History · {n} of {total}', { n: shown, total });
}

function historyRowHtml(session, cols) {
    const exercises = configuredExercises();
    const map = new Map();
    for (const it of session.items) {
        const key = canonicalName(exercises, it.name);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(it);
    }
    const cells = cols.map((c) => historyCellHtml(map.get(c))).join('');
    return `<tr data-date="${esc(session.date)}"><td>${session.date.slice(5)}</td>${cells}</tr>`;
}

/** 历史表整块（标题 + 表格）；今天改了组只重画这一块，不碰输入框 */
export function historyBlockHtml() {
    const sessions = state.sessions;
    if (sessions.length === 0) return '';

    const visible = visibleSessions();
    const cols = historyColumns(visible);
    const head = `<tr><th>${esc(tr('Date'))}</th>${cols
        .map((c) => `<th>${esc(c)}</th>`)
        .join('')}</tr>`;
    const yearRow = (year) =>
        `<tr class="yearrow"><td>${year}</td>${cols.map(() => '<td></td>').join('')}</tr>`;

    const rows = [];
    let prevYear = null;
    for (const s of [...visible].reverse()) {
        const year = s.date.slice(0, 4);
        if (prevYear !== null && year !== prevYear) rows.push(yearRow(prevYear));
        rows.push(historyRowHtml(s, cols));
        prevYear = year;
    }
    if (prevYear !== null) rows.push(yearRow(prevYear));

    const recentCount = sessions.filter((s) => s.date >= historyCutoff()).length;
    const more =
        recentCount < sessions.length
            ? `<div class="savebar tight"><button class="editbtn" id="historyMore" type="button">${esc(
                  historyAll
                      ? tr('Show recent only')
                      : tr('Show all {n}', { n: sessions.length }),
              )}</button></div>`
            : '';

    return `
      <div class="section">${esc(historyTitle(visible.length))}</div>
      <div class="card scroller">
        <table class="history" data-cols="${esc(JSON.stringify(cols))}"><thead>${head}</thead><tbody>${rows.join(
            '',
        )}</tbody></table>
      </div>
      ${more}`;
}

/** 打字时只刷新历史表和热力图；整页重绘会把正在编辑的输入框冲掉 */
function refreshHistory() {
    if (state.page !== 'workout') return;
    clearTimeout(historyTimer);
    historyTimer = setTimeout(() => {
        refreshTrainingCard();
        applyHistoryRefresh();
    }, 200);
}

function refreshTrainingCard() {
    const box = $('wtrain');
    if (box) box.innerHTML = renderTrainingCard();
}

function applyHistoryRefresh() {
    if (state.page !== 'workout') return;
    const box = $('whistory');
    if (!box) return;

    if (state.sessions.length === 0) {
        box.innerHTML = '';
        return;
    }

    const table = box.querySelector('table.history');
    const visible = visibleSessions();
    const cols = historyColumns(visible);

    // 列集合 / 列顺序变了，或者还没有表：整块重画
    if (!table || table.dataset.cols !== JSON.stringify(cols)) {
        box.innerHTML = historyBlockHtml();
        return;
    }

    const title = box.querySelector('.section');
    if (title) title.textContent = historyTitle(visible.length);

    const session = state.sessions.find((s) => s.date === state.today);
    const tbody = table.querySelector('tbody');
    if (!tbody) return;
    const row = tbody.querySelector(`tr[data-date="${state.today}"]`);

    // 今天第一次有记录：可能跨年，整块重画
    if (!row) {
        if (session) box.innerHTML = historyBlockHtml();
        return;
    }
    if (!session) {
        // 今天的组被清空：整块重画，顺便去掉可能残留的年份行
        box.innerHTML = historyBlockHtml();
        return;
    }
    row.outerHTML = historyRowHtml(session, cols);
}

/** 历史表窗口：全部 ↔ 最近 6 个月 */
export function toggleHistoryWindow() {
    historyAll = !historyAll;
    const box = $('whistory');
    if (box) box.innerHTML = historyBlockHtml();
}

export function historyColumns(sessions) {
    const exercises = configuredExercises();
    const seen = [];
    for (const s of [...sessions].reverse()) {
        for (const it of s.items) {
            const name = canonicalName(exercises, it.name);
            if (!seen.includes(name)) seen.push(name);
        }
    }

    // 设置里排过历史列顺序就按它来；先认别名，没排过的列接在后面
    const saved = (state.config?.workout?.historyOrder ?? []).map((name) =>
        canonicalName(exercises, name),
    );
    return orderColumns(seen, saved);
}

/* ───────────── 单个动作的统计页 ───────────── */

export function openExerciseStat(name) {
    state.page = 'workout-stat';
    state.exerciseName = name;
    state.wstatMonth = null; // 默认本月
    state.connectOpen = false;
    location.hash = `#w/${encodeURIComponent(name)}`;
    render();
}

export function backToWorkout() {
    state.page = 'workout';
    state.exerciseName = '';
    location.hash = '#workout';
    render();
}

/** 配置里找不到（动作被删了）就从记录推一个类型出来，照常出图 */
export function resolveExercise(name) {
    const exercises = configuredExercises();
    const found = exerciseByName(exercises, name);
    if (found) return found;

    const hasWeight = state.sessions.some((s) =>
        s.items.some(
            (it) =>
                canonicalName(exercises, it.name) === name && String(it.weight ?? '').trim(),
        ),
    );
    return { name, type: hasWeight ? 'weighted' : 'simple', unit: '', aliases: [] };
}

/**
 * 这个动作的历史：每天一条。
 * 抗阻动作取当天最重的一组（多组时按顶组画线）；单字段动作取最后一条。
 */
export function exerciseSeries(exercise) {
    const exercises = configuredExercises();
    const byDate = new Map();
    for (const s of state.sessions) {
        for (const it of s.items) {
            if (canonicalName(exercises, it.name) !== exercise.name) continue;
            const value =
                exercise.type === 'weighted'
                    ? Number.parseFloat(String(it.weight ?? '').replace(/kg/i, ''))
                    : parseExerciseNumber(it.reps);
            if (!Number.isFinite(value)) continue;
            const prev = byDate.get(s.date);
            byDate.set(
                s.date,
                exercise.type === 'weighted' && prev !== undefined
                    ? Math.max(prev, value)
                    : value,
            );
        }
    }
    return [...byDate.entries()]
        .map(([date, value]) => ({ date, value }))
        .sort((a, b) => a.date.localeCompare(b.date));
}

/** 每个训练日 → 这个动作当天的完整组，图表 tooltip 用 */
function exerciseDayTexts(exercise) {
    const exercises = configuredExercises();
    const out = {};
    for (const s of state.sessions) {
        const items = s.items.filter(
            (it) => canonicalName(exercises, it.name) === exercise.name,
        );
        if (!items.length) continue;
        const text = historyCellText(items);
        if (text) out[s.date] = text;
    }
    return out;
}

/** 有数据的月份，从最早到本月 */
export function exerciseMonths(points) {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const p of points) {
        const m = p.date.slice(0, 7);
        if (m < first) first = m;
    }

    const out = [];
    let [y, m] = first.split('-').map(Number);
    for (let guard = 0; guard < 600; guard++) {
        const key = `${y}-${String(m).padStart(2, '0')}`;
        out.push(key);
        if (key === cur) break;
        m++;
        if (m > 12) {
            m = 1;
            y++;
        }
    }
    return out;
}

export function dayNumber(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Math.floor(Date.UTC(y, m - 1, d) / 86400000);
}

export function monthEnd(month) {
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${month}-${String(last).padStart(2, '0')}`;
}

export const fmtNum = (v) => String(Math.round(v * 10) / 10);

/**
 * 按日期画折线：横轴是真日期（有记录才有点），纵轴是值。
 * second 是第二条线（体重），自己有独立的纵轴刻度，画成虚线。
 */
export function chartSvg({
    points,
    second,
    start,
    end,
    ticks,
    height = 118,
    label,
    unit = 'kg',
    detail = null,
}) {
    const W = 340;
    const H = height;
    const P = 10;
    const BOTTOM = H - 16;
    const span = Math.max(1, dayNumber(end) - dayNumber(start));
    const x = (date) => P + ((dayNumber(date) - dayNumber(start)) / span) * (W - P * 2);

    const scaleOf = (list) => {
        const vs = list.map((p) => p.value);
        const min = Math.min(...vs);
        const max = Math.max(...vs);
        const pad = (max - min || Math.max(1, Math.abs(max) * 0.15)) * 0.18;
        return { min: min - pad, max: max + pad };
    };
    const y = (v, s) => BOTTOM - ((v - s.min) / (s.max - s.min)) * (BOTTOM - P);
    const path = (list, s) =>
        list
            .map(
                (p, i) =>
                    `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)} ${y(p.value, s).toFixed(1)}`,
            )
            .join(' ');

    const s = points.length ? scaleOf(points) : { min: 0, max: 1 };
    const s2 = second && second.length > 0 ? scaleOf(second) : null;

    let body = '';
    if (points.length > 0) {
        const line = path(points, s);
        if (points.length > 1) {
            body += `<path class="warea" d="${line} L${x(points.at(-1).date).toFixed(1)} ${BOTTOM} L${x(
                points[0].date,
            ).toFixed(1)} ${BOTTOM} Z"/>`;
        }
        body += `<path class="wline" d="${line}"/>`;
        // 点太密时只留最后一个，免得年度图糊成一团
        const dots = points.length <= 60 ? points : points.slice(-1);
        body += dots
            .map(
                (p) =>
                    `<circle class="wdot" cx="${x(p.date).toFixed(1)}" cy="${y(
                        p.value,
                        s,
                    ).toFixed(1)}" r="2.2"/>`,
            )
            .join('');
        const last = points.at(-1);
        body += `<circle class="wdot" cx="${x(last.date).toFixed(1)}" cy="${y(
            last.value,
            s,
        ).toFixed(1)}" r="3.6"/>`;
    }

    if (s2) {
        body += `<path class="wline2" d="${path(second, s2)}"/>`;
        body += second
            .map(
                (p) =>
                    `<circle class="wdot2" cx="${x(p.date).toFixed(1)}" cy="${y(
                        p.value,
                        s2,
                    ).toFixed(1)}" r="1.8"/>`,
            )
            .join('');
    }

    const chart = {
        h: H,
        unit,
        points: points.map((p) => ({
            d: p.date,
            v: p.value,
            x: +x(p.date).toFixed(1),
            y: +y(p.value, s).toFixed(1),
        })),
    };
    if (s2) {
        chart.second = second.map((p) => ({
            d: p.date,
            v: p.value,
            y: +y(p.value, s2).toFixed(1),
        }));
    }
    if (detail) chart.detail = detail;

    const tickHtml = ticks
        .map(
            (t) =>
                `<text class="ctick" x="${x(t.date).toFixed(1)}" y="${H - 3}" text-anchor="${
                    t.anchor ?? 'middle'
                }">${esc(t.label)}</text>`,
        )
        .join('');

    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        label,
    )}" data-chart="${esc(JSON.stringify(chart))}">${body}${tickHtml}</svg>`;
}

export function renderWorkoutStat() {
    hideChartTip();
    const exercise = resolveExercise(state.exerciseName);
    const points = exerciseSeries(exercise);
    const isSimple = exercise.type === 'simple';
    const unit = isSimple ? exercise.unit : 'kg';

    const months = exerciseMonths(points);
    let month = state.wstatMonth && months.includes(state.wstatMonth)
        ? state.wstatMonth
        : state.today.slice(0, 7);
    if (!months.includes(month)) month = months.at(-1);
    state.wstatMonth = month;
    const [my] = month.split('-').map(Number);

    const weightsOn = isSimple && state.wstatWeight;
    const weight = weightsOn ? weightPoints() : null;
    // 抗阻动作的 tooltip 显示当天完整组，而不是只显示最重的一组
    const detail = isSimple ? null : exerciseDayTexts(exercise);

    const monthLabel = `${MONTH[Number(month.slice(5, 7)) - 1]}${
        my === Number(state.today.slice(0, 4)) ? '' : ` ${my}`
    }`;

    const monthCard = (() => {
        const list = points.filter((p) => p.date.startsWith(month));
        const monthWeight = weightsOn
            ? weight.filter((p) => p.date.startsWith(month))
            : null;
        const sum = list.reduce((a, p) => a + p.value, 0);
        const caption = list.length
            ? `${sessionsWord(list.length)} · ${fmtNum(sum)}${unit}`
            : tr('No records this month');
        const days = Number(monthEnd(month).slice(8));
        const ticks = [1, 10, 20, days]
            .filter((d, i, arr) => d <= days && arr.indexOf(d) === i)
            .map((d, i, arr) => ({
                date: `${month}-${String(d).padStart(2, '0')}`,
                label: String(d),
                anchor: i === 0 ? 'start' : i === arr.length - 1 ? 'end' : 'middle',
            }));
        const idx = months.indexOf(month);

        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('Monthly'))}</span>
          <div class="womonth">
            <button class="wobtn" data-wmon="-1" aria-label="${esc(tr('Previous month'))}"${
                idx <= 0 ? ' disabled' : ''
            }>‹</button>
            <span class="wolabel">${monthLabel}</span>
            <button class="wobtn" data-wmon="1" aria-label="${esc(tr('Next month'))}"${
                idx >= months.length - 1 ? ' disabled' : ''
            }>›</button>
          </div>
        </div>
        <div class="weightbody">
          ${
              list.length
                  ? chartSvg({
                        points: list,
                        second: monthWeight,
                        start: `${month}-01`,
                        end: monthEnd(month),
                        ticks,
                        label: `${exercise.name}, ${monthLabel}`,
                        unit,
                        detail,
                    })
                  : `<div class="empty">${esc(tr('No records this month'))}</div>`
          }
          ${weightsOn && list.length ? legendHtml({ unit, points: list, second: monthWeight }) : ''}
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    const year = month.slice(0, 4);
    const yearCard = (() => {
        const list = points.filter((p) => p.date.startsWith(year));
        const yearWeight = weightsOn ? weight.filter((p) => p.date.startsWith(year)) : null;
        const sum = list.reduce((a, p) => a + p.value, 0);
        const caption = list.length
            ? `${sessionsWord(list.length)} · ${fmtNum(sum)}${unit}`
            : tr('No records this year');
        const ticks = [1, 4, 7, 10].map((m, i) => ({
            date: `${year}-${String(m).padStart(2, '0')}-01`,
            label: MONTH[m - 1],
            anchor: i === 0 ? 'start' : 'middle',
        }));

        return `
      <div class="card weightcard" style="margin-top:10px">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('Year · {year}', { year }))}</span>
        </div>
        <div class="weightbody">
          ${
              list.length
                  ? chartSvg({
                        points: list,
                        second: yearWeight,
                        start: `${year}-01-01`,
                        end: `${year}-12-31`,
                        ticks,
                        height: 126,
                        label: `${exercise.name}, ${year}`,
                        unit,
                        detail,
                    })
                  : `<div class="empty">${esc(tr('No records this year'))}</div>`
          }
          ${weightsOn && list.length ? legendHtml({ unit, points: list, second: yearWeight }) : ''}
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    const allTimeCard = (() => {
        const first = points[0]?.date ?? state.today;
        const last = points.at(-1)?.date ?? state.today;
        const caption = points.length
            ? `${sessionsWord(points.length)} · ${fmtNum(points[0].value)} → ${fmtNum(
                  points.at(-1).value,
              )}kg`
            : tr('No records yet');
        const ticks = [
            { date: first, label: shortDate(first), anchor: 'start' },
            { date: last, label: shortDate(last), anchor: 'end' },
        ];
        return `
      <div class="card weightcard">
        <div class="weighthead">
          <span class="wlabel">${esc(tr('All time'))}</span>
        </div>
        <div class="weightbody">
          ${
              points.length
                  ? chartSvg({
                        points,
                        start: first,
                        end: last === first ? shiftDate(first, 1) : last,
                        ticks,
                        height: 132,
                        label: `${exercise.name}, all time`,
                        unit,
                        detail,
                    })
                  : `<div class="empty">${esc(tr('No records yet'))}</div>`
          }
          <div class="wcaption">${caption}</div>
        </div>
      </div>`;
    })();

    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backWorkout" aria-label="${esc(tr('Back'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(exercise.name)}</span>
        ${
            isSimple
                ? `<button class="kgbtn" id="wstatWeight" aria-pressed="${weightsOn}"
                           aria-label="${esc(tr('Toggle bodyweight line'))}">kg</button>`
                : '<span class="pushspacer"></span>'
        }
      </div>
      ${isSimple ? monthCard + yearCard : allTimeCard}
    `;
}

export function legendHtml({ unit, points, second }) {
    const range = (list) => {
        if (!list || list.length === 0) return '';
        const vs = list.map((p) => p.value);
        const min = Math.min(...vs);
        const max = Math.max(...vs);
        return min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
    };
    const parts = [];
    const r1 = range(points);
    if (r1) parts.push(`<span><i class="sw sw1"></i>${esc(unit || tr('value'))} · ${r1}</span>`);
    const r2 = range(second);
    if (r2) parts.push(`<span><i class="sw sw2"></i>kg · ${r2}</span>`);
    return `<div class="elegend">${parts.join('')}</div>`;
}

/** 把某一天的训练行整块替换（同一天重复保存 = 覆盖） */
export function upsertDay(text, date, lines) {
    const parsed = parse(text);
    const idx = [];
    for (const e of parsed.entries) if (e.date === date) idx.push(e.line);

    // 这天本来就没记录、现在也没有内容 → 什么都不做，别建空文件
    if (idx.length === 0 && lines.length === 0) return text;

    const arr = parsed.lines.slice();

    if (idx.length > 0) {
        const start = Math.min(...idx);
        for (const i of [...idx].sort((a, b) => b - a)) arr.splice(i, 1);
        arr.splice(start, 0, ...lines);
        const joined = arr.join('\n');
        return joined.trim() === '' ? '' : joined;
    }

    let out = arr.slice();
    if (out.length > 0 && out[out.length - 1] === '') out.pop();
    if (out.length > 0) out.push('');
    out.push(...lines);
    return `${out.join('\n')}\n`;
}

/**
 * 训练日志里有当天的动作行 = 这个习惯当天算完成。
 * 由 habits.json 的 workout.linkHabit 指定是哪个习惯（写老名字也认得）。
 * 只往 habit 文件里补完成标记，不动 mood/note，也不回头取消已有的勾。
 */
export function markLinkedHabitDone() {
    const link = state.config?.workout?.linkHabit;
    if (!link) return;
    const habit = findHabitByName(state.habits, link);
    if (!habit || habitDone(habit, state.today)) return;

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [habit],
    });
    const parsed = parse(text);
    const target = [habit.name, ...(habit.aliases ?? [])]
        .map((name) => findEntry(parsed, state.today, name))
        .find(Boolean);
    if (!target) return;

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        skip: false,
    });
    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();

    // 正在训练页时不重绘，免把输入中的动作表冲掉；切回习惯页时自然是最新的
    if (state.page === 'habit' || state.page === 'habit-stat') render();
}

/** 训练页每次改动都直接写进今天的记录；推送的防抖交给 sync 层 */
/** 在某一组下面插入一组：copy=true 复制这一组，false 插入空组 */
export function addWorkoutSet(ref, copy = false) {
    const [i, s] = String(ref ?? '').split(':').map(Number);
    const row = state.rows[i];
    const set = row?.sets?.[s];
    if (!row || !set || !setFilled(set)) return false;

    row.sets.splice(s + 1, 0, copy ? { ...set } : { weight: '', reps: '' });
    if (copy) syncWorkout();
    render();
    const next = document.querySelector(
        `#view input[data-i="${i}"][data-s="${s + 1}"][data-k="weight"]`,
    );
    next?.focus();
    return true;
}

export function syncWorkout() {
    const month = state.today.slice(0, 7);
    const path = `workout/${month}.md`;

    const lines = [];
    for (const r of state.rows) {
        const name = r.name.trim();
        if (!name) continue;

        if (r.type === 'simple') {
            const reps = String(r.reps ?? '').trim();
            if (!reps) continue;
            lines.push(
                `- [x] ${name} [reps:: ${withUnitSuffix(reps, r.unit)}] [date:: ${state.today}]`,
            );
            continue;
        }

        // 抗阻动作一行一组；空组不写进 md
        for (const set of r.sets ?? []) {
            const weight = stripUnit(set.weight ?? '').trim();
            const reps = String(set.reps ?? '').trim();
            if (!weight && !reps) continue;
            const fields = [];
            if (weight) fields.push(`[weight:: ${weight}kg]`);
            if (reps) fields.push(`[reps:: ${reps}]`);
            fields.push(`[date:: ${state.today}]`);
            lines.push(`- [x] ${name} ${fields.join(' ')}`);
        }
    }

    const current = state.workouts[month] ?? '';
    const text = upsertDay(current, state.today, lines);
    if (text === current) return;

    state.workouts[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    if (lines.length > 0) markLinkedHabitDone();
    refreshHistory();
    renderStatus();
}

