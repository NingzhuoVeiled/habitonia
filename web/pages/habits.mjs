/**
 * pages/habits.mjs — Habits 页、单个习惯月度页、Stats 页。
 */

import { parse, ensureDay, setEntry, findEntry } from '../core/habit-log.mjs';
import { esc, mdToHtml } from '../core/markdown.mjs';
import {
    habitMetaLines,
    parseLauncher,
    isRestDay,
    streakOf,
    bestStreakOf,
} from '../core/habit-config.mjs';
import {
    CLOCK_NAME,
    clockOf,
    earlyOn,
    earlyTargetOf,
    isOnTime,
} from '../core/clock.mjs';
import {
    state,
    $,
    MONTH,
    MONTH_FULL,
    WEEKDAY,
    STREAK_BOLT,
    todayISO,
    shiftDate,
    monthBefore,
    topDate,
    tr,
    entryOf,
    isChecked,
    habitDone,
    refreshDerived,
    render,
    renderStatus,
} from '../runtime.mjs';
import { schedulePublish } from '../friends-runtime.mjs';

export const MOOD_COLOR = ['#ff5a5f', '#ff9f0a', '#ffd60a', '#8fd14f', '#34c759'];
export const MOOD_EMOJI = ['😖', '😕', '😐', '🙂', '😄'];
export const MOOD_LABEL = ['Bad', 'Meh', 'Okay', 'Good', 'Great'];

export function tokenOf(habit, key, date = state.today) {
    return entryOf(habit, date)?.tokens.find((t) => t.key === key)?.value ?? null;
}

/** 这个习惯今天记的状态（1–5），没有就是 null */
export function moodOf(habit, date = state.today) {
    const n = Number.parseInt(tokenOf(habit, 'mood', date) ?? '', 10);
    return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

export function noteOf(habit, date = state.today) {
    return tokenOf(habit, 'note', date) ?? '';
}

/** 状态必填、心得可选；都写在**这个习惯自己那一行**上 */
export function saveState(habit, mood, note) {
    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    const clean = String(note ?? '')
        .replace(/\]/g, '）')
        .replace(/\s+/g, ' ')
        .trim();

    const parsed = parse(state.months[month] ?? '');
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, state.today, n);
        if (target) break;
    }
    if (!target) return;

    const before = state.months[month] ?? '';
    let text = before;
    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        valueKey: 'mood',
        value: mood ? String(mood) : null,
    });
    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: true,
        valueKey: 'note',
        value: clean || null,
    });

    if (text === before) return; // 什么都没改，不用写

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    renderHabits();
    renderStatus();
}

export function openStateSheet(habit) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    let mood = moodOf(habit);

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(habit.name)}">
        <div class="sheet-title">${esc(habit.name)}</div>
        <div class="sheet-sub">${esc(tr('How did it go?'))}</div>
        <div class="moods">
          ${MOOD_COLOR.map(
              (c, i) =>
                  `<button class="mood" data-mood="${i + 1}" style="--m:${c}" aria-label="${esc(tr(MOOD_LABEL[i]))}"><span>${MOOD_EMOJI[i]}</span></button>`,
          ).join('')}
        </div>
        <div class="moodlabels"><span>${esc(tr('Bad'))}</span><span>${esc(tr('Great'))}</span></div>
        <textarea id="stateNote" class="statenote" rows="3"
          placeholder="${esc(tr('Note (optional)'))}">${esc(noteOf(habit))}</textarea>
        <div class="sheet-actions">
          <button class="savebtn" id="saveState">${esc(tr('Save'))}</button>
          <button class="editbtn muted" id="closeState">${esc(tr('Cancel'))}</button>
        </div>
      </div>`;

    const paint = () => {
        for (const b of wrap.querySelectorAll('.mood')) {
            b.classList.toggle('sel', Number(b.dataset.mood) === mood);
        }
    };

    const close = () => wrap.remove();

    wrap.addEventListener('click', (ev) => {
        const m = ev.target.closest('.mood');
        if (m) {
            const n = Number(m.dataset.mood);
            mood = mood === n ? null : n; // 再点一次取消，两个都可选可不选
            paint();
            return;
        }
        if (ev.target.closest('#closeState')) {
            close();
            return;
        }
        if (ev.target.closest('#saveState')) {
            const note = wrap.querySelector('#stateNote').value;
            close();
            saveState(habit, mood, note);
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
    paint();
}

/* ───────────── 习惯统计 ───────────── */

export function startOfWeek(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7));
    return todayISO(dt);
}

/** 这个习惯一共完成过多少天（按已加载的全部月份统计，含改名前的老名字） */
export function habitTotalDays(habit) {
    const names = new Set([habit.name, ...(habit.aliases ?? [])]);
    let n = 0;
    for (const list of state.byDate.values()) {
        if (list.some((e) => e.checked && names.has(e.name))) n++;
    }
    return n;
}

/** 当前连击：今天还没打就从昨天往前数，打了就含今天；周末休息的习惯跳过周末 */
export function habitStreak(habit) {
    return streakOf(habit, state.today, (date) => habitDone(habit, date));
}

/** 历史最长连击：把所有完成日排序，跨过休息日仍算连续 */
export function habitBestStreak(habit) {
    const names = new Set([habit.name, ...(habit.aliases ?? [])]);
    const dates = [];
    for (const [date, list] of state.byDate) {
        if (list.some((e) => e.checked && names.has(e.name))) dates.push(date);
    }
    return bestStreakOf(habit, dates);
}

/** 有数据的月份，从最早到本月，新的在后 */
export function habitMonths() {
    const cur = state.today.slice(0, 7);
    let first = cur;
    for (const m of Object.keys(state.months)) {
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

/** 统计页要看整年，缺的月份按需补拉 */
export async function ensureYearLoaded() {
    if (state.mode !== 'live') return false;

    const year = state.today.slice(0, 4);
    const months = [`${Number(year) - 1}-12`];
    for (let m = 1; m <= Number(state.today.slice(5, 7)); m++) {
        months.push(`${year}-${String(m).padStart(2, '0')}`);
    }

    const missing = months.filter((m) => state.months[m] === undefined);
    if (missing.length === 0) return false;

    const paths = missing.map((m) => `habit/${m}.md`);
    const { texts } = await state.repo.load(paths);
    for (const p of paths) {
        const m = p.slice('habit/'.length, -3);
        state.months[m] = texts[p] ?? '';
    }
    refreshDerived();
    return true;
}

export async function openStats() {
    state.page = 'stats';
    state.connectOpen = false;
    location.hash = '#stats';
    render();
    if (await ensureYearLoaded()) {
        if (state.page === 'stats') render();
    }
}

export function renderStats() {
    if (state.habits.length === 0) {
        $('view').innerHTML = '<div class="card"><div class="empty">' + tr('No habits') + '</div></div>';
        return;
    }

    const COLS = 20;
    const start = shiftDate(startOfWeek(state.today), -7 * (COLS - 1));

    const cards = state.habits
        .map((h) => {
            const cells = [];
            const labels = [];
            let lastMonth = null;

            for (let w = 0; w < COLS; w++) {
                for (let r = 0; r < 7; r++) {
                    const date = shiftDate(start, w * 7 + r);
                    if (date > state.today) {
                        cells.push('<span class="hcell blank"></span>');
                        continue;
                    }

                    // 只表达"做了 / 没做"，不跟随心情上色；休息日不画成缺勤
                    const checked = habitDone(h, date);
                    const rest = !checked && isRestDay(h, date);
                    cells.push(`<span class="hcell${checked ? ' on' : rest ? ' rest' : ''}"></span>`);

                    if (r === 0) {
                        const label = MONTH[Number(date.slice(5, 7)) - 1];
                        if (label !== lastMonth) {
                            labels.push({ w, label });
                            lastMonth = label;
                        }
                    }
                }
            }

            return `
      <div class="card hcard">
        <div class="hhead">
          <div class="hname">${esc(h.name)}</div>
        </div>
        <div class="hmapwrap">
          <div class="hmonths" style="grid-template-columns:repeat(${COLS},13px)">
            ${labels.map((l) => `<span style="grid-column:${l.w + 1}">${l.label}</span>`).join('')}
          </div>
          <div class="hmap" style="grid-template-columns:repeat(${COLS},13px)">
            ${cells.join('')}
          </div>
        </div>
        <div class="hfoot">
          <span><b>${habitTotalDays(h)}</b><i>${esc(tr('total'))}</i></span>
          <span><b>${habitStreak(h)}</b><i>${esc(tr('streak'))}</i></span>
        </div>
      </div>`;
        })
        .join('');

    $('view').innerHTML = cards;
}

/* ───────────── 单个习惯的月度页 ───────────── */

export const HSTAT_ICONS = {
    check: '<path d="M4 12.5l5 5L20 6.5"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    pct: '<path d="M5 19L19 5"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
    trend: '<path d="M4 17l5-5 4 3 7-8"/><path d="M20 7h-4M20 7v4"/>',
};

export const statIcon = (d) =>
    `<span class="sico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg></span>`;

/** 当前语言下的日期；例：11月16日 周一 / Mon, Nov 16 */
export function longDate(iso) {
    return topDate(iso);
}

export function openHabitStat(name) {
    state.page = 'habit-stat';
    state.habitName = name;
    state.hstatMonth = state.today.slice(0, 7);
    state.hstatStreak = 'current';
    state.connectOpen = false;
    location.hash = `#h/${encodeURIComponent(name)}`;
    render();
}

export function backToHabits() {
    state.page = 'habit';
    state.habitName = '';
    location.hash = '';
    render();
}

/** 某天某习惯：补打卡 / 标未完成 / 改状态 / 改心得 */
export function saveHabitDay(habit, date, { done, missed = false, mood, note }) {
    const month = date.slice(0, 7);
    const path = `habit/${month}.md`;
    const clean = String(note ?? '')
        .replace(/\]/g, '）')
        .replace(/\s+/g, ' ')
        .trim();

    // 这个月还没有文件也没关系：空文本进 ensureDay，会新起一份。
    // 整个 habit 传进去，ensureDay 才看得见 aliases——否则改名后补记这一天会多出一条新名字的重复行。
    let text = ensureDay(state.months[month] ?? '', {
        date,
        habits: [habit],
    });

    const parsed = parse(text);
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, date, n);
        if (target) break;
    }
    if (!target) return;

    text = setEntry(text, {
        date,
        name: target.name,
        checked: done,
        skip: !!missed,
        valueKey: 'mood',
        value: mood ? String(mood) : null,
    });
    text = setEntry(text, {
        date,
        name: target.name,
        checked: done,
        skip: !!missed,
        valueKey: 'note',
        value: clean || null,
    });

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    if (state.page === 'habit-stat') renderHabitStat();
    else renderHabits();
    renderStatus();
    schedulePublish();
}

/** 点日历格子：改这一天的完成状态、状态表情和心得 */
export function openDaySheet(habit, date) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    let done = habitDone(habit, date);
    let missed = !!entryOf(habit, date)?.skipped && !done;
    let mood = moodOf(habit, date);

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet" role="dialog" aria-label="${esc(date)}">
        <div class="sheet-title">${longDate(date)}</div>
        <div class="sheet-sub">${esc(habit.name)}</div>

        <div class="daytoggles">
          <button class="donetoggle" id="doneToggle">
            <span class="dtbox">✓</span>
            <span>${esc(tr('Done'))}</span>
          </button>
          <button class="donetoggle" id="missToggle">
            <span class="dtbox">✗</span>
            <span>${esc(tr('Not done'))}</span>
          </button>
        </div>

        <div class="moods">
          ${MOOD_COLOR.map(
              (c, i) =>
                  `<button class="mood" data-mood="${i + 1}" style="--m:${c}" aria-label="${esc(tr(MOOD_LABEL[i]))}"><span>${MOOD_EMOJI[i]}</span></button>`,
          ).join('')}
        </div>
        <div class="moodlabels"><span>${esc(tr('Bad'))}</span><span>${esc(tr('Great'))}</span></div>
        <textarea id="stateNote" class="statenote" rows="3"
          placeholder="${esc(tr('Note (optional)'))}">${esc(noteOf(habit, date))}</textarea>
        <div class="sheet-actions">
          <button class="savebtn" id="saveState">${esc(tr('Save'))}</button>
          <button class="editbtn muted" id="closeState">${esc(tr('Cancel'))}</button>
        </div>
      </div>`;

    const paint = () => {
        for (const b of wrap.querySelectorAll('.mood')) {
            b.classList.toggle('sel', Number(b.dataset.mood) === mood);
        }
        wrap.querySelector('#doneToggle')?.classList.toggle('on', done);
        wrap.querySelector('#missToggle')?.classList.toggle('x', missed);
    };

    const close = () => wrap.remove();

    wrap.addEventListener('click', (ev) => {
        const m = ev.target.closest('.mood');
        if (m) {
            const n = Number(m.dataset.mood);
            mood = mood === n ? null : n;
            paint();
            return;
        }
        if (ev.target.closest('#doneToggle')) {
            done = !done;
            if (done) missed = false;
            paint();
            return;
        }
        if (ev.target.closest('#missToggle')) {
            missed = !missed;
            if (missed) done = false;
            paint();
            return;
        }
        if (ev.target.closest('#closeState')) {
            close();
            return;
        }
        if (ev.target.closest('#saveState')) {
            const note = wrap.querySelector('#stateNote').value;
            close();
            saveHabitDay(habit, date, { done, missed, mood, note });
            return;
        }
        if (ev.target === wrap) close();
    });

    host.appendChild(wrap);
    paint();
}

/** 月度状态（心情 1–5）折线；纵轴固定 1–5，横轴是整个月 */
function stateChartSvg({ month, daysInMonth, points, detail }) {
    const W = 340;
    const H = 150;
    const LEFT = 30;
    const RIGHT = 10;
    const TOP = 12;
    const BOTTOM = H - 18;
    const x = (date) => {
        const day = Number(date.slice(8, 10));
        return (
            LEFT +
            ((day - 1) / Math.max(1, daysInMonth - 1)) *
                (W - LEFT - RIGHT)
        );
    };
    const y = (v) => BOTTOM - ((v - 1) / 4) * (BOTTOM - TOP);

    const line = points
        .map(
            (p, i) =>
                `${i === 0 ? 'M' : 'L'}${x(p.date).toFixed(1)} ${y(
                    p.value,
                ).toFixed(1)}`,
        )
        .join(' ');

    let body = '';
    if (points.length > 1) {
        body += `<path class="warea" d="${line} L${x(points.at(-1).date).toFixed(
            1,
        )} ${BOTTOM} L${x(points[0].date).toFixed(1)} ${BOTTOM} Z"/>`;
    }
    body += `<path class="wline" d="${line}"/>`;
    body += points
        .map(
            (p) =>
                `<circle class="wdot" cx="${x(p.date).toFixed(1)}" cy="${y(
                    p.value,
                ).toFixed(1)}" r="3" style="fill:${
                    MOOD_COLOR[p.value - 1]
                }"/>`,
        )
        .join('');

    const grid = [1, 2, 3, 4, 5]
        .map(
            (v) =>
                `<line class="ygrid" x1="${LEFT}" y1="${y(v).toFixed(
                    1,
                )}" x2="${W - RIGHT}" y2="${y(v).toFixed(1)}"/>` +
                `<text class="ytick" x="${LEFT - 6}" y="${(
                    y(v) + 3.5
                ).toFixed(1)}" text-anchor="end">${v}</text>`,
        )
        .join('');

    const xDays = [...new Set([1, 10, 20, daysInMonth])].filter(
        (d) => d <= daysInMonth,
    );
    const xTicks = xDays
        .map((d) => {
            const date = `${month}-${String(d).padStart(2, '0')}`;
            const anchor =
                d === 1 && d !== daysInMonth
                    ? 'start'
                    : d === daysInMonth && d !== 1
                      ? 'end'
                      : 'middle';
            return `<text class="ctick" x="${x(date).toFixed(
                1,
            )}" y="${H - 3}" text-anchor="${anchor}">${d}</text>`;
        })
        .join('');

    const chart = {
        h: H,
        unit: '',
        points: points.map((p) => ({
            d: p.date,
            v: p.value,
            x: +x(p.date).toFixed(1),
            y: +y(p.value).toFixed(1),
        })),
        detail,
    };

    return `<svg class="wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(
        tr('State trend'),
    )}" data-chart="${esc(JSON.stringify(chart))}">${grid}${body}${xTicks}</svg>`;
}

export function renderHabitStat() {
    const habit = state.habits.find((h) => h.name === state.habitName);
    if (!habit) {
        // 链接里的名字对不上（习惯被改名或删了）→ 回列表，别停在空白页
        state.page = 'habit';
        state.habitName = '';
        renderHabits();
        return;
    }

    const months = habitMonths();
    const cur = state.today.slice(0, 7);
    if (!state.hstatMonth || !months.includes(state.hstatMonth)) state.hstatMonth = cur;
    const month = state.hstatMonth;

    const [y, m] = month.split('-').map(Number);
    const daysInMonth = new Date(y, m, 0).getDate();
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // 周一开始
    const idx = months.indexOf(month);
    const sameYear = y === Number(state.today.slice(0, 4));
    const monthLabel = `${MONTH_FULL[m - 1]}${sameYear ? '' : ` ${y}`}`;

    // 日历铺满整周：前后带出相邻月份的日子，和参考图一样
    const trail = (7 - ((lead + daysInMonth) % 7)) % 7;
    const gridStart = shiftDate(`${month}-01`, -lead);
    const gridEnd = shiftDate(`${month}-${String(daysInMonth).padStart(2, '0')}`, trail);

    const cells = [];
    let doneCount = 0;
    let elapsed = 0;

    for (let date = gridStart; date <= gridEnd; date = shiftDate(date, 1)) {
        const inMonth = date.slice(0, 7) === month;
        const future = date > state.today;
        const checked = habitDone(habit, date);
        const rest = !checked && isRestDay(habit, date);
        const dayNum = Number(date.slice(8));

        // 月度完成率只算本月已经过去、且需要打卡的日子；休息日真打了卡也算一天
        if (inMonth && !future && (!rest || checked)) {
            elapsed++;
            if (checked) doneCount++;
        }

        if (future) {
            cells.push(`<span class="hcal-cell future">${dayNum}</span>`);
            continue;
        }

        // 明确标了「未完成」的那天用 ✗ 盖住日期；没记录的仍是普通灰圈；
        // 周末休息的日子是空心圈，不算缺勤
        const skipped = !!entryOf(habit, date)?.skipped && !checked && !rest;
        const cls = [
            'hcal-cell',
            checked ? 'on' : rest ? 'rest' : skipped ? 'skip' : 'off',
            date === state.today ? 'today' : '',
        ]
            .filter(Boolean)
            .join(' ');
        cells.push(
            `<button class="${cls}" data-date="${date}" aria-label="${date}">${
                skipped ? '✗' : dayNum
            }</button>`,
        );
    }

    const rate = elapsed ? Math.round((doneCount / elapsed) * 100) : 0;
    const isBest = state.hstatStreak === 'best';
    const streak = isBest ? habitBestStreak(habit) : habitStreak(habit);
    const total = habitTotalDays(habit);
    const hasMeta =
        !!String(habit.minimum ?? '').trim() ||
        !!String(habit.annotation ?? '').trim() ||
        (Array.isArray(habit.launcher)
            ? habit.launcher.length > 0
            : parseLauncher(habit.launcher).length > 0);

    // 这个月的打卡 / 状态 / 心得，从新到旧
    const items = [];
    for (let d = daysInMonth; d >= 1; d--) {
        const date = `${month}-${String(d).padStart(2, '0')}`;
        if (date > state.today) continue;
        const e = entryOf(habit, date);
        if (!e) continue;

        const done = !!e.checked;
        const missed = !!e.skipped && !done;
        const mood = moodOf(habit, date);
        const note = noteOf(habit, date).trim();
        if (!done && !missed && !mood && !note) continue;

        items.push(`
          <div class="mitem">
            <div class="mrow">
              <span class="mtick${done ? ' on' : missed ? ' miss' : ''}">${
                  missed ? '✗' : '✓'
              }</span>
              <span class="mdate">${longDate(date)}</span>
              <span class="memoji">${mood ? MOOD_EMOJI[mood - 1] : ''}</span>
            </div>
            ${note ? `<div class="mnote">${esc(note)}</div>` : ''}
          </div>`);
    }

    // 状态折线：这个月有记心情的日子；月份跟着上面的日历走
    const moodPoints = [];
    const moodDetail = {};
    for (let d = 1; d <= daysInMonth; d++) {
        const date = `${month}-${String(d).padStart(2, '0')}`;
        if (date > state.today) break;
        const mood = moodOf(habit, date);
        if (!mood || mood < 1 || mood > 5) continue;
        moodPoints.push({ date, value: mood });
        const note = noteOf(habit, date).trim();
        moodDetail[date] = `${mood}/5 · ${tr(MOOD_LABEL[mood - 1])}${
            note ? `\n${note}` : ''
        }`;
    }
    const stateChart = moodPoints.length
        ? stateChartSvg({
              month,
              daysInMonth,
              points: moodPoints,
              detail: moodDetail,
          })
        : `<div class="empty">${esc(tr('No records this month'))}</div>`;

    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backHabits" aria-label="${esc(tr('Back'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(habit.name)}</span>
        ${
            hasMeta
                ? `<button class="inforbtn" id="openHabitAbout" aria-label="${esc(tr('About this habit'))}">
                     <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                          stroke-linecap="round" stroke-linejoin="round">
                       <circle cx="12" cy="12" r="9"/><path d="M12 11v5"/>
                       <circle cx="12" cy="8" r="1" fill="currentColor" stroke="none"/>
                     </svg>
                   </button>`
                : '<span class="pushspacer"></span>'
        }
      </div>

      <div class="card hcalcard">
        <div class="hcalhead">
          <button class="hcalbtn" data-mcal="-1" aria-label="${esc(tr('Previous month'))}"${idx <= 0 ? ' disabled' : ''}>‹</button>
          <span class="hcallabel">${monthLabel}</span>
          <button class="hcalbtn" data-mcal="1" aria-label="${esc(tr('Next month'))}"${idx >= months.length - 1 ? ' disabled' : ''}>›</button>
        </div>
        <div class="hcalweek">${(state.prefs.lang === 'zh'
            ? ['一', '二', '三', '四', '五', '六', '日']
            : ['M', 'T', 'W', 'T', 'F', 'S', 'S']
        )
            .map((d) => `<span>${d}</span>`)
            .join('')}</div>
        <div class="hcal">${cells.join('')}</div>
      </div>

      <div class="card statcard">
        <div class="schead">${esc(tr('Check-ins Statistics'))}</div>
        <div class="sgrid">
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.check)}${esc(tr('Monthly check-ins'))}</div>
            <div class="svalue">${doneCount}<i>${esc(tr('Days'))}</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.cal)}${esc(tr('Total check-ins'))}</div>
            <div class="svalue">${total}<i>${esc(tr('Days'))}</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.pct)}${esc(tr('Check-in rate'))}</div>
            <div class="svalue">${rate}<i>%</i></div>
          </div>
          <div class="scard">
            <div class="slabel">${statIcon(HSTAT_ICONS.trend)}${esc(isBest ? tr('Best Streak') : tr('Streak'))}
              <button class="swapbtn" id="swapStreak" aria-label="${esc(tr('Switch between current and best streak'))}">⇄</button>
            </div>
            <div class="svalue">${streak}<i>${esc(tr('Days'))}</i></div>
          </div>
        </div>
      </div>

      <div class="card statecard">
        <div class="schead">${esc(tr('State trend'))}</div>
        ${stateChart}
      </div>

      <div class="card mlist">
        <div class="schead">${esc(tr('Habit Log · {month}', { month: MONTH_FULL[m - 1] }))}</div>
        ${
            items.length
                ? items.join('')
                : `<div class="empty">${esc(tr('No records this month'))}</div>`
        }
      </div>
    `;

}

/** 月度页右上角的 About：最小要求 / 启动步骤 / 完整批注 */
export function openHabitAbout(habit) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const minimum = String(habit.minimum ?? '').trim();
    const launcher = Array.isArray(habit.launcher)
        ? habit.launcher
        : parseLauncher(habit.launcher);
    const annotation = String(habit.annotation ?? '').trim();

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet aboutsheet" role="dialog" aria-label="${esc(tr('About {name}', { name: habit.name }))}">
        <div class="sheet-title">${esc(habit.name)}</div>
        <div class="sheet-sub">${esc(tr('How to start'))}</div>
        ${
            minimum
                ? `<div class="aboutrow"><span class="aboutlabel">${esc(tr('Minimum'))}</span><span class="aboutvalue">${esc(minimum)}</span></div>`
                : ''
        }
        ${
            launcher.length
                ? `<div class="aboutblock"><div class="aboutlabel">${esc(tr('Launcher'))}</div>
                     <ol class="launcherlist">${launcher
                         .map((step) => `<li>${esc(step)}</li>`)
                         .join('')}</ol>
                   </div>`
                : ''
        }
        ${
            annotation
                ? `<div class="aboutblock"><div class="aboutlabel">${esc(tr('Annotation'))}</div>
                     <div class="prose aboutmd">${mdToHtml(annotation)}</div>
                   </div>`
                : ''
        }
        <div class="sheet-actions">
          <button class="editbtn" id="closeAbout">${esc(tr('Close'))}</button>
        </div>
      </div>`;

    const close = () => wrap.remove();
    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#closeAbout') || ev.target === wrap) close();
    });
    host.appendChild(wrap);
}

export function renderHabits() {
    const habits = state.habits;
    // 今天休息的习惯不算进分母；真做了照样算完成
    const counted = habits.filter((h) => isChecked(h) || !isRestDay(h, state.today));
    const done = counted.filter((h) => isChecked(h)).length;
    // 明确标了"未完成"也算处理过了，进度条往前走一格，但用另一种颜色
    const missed = counted.filter((h) => {
        const e = entryOf(h);
        return !!e?.skipped && !isChecked(h);
    }).length;
    const resolved = done + missed;
    const total = counted.length;
    const todayClock = clockOf(
        (state.byDate.get(state.today) ?? []).find((e) => e.name === CLOCK_NAME),
    );

    const rows = habits
        .map((h) => {
            const on = isChecked(h);
            const e = entryOf(h);
            const value = e?.tokens.find(
                (t) => h.numeric && t.key === (h.valueKey ?? 'weight'),
            )?.value;
            const wakeChip =
                on && earlyOn(h) && todayClock.wake
                    ? `<span class="val${
                          isOnTime(todayClock.wake, earlyTargetOf(h)) ? '' : ' late'
                      }">${esc(todayClock.wake)}</span>`
                    : '';

            // 行副标题是习惯自己的定义：最小要求、启动步骤、批注，
            // 按顺序显示成 - 列表；今天的心情 note 留在月度页的日志里
            const meta = habitMetaLines(h);
            // 今天在月度页被标成"未完成"：圆点显示成 ✗（只是展示，点一下仍是打卡）
            // 周末休息的习惯今天不用做，不算缺勤也不显示 ✗
            const rest = !on && isRestDay(h, state.today);
            const missed = !!e?.skipped && !on && !rest;
            // 右边只做展示；行里除了圆点都通到月度页
            const badge = `<span class="total"><b>${habitTotalDays(h)}</b><i>${esc(tr('Total Days'))}</i></span>`;

            return `
        <div class="row${on ? ' on' : ''}${missed ? ' missed' : ''}${rest ? ' rest' : ''}${
                meta.length ? ' with-meta' : ''
            }" role="button" tabindex="0" data-name="${esc(h.name)}">
          <span class="tick${missed ? ' x' : ''}"><svg viewBox="0 0 24 24" fill="none" stroke="#fff"
            stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 12.5l5.5 5.5L20 6.5"/></svg>${
                missed
                    ? '<span class="xmark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></span>'
                    : ''
            }</span>
          <span class="names">
            <span class="name">${esc(h.name)}</span>
            ${
                meta.length
                    ? `<span class="habitmeta">${meta
                          .map((line) => `<span class="metaline">- ${esc(line)}</span>`)
                          .join('')}</span>`
                    : ''
            }
          </span>
          ${wakeChip}
          ${value ? `<span class="val">${esc(value)}</span>` : ''}
          ${badge}
        </div>`;
        })
        .join('');

    const days = [];
    for (let i = 6; i >= 0; i--) days.push(shiftDate(state.today, -i));

    const weekHead = `
      <div class="h7head">
        <span class="spacer"></span>
        <span class="h7days">${days
            .map((d) => `<span>${Number(d.slice(8))}</span>`)
            .join('')}</span>
      </div>`;

    const weekRows = habits
        .map((h) => {
            const dots = days
                .map((d) => {
                    // 和热力图一致：只表达做没做，不跟心情上色；休息日画空心
                    const on = habitDone(h, d);
                    const rest = !on && isRestDay(h, d);
                    return `<span class="dot${on ? ' on' : rest ? ' rest' : ''}"></span>`;
                })
                .join('');

            // 最近 7 天全勤（含周末休息）= 整行加连击特效
            const perfect = days.every((d) => habitDone(h, d) || isRestDay(h, d));

            return `
        <div class="h7row${perfect ? ' streak7' : ''}">
          <span class="h7name">${esc(h.name)}${perfect ? STREAK_BOLT : ''}</span>
          <span class="h7dots">${dots}</span>
        </div>`;
        })
        .join('');

    const pctDone = total ? (done / total) * 100 : 0;
    const pctMissed = total ? (missed / total) * 100 : 0;
    const doneAll = total > 0 && done === total;
    const countLabel =
        total === 0
            ? habits.length > 0
                ? 'Rest day'
                : 'No habits'
            : doneAll
              ? 'All done'
              : `${resolved} / ${total}`;
    $('view').innerHTML = `
      <div class="habitbar">
        <span class="habitcount${doneAll ? ' done' : ''}">${countLabel}</span>
        <div class="progress">
          <i class="p-done" style="width:${pctDone}%"></i>
          <i class="p-missed" style="width:${pctMissed}%"></i>
        </div>
      </div>
      <div class="card">${rows}</div>
      <div class="section">${esc(tr('Last 7 days'))}</div>
      <div class="card">${weekHead}${weekRows}</div>
    `;
}

export function toggleHabit(name) {
    const habit = state.habits.find((h) => h.name === name);
    if (!habit) return;

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;

    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: state.habits,
    });

    const parsed = parse(text);
    let target = null;
    for (const n of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, state.today, n);
        if (target) break;
    }
    if (!target) return;

    // 主页只负责"打勾/取消"；"未完成"这个标记只在月度页里给
    const next = { checked: !target.checked, skip: false };

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked: next.checked,
        skip: next.skip,
    });

    const turningOn = next.checked;

    state.months[month] = text;
    state.repo.set(path, text);
    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();

    // 每完成一个习惯，就单独问一次它的状态
    if (turningOn) openStateSheet(habit);
}

