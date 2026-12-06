/**
 * pages/releases.mjs — 更新内容：启动弹窗 + 设置里的版本记录。
 */

import { esc } from '../core/markdown.mjs';
import { translate } from '../core/i18n.mjs';
import {
    CURRENT_VERSION,
    GITEE_RELEASES_URL,
    LATEST_VERSION_URL,
    RELEASES,
    compareVersions,
    releaseDownloadUrl,
    releaseText,
    releasesSince,
} from '../core/releases.mjs';
import { state, $, tr } from '../runtime.mjs';

const SEEN_KEY = 'lift:releaseSeen';

/** 公告 / 更新窗关掉后，让境界、成就弹窗继续检查 */
function notifyPopupClosed() {
    document.dispatchEvent(new CustomEvent('habitonia:popup-closed'));
}

/** 用户最后一次选择「不再提示」的版本；没选过返回空串 */
export function seenVersion() {
    try {
        return localStorage.getItem(SEEN_KEY) || '';
    } catch {
        return '';
    }
}

export function markReleaseSeen(version = CURRENT_VERSION) {
    try {
        localStorage.setItem(SEEN_KEY, version);
    } catch {
        /* 存不下就下次再弹 */
    }
}

function itemsHtml(release, lang = state.prefs.lang) {
    return `<ul class="releaselist">${release.items
        .map((item) => `<li>${esc(releaseText(item, lang))}</li>`)
        .join('')}</ul>`;
}

/** 设置 → What's new 的正文（外层已有设置页标题和返回键） */
export function releaseHistorySection() {
    return `
      <div class="savebar" style="margin-top:0">
        <a class="savebtn releaseget" id="releasesDownload"
           href="${esc(GITEE_RELEASES_URL)}"
           target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
               stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
               aria-hidden="true">
            <path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>
          </svg>
          ${esc(tr('Download the latest version'))}
        </a>
      </div>
      <p class="hint" style="padding:8px 4px 18px">
        ${esc(
            tr(
                'The latest APK is on the Gitee release page. Installing over the current app keeps your data.',
            ),
        )}
      </p>
      <div class="card releasehistory">
        ${RELEASES.map(
            (r) => `
          <div class="releaseentry">
            <div class="releaseentryhead">
              <b>v${esc(r.version)}</b>
              <span>${esc(r.date)}</span>
              ${
                  r.version === CURRENT_VERSION
                      ? `<i>${esc(tr('Current'))}</i>`
                      : ''
              }
            </div>
            ${itemsHtml(r)}
          </div>`,
        ).join('')}
      </div>
      <p class="hint" style="padding:8px 4px 0">
        ${esc(
            tr(
                'New versions are listed here and pop up once after an update.',
            ),
        )}
      </p>`;
}

let shownThisLoad = false;
let releaseOpen = false;
let apkChecked = false;
let apkUpdate = null;
let apkUpdateShown = false;

/** 启动时调用：有没看过的新版本就弹一次 */
export function maybeShowReleaseNotes() {
    if (shownThisLoad) return;
    shownThisLoad = true;
    const seen = seenVersion();
    if (seen === CURRENT_VERSION) return;
    openReleaseNotes({ seen });
}

/**
 * APK 专用：向线上要 version.json，比内置版本新就准备下载弹窗。
 * 浏览器 PWA 每次打开都会自动更新，不弹这个。
 */
export async function checkApkUpdate() {
    if (apkChecked) return;
    apkChecked = true;
    if (globalThis.Capacitor?.isNativePlatform?.() !== true) return;

    const info = await fetchLatestVersion();
    if (!info) return;
    if (compareVersions(info.version, CURRENT_VERSION) <= 0) return;

    apkUpdate = info;
    // 公告还开着：等它关掉再弹，保持「公告之后」的顺序
    if (!releaseOpen) showApkUpdate(state.prefs.lang);
}

/** 线上最新版本；4 秒超时或任何错误都当作没更新 */
async function fetchLatestVersion() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    try {
        const res = await fetch(`${LATEST_VERSION_URL}?t=${Date.now()}`, {
            cache: 'no-store',
            signal: ctrl.signal,
        });
        if (!res.ok) return null;
        const data = await res.json();
        return data && typeof data.version === 'string' && data.version
            ? data
            : null;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

function showApkUpdate(lang) {
    if (!apkUpdate || apkUpdateShown) return;
    // 时钟面板之类的浮层正开着就不硬顶掉，下次启动再说
    if ($('overlay')?.childElementCount) return;
    apkUpdateShown = true;
    openUpdateDownload(apkUpdate, lang);
}

/** 版本落后提示：内置版本 → 线上最新版本 + Gitee 胶囊 */
function openUpdateDownload(info, lang = state.prefs.lang) {
    const host = $('overlay');
    if (!host) return;

    const t = (text) => translate(lang, text);
    const from = CURRENT_VERSION;
    const to = info.version;

    host.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'overlay updatecover';
    wrap.innerHTML = `
      <div class="sheet updatesheet" role="dialog" aria-modal="true"
           aria-labelledby="updateKicker" tabindex="-1">
        <div class="updatehead">
          <div>
            <div class="releasekicker" id="updateKicker">${esc(
                t('New version'),
            )}</div>
            <div class="updateversions">
              <span class="updateold">v${esc(from)}</span>
              <span class="updatearrow">→</span>
              <b class="updatenew">v${esc(to)}</b>
            </div>
            ${info.date ? `<div class="updatedate">${esc(info.date)}</div>` : ''}
          </div>
          <button class="frclose" id="updateClose" type="button"
                  aria-label="${esc(t('Close'))}">×</button>
        </div>
        <a class="updatepill" id="updateDownload"
           href="${esc(releaseDownloadUrl(info))}"
           target="_blank" rel="noopener noreferrer">
          <span class="updateicon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>
            </svg>
          </span>
          <span class="updatepillmain">
            <b>${esc(t('Update version'))}</b>
            <i>${esc(t('Download from Gitee'))}</i>
          </span>
          <span class="updatepillver">v${esc(to)}</span>
        </a>
      </div>`;
    host.append(wrap);

    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };
    const close = () => {
        document.removeEventListener('keydown', onKey);
        wrap.remove();
        notifyPopupClosed();
    };
    document.addEventListener('keydown', onKey);

    wrap.addEventListener('click', (ev) => {
        if (ev.target === wrap || ev.target.closest('#updateClose')) {
            close();
            return;
        }
        // 点胶囊时窗口已经交给 Gitee，弹窗顺手收掉
        if (ev.target.closest('#updateDownload')) close();
    });

    wrap.querySelector('.updatesheet')?.focus();
}

/**
 * 大悬浮更新窗口。
 * - 默认跟随 App 语言；日期下方可以中 / 英切换（只影响这个窗口）
 * - × / 点背景：先关掉，下次打开还会出现
 * - 「不再提示这个版本」：记住当前版本，下一版再弹
 */
export function openReleaseNotes({ seen = seenVersion() } = {}) {
    const host = $('overlay');
    if (!host) return;

    const releases = releasesSince(seen);
    if (releases.length === 0) return;

    const latest = releases[0];
    const from =
        seen && seen !== latest.version
            ? `${seen} → ${latest.version}`
            : '';

    let lang = state.prefs.lang === 'zh' ? 'zh' : 'en';
    const t = (text) => translate(lang, text);

    const html = () => {
        const other = lang === 'zh' ? 'en' : 'zh';
        const otherLabel = other === 'zh' ? '中文' : 'English';
        const otherAria = t(
            other === 'zh' ? 'Switch to Chinese' : 'Switch to English',
        );
        return `
      <div class="sheet releasesheet" role="dialog" aria-modal="true"
           aria-labelledby="releaseKicker" tabindex="-1">
        <div class="releasehead">
          <div>
            <div class="releasekicker" id="releaseKicker">${esc(
                t("What's new"),
            )}</div>
            <div class="releasever">v${esc(latest.version)}</div>
            ${from ? `<div class="releasefrom">${esc(from)}</div>` : ''}
            <div class="releasemove">${esc(latest.date)}</div>
            <button class="releaselang" id="releaseLang" type="button"
                    aria-label="${esc(otherAria)}">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                   stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"
                   aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>
              </svg>
              <span>${esc(otherLabel)}</span>
            </button>
          </div>
          <button class="frclose" id="releaseClose" type="button"
                  aria-label="${esc(t('Close'))}">×</button>
        </div>
        <div class="releasebody">
          ${releases
              .map(
                  (r) => `
            <div class="releasepart">
              ${
                  releases.length > 1
                      ? `<div class="releaseparthead">
                           <b>v${esc(r.version)}</b>
                           <span>${esc(r.date)}</span>
                         </div>`
                      : ''
              }
              ${itemsHtml(r, lang)}
            </div>`,
              )
              .join('')}
        </div>
        <div class="releasefoot">
          <button class="savebtn" id="releaseDismiss" type="button">
            ${esc(t("Don't show this version again"))}
          </button>
        </div>
      </div>`;
    };

    host.replaceChildren();
    const wrap = document.createElement('div');
    wrap.className = 'overlay releasecover';
    wrap.innerHTML = html();
    host.append(wrap);

    const onKey = (ev) => {
        if (ev.key === 'Escape') close();
    };
    releaseOpen = true;
    const close = () => {
        document.removeEventListener('keydown', onKey);
        wrap.remove();
        releaseOpen = false;
        // APK 版本落后时，公告之后接着弹下载窗
        showApkUpdate(lang);
        notifyPopupClosed();
    };
    document.addEventListener('keydown', onKey);

    wrap.addEventListener('click', (ev) => {
        if (ev.target.closest('#releaseLang')) {
            lang = lang === 'zh' ? 'en' : 'zh';
            wrap.innerHTML = html();
            wrap.querySelector('#releaseLang')?.focus();
            return;
        }
        if (ev.target === wrap || ev.target.closest('#releaseClose')) {
            close();
            return;
        }
        if (ev.target.closest('#releaseDismiss')) {
            markReleaseSeen(latest.version);
            close();
        }
    });

    wrap.querySelector('.releasesheet')?.focus();
}