## 训练笔记

- 保持规律饮食与睡眠。
- 训练量循序渐进。

---
## 训练
==一周两练==

ps: 重量(kg) 组x次

| 周一  | 周二  | 周三  | 周四  | 周五  | 周六  | 周日  |
| --- | --- | --- | --- | --- | --- | --- |
|     | 全身  |     |     |     |     | 上肢  |


| 日期         | 深蹲     | 卧推        | 引体向上  | 高位下拉   | 侧平举      | 悬垂举腿 | 侧 |
| ---------- | ------ | --------- | ----- | ------ | -------- | ---- | --- |
| 2026-09-05 | 40 3x5 | 30 3x5    | 7 5 5 |        |          |      |  |
| 2026-09-12 |        | 30 5x5    | 8 6 2 |        | 5 3x10 |      |  |
| 2026-10-28 |        | 32.5 5x5  | 8 6 3 | 25 2x8 | 5 3x10 | 3x10 |  |
| 2026-10-31 |        | 33.25 5x5 | 7 5 5 | 20 2x8 | 5 3x10 | 3x10 |  |
| 2026-11-01 |        |           |       |        |          | 5x10 |  |
| 2026-11-03 |  | 35 5x5 | 8 5 3 | 25 2x10 | 5 3x10 | 5x10 |  |
| 2026-11-06 |  | 36.25 5x5 | 9 5 3 | 25 2x8 |  | 5x10 | 5 3x10 |
| 2026-11-10 |  | 37.5 5x5 | 8 5 3 |  | 5 3x10 | 5x10 |  |
| 2026-11-12 |  | 37.5 5x5 | 7 5 5 | 25 10 7 | 5 3x10 | 5x10 |  |


## 训练日历

```dataviewjs
/* ═══════════════════════ 配置区 ═══════════════════════ */
const CONFIG = {
  color: "#22c55e",   // 锻炼日的绿色（想换深一点可改 #16a34a / #10b981）
};
/* ═════════════════ 以下为实现，一般不用改 ═════════════════ */

const WEEK = ["一", "二", "三", "四", "五", "六", "日"];

/* ── 样式一次性注入 ── */
const STYLE_ID = "gymcal-style";
let styleEl = document.getElementById(STYLE_ID);
if (!styleEl) {
  styleEl = document.createElement("style");
  styleEl.id = STYLE_ID;
  document.head.appendChild(styleEl);
}
styleEl.textContent = `
.gymcal{display:flex;flex-wrap:wrap;align-items:stretch;gap:18px;width:100%;box-sizing:border-box;margin:10px 0;padding:12px 14px;background:var(--background-secondary);border:1px solid var(--background-modifier-border);border-radius:12px;}
.gymcal-left{flex:0 0 auto;width:min(340px,100%);}
.gymcal-head{display:flex;align-items:center;gap:8px;margin-bottom:10px;}
.gymcal-btn{width:26px;height:26px;display:flex;align-items:center;justify-content:center;cursor:pointer;background:var(--background-primary);color:var(--text-normal);border:1px solid var(--background-modifier-border);border-radius:7px;font-size:14px;line-height:1;user-select:none;-webkit-user-select:none;touch-action:manipulation;-webkit-tap-highlight-color:transparent;}
.gymcal-btn:hover{background:var(--background-modifier-hover);}
.gymcal-title{font-weight:600;font-size:14px;}
.gymcal-stat{margin-left:auto;font-size:12px;color:var(--text-muted);}
.gymcal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;}
.gymcal-wd{text-align:center;font-size:11px;color:var(--text-faint);padding-bottom:2px;user-select:none;}
.gymcal-day{aspect-ratio:1;display:flex;align-items:center;justify-content:center;font-size:12.5px;border-radius:8px;color:var(--text-muted);user-select:none;-webkit-user-select:none;}
.gymcal-day.pad{visibility:hidden;}
.gymcal-day.on{background:${CONFIG.color};color:#fff;font-weight:600;}
.gymcal-day.today{box-shadow:inset 0 0 0 1.5px var(--text-muted);}
.gymcal-side{flex:1 1 260px;min-width:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:16px 24px;align-content:start;}
.gymcal-sec{min-width:0;}
.gymcal-sec-title{font-size:11px;font-weight:600;letter-spacing:.05em;color:var(--text-faint);margin:0 0 6px;}
.gymcal-sec-foot{padding-top:8px;font-size:11.5px;color:var(--text-faint);}
.gymcal-row{display:flex;align-items:baseline;gap:8px;padding:4px 0;border-bottom:1px solid var(--background-modifier-border);}
.gymcal-name{font-size:12.5px;color:var(--text-muted);min-width:56px;}
.gymcal-val{font-size:13px;font-weight:600;color:var(--text-normal);font-variant-numeric:tabular-nums;}
.gymcal-range{font-size:12.5px;color:var(--text-muted);font-variant-numeric:tabular-nums;}
.gymcal-date{margin-left:auto;font-size:11px;color:var(--text-faint);font-variant-numeric:tabular-nums;}
.gymcal-delta{margin-left:auto;font-size:12px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap;}
.gymcal-delta.up{color:var(--color-green,#22c55e);}
.gymcal-delta.down{color:var(--color-red,#ef4444);}
.gymcal-delta.flat{color:var(--text-faint);font-weight:400;}
`;

/* ── 从本文件的训练表解析：日期 → [{动作, 记录}] ── */
const path = dv.current().file.path;
const raw = await app.vault.adapter.read(path);
const rows = new Map();
let headers = null;
for (const line of String(raw || "").split("\n")) {
  const s = line.trim();
  if (!s.startsWith("|")) continue;
  const cells = s.replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());
  if (cells[0] === "日期") { headers = cells; continue; }
  const m = cells[0].match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) continue;
  const key = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  const items = [];
  if (headers) {
    for (let i = 1; i < cells.length; i++) {
      if (cells[i]) items.push({ name: headers[i], val: cells[i] });
    }
  }
  rows.set(key, items);
}
const dates = [...rows.keys()].sort();

/* 各动作最近一次成绩（按表头顺序） */
const latest = new Map();
for (const h of (headers || []).slice(1)) {
  for (const d of [...dates].reverse()) {
    const it = rows.get(d).find(x => x.name === h);
    if (it) { latest.set(h, { val: it.val, date: d }); break; }
  }
}

/* ── 通用小工具 ── */
const pad2 = n => String(n).padStart(2, "0");
const keyOf = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const shortDate = s => s.slice(5);
const fmt = n => String(Math.round(n * 100) / 100);

/* ── 进步：把一条记录换算成可比的数 ── */
function metric(val) {
  const t = String(val).trim().split(/\s+/);
  if (t.length === 1) {
    const m = t[0].match(/^(\d+(?:\.\d+)?)x(\d+)$/i);
    if (m) return { n: Number(m[2]), unit: "次" };              // 3x10 → 每组 10 次
    const n = parseFloat(t[0]);
    return isNaN(n) ? null : { n, unit: "" };
  }
  // 「32.5 5x5」「40 3x5」「5 3x10」取重量；「8 6 3」这种光次数取首组
  if (t[1].includes("x") || t[0].includes(".")) return { n: parseFloat(t[0]), unit: "kg" };
  return { n: parseFloat(t[0]), unit: "次" };
}

/* ── 渲染 ── */
const now = new Date();
let cur = new Date(now.getFullYear(), now.getMonth(), 1);

const card = dv.el("div", "", { cls: "gymcal" });

function section(title) {
  const sec = createDiv({ cls: "gymcal-sec" });
  sec.appendChild(createDiv({ cls: "gymcal-sec-title", text: title }));
  return sec;
}

function render() {
  card.replaceChildren();
  const y = cur.getFullYear(), mo = cur.getMonth();
  const left = createDiv({ cls: "gymcal-left" });
  const side = createDiv({ cls: "gymcal-side" });
  card.append(left, side);

  /* 左栏头部：上一月 / 年月 / 下一月 / 当月训练天数 */
  const head = createDiv({ cls: "gymcal-head" });
  const prev = createDiv({ cls: "gymcal-btn", text: "‹" });
  const next = createDiv({ cls: "gymcal-btn", text: "›" });
  prev.addEventListener("click", () => { cur = new Date(y, mo - 1, 1); render(); });
  next.addEventListener("click", () => { cur = new Date(y, mo + 1, 1); render(); });
  const prefix = `${y}-${pad2(mo + 1)}-`;
  const count = dates.filter(k => k.startsWith(prefix)).length;
  head.append(
    prev,
    createDiv({ cls: "gymcal-title", text: `${y} 年 ${mo + 1} 月` }),
    next,
    createDiv({ cls: "gymcal-stat", text: `训练 ${count} 天` })
  );

  /* 左栏：周一开头的网格 */
  const grid = createDiv({ cls: "gymcal-grid" });
  for (const w of WEEK) grid.appendChild(createDiv({ cls: "gymcal-wd", text: w }));

  const lead = (new Date(y, mo, 1).getDay() + 6) % 7;
  const days = new Date(y, mo + 1, 0).getDate();
  for (let i = 0; i < lead; i++) grid.appendChild(createDiv({ cls: "gymcal-day pad", text: "" }));
  for (let d = 1; d <= days; d++) {
    const key = `${y}-${pad2(mo + 1)}-${pad2(d)}`;
    const cell = createDiv({ cls: "gymcal-day", text: String(d) });
    const items = rows.get(key);
    if (items) {
      cell.addClass("on");
      cell.setAttribute("title", [key, ...items.map(i => `${i.name} ${i.val}`)].join("\n"));
    }
    if (key === keyOf(now)) cell.addClass("today");
    grid.appendChild(cell);
  }
  left.append(head, grid);

  /* 右栏：当前水平 / 进步 */
  const secLevel = section("当前水平");
  if (!latest.size) secLevel.appendChild(createDiv({ cls: "gymcal-name", text: "还没有训练记录" }));
  for (const [name, rec] of latest) {
    const row = createDiv({ cls: "gymcal-row" });
    row.append(
      createDiv({ cls: "gymcal-name", text: name }),
      createDiv({ cls: "gymcal-val", text: rec.val }),
      createDiv({ cls: "gymcal-date", text: shortDate(rec.date) })
    );
    secLevel.appendChild(row);
  }
  if (dates.length) secLevel.appendChild(createDiv({
    cls: "gymcal-sec-foot",
    text: `累计 ${dates.length} 次 · 上次 ${shortDate(dates[dates.length - 1])}`,
  }));

  const secProg = section("进步");
  const prog = [];
  for (const h of (headers || []).slice(1)) {
    const pts = [];
    for (const d of dates) {
      const it = rows.get(d).find(x => x.name === h);
      const m = it && metric(it.val);
      if (m) pts.push(m);
    }
    if (pts.length >= 2) prog.push({ name: h, from: pts[0], to: pts[pts.length - 1] });
  }
  if (!prog.length) secProg.appendChild(createDiv({ cls: "gymcal-name", text: "同一动作练两次以上才有对比" }));
  for (const p of prog) {
    const d = p.to.n - p.from.n;
    const flat = Math.abs(d) < 1e-9;
    const row = createDiv({ cls: "gymcal-row" });
    row.append(
      createDiv({ cls: "gymcal-name", text: p.name }),
      createDiv({ cls: "gymcal-range", text: `${fmt(p.from.n)} → ${fmt(p.to.n)}` }),
      createDiv({
        cls: "gymcal-delta " + (flat ? "flat" : d > 0 ? "up" : "down"),
        text: flat ? "持平" : `${d > 0 ? "+" : ""}${fmt(d)}${p.to.unit ? " " + p.to.unit : ""}`,
      })
    );
    secProg.appendChild(row);
  }

  side.append(secLevel, secProg);
}
render();
```
```dataviewjs
// =====================================================================
//  ⚖️ 每日体重追踪 · 折线图  v3.0
//  单折线（左轴）：体重值
// ---------------------------------------------------------------------
//  v3.0 美化 & 优化：
//   ★ 界面
//     - 卡片化布局：圆角卡片 + 标题栏 + 分段式时间范围按钮（过渡动画）
//     - 新增统计徽章行：⚖️最新（较范围首日）/ 📊最低·最高 / 📅记录天数 / 🎯距目标
//     - 新增 X 轴日期刻度：短范围按天稀疏标注，≥2 个月自动按月/季度/年对齐
//     - 线下渐变填充（fillOpacity 默认 0.12，设 0 关闭）；入场淡入动画（animate 可关）
//     - 提示框美化并新增「距目标」；空状态卡片美化
//   ★ 性能 / 稳定性
//     - ★ 补齐手机端触摸交互（v2 缺失）：点按显示、滑动吸附、松手保留 2 秒
//     - ResizeObserver 自适应：侧边栏开合、窗口缩放、手机旋转自动防抖重绘
//     - 缓存 SVG 元素引用：悬停移动不再每次 querySelector
//     - 数据点超过 maxNodes（默认 120）自动省略普通节点，长历史更流畅
//  v2 ：只追踪体重；信息行首末/最低最高；目标参考线；悬停显示变化量
//  任务格式（写在配置区指定路径下的笔记里，含子文件夹）：
//    - [x] weight [weight:: 70.5] [date:: 2026-08-31]   ← 推荐
//    - [x] weight 70.5 [date:: 2026-08-31]              ← 兼容（从文本解析）
// =====================================================================

// ============================ 配 置 区 ============================
const CONFIG = {
    // 扫描路径（含子文件夹），例如 "003-log"、"Daily/2026"
    // ""  = 整个仓库；"#habit" = 按标签；"Daily/xxx.md" = 单个文件
    scanPath: "300-log/habit",

    // 初始时间范围："all" | "year" | "month" | "week"
    defaultRange: "all",

    // 各时间范围显示的天数
    rangeDays: { week: 7, month: 30, year: 365, all: Infinity },

    // ===== 体重折线 =====
    weightColor: "#5b8def",     // 折线颜色
    weightUnit: "kg",           // 单位（仅用于显示）
    weightField: "weight",      // [weight:: 70.5] 的字段名

    // 两次体重记录间隔超过此天数时折线断开；设为 0 = 永不断开
    weightGapDays: 5,

    // 目标体重参考虚线；设为 null = 不显示
    targetWeight: null,

    // 是否只统计已勾选的任务（- [x]）；false = 勾没勾都算记录了体重
    ignoreUnchecked: false,

    // ===== ★ v3 外观 =====
    title: "⚖️ 每日体重追踪",   // 卡片标题；设为 "" 则按钮靠右单独一行
    showStats: true,            // 统计徽章行（随时间范围联动）
    showXLabels: true,          // 底部日期刻度
    chartHeight: 320,           // 图表高度（px）
    nodeRadius: 1,              // 折线节点半径；0 = 隐藏普通节点（悬停高亮仍显示）
    lineWidth: 1.5,             // 折线宽度
    fillOpacity: 0.12,          // 线下渐变填充强度（0~1）；0 = 关闭填充
    maxNodes: 120,              // 数据点超过该数量时自动省略普通节点（更流畅）
    animate: true,              // 入场淡入动画

    // ===== 交互 =====
    // "anywhere" —— 鼠标在绘图区任意位置移动即吸附最近日期（默认）
    // "nodes"    —— 仅当悬停到节点上才显示
    hoverMode: "anywhere",

    // ===== 标签 / 信息行 =====
    weightLabel: "体重追踪",
    showInfoLine: true,

    // ===== 手机端触摸 =====
    touchHideDelay: 2000,       // 触摸松手后提示框保留的毫秒数
};
// ==================================================================

/* ---------------- 小工具 ---------------- */
const pad2 = (n) => String(n).padStart(2, "0");
const WEEK_CN = ["日", "一", "二", "三", "四", "五", "六"];
const localKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const weekdayOf = (k) => "周" + WEEK_CN[new Date(k + "T00:00:00Z").getUTCDay()];
const fmtNum = (v) => Number.isInteger(v) ? String(v) : String(+v.toFixed(2));
const signNum = (v) => (v > 0 ? "+" : "") + fmtNum(v);   // 带正负号，如 +0.3 / -1.2

// 把 [date:: ...] 的值统一转成 "YYYY-MM-DD"；非法返回 null
function dateKeyOf(v) {
    if (v == null) return null;
    if (typeof v === "string") {
        const m = v.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
        return m ? `${m[1]}-${pad2(+m[2])}-${pad2(+m[3])}` : null;
    }
    if (typeof v === "object") {
        if (typeof v.toISODate === "function") { try { return v.toISODate(); } catch (e) {} }
        if (v.year != null && v.month != null && v.day != null)
            return `${v.year}-${pad2(v.month)}-${pad2(v.day)}`;
    }
    return null;
}
const validKey = (k) => !!k && !isNaN(Date.parse(k + "T00:00:00Z"));

// 从任务中提取体重值：优先 inline field [weight:: 70.5]，其次从文本解析
function weightOf(t) {
    // 方式1：dataview inline field
    if (t[CONFIG.weightField] != null) {
        const w = parseFloat(t[CONFIG.weightField]);
        if (Number.isFinite(w) && w > 0 && w < 500) return w;
    }
    // 方式2：从任务文本解析（如 "weight 70.5"、"体重：70.5"、"wt 70.5kg"）
    const txt = String(t.text || "");
    const m = txt.match(/(?:\bweight\b|\bwt\b|体重)\s*[:：]?\s*(\d+(?:\.\d+)?)/i);
    if (m) {
        const w = parseFloat(m[1]);
        if (Number.isFinite(w) && w > 0 && w < 500) return w;
    }
    return null;
}

/* ---------------- 1. 读取体重数据 ---------------- */
const path = (CONFIG.scanPath || "").trim();
let pages;
if (!path) pages = dv.pages();
else if (path.startsWith("#")) pages = dv.pages(path);
else if (/\.md$/i.test(path)) { const one = dv.page(path); pages = one ? [one] : []; }
else pages = dv.pages('"' + path + '"');

const daily = new Map();   // "YYYY-MM-DD" -> 体重值（同一天多条记录时取最后一条）

for (const pg of pages) {
    const tasks = pg.file && pg.file.tasks;
    if (!tasks || !tasks.length) continue;
    const walk = (arr) => {
        for (const t of arr) {
            const kids = t.subtasks && t.subtasks.length ? t.subtasks : (t.children || null);
            if (kids && kids.length) walk(kids);
            if (t.task == null) continue;                          // 只统计真正的任务行
            const key = dateKeyOf(t.date);
            if (!validKey(key)) continue;                          // 只统计带 [date:: ...] 的任务
            if (CONFIG.ignoreUnchecked && !t.completed) continue;  // 可选：只统计已勾选
            const w = weightOf(t);
            if (w == null) continue;                               // ★ 没有体重数值 → 完全忽略（其他习惯不追踪）
            daily.set(key, w);
        }
    };
    walk(tasks);
}

/* ---------------- 2. 生成逐日序列（体重 + 变化量） ---------------- */
const todayKey = localKey(new Date());
const keys = Array.from(daily.keys()).filter(validKey).sort();

const series = [];
if (keys.length) {
    const startKey = keys[0];
    const lastKey = keys[keys.length - 1];
    const endKey = lastKey > todayKey ? lastKey : todayKey;   // 兼容提前记录的未来任务
    const DAY = 86400000;

    let firstW = null, prevW = null;
    for (let t = Date.parse(startKey + "T00:00:00Z"), end = Date.parse(endKey + "T00:00:00Z");
         t <= end; t += DAY) {
        const k = new Date(t).toISOString().slice(0, 10);
        const weight = daily.has(k) ? daily.get(k) : null;

        let deltaPrev = null, deltaFirst = null;
        if (weight != null) {
            if (firstW == null) firstW = weight;
            if (prevW != null) deltaPrev = +(weight - prevW).toFixed(2);
            deltaFirst = +(weight - firstW).toFixed(2);
            prevW = weight;
        }
        series.push({ date: k, weight, deltaPrev, deltaFirst });
    }
}

// 全程首末（信息行用，不随时间范围变化）
let gFirst = null, gLatest = null;
for (const p of series) {
    if (p.weight != null) {
        if (gFirst == null) gFirst = p.weight;
        gLatest = p.weight;
    }
}

/* ---------------- 3. 界面与图表 ---------------- */
const host = (this && this.container) || dv.container || dv.el("div", "");
const root = document.createElement("div");
root.className = "hc7-card";
root.style.cssText = "margin:8px 0 14px;padding:12px 14px 8px;border:1px solid var(--background-modifier-border);border-radius:14px;background:var(--background-primary);box-shadow:0 1px 4px rgba(0,0,0,.05);";
host.appendChild(root);

// 公共样式只注入一次（与习惯折线图共用 hc7-* 样式，多实例 / 反复渲染不重复）
if (!document.getElementById("hc7-style")) {
    const st = document.createElement("style");
    st.id = "hc7-style";
    st.textContent = `
.hc7-btn { background:transparent;color:var(--text-muted);transition:background-color .15s ease,color .15s ease; }
.hc7-btn:hover { background:var(--background-modifier-hover);color:var(--text-normal); }
.hc7-chip { display:inline-flex;align-items:center;gap:5px;padding:1px 10px;border-radius:999px;background:var(--background-secondary);border:1px solid var(--background-modifier-border);font-size:11px;line-height:1.8;color:var(--text-muted);white-space:nowrap; }
.hc7-chip b { color:var(--text-normal);font-weight:600; }
.hc7-tip { animation:hc7-pop .12s ease; }
.hc7-plot { animation:hc7-rise .4s ease both; }
@keyframes hc7-pop { from { opacity:0;transform:translateY(3px); } to { opacity:1;transform:none; } }
@keyframes hc7-rise { from { opacity:0;transform:translateY(8px); } to { opacity:1;transform:none; } }
@media (prefers-reduced-motion: reduce) { .hc7-tip,.hc7-plot { animation:none; } }
`;
    document.head.appendChild(st);
}

function buildChart() {
    if (!series.length) {
        const empty = document.createElement("div");
        empty.style.cssText = "padding:22px 16px;border:1px dashed var(--background-modifier-border);border-radius:12px;background:var(--background-secondary);color:var(--text-muted);font-size:13px;line-height:2;text-align:center;";
        empty.innerHTML = `<div style="font-size:26px;line-height:1;margin-bottom:6px;">📭</div>` +
            `在 <b>${CONFIG.scanPath || "整个仓库"}</b> 下没有找到带体重数值的任务。<br>` +
            `任务格式示例：<code>- [x] weight [weight:: 70.5] [date:: 2026-08-31]</code>`;
        root.appendChild(empty);
        return;
    }

    /* ---- 顶部分段按钮（时间范围） ---- */
    const RANGE_DEFS = [
        { key: "week",  label: "近一周" },
        { key: "month", label: "近一月" },
        { key: "year",  label: "近一年" },
        { key: "all",   label: "全部" },
    ];
    let currentRange = CONFIG.rangeDays[CONFIG.defaultRange] ? CONFIG.defaultRange : "all";

    function makeSegment(list, onPick) {
        const seg = document.createElement("div");
        seg.style.cssText = "display:inline-flex;border:1px solid var(--background-modifier-border);border-radius:8px;overflow:hidden;background:var(--background-secondary);";
        const btns = {};
        list.forEach((d, idx) => {
            const b = document.createElement("button");
            b.type = "button";
            b.className = "hc7-btn";
            b.textContent = d.label;
            b.style.cssText = "padding:3px 11px;font-size:12px;line-height:1.6;border:none;cursor:pointer;font-family:inherit;" +
                (idx > 0 ? "border-left:1px solid var(--background-modifier-border);" : "");
            b.addEventListener("click", () => onPick(d.key));
            seg.appendChild(b);
            btns[d.key] = b;
        });
        return { el: seg, btns };
    }

    const rangeSeg = makeSegment(RANGE_DEFS, (k) => { currentRange = k; draw(); });

    /* ---- 标题行：标题居左，按钮居右 ---- */
    const headRow = document.createElement("div");
    headRow.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;margin-bottom:8px;" +
        (CONFIG.title ? "" : "justify-content:flex-end;");
    if (CONFIG.title) {
        const tt = document.createElement("div");
        tt.textContent = CONFIG.title;
        tt.style.cssText = "font-size:14px;font-weight:700;color:var(--text-normal);margin-right:auto;";
        headRow.appendChild(tt);
    }
    headRow.appendChild(rangeSeg.el);
    root.appendChild(headRow);

    /* ---- 统计徽章行（数值随时间范围联动，在 draw() 中刷新） ---- */
    let statRefs = null;
    if (CONFIG.showStats) {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;";
        const chip = (html) => {
            const c = document.createElement("span");
            c.className = "hc7-chip";
            c.innerHTML = html;
            row.appendChild(c);
            return c;
        };
        statRefs = {
            latest: chip(`⚖️ 最新 <b>—</b>`),
            minmax: chip(`📊 最低 <b>—</b> ／ 最高 <b>—</b>`),
            days:   chip(`📅 记录 <b>0</b> 天`),
        };
        if (CONFIG.targetWeight != null)
            statRefs.target = chip(`🎯 距目标 <b>—</b>`);
        root.appendChild(row);
    }

    /* ---- 信息行 ——「体重追踪 ｜ 首次 → 最新（Δ）｜ 起 ~ 止」 ---- */
    const info = CONFIG.showInfoLine ? document.createElement("div") : null;
    if (info) {
        info.style.cssText = "font-size:11px;color:var(--text-faint);margin:0 2px 6px;";
        root.appendChild(info);
    }

    /* ---- 图表容器 + 悬浮提示框 ---- */
    const chartWrap = document.createElement("div");
    // touch-action: manipulation —— 阻止手机端双击缩放误触，不影响正常上下滚动
    chartWrap.style.cssText = "position:relative;touch-action:manipulation;";
    root.appendChild(chartWrap);

    const svgHolder = document.createElement("div");
    if (CONFIG.animate) svgHolder.className = "hc7-plot";
    chartWrap.appendChild(svgHolder);

    const tooltip = document.createElement("div");
    tooltip.className = "hc7-tip";
    tooltip.style.cssText =
        "position:absolute;z-index:20;pointer-events:none;display:none;white-space:nowrap;" +
        "padding:8px 12px;border-radius:10px;border:1px solid var(--background-modifier-border);" +
        "background:var(--background-primary);box-shadow:0 4px 16px rgba(0,0,0,.16);" +
        "font-size:12px;line-height:1.9;color:var(--text-normal);";
    chartWrap.appendChild(tooltip);

    /* ---- 绘图状态 ---- */
    const uid = "hc7" + Math.random().toString(36).slice(2, 7);   // 渐变 id（多实例不冲突）
    let currentPoints = [], nodeXY = [], curW = 600, curH = Math.max(160, +CONFIG.chartHeight || 320);
    let plotInfo = null;
    let svgRefs = null;       // ★ v3 缓存 svg / 贯穿线 / 高亮节点引用
    let hoverIdx = -1;

    function niceTicks(lo, hi, target) {
        if (hi < lo) { const t = lo; lo = hi; hi = t; }
        if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
        const raw = (hi - lo) / target;
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const norm = raw / mag;
        const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag;
        const out = [];
        for (let v = Math.ceil(lo / step) * step; v <= hi + step * 1e-6; v += step)
            out.push(Math.abs(v) < step * 1e-6 ? 0 : +v.toFixed(6));
        return out;
    }
    const fmtTick = (v) => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString()
                     : Number.isInteger(v) ? String(v) : String(+v.toFixed(1));

    // 按记录间隔切分折线段（gap = 0 时永不断开）
    function buildWeightSegments(pts) {
        const gap = Math.max(0, +CONFIG.weightGapDays || 0);
        const segs = [];
        let cur = [], lastIdx = -Infinity;
        for (let i = 0; i < pts.length; i++) {
            if (pts[i].weight != null) {
                if (cur.length && gap > 0 && (i - lastIdx) > gap) { segs.push(cur); cur = []; }
                cur.push(i);
                lastIdx = i;
            }
        }
        if (cur.length) segs.push(cur);
        return segs;
    }

    function draw() {
        // 按钮高亮（未选中的清空内联样式，交给样式表以保留 hover 效果）
        for (const k in rangeSeg.btns) {
            const on = k === currentRange, b = rangeSeg.btns[k];
            b.style.background = on ? "var(--interactive-accent)" : "";
            b.style.color = on ? "var(--text-on-accent)" : "";
        }
        hideTip();

        const days = CONFIG.rangeDays[currentRange];
        currentPoints = Number.isFinite(days) ? series.slice(-days) : series.slice();
        const pts = currentPoints, n = pts.length;

        // ---- 统计徽章（随时间范围联动） ----
        if (statRefs) {
            let firstW = null, latestW = null, minW = Infinity, maxW = -Infinity, recDays = 0;
            for (const p of pts) {
                if (p.weight == null) continue;
                if (firstW == null) firstW = p.weight;
                latestW = p.weight;
                if (p.weight < minW) minW = p.weight;
                if (p.weight > maxW) maxW = p.weight;
                recDays++;
            }
            const hasW = latestW != null;
            const delta = hasW ? +(latestW - firstW).toFixed(2) : null;
            statRefs.latest.innerHTML = `⚖️ 最新 <b>${hasW ? fmtNum(latestW) : "—"}</b> ${CONFIG.weightUnit}` +
                (hasW && delta !== 0 ? `（${signNum(delta)}）` : "");
            statRefs.minmax.innerHTML = `📊 最低 <b>${hasW ? fmtNum(minW) : "—"}</b> ／ 最高 <b>${hasW ? fmtNum(maxW) : "—"}</b>`;
            statRefs.days.innerHTML   = `📅 记录 <b>${recDays}</b> 天`;
            if (statRefs.target) {
                let txt;
                if (!hasW) txt = "—";
                else {
                    const diff = +(latestW - CONFIG.targetWeight).toFixed(2);   // 正 = 高于目标
                    txt = diff === 0 ? "已达标 ✓" : signNum(diff);
                }
                statRefs.target.innerHTML = `🎯 距目标 <b>${txt}</b> ${CONFIG.weightUnit}`;
            }
        }

        // ---- 信息行 ----
        if (info && gFirst != null) {
            const gDelta = +(gLatest - gFirst).toFixed(2);
            info.innerHTML =
                (CONFIG.weightLabel
                    ? `<span style="color:${CONFIG.weightColor};font-weight:600;">${CONFIG.weightLabel}</span>` +
                      `<span style="opacity:.5;"> ｜ </span>`
                    : "") +
                `${fmtNum(gFirst)} → <b style="color:${CONFIG.weightColor};">${fmtNum(gLatest)}</b> ${CONFIG.weightUnit}（${signNum(gDelta)}）` +
                `<span style="opacity:.5;"> ｜ </span>${pts[0].date} ~ ${pts[n - 1].date}`;
        }

        // ---- 尺寸与边距 ----
        curW = Math.max(Math.floor(svgHolder.clientWidth || root.clientWidth || 600), 320);
        curH = Math.max(160, +CONFIG.chartHeight || 320);
        const M = { top: 16, right: 24, left: 56, bottom: CONFIG.showXLabels ? 24 : 14 };
        const pw = curW - M.left - M.right, ph = curH - M.top - M.bottom;
        plotInfo = { left: M.left, right: curW - M.right, pw: (n > 1 ? pw : 1) };

        const R    = Math.max(0, +CONFIG.nodeRadius || 0);
        const LW   = Math.max(0.5, +CONFIG.lineWidth || 2);
        const FILL = Math.min(1, Math.max(0, +CONFIG.fillOpacity || 0));
        const showNodes = R > 0 && n <= Math.max(1, +CONFIG.maxNodes || 120);

        // 值域（体重）
        let wLo = Infinity, wHi = -Infinity, hasWeight = false;
        for (const p of pts) {
            if (p.weight == null) continue;
            hasWeight = true;
            if (p.weight < wLo) wLo = p.weight;
            if (p.weight > wHi) wHi = p.weight;
        }
        if (!hasWeight) { wLo = 0; wHi = 1; }
        if (wHi - wLo < 1e-9) { wLo -= 1; wHi += 1; }
        const wp = (wHi - wLo) * 0.12; wLo -= wp; wHi += wp;

        // 比例尺（x 轴按天等距）
        const X  = (i) => M.left + (n <= 1 ? pw / 2 : (i / (n - 1)) * pw);
        const YW = (v) => M.top + ph - ((v - wLo) / (wHi - wLo)) * ph;

        let defs = "", base = "";

        // 左轴刻度（体重）+ 网格线
        for (const t of niceTicks(wLo, wHi, 5)) {
            const y = YW(t).toFixed(1);
            base += `<line x1="${M.left}" x2="${curW - M.right}" y1="${y}" y2="${y}" stroke="var(--background-modifier-border)" stroke-opacity="0.55"/>`;
            base += `<text x="${M.left - 7}" y="${+y + 3.5}" text-anchor="end" font-size="10" fill="var(--text-faint)">${fmtTick(t)}</text>`;
        }
        base += `<line x1="${M.left}" x2="${curW - M.right}" y1="${M.top + ph}" y2="${M.top + ph}" stroke="var(--background-modifier-border)"/>`;

        // ★ v3 X 轴日期刻度：短范围按天稀疏标注；≥2 个月按月对齐，更久自动降为季度/年
        if (CONFIG.showXLabels && n > 1) {
            let ticks = [], monthly = false;
            if (n > 61) {
                let mt = [];
                for (let i = 0; i < n; i++) if (pts[i].date.endsWith("-01")) mt.push(i);
                const maxTicks = Math.max(2, Math.floor(pw / 34));
                if (mt.length > maxTicks)
                    mt = mt.filter((i) => (+pts[i].date.slice(5, 7) - 1) % 3 === 0);
                if (mt.length > maxTicks)
                    mt = mt.filter((i) => pts[i].date.slice(5, 7) === "01");
                if (mt.length >= 3) { ticks = mt; monthly = true; }
            }
            if (!monthly) {
                const step = Math.ceil(n / 8);
                for (let i = 0; i < n; i += step) ticks.push(i);
                if (ticks[ticks.length - 1] !== n - 1) ticks.push(n - 1);
            }
            for (const i of ticks) {
                const k = pts[i].date, mo = +k.slice(5, 7);
                const txt = monthly
                    ? (mo === 1 ? k.slice(0, 4) + "年" : mo + "月")
                    : `${mo}/${+k.slice(8, 10)}`;
                base += `<text x="${X(i).toFixed(1)}" y="${M.top + ph + 15}" text-anchor="middle" font-size="10" fill="var(--text-faint)">${txt}</text>`;
            }
        }

        // 目标体重参考虚线
        const target = CONFIG.targetWeight;
        if (target != null && target > wLo && target < wHi) {
            const y = YW(target).toFixed(1);
            base += `<line x1="${M.left}" x2="${curW - M.right}" y1="${y}" y2="${y}" stroke="${CONFIG.weightColor}" stroke-opacity="0.35" stroke-dasharray="4 4"/>`;
            base += `<text x="${curW - M.right - 4}" y="${+y - 4}" text-anchor="end" font-size="10" fill="${CONFIG.weightColor}" fill-opacity="0.75">目标 ${fmtNum(target)}</text>`;
        }

        // 体重折线（分段，间隔过大时断开）+ 分段渐变填充
        const segs = buildWeightSegments(pts);
        const baseY = (M.top + ph).toFixed(1);
        if (FILL > 0) {
            defs += `<defs>` +
                `<lineargradient id="${uid}-w" x1="0" y1="0" x2="0" y2="1">` +
                `<stop offset="0%" stop-color="${CONFIG.weightColor}" stop-opacity="${FILL}"/>` +
                `<stop offset="100%" stop-color="${CONFIG.weightColor}" stop-opacity="0"/>` +
                `</lineargradient></defs>`;
        }
        for (const seg of segs) {
            if (FILL > 0 && seg.length > 1) {
                const up = seg.map(i => `${X(i).toFixed(1)},${YW(pts[i].weight).toFixed(1)}`);
                const x0 = X(seg[0]).toFixed(1), x1 = X(seg[seg.length - 1]).toFixed(1);
                base += `<polygon points="${up.join(" ")} ${x1},${baseY} ${x0},${baseY}" fill="url(#${uid}-w)" stroke="none"/>`;
            }
            if (seg.length > 1) {
                const pl = seg.map(i => `${X(i).toFixed(1)},${YW(pts[i].weight).toFixed(1)}`).join(" ");
                base += `<polyline points="${pl}" fill="none" stroke="${CONFIG.weightColor}" stroke-width="${LW}" stroke-linejoin="round" stroke-linecap="round"/>`;
            }
        }

        // 普通节点（只画有体重记录的日期；数据点过多时自动省略）
        nodeXY = [];
        for (let i = 0; i < n; i++) {
            const p = pts[i];
            const wy = p.weight != null ? YW(p.weight) : null;
            nodeXY.push({ x: X(i), wy });
            if (showNodes && wy != null)
                base += `<circle cx="${X(i).toFixed(1)}" cy="${wy.toFixed(1)}" r="${R}" fill="${CONFIG.weightColor}"/>`;
        }

        // 悬停贯穿虚线
        base += `<line class="hc-cross" x1="0" x2="0" y1="4" y2="${curH - 4}" stroke="var(--text-muted)" stroke-opacity="0.65" stroke-width="1" stroke-dasharray="4 3" visibility="hidden"/>`;

        // 高亮节点（内实心圆 + 外光圈）
        const hlR  = Math.max(R, 2.5);
        const hlRo = hlR + 3.5;
        base += `<g class="hc-hl-w" visibility="hidden" transform="translate(-99,-99)">` +
                `<circle r="${hlRo}" fill="none" stroke="${CONFIG.weightColor}" stroke-width="1.5" opacity="0.55"/>` +
                `<circle r="${hlR}" fill="${CONFIG.weightColor}" stroke="var(--background-primary)" stroke-width="1.5"/>` +
                `</g>`;

        // 交互热区
        let hits = "";
        if (CONFIG.hoverMode === "nodes") {
            const hitR = n > 200 ? 6 : n > 60 ? 9 : 12;
            for (let i = 0; i < n; i++) {
                const p = nodeXY[i];
                if (p.wy != null)
                    hits += `<circle class="hc-hit" data-i="${i}" cx="${p.x.toFixed(1)}" cy="${p.wy.toFixed(1)}" r="${hitR}" fill="transparent" style="cursor:crosshair;"/>`;
            }
        } else {
            hits = `<rect class="hc-area" x="${M.left - 4}" y="${M.top - 8}" width="${pw + 8}" height="${ph + 16}" fill="transparent" pointer-events="all" style="cursor:crosshair;"/>`;
        }

        svgHolder.innerHTML =
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${curW} ${curH}" width="100%" style="display:block;">` +
            defs + `<g pointer-events="none">${base}</g>${hits}</svg>`;

        // ★ v3 缓存交互元素引用（悬停时不再反复 querySelector）
        svgRefs = {
            svg:   svgHolder.querySelector("svg"),
            cross: svgHolder.querySelector(".hc-cross"),
            hlW:   svgHolder.querySelector(".hc-hl-w"),
        };
    }

    /* ---- 悬停提示（吸附 + 跟随指针） ---- */
    function showTip(i, clientX, clientY) {
        const p = currentPoints[i], pos = nodeXY[i];
        if (p == null || !pos || !svgRefs || !svgRefs.svg) return;

        // 贯穿虚线定位到该日期
        if (svgRefs.cross) {
            svgRefs.cross.setAttribute("x1", pos.x.toFixed(1));
            svgRefs.cross.setAttribute("x2", pos.x.toFixed(1));
            svgRefs.cross.setAttribute("visibility", "visible");
        }

        // 高亮节点移动到该日期的体重点（无记录则隐藏）
        if (svgRefs.hlW) {
            if (pos.wy != null) {
                svgRefs.hlW.setAttribute("transform", `translate(${pos.x.toFixed(1)},${pos.wy.toFixed(1)})`);
                svgRefs.hlW.setAttribute("visibility", "visible");
            } else {
                svgRefs.hlW.setAttribute("visibility", "hidden");
            }
        }

        // 提示框内容只在切换到新日期时重建
        if (i !== hoverIdx) {
            hoverIdx = i;
            let html = `<div style="font-weight:600;margin-bottom:2px;">${p.date} ${weekdayOf(p.date)}</div>`;
            if (p.weight != null) {
                html += `<div><span style="color:${CONFIG.weightColor};">●</span> 体重：<b>${fmtNum(p.weight)}</b> ${CONFIG.weightUnit}</div>`;
                if (p.deltaPrev != null)
                    html += `<div style="color:var(--text-muted);">较上次：${signNum(p.deltaPrev)} ｜ 较首日：${signNum(p.deltaFirst)}</div>`;
                if (CONFIG.targetWeight != null)
                    html += `<div style="color:var(--text-muted);">距目标：${signNum(+(p.weight - CONFIG.targetWeight).toFixed(2))} ${CONFIG.weightUnit}</div>`;
            } else {
                html += `<div><span style="color:${CONFIG.weightColor};opacity:.4;">●</span> 体重：<span style="color:var(--text-muted);">无记录</span></div>`;
            }
            tooltip.innerHTML = html;
        }

        // 提示框位置跟随指针（自动避让图表边界）
        const wr = chartWrap.getBoundingClientRect();
        tooltip.style.display = "block";
        const tw = tooltip.offsetWidth, th = tooltip.offsetHeight;
        let left = clientX - wr.left + 16;
        if (left + tw > wr.width - 4) left = Math.max(0, clientX - wr.left - tw - 16);
        let top = clientY - wr.top - 16;
        if (top + th > wr.height - 4) top = Math.max(0, clientY - wr.top - th - 12);
        if (top < 0) top = 4;
        tooltip.style.left = left + "px";
        tooltip.style.top = top + "px";
    }

    function hideTip() {
        tooltip.style.display = "none";
        if (svgRefs) {
            if (svgRefs.cross) svgRefs.cross.setAttribute("visibility", "hidden");
            if (svgRefs.hlW) svgRefs.hlW.setAttribute("visibility", "hidden");
        }
        hoverIdx = -1;
    }

    /* ===== 统一的指针处理（鼠标 + 触摸共用） ===== */
    function handlePointerAt(clientX, clientY, targetEl) {
        if (CONFIG.hoverMode === "nodes") {
            const hit = targetEl && targetEl.closest ? targetEl.closest(".hc-hit") : null;
            if (hit) showTip(+hit.getAttribute("data-i"), clientX, clientY);
            else hideTip();
            return;
        }

        // anywhere 模式：把指针 x 坐标换算成 SVG 坐标 → 吸附最近日期列
        if (!svgRefs || !svgRefs.svg || !plotInfo || !currentPoints.length) return;
        const r = svgRefs.svg.getBoundingClientRect();
        if (!r.width || !r.height) return;

        // 屏幕 x → SVG viewBox x
        const sx = (clientX - r.left) * curW / r.width;
        if (sx < plotInfo.left - 8 || sx > plotInfo.right + 8) { hideTip(); return; }

        // 吸附到最近的日期列（节点正上方/下方同样命中）
        const n = currentPoints.length;
        let i = 0;
        if (n > 1) {
            i = Math.round((sx - plotInfo.left) / plotInfo.pw * (n - 1));
            if (i < 0) i = 0;
            if (i > n - 1) i = n - 1;
        }
        showTip(i, clientX, clientY);
    }

    /* ---- 桌面端：鼠标悬停即时响应 ---- */
    svgHolder.addEventListener("mousemove", (e) => handlePointerAt(e.clientX, e.clientY, e.target), { passive: true });
    svgHolder.addEventListener("mouseleave", hideTip);

    /* ---- ★ v3 手机端：触摸显示 / 滑动吸附 / 松手延时隐藏 ---- */
    let touchHideTimer = null;
    const cancelTouchHide = () => { if (touchHideTimer) { clearTimeout(touchHideTimer); touchHideTimer = null; } };
    const scheduleTouchHide = () => {
        cancelTouchHide();
        touchHideTimer = setTimeout(hideTip, Math.max(0, +CONFIG.touchHideDelay || 2000));
    };

    svgHolder.addEventListener("touchstart", (e) => {
        if (e.touches.length > 1) return;          // 多指（捏合缩放）交给系统处理
        const t = e.touches[0]; if (!t) return;
        e.preventDefault();                        // 阻止合成 click 与双击缩放误触
        cancelTouchHide();
        handlePointerAt(t.clientX, t.clientY, document.elementFromPoint(t.clientX, t.clientY));
    }, { passive: false });

    // 按住滑动可连续吸附日期
    svgHolder.addEventListener("touchmove", (e) => {
        if (e.touches.length > 1) return;
        const t = e.touches[0]; if (!t) return;
        e.preventDefault();
        cancelTouchHide();
        handlePointerAt(t.clientX, t.clientY, document.elementFromPoint(t.clientX, t.clientY));
    }, { passive: false });

    svgHolder.addEventListener("touchend", scheduleTouchHide);
    svgHolder.addEventListener("touchcancel", scheduleTouchHide);

    /* ---- ★ v3 自适应：容器宽度变化时防抖重绘（侧边栏 / 旋转 / 缩放窗口） ---- */
    let lastW = svgHolder.clientWidth, roTimer = null;
    if (typeof ResizeObserver !== "undefined") {
        const ro = new ResizeObserver(() => {
            if (!root.isConnected) { ro.disconnect(); return; }
            const w = svgHolder.clientWidth;
            if (w && Math.abs(w - lastW) > 20) {
                lastW = w;
                clearTimeout(roTimer);
                roTimer = setTimeout(draw, 150);
            }
        });
        ro.observe(root);
    }

    requestAnimationFrame(draw);
}

buildChart();
```
