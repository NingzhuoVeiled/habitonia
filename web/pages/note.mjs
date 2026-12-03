/**
 * pages/note.mjs — Note 页。
 */

import { esc, mdToHtml } from '../core/markdown.mjs';
import { state, $, applyShell, tr } from '../runtime.mjs';

export function saveNoteText() {
    state.repo.set('notes.md', state.note);
}


export function renderNote() {
    const editing = state.noteEditing;

    const head = `<div class="pushhead">
        <button class="backbtn" id="backNote" aria-label="${esc(tr('Back'))}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
               stroke-linecap="round" stroke-linejoin="round"><path d="M15 4l-8 8 8 8"/></svg>
        </button>
        <span class="pushtitle">${esc(tr('Note'))}</span>
        ${
            editing
                ? `<span class="pill">${esc(tr('Markdown'))}</span>`
                : `<button class="editbtn" id="editNote">${esc(tr('Edit'))}</button>`
        }
      </div>`;

    const { size, lh } = state.prefs;

    const body = editing
        ? `<textarea id="noteText" class="noteedit" spellcheck="false"
             style="font-size:${size}px"
             placeholder="${esc(tr('# Habit notes'))}">${esc(state.note)}</textarea>
           <div class="savebar">
             <button class="savebtn" id="doneNote">${esc(tr('Done'))}</button>
             <span class="hint" id="hint">${
                 state.mode === 'preview'
                     ? esc(tr('Preview · not saved'))
                     : state.mode === 'local'
                       ? esc(tr('Saved on this device'))
                       : esc(tr('Saved with the next sync'))
             }</span>
           </div>`
        : `<div class="card prose" style="font-size:${size}px;line-height:${lh}">${mdToHtml(state.note)}</div>`;

    $('view').innerHTML = head + body;
    applyShell();
}

