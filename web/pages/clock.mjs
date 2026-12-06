/**
 * pages/clock.mjs — 今日打卡：起床 / 睡觉时间。
 *
 * 时间写到 habit 月文件的一行：
 *   - [x] clock [wake:: 07:12] [sleep:: 23:40] [date:: 2026-12-04]
 *
 * 起床打卡会顺带检查绑定为"早起习惯"的习惯：
 * 不晚于目标时间自动勾选完成，晚于目标时间自动标记未完成。
 */

import { parse, ensureDay, setEntry, findEntry } from '../core/habit-log.mjs';
import { esc } from '../core/markdown.mjs';
import { isRestDay } from '../core/habit-config.mjs';
import {
    CLOCK_NAME,
    clockMinutes,
    clockOf,
    earlyDecision,
    normalizeClock,
    nowClock,
} from '../core/clock.mjs';
import {
    state,
    $,
    tr,
    entryOf,
    isChecked,
    refreshDerived,
    renderStatus,
    shiftDate,
    topDate,
} from '../runtime.mjs';
import { renderHabits } from './habits.mjs';
import { schedulePublish } from '../friends-runtime.mjs';

/** 今天由起床打卡自动改过的习惯状态；撤销起床时间时恢复 */
const AUTO_KEY = 'lift:clockAuto';

const statusOf = (x) => ({
    checked: !!x?.checked,
    skipped: !!x?.skipped,
});

function autoStatesOf(date) {
    try {
        const saved = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null');
        if (saved?.date !== date) return [];
        if (Array.isArray(saved.states)) {
            return saved.states
                .filter((s) => s && typeof s.name === 'string')
                .map((s) => ({
                    name: s.name,
                    before: statusOf(s.before),
                    applied: statusOf(s.applied),
                }));
        }
        // 旧版本只存了自动勾选的名字
        if (Array.isArray(saved.names)) {
            return saved.names
                .filter((n) => typeof n === 'string')
                .map((name) => ({
                    name,
                    before: { checked: false, skipped: false },
                    applied: { checked: true, skipped: false },
                }));
        }
    } catch {
        /* 坏数据当没有 */
    }
    return [];
}

function saveAutoStates(date, states) {
    try {
        if (states.length) {
            localStorage.setItem(AUTO_KEY, JSON.stringify({ date, states }));
        } else {
            localStorage.removeItem(AUTO_KEY);
        }
    } catch {
        /* 存不下就算了，撤销时最多不动习惯 */
    }
}

function rememberAutoStates(date, entries) {
    if (!entries.length) return;
    const states = autoStatesOf(date);
    for (const entry of entries) {
        const found = states.find((s) => s.name === entry.name);
        if (found) found.applied = entry.applied;
        else states.push(entry);
    }
    saveAutoStates(date, states);
}

export function clockEntry(date = state.today) {
    const list = state.byDate.get(date) ?? [];
    return list.find((e) => e.name === CLOCK_NAME) ?? null;
}

export function clockTimes(date = state.today) {
    return clockOf(clockEntry(date));
}

function habitStatus(habit) {
    return statusOf(entryOf(habit, state.today));
}

/** 把某个习惯今天那一行改成完成 / 未完成（不碰 mood / note / time） */
function setHabitStatus(habit, { checked, skipped }) {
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
    if (target.checked === checked && target.skipped === skipped) {
        return false;
    }

    text = setEntry(text, {
        date: state.today,
        name: target.name,
        checked,
        skip: skipped,
    });
    state.months[month] = text;
    state.repo.set(path, text);
    return true;
}

/**
 * 记录时间（起床 / 睡觉）。value 省略 = 当前时间；传入非法值返回 null。
 * 起床时间会按 earlyDecision 自动勾选早起习惯。
 */
export function recordClock(key, value) {
    if (key !== 'wake' && key !== 'sleep') return null;
    const time = value === undefined ? nowClock() : normalizeClock(value);
    if (!time) return null;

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
        const raw = earlyDecision(state.habits, time);
        // 周末休息的早起习惯不因为晚起被打上"未完成"
        const late = raw.late.filter(({ name }) => {
            const habit = state.habits.find((h) => h.name === name);
            return !!habit && !isRestDay(habit, state.today);
        });
        decision = { checked: raw.checked, late };

        const changed = [];
        for (const name of decision.checked) {
            const habit = state.habits.find((h) => h.name === name);
            // 已经勾着的就别再动，撤销时也不该把它取消
            if (!habit || isChecked(habit)) continue;
            const before = habitStatus(habit);
            if (setHabitStatus(habit, { checked: true, skipped: false })) {
                changed.push({
                    name,
                    before,
                    applied: { checked: true, skipped: false },
                });
            }
        }
        for (const { name } of decision.late) {
            const habit = state.habits.find((h) => h.name === name);
            if (!habit) continue;
            const before = habitStatus(habit);
            if (!before.checked && before.skipped) continue; // 已经是未完成
            if (setHabitStatus(habit, { checked: false, skipped: true })) {
                changed.push({
                    name,
                    before,
                    applied: { checked: false, skipped: true },
                });
            }
        }
        rememberAutoStates(state.today, changed);
    }

    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();
    return { key, time, ...decision };
}

/** 删掉某天那行 clock 留下的空行也顺手收掉 */
function dropClockLine(text, date = state.today) {
    const parsed = parse(text);
    const entry = findEntry(parsed, date, CLOCK_NAME);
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
 * 撤销起床时间时，把这次打卡自动改成完成 / 未完成的早起习惯恢复原状；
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

    const restored = [];
    if (key === 'wake') {
        const states = autoStatesOf(state.today);
        if (states.length) {
            for (const record of states) {
                const habit = state.habits.find((h) => h.name === record.name);
                if (!habit) continue;
                const now = habitStatus(habit);
                // 用户自己又改过状态的话，不要覆盖他的改动
                if (
                    now.checked !== record.applied.checked ||
                    now.skipped !== record.applied.skipped
                ) {
                    continue;
                }
                if (setHabitStatus(habit, record.before)) {
                    restored.push(record.name);
                }
            }
            saveAutoStates(state.today, []);
        }
    }

    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();
    return { undo: key, restored };
}

/**
 * 补记某一天（昨天）的起床 / 睡觉时间。
 * 空字符串表示清掉这一项；两项都空时整行 clock 一起删掉。
 * late = 过了午夜才睡：时间仍写在这一天，图表按"当天深夜"配对。
 * 补记不会回头自动勾选早起习惯，避免改动已经过去的历史。
 */
export function saveClockDay(
    date,
    { wake = '', sleep = '', late = false } = {},
) {
    const month = date.slice(0, 7);
    const path = `habit/${month}.md`;
    const w = wake ? normalizeClock(wake) : '';
    const s = sleep ? normalizeClock(sleep) : '';
    if ((wake && !w) || (sleep && !s)) return null;

    const isLate = !!late && !!s;
    // 熬夜是"过了午夜、还没到中午"：12:00 之后不算
    if (isLate && clockMinutes(s) >= 12 * 60) return null;

    let text = state.months[month] ?? '';
    const had = findEntry(parse(text), date, CLOCK_NAME);
    if (!had && !w && !s) return { date, wake: '', sleep: '', late: false };

    if (!had) {
        text = ensureDay(text, { date, habits: [{ name: CLOCK_NAME }] });
    }
    text = setEntry(text, {
        date,
        name: CLOCK_NAME,
        checked: true,
        valueKey: 'wake',
        value: w || null,
    });
    text = setEntry(text, {
        date,
        name: CLOCK_NAME,
        checked: true,
        valueKey: 'sleep',
        value: s || null,
    });
    text = setEntry(text, {
        date,
        name: CLOCK_NAME,
        checked: true,
        valueKey: 'late',
        value: isLate ? 'yes' : null,
    });

    const left = clockOf(findEntry(parse(text), date, CLOCK_NAME));
    if (!left.wake && !left.sleep) text = dropClockLine(text, date);

    state.months[month] = text;
    state.repo.set(path, text);

    refreshDerived();
    renderHabits();
    renderStatus();
    schedulePublish();
    return { date, wake: w, sleep: s, late: isLate };
}

function resultText(result) {
    if (result.savedDate) return tr('Backfill saved');
    if (result.undo) {
        const label = result.undo === 'sleep' ? tr('Sleep time') : tr('Wake-up time');
        const parts = [tr('{label} undone', { label })];
        if (result.restored?.length) {
            parts.push(
                tr('Also restored {names}', {
                    names: result.restored.join('、'),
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
            tr('Later than {target} — {names} marked not done', {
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

function clockRow(key, label, time, editing) {
    const kind = key === 'wake' ? 'sun' : 'moon';
    const actions = time
        ? `<div class="clockactions">
             <button class="clockact undo" data-clock-undo="${key}" type="button"
                     aria-label="${esc(tr('Undo'))}">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                 <polyline points="9 14 4 9 9 4"/>
                 <path d="M20 20v-7a4 4 0 0 0-4-4H4"/>
               </svg>
               <span>${esc(tr('Undo'))}</span>
             </button>
             <button class="clockact edit" data-clock-edit="${key}" type="button"
                     aria-label="${esc(tr('Edit time'))}">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                 <path d="M4 20h4L18.5 9.5l-4-4L4 16v4z"/><path d="M13.5 5.5l4 4"/>
               </svg>
               <span>${esc(tr('Edit time'))}</span>
             </button>
             <button class="clockact del" data-clock-delete="${key}" type="button"
                     aria-label="${esc(tr('Delete this record'))}">
               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                 <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>
               </svg>
               <span>${esc(tr('Remove'))}</span>
             </button>
           </div>`
        : '';

    return `
      <div class="clockrow">
        <div class="clockswipe" data-clock-swipe="${key}">
          ${actions}
          <div class="clockbig ${kind}">
            ${skySvg(kind)}
            <button class="clockmain" data-clock="${key}" type="button">
              <span class="clocklabel">${esc(tr(label))}</span>
              <b>${time ? esc(time) : esc(tr('Tap to record'))}</b>
            </button>
          </div>
        </div>
        ${editing === key ? editorHtml(key, time) : ''}
      </div>`;
}

/** 左滑「修改时间」展开的小编辑行 */
function editorHtml(key, time) {
    return `
      <div class="clockedit" data-clock-editor="${key}">
        <span class="clockedit-label">${esc(tr('New time'))}</span>
        <input type="time" data-clock-input="${key}" value="${esc(time ?? '')}"
               aria-label="${esc(tr('New time'))}">
        <button class="savebtn small" data-clock-save="${key}" type="button">${esc(
            tr('Save'),
        )}</button>
        <button class="editbtn muted" data-clock-cancel="${key}" type="button">${esc(
            tr('Cancel'),
        )}</button>
        <span class="clockedit-err" data-clock-error="${key}" hidden></span>
      </div>`;
}

/** 补记：最近 7 天（不含今天） */
function backfillDates() {
    const out = [];
    for (let i = 1; i <= 7; i++) out.push(shiftDate(state.today, -i));
    return out;
}

function backfillHtml(message = '') {
    const rows = backfillDates()
        .map((date) => {
            const t = clockTimes(date);
            return `
              <div class="clockbfrow" data-back-date="${date}">
                <div class="clockbfrowhead">
                  <span class="clockbfdate">${esc(topDate(date))}</span>
                  <button class="clockbfdel" data-back-delete="${date}" type="button"
                          aria-label="${esc(tr("Delete this day's check-in"))}">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>
                    </svg>
                  </button>
                </div>
                <div class="clockbffields">
                  <label class="clockbffield">
                    <span>${esc(tr('Wake-up time'))}</span>
                    <input type="time" data-back-wake="${date}" value="${esc(t.wake)}">
                  </label>
                  <div class="clockbffield">
                    <span>${esc(tr('Sleep time'))}</span>
                    <div class="clockbfsleep">
                      <label class="clockbflate" title="${esc(tr('Slept after midnight'))}">
                        <input type="checkbox" data-back-late="${date}"${t.late ? ' checked' : ''}
                               aria-label="${esc(tr('Slept after midnight'))}">
                        <span>${esc(tr('Late night'))}</span>
                      </label>
                      <input type="time" data-back-sleep="${date}" value="${esc(t.sleep)}">
                    </div>
                  </div>
                </div>
              </div>`;
        })
        .join('');

    return `
      <div class="clockbfheadbar">
        <button class="backbtn" id="clockBack" type="button"
                aria-label="${esc(tr('Back'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="sheet-title">${esc(tr('Backfill'))}</span>
      </div>
      <div class="sheet-sub">${esc(
          tr(
              'Fill in or clear wake / sleep times for the last 7 days. Tick late night if you slept after midnight.',
          ),
      )}</div>
      ${message ? `<p class="clockmsg">${esc(message)}</p>` : ''}
      <div class="clockbflist">${rows}</div>
      <div class="sheet-actions">
        <button class="savebtn" id="clockBackSave" type="button">${esc(tr('Save'))}</button>
        <button class="editbtn muted" id="clockBackCancel" type="button">${esc(
            tr('Cancel'),
        )}</button>
      </div>`;
}

function clockSheetHtml(result = null, editing = null) {
    const times = clockTimes();
    const message = result
        ? `<p class="clockmsg${result.late?.length ? ' warn' : ''}">${esc(
              resultText(result),
          )}</p>`
        : '';

    return `
      <div class="clocktopline">
        <button class="clockbackfill" id="clockBackfill" type="button">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
               stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3"/>
            <path d="M8 3v4M16 3v4M3 10h18M12 13v6M9 16h6"/>
          </svg>
          <span>${esc(tr('Backfill'))}</span>
        </button>
      </div>
      <div class="sheet-title">${esc(tr('Daily check-in'))}</div>
      <div class="sheet-sub">${esc(
          tr('Record the actual time; the wake-up time can check your early-rising habit.'),
      )}</div>
      <div class="sheet-sub">${esc(
          tr('Swipe left on a recorded time to undo, edit or delete it.'),
      )}</div>
      ${clockRow('wake', 'Wake-up time', times.wake, editing)}
      ${clockRow('sleep', 'Sleep time', times.sleep, editing)}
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

    const sheet = wrap.querySelector('.clocksheet');

    const closeSwipes = (except = null) => {
        for (const row of sheet.querySelectorAll('.clockswipe.open')) {
            if (row === except) continue;
            row.classList.remove('open');
            const actions = row.querySelector('.clockactions');
            if (actions) actions.style.transform = '';
        }
    };

    const bindSwipes = () => {
        for (const row of sheet.querySelectorAll('.clockswipe')) {
            const fg = row.querySelector('.clockbig');
            const actions = row.querySelector('.clockactions');
            if (!fg || !actions) continue;

            let startX = 0;
            let startY = 0;
            let width = 168;
            let startOffset = 0;
            let offset = 0;
            let dragging = false;
            let moved = false;
            let suppress = false;

            fg.addEventListener('pointerdown', (ev) => {
                if (ev.pointerType === 'mouse' && ev.button !== 0) return;
                closeSwipes(row);
                width = actions.getBoundingClientRect().width || 168;
                startX = ev.clientX;
                startY = ev.clientY;
                startOffset = row.classList.contains('open') ? width : 0;
                offset = startOffset;
                dragging = true;
                moved = false;
                row.classList.add('dragging');
            });

            fg.addEventListener('pointermove', (ev) => {
                if (!dragging) return;
                const mx = ev.clientX - startX;
                const my = ev.clientY - startY;
                if (!moved) {
                    if (Math.abs(mx) < 8) return;
                    if (Math.abs(my) > Math.abs(mx)) {
                        dragging = false;
                        row.classList.remove('dragging');
                        return;
                    }
                    moved = true;
                    closeSwipes(row);
                    fg.setPointerCapture?.(ev.pointerId);
                }
                offset = Math.min(
                    width,
                    Math.max(0, startOffset - mx),
                );
                actions.style.transform = `translateX(${
                    100 - (offset / width) * 100
                }%)`;
                if (ev.cancelable) ev.preventDefault();
            });

            const end = () => {
                if (!dragging) return;
                dragging = false;
                row.classList.remove('dragging');
                actions.style.transform = '';
                if (moved) {
                    row.classList.toggle('open', offset > width / 2);
                    suppress = true;
                    setTimeout(() => {
                        suppress = false;
                    }, 0);
                }
            };
            fg.addEventListener('pointerup', end);
            fg.addEventListener('pointercancel', end);

            // 键盘 Tab 到隐藏的动作时，也把这一行展开
            actions.addEventListener('focusin', () => {
                row.classList.add('open');
            });

            // 拖完之后的 click 不要当成"点了一下胶囊"
            fg.addEventListener(
                'click',
                (ev) => {
                    if (suppress) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        suppress = false;
                        return;
                    }
                    if (row.classList.contains('open')) {
                        ev.preventDefault();
                        ev.stopPropagation();
                        row.classList.remove('open');
                    }
                },
                true,
            );
        }
    };

    const paint = (result, editing = null) => {
        sheet.classList.remove('backfilling');
        sheet.innerHTML = clockSheetHtml(result, editing);
        bindSwipes();
        if (editing) {
            const input = sheet.querySelector(
                `[data-clock-input="${editing}"]`,
            );
            input?.focus();
        }
    };

    const paintBackfill = (message = '') => {
        sheet.classList.add('backfilling');
        sheet.innerHTML = backfillHtml(message);
    };

    const saveBackfill = () => {
        let changed = false;
        for (const row of sheet.querySelectorAll(
            '.clockbfrow[data-back-date]',
        )) {
            const date = row.dataset.backDate;
            const wake = row.querySelector('[data-back-wake]')?.value ?? '';
            const sleep =
                row.querySelector('[data-back-sleep]')?.value ?? '';
            const late =
                (row.querySelector('[data-back-late]')?.checked ?? false) &&
                !!sleep;
            const now = clockTimes(date);
            if (
                wake === now.wake &&
                sleep === now.sleep &&
                late === now.late
            ) {
                continue;
            }
            if (
                (wake && !normalizeClock(wake)) ||
                (sleep && !normalizeClock(sleep))
            ) {
                paintBackfill(tr('Enter a valid time'));
                return;
            }
            if (late && clockMinutes(sleep) >= 12 * 60) {
                paintBackfill(tr('Late sleep must be before 12:00'));
                return;
            }
            if (saveClockDay(date, { wake, sleep, late })) changed = true;
        }
        paint(changed ? { savedDate: 'backfill' } : null);
    };

    bindSwipes();

    wrap.addEventListener('click', (ev) => {
        if (!ev.target.closest('.clockswipe')) closeSwipes();

        if (ev.target === wrap || ev.target.closest('#clockClose')) {
            wrap.remove();
            document.dispatchEvent(
                new CustomEvent('habitonia:popup-closed'),
            );
            return;
        }

        if (ev.target.closest('#clockBackfill')) {
            paintBackfill();
            return;
        }

        if (
            ev.target.closest('#clockBack') ||
            ev.target.closest('#clockBackCancel')
        ) {
            paint();
            return;
        }

        if (ev.target.closest('#clockBackSave')) {
            saveBackfill();
            return;
        }

        const delDay = ev.target.closest('[data-back-delete]');
        if (delDay) {
            const date = delDay.dataset.backDelete;
            const now = clockTimes(date);
            if (!now.wake && !now.sleep) return;
            if (!window.confirm(tr("Delete this day's check-in?"))) return;
            saveClockDay(date, { wake: '', sleep: '' });
            paintBackfill(
                tr('Deleted {date}', { date: topDate(date) }),
            );
            return;
        }

        const edit = ev.target.closest('[data-clock-edit]');
        if (edit) {
            paint(null, edit.dataset.clockEdit);
            return;
        }

        const del = ev.target.closest('[data-clock-delete]');
        if (del) {
            closeSwipes();
            const result = undoClock(del.dataset.clockDelete);
            if (result) paint(result);
            return;
        }

        const save = ev.target.closest('[data-clock-save]');
        if (save) {
            const key = save.dataset.clockSave;
            const input = sheet.querySelector(`[data-clock-input="${key}"]`);
            const err = sheet.querySelector(`[data-clock-error="${key}"]`);
            const value = input?.value ?? '';
            if (!normalizeClock(value)) {
                if (err) {
                    err.textContent = tr('Enter a valid time');
                    err.hidden = false;
                }
                input?.focus();
                return;
            }
            const result = recordClock(key, value);
            if (result) paint(result);
            return;
        }

        const cancel = ev.target.closest('[data-clock-cancel]');
        if (cancel) {
            paint();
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