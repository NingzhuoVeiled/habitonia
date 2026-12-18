/**
 * pages/piano.mjs — Piano 页：选中曲目后显示谱面式记录视图，
 * 右上角一键切换统计表格；页内「编辑谱面」维护系统和小节。
 *
 * 结构（曲目 → 系统 → 小节）在 piano.json 里；
 * BPM 和错误标记都在 piano/YYYY-MM.md 里，一行一条。
 */

import { esc } from '../core/markdown.mjs';
import {
    addMeasure,
    addPiece,
    addSystem,
    deleteMeasure,
    deletePiece,
    deleteSystem,
    duplicateSystem,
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

    if (!findPiece(next, state.pianoPieceId)) {
        state.pianoPieceId = next.pieces[0]?.id ?? '';
        state.pianoEditing = false;
        state.pianoTarget = null;
    }
    if (!next.pieces.length) {
        state.pianoEditing = false;
        state.pianoView = 'record';
    }
    if (state.pianoTarget) {
        const t = state.pianoTarget;
        const found = findSystem(next, t.systemId);
        const measureGone =
            !!t.measureId &&
            !(found?.system.measures ?? []).some((m) => m.id === t.measureId);
        if (
            !found ||
            found.piece.id !== t.pieceId ||
            found.piece.id !== state.pianoPieceId ||
            measureGone
        ) {
            state.pianoTarget = null;
        }
    }
    refreshDerived();
    schedulePublish();
    renderKeepScroll();
}

export function selectPianoPiece(pieceId) {
    if (!findPiece(state.pianoCfg, pieceId)) return;
    if (state.pianoPieceId === pieceId) return;
    state.pianoPieceId = pieceId;
    state.pianoTarget = null;
    state.pianoEditing = false;
    renderKeepScroll();
}

export function togglePianoView() {
    state.pianoView = state.pianoView === 'stats' ? 'record' : 'stats';
    state.pianoTarget = null;
    state.pianoEditing = false;
    renderKeepScroll();
}

export function togglePianoEditing() {
    if (!findPiece(state.pianoCfg, state.pianoPieceId)) return;
    state.pianoEditing = !state.pianoEditing;
    if (state.pianoEditing) state.pianoView = 'record';
    state.pianoTarget = null;
    renderKeepScroll();
}

/** 给系统 / 小节记一条今天的 BPM */
export function recordPianoBpm(pieceId, systemId, measureId, value) {
    const bpm = normalizeBpm(value);
    if (!bpm) {
        return { ok: false, error: tr('Enter a BPM between 1 and 1000') };
    }
    const target = resolveTarget(pieceId, systemId, measureId);
    if (!target) return { ok: false, error: tr('Item not found') };

    const month = state.today.slice(0, 7);
    const path = `piano/${month}.md`;
    const prev = state.piano[month] ?? '';
    const next = addPianoEntry(prev, {
        id: newId('r'),
        date: state.today,
        kind: 'bpm',
        bpm,
        pieceId: target.piece.id,
        pieceName: target.piece.name,
        systemId: target.system.id,
        systemName: target.system.name,
        measureId: target.measure?.id ?? '',
        measureLabel: target.measure?.label ?? '',
    });
    if (next === prev) {
        return { ok: false, error: tr('Could not save BPM') };
    }
    commitPianoMonth(month, next);
    return { ok: true, bpm };
}

/** 给系统 / 小节记一次错误标记（+1） */
export function recordPianoError(pieceId, systemId, measureId) {
    const target = resolveTarget(pieceId, systemId, measureId);
    if (!target) return { ok: false, error: tr('Item not found') };

    const month = state.today.slice(0, 7);
    const path = `piano/${month}.md`;
    const prev = state.piano[month] ?? '';
    const next = addPianoEntry(prev, {
        id: newId('e'),
        date: state.today,
        kind: 'error',
        pieceId: target.piece.id,
        pieceName: target.piece.name,
        systemId: target.system.id,
        systemName: target.system.name,
        measureId: target.measure?.id ?? '',
        measureLabel: target.measure?.label ?? '',
    });
    if (next === prev) {
        return { ok: false, error: tr('Could not save error mark') };
    }
    commitPianoMonth(month, next);
    return { ok: true };
}

function resolveTarget(pieceId, systemId, measureId) {
    const piece = findPiece(state.pianoCfg, pieceId);
    const found = findSystem(state.pianoCfg, systemId);
    if (!piece || !found || found.piece.id !== pieceId) return null;
    const system = found.system;
    let measure = null;
    if (measureId) {
        measure = system.measures.find((m) => m.id === measureId) ?? null;
        if (!measure) return null;
    }
    return { piece, system, measure };
}

function commitPianoMonth(month, text) {
    state.piano = { ...state.piano, [month]: text };
    state.repo?.set(`piano/${month}.md`, text);
    refreshDerived();
    schedulePublish();
    renderKeepScroll();
}

/** 删除一条 BPM / 错误记录；返回 { undo, kind }，找不到返回 null */
export function deletePianoRecord(id) {
    const entry = state.pianoById.get(id);
    const kind = entry?.kind === 'error' ? 'error' : 'bpm';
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
        return { undo: () => write(text), kind };
    }
    return null;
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
    const prevSelected = state.pianoPieceId;
    const prevEditing = state.pianoEditing;
    const next = deletePiece(prev, pieceId);
    if (!next) return null;
    applyPianoCfg(next);
    return () => {
        state.pianoPieceId = prevSelected;
        state.pianoEditing = prevEditing;
        applyPianoCfg(prev);
    };
}

export function removePianoSystem(systemId) {
    const prev = state.pianoCfg;
    const next = deleteSystem(prev, systemId);
    if (!next) return null;
    applyPianoCfg(next);
    return () => applyPianoCfg(prev);
}

/** 在当前系统后面复制出下一个系统（小节一并复制，ID 全新） */
export function duplicatePianoSystem(systemId) {
    const found = findSystem(state.pianoCfg, systemId);
    if (!found) return;
    const name = tr('System {n}', { n: found.piece.systems.length + 1 });
    const next = duplicateSystem(state.pianoCfg, systemId, { name });
    if (!next) return;
    state.pianoEditing = true;
    applyPianoCfg(next);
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
            if (editing) {
                const next = renamePiece(state.pianoCfg, pieceId, name);
                if (!next) return tr('Item not found');
                applyPianoCfg(next);
                return '';
            }
            const before = new Set(
                (state.pianoCfg.pieces ?? []).map((p) => p.id),
            );
            const next = addPiece(state.pianoCfg, name);
            if (!next) return tr('Item not found');
            const created = next.pieces.find((p) => !before.has(p.id));
            if (created) {
                state.pianoPieceId = created.id;
                state.pianoView = 'record';
                state.pianoEditing = true;
                state.pianoTarget = null;
            }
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

/* ───────────── 渲染：谱面记录视图 ───────────── */

function isErrorEntry(entry) {
    return entry?.kind === 'error' || entry?.error === true;
}

function bucketToday(todayMap, key) {
    return todayMap.get(key) ?? { bpm: [], errors: [] };
}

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

function errorPillHtml(errors = []) {
    if (!errors.length) return '';
    const last = errors.at(-1);
    return `<span class="perrpill">${esc(tr('Miss'))} ${errors.length}<button class="perrpill-del" type="button" data-piano-del="${esc(
        last.id,
    )}" aria-label="${esc(tr('Delete error mark'))}">×</button></span>`;
}

function errorButtonHtml(pieceId, systemId, measureId = '') {
    return `<button class="perrbtn" type="button" data-piano-error="1" data-piano-piece="${esc(
        pieceId,
    )}" data-piano-system="${esc(systemId)}"${
        measureId ? ` data-piano-measure="${esc(measureId)}"` : ''
    }>${esc(tr('Miss'))}</button>`;
}

function bpmInputHtml(label) {
    return `<div class="pinputrow">
      <span class="pinputlabel">${esc(label)}</span>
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

function recordSystemHtml(piece, system, todayMap) {
    const sysActive = isPianoTarget(piece.id, system.id);
    const sysBucket = bucketToday(
        todayMap,
        pianoItemKey(piece.id, system.id, ''),
    );

    let activeInput = '';
    const measures = system.measures ?? [];
    const measuresHtml = measures
        .map((measure) => {
            const key = pianoItemKey(piece.id, system.id, measure.id);
            const bucket = bucketToday(todayMap, key);
            const active = isPianoTarget(piece.id, system.id, measure.id);
            if (active) {
                activeInput = bpmInputHtml(
                    tr('Measure {label}', { label: measure.label }),
                );
            }
            return `<div class="pmeasurecell${active ? ' on' : ''}" data-piano-pick="1" data-piano-piece="${esc(
                piece.id,
            )}" data-piano-system="${esc(system.id)}" data-piano-measure="${esc(
                measure.id,
            )}" role="button" tabindex="0">
              <span class="pmlabel">${esc(measure.label)}</span>
              <span class="pchips">${chipsHtml(bucket.bpm)}</span>
              <span class="pmeasurefoot">${errorPillHtml(bucket.errors)}${errorButtonHtml(
                  piece.id,
                  system.id,
                  measure.id,
              )}</span>
            </div>`;
        })
        .join('');

    if (sysActive) activeInput = bpmInputHtml(system.name);

    const staff = measures.length
        ? `<div class="pstaff">${measuresHtml}</div>`
        : `<div class="pstaff pstaff-empty"><span>${esc(
              tr('No measures yet'),
          )}</span></div>`;

    return `<div class="psystem">
      <div class="psyshead">
        <div class="psyspick${sysActive ? ' on' : ''}" data-piano-pick="1" data-piano-piece="${esc(
            piece.id,
        )}" data-piano-system="${esc(
            system.id,
        )}" role="button" tabindex="0">
          <span class="psysname">${esc(system.name)}</span>
          <span class="pchips">${chipsHtml(sysBucket.bpm)}</span>
          <span class="padd" aria-hidden="true">+</span>
        </div>
        <span class="perrbox">${errorPillHtml(
            sysBucket.errors,
        )}${errorButtonHtml(piece.id, system.id)}</span>
      </div>
      ${staff}
      ${activeInput}
    </div>`;
}

function editSystemHtml(system) {
    const measuresHtml = (system.measures ?? [])
        .map(
            (measure) => `<span class="pmeasureedit">
              <button class="pmeasureeditlabel" type="button" data-piano-measure-rename="${esc(
                  measure.id,
              )}">${esc(measure.label)}</button>
              <button class="pmeasureeditdel" type="button" data-piano-measure-del="${esc(
                  measure.id,
              )}" aria-label="${esc(tr('Delete'))}">×</button>
            </span>`,
        )
        .join('');
    return `<div class="psystem editing">
      <div class="psysedithead">
        <button class="psyseditname" type="button" data-piano-sys-rename="${esc(
            system.id,
        )}">${esc(system.name)}</button>
        <button class="peditcopy" type="button" data-piano-sys-dup="${esc(
            system.id,
        )}">${esc(tr('Copy'))}</button>
        <button class="peditdel" type="button" data-piano-sys-del="${esc(
            system.id,
        )}" aria-label="${esc(tr('Delete'))}">×</button>
      </div>
      <div class="pstaff-edit">
        ${measuresHtml}
        <button class="paddmeasure" type="button" data-piano-measure-add="${esc(
            system.id,
        )}">+ ${esc(tr('Add measure'))}</button>
      </div>
    </div>`;
}

function recordViewHtml(piece, todayMap) {
    const editing = !!state.pianoEditing;
    const systems = piece.systems ?? [];
    const head = `<div class="pcardhead">
        <div class="pcardtitle">${esc(piece.name)}</div>
        <button class="peditbtn${editing ? ' on' : ''}" type="button" data-piano-edit-toggle>${
            editing ? esc(tr('Done')) : esc(tr('Edit score'))
        }</button>
      </div>
      ${
          editing
              ? `<div class="ppieceeditrow">
                  <button class="editbtn" type="button" data-piano-piece-rename="${esc(
                      piece.id,
                  )}">${esc(tr('Rename piece'))}</button>
                  <button class="editbtn danger" type="button" data-piano-piece-del="${esc(
                      piece.id,
                  )}">${esc(tr('Delete piece'))}</button>
                </div>
                <p class="hint pedithint">${esc(tr('Tap a name to rename it.'))}</p>`
              : ''
      }`;

    if (editing) {
        return `${head}
          <div class="pscore">
            ${systems.map(editSystemHtml).join('')}
          </div>
          <button class="paddsysbtn" type="button" data-piano-sys-add="${esc(
              piece.id,
          )}">+ ${esc(tr('Add system'))}</button>`;
    }

    if (!systems.length) {
        return `${head}
          <div class="pscoreempty">
            <p>${esc(tr('No systems yet'))}</p>
            <p class="hint">${esc(
                tr('Tap Edit score to add systems and measures.'),
            )}</p>
          </div>`;
    }

    return `${head}
      <div class="pscore">${systems
          .map((system) => recordSystemHtml(piece, system, todayMap))
          .join('')}</div>`;
}

/* ───────────── 渲染：统计视图 ───────────── */

function statRowHtml(label, cls, stat) {
    const dash = '—';
    return `<tr class="${cls}">
      <td class="pstatname">${esc(label)}</td>
      <td>${stat?.maxBpm ?? dash}</td>
      <td>${stat?.latestBpm ?? dash}</td>
      <td>${stat?.days ?? 0}</td>
      <td class="pstatdate">${stat?.lastDate ? esc(stat.lastDate) : dash}</td>
      <td class="pstaterr${stat?.errors ? ' has' : ''}">${
          stat?.errors ?? 0
      }</td>
    </tr>`;
}

function statsViewHtml(piece) {
    const systems = piece.systems ?? [];
    const head = `<div class="pcardhead">
        <div class="pcardtitle">${esc(tr('Statistics table'))}</div>
        <span class="pstatsub">${esc(piece.name)}</span>
      </div>`;
    if (!systems.length) {
        return `${head}<div class="empty">${esc(tr('No systems yet'))}</div>`;
    }

    const stats = pianoStats(state.pianoCfg, state.pianoEntries);
    const byKey = new Map(
        stats.map((r) => [
            pianoItemKey(r.pieceId, r.systemId, r.measureId),
            r,
        ]),
    );
    const rows = [];
    for (const system of systems) {
        rows.push(
            statRowHtml(
                system.name,
                'psysstat',
                byKey.get(pianoItemKey(piece.id, system.id, '')),
            ),
        );
        for (const measure of system.measures ?? []) {
            rows.push(
                statRowHtml(
                    tr('Measure {label}', { label: measure.label }),
                    'pmeasurestat',
                    byKey.get(
                        pianoItemKey(piece.id, system.id, measure.id),
                    ),
                ),
            );
        }
    }

    return `${head}
      <div class="pstatswrap">
        <table class="pstatstable">
          <thead>
            <tr>
              <th>${esc(tr('Item'))}</th>
              <th>${esc(tr('Max BPM'))}</th>
              <th>${esc(tr('Latest BPM'))}</th>
              <th>${esc(tr('Practice days'))}</th>
              <th>${esc(tr('Last date'))}</th>
              <th>${esc(tr('Errors'))}</th>
            </tr>
          </thead>
          <tbody>${rows.join('')}</tbody>
        </table>
      </div>`;
}

/* ───────────── 渲染：Piano 主页面 ───────────── */

function todayMapOf() {
    const map = new Map();
    for (const entry of state.pianoByDate.get(state.today) ?? []) {
        const key = pianoItemKey(
            entry.pieceId,
            entry.systemId,
            entry.measureId,
        );
        let bucket = map.get(key);
        if (!bucket) {
            bucket = { bpm: [], errors: [] };
            map.set(key, bucket);
        }
        if (isErrorEntry(entry)) bucket.errors.push(entry);
        else bucket.bpm.push(entry);
    }
    return map;
}

export function renderPiano() {
    const pieces = state.pianoCfg?.pieces ?? [];

    if (!pieces.length) {
        state.pianoPieceId = '';
        state.pianoEditing = false;
        $('view').innerHTML = `
          <div class="pianobar">
            <select class="ppieceselect" id="pianoPieceSelect" aria-label="${esc(
                tr('Select piece'),
            )}">
              <option value="__new__">+ ${esc(tr('New piece'))}</option>
            </select>
          </div>
          <div class="card pianocard">
            <div class="pscoreempty">
              <p>${esc(tr('No pieces yet'))}</p>
              <p class="hint">${esc(
                  tr('Create a piece to set up systems and measures.'),
              )}</p>
              <button class="savebtn" id="emptyAddPianoPiece" type="button">${esc(
                  tr('New piece'),
              )}</button>
            </div>
          </div>`;
        return;
    }

    if (!findPiece(state.pianoCfg, state.pianoPieceId)) {
        state.pianoPieceId = pieces[0].id;
    }
    const piece = findPiece(state.pianoCfg, state.pianoPieceId);
    const view = state.pianoView === 'stats' ? 'stats' : 'record';

    const options = `${pieces
        .map(
            (p) =>
                `<option value="${esc(p.id)}"${
                    p.id === piece.id ? ' selected' : ''
                }>${esc(p.name)}</option>`,
        )
        .join('')}<option value="__new__">+ ${esc(tr('New piece'))}</option>`;

    const toggleLabel = view === 'stats' ? tr('Record') : tr('Stats');

    $('view').innerHTML = `
      <div class="pianobar">
        <select class="ppieceselect" id="pianoPieceSelect" aria-label="${esc(
            tr('Select piece'),
        )}">${options}</select>
        <button class="pviewtoggle" id="pianoViewToggle" type="button">${esc(
            toggleLabel,
        )}</button>
      </div>
      <div class="card pianocard ${
          view === 'stats' ? 'pstatscard' : 'pscorecard'
      }">
        ${
            view === 'stats'
                ? statsViewHtml(piece)
                : recordViewHtml(piece, todayMapOf())
        }
      </div>`;
}
