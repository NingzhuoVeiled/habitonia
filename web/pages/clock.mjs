/**
 * pages/clock.mjs — 今日打卡：起床 / 睡觉时间。
 *
 * 时间写到 habit 月文件的一行：
 *   - [x] clock [wake:: 07:12] [sleep:: 23:40] [date:: 2026-12-04]
 *
 * 起床打卡会顺带检查绑定为"早起习惯"的习惯：不晚于目标时间就自动勾选。
 */

import { parse, ensureDay, setEntry, findEntry } from '../core/habit-log.mjs';
import { esc } from '../core/markdown.mjs';
import {
    CLOCK_NAME,
    clockOf,
    earlyDecision,
    nowClock,
} from '../core/clock.mjs';
import {
    state,
    $,
    tr,
    isChecked,
    refreshDerived,
    renderStatus,
} from '../runtime.mjs';
import { renderHabits } from './habits.mjs';
import { schedulePublish } from '../friends-runtime.mjs';

/** 今天由起床打卡自动勾上的习惯名；撤销起床时间时只退这些，原本就勾着的不动 */
const AUTO_KEY = 'lift:clockAuto';

function autoCheckedOf(date) {
    try {
        const saved = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null');
        if (saved?.date === date && Array.isArray(saved.names)) {
            return new Set(saved.names.filter((n) => typeof n === 'string'));
        }
    } catch {
        /* 坏数据当没有 */
    }
    return new Set();
}

function saveAutoChecked(date, names) {
    try {
        if (names.size) {
            localStorage.setItem(
                AUTO_KEY,
                JSON.stringify({ date, names: [...names] }),
            );
        } else {
            localStorage.removeItem(AUTO_KEY);
        }
    } catch {
        /* 存不下就算了，撤销时最多不动习惯 */
    }
}

function rememberAutoChecked(date, names) {
    if (!names.length) return;
    const set = autoCheckedOf(date);
    for (const name of names) set.add(name);
    saveAutoChecked(date, set);
}

export function clockEntry(date = state.today) {
    const list = state.byDate.get(date) ?? [];
    return list.find((e) => e.name === CLOCK_NAME) ?? null;
}

export function clockTimes(date = state.today) {
    return clockOf(clockEntry(date));
}

/** 把某个习惯今天那一行勾成 checked（不碰 mood / note / time） */
function setHabitChecked(habit, checked) {
    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;

    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [habit],
    });
    const parsed = parse(text);
    let target = null;
    for (const name of [habit.name, ...(habit.aliases ?? [])]) {
        target = findEntry(parsed, state.today, name);
        if (target) break;
    }
    if (!target) return false;

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked,
        skip: false,
    });
    state.months[month] = text;
    state.repo.set(path, text);
    return true;
}

/**
 * 记录当前时间（起床 / 睡觉）。
 * 起床时间会按 earlyDecision 自动勾选早起习惯。
 */
export function recordClock(key) {
    if (key !== 'wake' && key !== 'sleep') return null;
    const time = nowClock();

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    let text = ensureDay(state.months[month] ?? '', {
        date: state.today,
        habits: [{ name: CLOCK_NAME }],
    });
    text = setEntry(text, {
        date: state.today,
        name: CLOCK_NAME,
        checked: true,
        valueKey: key,
        value: time,
    });
    state.months[month] = text;
    state.repo.set(path, text);

    let decision = { checked: [], late: [] };
    if (key === 'wake') {
        decision = earlyDecision(state.habits, time);
        const newly = [];
        for (const name of decision.checked) {
            const habit = state.habits.find((h) => h.name === name);
            // 已经勾着的就别再动，撤销时也不该把它取消
            if (!habit || isChecked(habit)) continue;
            if (setHabitChecked(habit, true)) newly.push(name);
        }
        rememberAutoChecked(state.today, newly);
    }

    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();
    return { key, time, ...decision };
}

/** 删掉当天那行 clock 留下的空行也顺手收掉 */
function dropClockLine(text) {
    const parsed = parse(text);
    const entry = findEntry(parsed, state.today, CLOCK_NAME);
    if (!entry) return text;
    const lines = parsed.lines.slice();
    lines.splice(entry.line, 1);
    for (let i = Math.max(0, entry.line - 1); i < lines.length - 1; ) {
        if (lines[i] === '' && lines[i + 1] === '') lines.splice(i, 1);
        else i++;
    }
    while (
        lines.length > 1 &&
        lines[lines.length - 1] === '' &&
        lines[lines.length - 2] === ''
    ) {
        lines.pop();
    }
    return lines.join('\n');
}

/**
 * 撤销某个时间（误点用）：清掉 wake / sleep。
 * 撤销起床时间时，把这次打卡自动勾上的早起习惯也退回勾选前的状态；
 * 两个时间都清空后，整行 clock 一起删掉。
 */
export function undoClock(key) {
    if (key !== 'wake' && key !== 'sleep') return null;
    const current = clockTimes();
    if (!current[key]) return null;

    const month = state.today.slice(0, 7);
    const path = `habit/${month}.md`;
    let text = state.months[month] ?? '';
    text = setEntry(text, {
        date: state.today,
        name: CLOCK_NAME,
        checked: true,
        valueKey: key,
        value: null,
    });

    const left = clockOf(findEntry(parse(text), state.today, CLOCK_NAME));
    if (!left.wake && !left.sleep) text = dropClockLine(text);

    state.months[month] = text;
    state.repo.set(path, text);

    const unchecked = [];
    if (key === 'wake') {
        const names = autoCheckedOf(state.today);
        if (names.size) {
            for (const name of names) {
                const habit = state.habits.find((h) => h.name === name);
                if (!habit || !isChecked(habit)) continue;
                if (setHabitChecked(habit, false)) unchecked.push(name);
            }
            saveAutoChecked(state.today, new Set());
        }
    }

    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();
    return { undo: key, unchecked };
}

function resultText(result) {
    if (result.undo) {
        const label = result.undo === 'sleep' ? tr('Sleep time') : tr('Wake-up time');
        const parts = [tr('{label} undone', { label })];
        if (result.unchecked?.length) {
            parts.push(
                tr('Also unchecked {names}', {
                    names: result.unchecked.join('、'),
                }),
            );
        }
        return parts.join(' · ');
    }
    if (result.key === 'sleep') return tr('Sleep time recorded');
    const parts = [];
    if (result.checked.length) {
        parts.push(
            tr('Checked {names} for you', {
                names: result.checked.join('、'),
            }),
        );
    }
    if (result.late.length) {
        parts.push(
            tr('Later than {target} — {names} not checked', {
                target: result.late[0].target,
                names: result.late.map((x) => x.name).join('、'),
            }),
        );
    }
    if (!parts.length) parts.push(tr('Time recorded'));
    return parts.join(' · ');
}

/** 胶囊背景：起床是太阳、睡觉是月亮 */
function skySvg(kind) {
    if (kind === 'sun') {
        return `<svg class="clocksky sunsky" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="72" cy="28" r="12.5"/>
          <g>
            <path d="M72 5v6M72 45v6M49 28h6M89 28h6M56 12l4.5 4.5M83.5 39.5L88 44M88 12l-4.5 4.5M61 39.5L56.5 44"/>
          </g>
        </svg>`;
    }
    return `<svg class="clocksky moonsky" viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="72" cy="26" r="14"/>
      <g class="stars">
        <circle cx="42" cy="18" r="1.3"/>
        <circle cx="55" cy="40" r="1"/>
        <circle cx="30" cy="52" r="1.5"/>
        <circle cx="86" cy="56" r="1.1"/>
        <circle cx="18" cy="30" r="1"/>
      </g>
    </svg>`;
}

function clockRow(key, label, time) {
    const kind = key === 'wake' ? 'sun' : 'moon';
    return `
      <div class="clockrow">
        <div class="clockbig ${kind}">
          ${skySvg(kind)}
          <button class="clockmain" data-clock="${key}" type="button">
            <span class="clocklabel">${esc(tr(label))}</span>
            <b>${time ? esc(time) : esc(tr('Tap to record'))}</b>
          </button>
          ${
              time
                  ? `<button class="clockundo" data-clock-undo="${key}" type="button"
                             aria-label="${esc(tr('Undo'))}">
                       <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                            stroke-linecap="round" stroke-linejoin="round">
                         <polyline points="9 14 4 9 9 4"/>
                         <path d="M20 20v-7a4 4 0 0 0-4-4H4"/>
                       </svg>
                     </button>`
                  : ''
          }
        </div>
      </div>`;
}

function clockSheetHtml(result = null) {
    const times = clockTimes();
    const message = result
        ? `<p class="clockmsg${result.late?.length ? ' warn' : ''}">${esc(
              resultText(result),
          )}</p>`
        : '';

    return `
      <div class="sheet-title">${esc(tr('Daily check-in'))}</div>
      <div class="sheet-sub">${esc(
          tr('Record the actual time; the wake-up time can check your early-rising habit.'),
      )}</div>
      ${clockRow('wake', 'Wake-up time', times.wake)}
      ${clockRow('sleep', 'Sleep time', times.sleep)}
      ${message}
      <div class="sheet-actions">
        <button class="editbtn muted" id="clockClose" type="button">${esc(tr('Done'))}</button>
      </div>`;
}

export function openClockSheet() {
    const host = $('overlay');
    if (!host) return;

    host.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'overlay clockcover';
    wrap.innerHTML = `<div class="sheet clocksheet" role="dialog" aria-modal="true"
        aria-label="${esc(tr('Daily check-in'))}">${clockSheetHtml()}</div>`;
    host.append(wrap);

    const paint = (result) => {
        const sheet = wrap.querySelector('.clocksheet');
        if (sheet) sheet.innerHTML = clockSheetHtml(result);
    };

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#clockClose')) {
            wrap.remove();
            return;
        }
        const undo = ev.target.closest('[data-clock-undo]');
        if (undo) {
            const result = undoClock(undo.dataset.clockUndo);
            if (result) paint(result);
            return;
        }
        const big = ev.target.closest('[data-clock]');
        if (big) {
            const result = recordClock(big.dataset.clock);
            if (result) paint(result);
        }
    });
}