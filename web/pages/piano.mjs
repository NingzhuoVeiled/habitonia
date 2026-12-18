/**
 * pages/piano.mjs — Piano 页：今日 BPM 记录、统计表格和曲目管理子页面。
 *
 * 结构（曲目 → 系统 → 小节）在 piano.json 里，记录在 piano/YYYY-MM.md 里。
 * 今日记录只写 state.today；统计按 id 关联结构，改名不丢历史。
 */

import { esc } from '../core/markdown.mjs';
import {
    addMeasure,
    addPiece,
    addSystem,
    deleteMeasure,
    deletePiece,
    deleteSystem,
    findPiece,
    findSystem,
    nextMeasureLabel,
    newId,
    PIANO_FILE,
    pianoConfigText,
    renameMeasure,
    renamePiece,
    renameSystem,
} from '../core/piano-config.mjs';
import {
    addPianoEntry,
    normalizeBpm,
    pianoItemKey,
    pianoStats,
    pianoToday,
    removePianoEntry,
} from '../core/piano-log.mjs';
import {
    $,
    flash,
    refreshDerived,
    renderKeepScroll,
    state,
    tr,
} from '../runtime.mjs';
import { schedulePublish } from '../friends-runtime.mjs';

/* ───────────── 写入 / 撤销 ───────────── */

/** 把结构写进 state / repo / 同步队列，并重画当前页面 */
export function applyPianoCfg(next) {
    if (!next) return;
    state.pianoCfg = next;
    if (state.repo) state.repo.set(PIANO_FILE, pianoConfigText(next));
    if (state.pianoFilter !== 'all' && !findPiece(next, state.pianoFilter)) {
        state.pianoFilter = 'all';
    }
    if (Array.isArray(state.pianoOpen)) {
        state.pianoOpen = state.pianoOpen.filter((id) => findPiece(next, id));
    }
    if (state.pianoTarget) {
        const t = state.pianoTarget;
        const found = findSystem(next, t.systemId);
        const measureGone =
            !!t.measureId &&
            !(found?.system.measures ?? []).some((m) => m.id === t.measureId);
        if (!found || found.piece.id !== t.pieceId || measureGone) {
            state.pianoTarget = null;
        }
    }
    refreshDerived();
    schedulePublish();
    renderKeepScroll();
}

export function setPianoFilter(value) {
    state.pianoFilter = value && value !== 'all' ? value : 'all';
    renderKeepScroll();
}

/** 给系统 / 小节记一条今天的 BPM */
export function recordPianoBpm(pieceId, systemId, measureId, value) {
    const bpm = normalizeBpm(value);
    if (!bpm) {
        return { ok: false, error: tr('Enter a BPM between 1 and 1000') };
    }
    const piece = findPiece(state.pianoCfg, pieceId);
    const found = findSystem(state.pianoCfg, systemId);
    if (!piece || !found || found.piece.id !== pieceId) {
        return { ok: false, error: tr('Item not found') };
    }
    const system = found.system;
    let measure = null;
    if (measureId) {
        measure = system.measures.find((m) => m.id === measureId) ?? null;
        if (!measure) return { ok: false, error: tr('Item not found') };
    }

    const month = state.today.slice(0, 7);
    const path = `piano/${month}.md`;
    const prev = state.piano[month] ?? '';
    const next = addPianoEntry(prev, {
        id: newId('r'),
        date: state.today,
        bpm,
        pieceId: piece.id,
        pieceName: piece.name,
        systemId: system.id,
        systemName: system.name,
        measureId: measure?.id ?? '',
        measureLabel: measure?.label ?? '',
    });
    if (next === prev) {
        return { ok: false, error: tr('Could not save BPM') };
    }

    state.piano = { ...state.piano, [month]: next };
    state.repo?.set(path, next);
    refreshDerived();
    schedulePublish();
    return { ok: true, bpm };
}

/** 删除一条 BPM 记录；返回撤销函数，找不到返回 null */
export function deletePianoRecord(id) {
    for (const month of Object.keys(state.piano)) {
        const text = state.piano[month];
        const next = removePianoEntry(text, id);
        if (next === text) continue;
        const path = `piano/${month}.md`;
        const write = (value) => {
            state.piano = { ...state.piano, [month]: value };
            state.repo?.set(path, value);
            refreshDerived();
            schedulePublish();
            renderKeepScroll();
        };
        write(next);
        return () => write(text);
    }
    return null;
}

export function togglePianoPiece(pieceId) {
    const open = new Set(Array.isArray(state.pianoOpen) ? state.pianoOpen : []);
    if (open.has(pieceId)) {
        open.delete(pieceId);
        if (state.pianoTarget?.pieceId === pieceId) state.pianoTarget = null;
    } else {
        open.add(pieceId);
    }
    state.pianoOpen = [...open];
    renderKeepScroll();
}

export function pickPianoTarget(pieceId, systemId, measureId = '') {
    state.pianoTarget = {
        pieceId,
        systemId,
        measureId: measureId || '',
    };
    renderKeepScroll();
    $('pianoBpm')?.focus();
}

export function savePianoInput() {
    const target = state.pianoTarget;
    const input = $('pianoBpm');
    if (!target || !input) return;
    const res = recordPianoBpm(
        target.pieceId,
        target.systemId,
        target.measureId,
        input.value,
    );
    if (!res.ok) {
        flash(res.error, true);
        return;
    }
    flash(tr('BPM recorded'));
    renderKeepScroll();
    $('pianoBpm')?.focus();
}

export function cancelPianoInput() {
    state.pianoTarget = null;
    renderKeepScroll();
}

export function removePianoPiece(pieceId) {
    const prev = state.pianoCfg;
    const next = deletePiece(prev, pieceId);
    if (!next) return null;
    applyPianoCfg(next);
    return () => applyPianoCfg(prev);
}

export function removePianoSystem(systemId) {
    const prev = state.pianoCfg;
    const next = deleteSystem(prev, systemId);
    if (!next) return null;
    applyPianoCfg(next);
    return () => applyPianoCfg(prev);
}

export function removePianoMeasure(measureId) {
    const prev = state.pianoCfg;
    const next = deleteMeasure(prev, measureId);
    if (!next) return null;
    applyPianoCfg(next);
    return () => applyPianoCfg(prev);
}

/* ───────────── 曲目管理弹层 ───────────── */

function openNameSheet({ title, label, value = '', placeholder = '', onSave }) {
    const host = $('overlay');
    if (!host) return;
    host.replaceChildren();

    const wrap = document.createElement('div');
    wrap.className = 'overlay';
    wrap.innerHTML = `
      <div class="sheet editsheet" role="dialog" aria-label="${esc(title)}">
        <div class="sheet-title">${esc(title)}</div>
        <label class="sheetfield"><span>${esc(label)}</span>
          <input id="pianoNameInput" value="${esc(value)}" placeholder="${esc(placeholder)}"
                 autocapitalize="off" autocorrect="off" autocomplete="off">
        </label>
        <p class="formerror" id="pianoNameError"></p>
        <div class="sheet-actions">
          <button class="savebtn" id="savePianoName" type="button">${esc(tr('Save'))}</button>
          <button class="editbtn muted" id="closePianoSheet" type="button">${esc(tr('Cancel'))}</button>
        </div>
      </div>`;

    const close = () => wrap.remove();
    const errEl = wrap.querySelector('#pianoNameError');
    const submit = () => {
        const input = wrap.querySelector('#pianoNameInput');
        const value = input.value.trim();
        const err = onSave(value);
        if (err) {
            errEl.textContent = err;
            return;
        }
        close();
    };

    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#closePianoSheet')) {
            close();
            return;
        }
        if (ev.target.closest('#savePianoName')) {
            submit();
            return;
        }
        if (ev.target === wrap) close();
    });
    wrap.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape') {
            close();
            return;
        }
        if (ev.key === 'Enter' && ev.target.id === 'pianoNameInput') {
            ev.preventDefault();
            submit();
        }
    });

    host.appendChild(wrap);
    const input = wrap.querySelector('#pianoNameInput');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
}

export function openPianoPieceSheet(pieceId = '') {
    const editing = !!pieceId;
    const piece = editing ? findPiece(state.pianoCfg, pieceId) : null;
    if (editing && !piece) return;
    openNameSheet({
        title: tr(editing ? 'Edit piece' : 'New piece'),
        label: tr('Piece name'),
        value: piece?.name ?? '',
        placeholder: tr('e.g. Für Elise'),
        onSave: (name) => {
            if (!name) return tr('Piece name is required');
            const next = editing
                ? renamePiece(state.pianoCfg, pieceId, name)
                : addPiece(state.pianoCfg, name);
            if (!next) return tr('Item not found');
            applyPianoCfg(next);
            return '';
        },
    });
}

export function openPianoSystemSheet({ pieceId = '', systemId = '' } = {}) {
    const editing = !!systemId;
    const found = editing
        ? findSystem(state.pianoCfg, systemId)
        : { piece: findPiece(state.pianoCfg, pieceId), system: null };
    if (!found?.piece || (editing && !found.system)) return;
    const piece = found.piece;
    const system = found.system;
    openNameSheet({
        title: tr(editing ? 'Edit system' : 'New system'),
        label: tr('System name'),
        value: system?.name ?? tr('System {n}', { n: piece.systems.length + 1 }),
        onSave: (name) => {
            if (!name) return tr('System name is required');
            const next = editing
                ? renameSystem(state.pianoCfg, systemId, name)
                : addSystem(state.pianoCfg, piece.id, name);
            if (!next) return tr('Item not found');
            applyPianoCfg(next);
            return '';
        },
    });
}

export function openPianoMeasureSheet({ systemId = '', measureId = '' } = {}) {
    const editing = !!measureId;
    let system = null;
    let measure = null;
    if (editing) {
        for (const piece of state.pianoCfg?.pieces ?? []) {
            for (const s of piece.systems ?? []) {
                const hit = s.measures.find((m) => m.id === measureId);
                if (hit) {
                    system = s;
                    measure = hit;
                }
            }
        }
    } else {
        system = findSystem(state.pianoCfg, systemId)?.system ?? null;
    }
    if (!system || (editing && !measure)) return;
    openNameSheet({
        title: tr(editing ? 'Edit measure' : 'New measure'),
        label: tr('Measure label'),
        value: measure?.label ?? nextMeasureLabel(system),
        placeholder: '1',
        onSave: (label) => {
            if (!label) return tr('Measure label is required');
            const next = editing
                ? renameMeasure(state.pianoCfg, measureId, label)
                : addMeasure(state.pianoCfg, system.id, label);
            if (!next) return tr('Item not found');
            applyPianoCfg(next);
            return '';
        },
    });
}

/* ───────────── 渲染：Piano 主页面 ───────────── */

function chipsHtml(entries = []) {
    return entries
        .map(
            (e) =>
                `<span class="pchip">${esc(e.bpm)}<button class="pchip-del" type="button" data-piano-del="${esc(
                    e.id,
                )}" aria-label="${esc(tr('Delete BPM record'))}">×</button></span>`,
        )
        .join('');
}

function bpmInputHtml() {
    return `<div class="pinputrow">
      <input type="number" id="pianoBpm" class="pbpminput" inputmode="numeric"
             min="1" max="1000" step="1" placeholder="${esc(tr('BPM'))}"
             aria-label="${esc(tr('BPM'))}">
      <button class="savebtn" type="button" data-piano-save>${esc(tr('Save'))}</button>
      <button class="editbtn muted" type="button" data-piano-cancel>${esc(tr('Cancel'))}</button>
    </div>`;
}

function isPianoTarget(pieceId, systemId, measureId = '') {
    const t = state.pianoTarget;
    if (!t) return false;
    return (
        t.pieceId === pieceId &&
        t.systemId === systemId &&
        (t.measureId || '') === (measureId || '')
    );
}

function rowHtml({ pieceId, systemId, measureId = '', name, cls, active, entries }) {
    const attrs = `data-piano-pick="1" data-piano-piece="${esc(
        pieceId,
    )}" data-piano-system="${esc(systemId)}"${
        measureId ? ` data-piano-measure="${esc(measureId)}"` : ''
    }`;
    return `<div class="prow ${cls}${active ? ' on' : ''}" ${attrs} role="button" tabindex="0">
        <span class="prowname">${esc(name)}</span>
        <span class="pchips">${chipsHtml(entries)}</span>
        <span class="padd" aria-hidden="true">+</span>
      </div>
      ${active ? bpmInputHtml() : ''}`;
}

function pieceTodayHtml(piece, open, todayMap, count) {
    const systems = piece.systems ?? [];
    const body = systems.length
        ? systems
              .map((system) => {
                  const measures = system.measures ?? [];
                  return `<div class="psys">
                    ${rowHtml({
                        pieceId: piece.id,
                        systemId: system.id,
                        name: system.name,
                        cls: 'psysrow',
                        active: isPianoTarget(piece.id, system.id),
                        entries:
                            todayMap.get(
                                pianoItemKey(piece.id, system.id, ''),
                            ) ?? [],
                    })}
                    ${
                        measures.length
                            ? `<div class="pmeasures">${measures
                                  .map((measure) =>
                                      rowHtml({
                                          pieceId: piece.id,
                                          systemId: system.id,
                                          measureId: measure.id,
                                          name: measure.label,
                                          cls: 'pmeasure',
                                          active: isPianoTarget(
                                              piece.id,
                                              system.id,
                                              measure.id,
                                          ),
                                          entries:
                                              todayMap.get(
                                                  pianoItemKey(
                                                      piece.id,
                                                      system.id,
                                                      measure.id,
                                                  ),
                                              ) ?? [],
                                      }),
                                  )
                                  .join('')}</div>`
                            : ''
                    }
                  </div>`;
              })
              .join('')
        : `<div class="pempty-hint">${esc(tr('No systems yet'))}</div>`;

    return `<div class="ppiece">
      <button class="ppiecehead" type="button" data-piano-toggle="${esc(
          piece.id,
      )}" aria-expanded="${open}">
        <span class="parrow">${open ? '▾' : '▸'}</span>
        <span class="ppiecename">${esc(piece.name)}</span>
        <span class="ppiecemeta">${
            count ? esc(tr('{n} today', { n: count })) : ''
        }</span>
      </button>
      ${open ? `<div class="psystems">${body}</div>` : ''}
    </div>`;
}

function statRowHtml(label, cls, stat) {
    const dash = '—';
    return `<tr class="${cls}">
      <td class="pstatname">${esc(label)}</td>
      <td>${stat?.maxBpm ?? dash}</td>
      <td>${stat?.latestBpm ?? dash}</td>
      <td>${stat?.days ?? 0}</td>
      <td class="pstatdate">${stat?.lastDate ? esc(stat.lastDate) : dash}</td>
    </tr>`;
}

function statsCardHtml(pieces) {
    if (!pieces.length) {
        return `<div class="empty">${esc(tr('No pieces yet'))}</div>`;
    }
    if (state.pianoFilter !== 'all' && !pieces.some((p) => p.id === state.pianoFilter)) {
        state.pianoFilter = 'all';
    }
    const filter = state.pianoFilter;
    const options = [
        `<option value="all"${filter === 'all' ? ' selected' : ''}>${esc(
            tr('All pieces'),
        )}</option>`,
        ...pieces.map(
            (p) =>
                `<option value="${esc(p.id)}"${
                    filter === p.id ? ' selected' : ''
                }>${esc(p.name)}</option>`,
        ),
    ].join('');

    const stats = pianoStats(state.pianoCfg, state.pianoEntries);
    const statByKey = new Map(
        stats.map((r) => [
            pianoItemKey(r.pieceId, r.systemId, r.measureId),
            r,
        ]),
    );
    const shown =
        filter === 'all' ? pieces : pieces.filter((p) => p.id === filter);

    const rows = [];
    for (const piece of shown) {
        rows.push(
            `<tr class="ppiece-row"><th colspan="5" scope="colgroup">${esc(
                piece.name,
            )}</th></tr>`,
        );
        if (!(piece.systems ?? []).length) {
            rows.push(
                `<tr class="pemptyrow"><td colspan="5">${esc(
                    tr('No systems yet'),
                )}</td></tr>`,
            );
            continue;
        }
        for (const system of piece.systems) {
            const sysStat = statByKey.get(
                pianoItemKey(piece.id, system.id, ''),
            );
            rows.push(statRowHtml(system.name, 'psysstat', sysStat));
            for (const measure of system.measures ?? []) {
                const mStat = statByKey.get(
                    pianoItemKey(piece.id, system.id, measure.id),
                );
                rows.push(
                    statRowHtml(
                        tr('Measure {label}', { label: measure.label }),
                        'pmeasurestat',
                        mStat,
                    ),
                );
            }
        }
    }

    return `<div class="psfilterrow">
        <select class="psfilter" id="pianoFilter" aria-label="${esc(
            tr('Filter by piece'),
        )}">${options}</select>
      </div>
      <div class="pstatswrap">
        <table class="pstatstable">
          <thead>
            <tr>
              <th>${esc(tr('Item'))}</th>
              <th>${esc(tr('Max BPM'))}</th>
              <th>${esc(tr('Latest BPM'))}</th>
              <th>${esc(tr('Practice days'))}</th>
              <th>${esc(tr('Last date'))}</th>
            </tr>
          </thead>
          <tbody>${rows.join('')}</tbody>
        </table>
      </div>`;
}

export function renderPiano() {
    const pieces = state.pianoCfg?.pieces ?? [];
    const today = state.today;
    const todayEntries = state.pianoByDate.get(today) ?? [];
    const todayMap = pianoToday(state.pianoEntries, today);

    if (!Array.isArray(state.pianoOpen)) {
        const hasToday = new Set(todayEntries.map((e) => e.pieceId));
        state.pianoOpen = pieces
            .filter((p) => hasToday.has(p.id))
            .map((p) => p.id);
    }
    const openSet = new Set(
        state.pianoOpen.filter((id) => pieces.some((p) => p.id === id)),
    );

    const countByPiece = new Map();
    for (const e of todayEntries) {
        countByPiece.set(e.pieceId, (countByPiece.get(e.pieceId) ?? 0) + 1);
    }

    const todayBody = pieces.length
        ? `${pieces
              .map((piece) =>
                  pieceTodayHtml(
                      piece,
                      openSet.has(piece.id),
                      todayMap,
                      countByPiece.get(piece.id) ?? 0,
                  ),
              )
              .join('')}${
              todayEntries.length
                  ? ''
                  : `<div class="ptodayempty">${esc(
                        tr('No BPM records today'),
                    )}</div>`
          }`
        : `<div class="pempty">
             <p>${esc(tr('No pieces yet'))}</p>
             <button class="savebtn" type="button" data-piano-manage>${esc(
                 tr('Add piece'),
             )}</button>
           </div>`;

    $('view').innerHTML = `
      <div class="card pianocard">
        <div class="pianohead">
          <div>
            <div class="pianotitle">${esc(tr("Today's records"))}</div>
          </div>
          <button class="pmanagebtn" id="openPianoPieces" type="button">${esc(
              tr('Manage pieces'),
          )}</button>
        </div>
        ${todayBody}
      </div>

      <div class="card pianocard pstatscard">
        <div class="pianohead">
          <div>
            <div class="pianotitle">${esc(tr('Statistics table'))}</div>
          </div>
        </div>
        ${statsCardHtml(pieces)}
      </div>`;
}

/* ───────────── 渲染：曲目管理子页面 ───────────── */

function measureManageHtml(measure) {
    return `<span class="ppmgmeasure">
      <button class="ppmgmeasurelabel" type="button" data-piano-measure-rename="${esc(
          measure.id,
      )}" aria-label="${esc(tr('Rename'))}">${esc(measure.label)}</button>
      <button class="ppmgmeasuredel" type="button" data-piano-measure-del="${esc(
          measure.id,
      )}" aria-label="${esc(tr('Delete'))}">×</button>
    </span>`;
}

function systemManageHtml(system) {
    return `<div class="ppmgsys">
      <div class="ppmgsyshead">
        <button class="ppmgsysname" type="button" data-piano-sys-rename="${esc(
            system.id,
        )}" aria-label="${esc(tr('Rename'))}">${esc(system.name)}</button>
        <button class="ppmgdel" type="button" data-piano-sys-del="${esc(
            system.id,
        )}" aria-label="${esc(tr('Delete'))}">×</button>
      </div>
      <div class="ppmgmeasures">
        ${(system.measures ?? []).map(measureManageHtml).join('')}
        <button class="ppmgaddmeasure" type="button" data-piano-measure-add="${esc(
            system.id,
        )}">+ ${esc(tr('Add measure'))}</button>
      </div>
    </div>`;
}

function pieceManageHtml(piece) {
    const systems = piece.systems ?? [];
    return `<div class="card ppmgcard">
      <div class="ppmghead">
        <button class="ppmgname" type="button" data-piano-piece-rename="${esc(
            piece.id,
        )}" aria-label="${esc(tr('Rename'))}">${esc(piece.name)}</button>
        <button class="ppmgdel" type="button" data-piano-piece-del="${esc(
            piece.id,
        )}" aria-label="${esc(tr('Delete'))}">×</button>
      </div>
      ${
          systems.length
              ? systems.map(systemManageHtml).join('')
              : `<div class="ppmgempty">${esc(tr('No systems yet'))}</div>`
      }
      <button class="ppmgaddsys" type="button" data-piano-sys-add="${esc(
          piece.id,
      )}">+ ${esc(tr('Add system'))}</button>
    </div>`;
}

export function renderPianoPieces() {
    const pieces = state.pianoCfg?.pieces ?? [];
    $('view').innerHTML = `
      <div class="pushhead">
        <button class="backbtn" id="backPianoPieces" type="button" aria-label="${esc(
            tr('Back'),
        )}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(tr('Manage pieces'))}</span>
        <span class="pushspacer"></span>
      </div>
      <div class="pmanagetop">
        <button class="savebtn" id="addPianoPiece" type="button">${esc(
            tr('Add piece'),
        )}</button>
        <p class="hint pmanagetip">${esc(tr('Tap a name to rename it.'))}</p>
      </div>
      ${
          pieces.length
              ? pieces.map(pieceManageHtml).join('')
              : `<div class="card"><div class="empty">${esc(
                    tr('Add your first piece to start recording BPM practice.'),
                )}</div></div>`
      }`;
}
