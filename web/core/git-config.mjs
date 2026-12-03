/**
 * git-config.mjs — Git 仓库配置，按托管商分开存。
 *
 * GitHub 和 Gitee 的 owner / repo / branch / token 各自独立；
 * 切换 Host 时只换当前显示的配置，另一家的内容原样留着。
 *
 * 存储结构（lift:cfg）：
 *   {
 *     active: 'github'|'gitee'|'',
 *     hosts:  { github: {...}, gitee: {...} },  // 连接过的配置
 *     drafts: { github: {...}, gitee: {...} },  // 表单里改了但没点 Connect 的
 *   }
 * hosts 和 drafts 分开，切 Host 时暂存的草稿不会偷偷改掉正在用的连接。
 * 旧版平铺结构（{ host, owner, repo, branch, token }）读取时自动兼容。
 */

export const CFG_KEY = 'lift:cfg';
export const CFG_HOSTS = ['github', 'gitee'];
export const DEFAULT_HOST = 'github';

export function normalizeHost(host) {
    return host === 'gitee' ? 'gitee' : DEFAULT_HOST;
}

function asText(value) {
    if (typeof value === 'string') return value;
    return value == null ? '' : String(value);
}

function normalizeEntry(host, cfg) {
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return null;
    return {
        host,
        owner: asText(cfg.owner).trim(),
        repo: asText(cfg.repo).trim(),
        branch: asText(cfg.branch).trim(),
        token: asText(cfg.token).trim(),
    };
}

/** branch 不算数：只填了 branch 的草稿不值得存 */
function isEmptyEntry(cfg) {
    return !cfg.owner && !cfg.repo && !cfg.token;
}

function isComplete(cfg) {
    return !!(cfg && cfg.owner && cfg.repo && cfg.token);
}

function emptyStore() {
    return { active: '', hosts: {}, drafts: {} };
}

function readEntries(source) {
    const out = {};
    if (!source || typeof source !== 'object' || Array.isArray(source)) return out;
    for (const host of CFG_HOSTS) {
        const cfg = normalizeEntry(host, source[host]);
        if (cfg && !isEmptyEntry(cfg)) out[host] = cfg;
    }
    return out;
}

export function readCfgStore(storage = globalThis.localStorage) {
    try {
        const raw = storage.getItem(CFG_KEY);
        if (!raw) return emptyStore();
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            return emptyStore();
        }

        // 新格式：连接过的配置 + 每家一份草稿
        if (parsed.hosts && typeof parsed.hosts === 'object' && !Array.isArray(parsed.hosts)) {
            const hosts = readEntries(parsed.hosts);
            const drafts = readEntries(parsed.drafts);
            const active = CFG_HOSTS.includes(parsed.active) ? parsed.active : '';
            return { active: hosts[active] ? active : '', hosts, drafts };
        }

        // 旧格式：平铺一份
        if (parsed.owner || parsed.repo || parsed.token) {
            const host = normalizeHost(parsed.host);
            const cfg = normalizeEntry(host, parsed);
            return { active: host, hosts: { [host]: cfg }, drafts: {} };
        }
        return emptyStore();
    } catch {
        return emptyStore();
    }
}

function writeCfgStore(storage, store) {
    try {
        const hosts = readEntries(store.hosts);
        const drafts = readEntries(store.drafts);
        const active = hosts[store.active] ? store.active : '';
        if (!active && Object.keys(hosts).length === 0 && Object.keys(drafts).length === 0) {
            storage.removeItem(CFG_KEY);
            return;
        }
        const payload = { active, hosts };
        if (Object.keys(drafts).length) payload.drafts = drafts;
        storage.setItem(CFG_KEY, JSON.stringify(payload));
    } catch {
        /* 配额满 / 隐私模式：配置留在内存里，下次再说 */
    }
}

/** 当前启用的配置；不完整就当作没连 */
export function loadActiveCfg(storage = globalThis.localStorage) {
    const store = readCfgStore(storage);
    const cfg = store.active ? store.hosts[store.active] : null;
    return isComplete(cfg) ? cfg : null;
}

/** 某一家保存过的配置：优先取没保存的草稿，再取连接过的 */
export function loadCfgForHost(host, storage = globalThis.localStorage) {
    const store = readCfgStore(storage);
    const key = normalizeHost(host);
    return store.drafts[key] ?? store.hosts[key] ?? null;
}

/** 只存这一家的草稿，不改变当前连接；和已连接的配置一样就不存 */
export function saveCfgDraft(cfg, storage = globalThis.localStorage) {
    if (!cfg) return;
    const store = readCfgStore(storage);
    const host = normalizeHost(cfg.host);
    const entry = normalizeEntry(host, cfg);
    const same =
        store.hosts[host] &&
        JSON.stringify(store.hosts[host]) === JSON.stringify(entry);
    if (!entry || isEmptyEntry(entry) || same) delete store.drafts[host];
    else store.drafts[host] = entry;
    writeCfgStore(storage, store);
}

/** 存这一家的配置并设为当前连接；这家之前的草稿作废 */
export function saveActiveCfg(cfg, storage = globalThis.localStorage) {
    if (!cfg) return;
    const store = readCfgStore(storage);
    const host = normalizeHost(cfg.host);
    const entry = normalizeEntry(host, cfg);
    if (!entry || isEmptyEntry(entry)) {
        delete store.hosts[host];
        delete store.drafts[host];
        if (store.active === host) store.active = '';
    } else if (isComplete(entry)) {
        store.hosts[host] = entry;
        delete store.drafts[host];
        store.active = host;
    } else {
        // 没填完就当作草稿，别抢占当前连接
        store.drafts[host] = entry;
    }
    writeCfgStore(storage, store);
}

/** 断开当前托管商，只删它自己那份；另一家的配置保留 */
export function clearActiveCfg(storage = globalThis.localStorage) {
    const store = readCfgStore(storage);
    if (store.active) {
        delete store.hosts[store.active];
        delete store.drafts[store.active];
    }
    store.active = '';
    writeCfgStore(storage, store);
}