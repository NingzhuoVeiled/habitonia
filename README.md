# Habits

一个极简的习惯 + 健身打卡 PWA。加到 iPhone 主屏幕上用，数据是**纯 markdown**，存在你自己的私有 Git 仓库里——没有后端、没有数据库、没有账号体系，也没有第二份数据模型。

已在线运行：<https://habit-app-2sm.pages.dev>

## 三个不变量

1. **数据就是 markdown 文件**。app 读写的是你在 Obsidian 里已经用手写的那种行，不是从数据库导出/同步出来的副本。关掉这个 app，那些文件依然可以被人手编辑、被 Dataview 查询、被 git 记录。
2. **手机是唯一写者**。obsidian 那边只读；写入路径只有一条，所以不需要处理多人并发，只需要处理"同一个人在两台设备上先后改"。
3. **没有服务端**。托管服务只负责发静态文件；读写都从手机直连 Git 托管商的 API。

## 页面

| 页面 | 打开方式 | 内容 |
| --- | --- | --- |
| Habits | 底部 Tab | 今天每个习惯一行，点圆点完成（完成后可补心情 1–5 和一句备注）；行下方按顺序用 `- ` 列表显示最小要求 / 启动步骤 / 批注；下方是 Last 7 days，最近 7 天全勤的那一行会亮起来（扫光 + 火焰），右侧 `Year ›` 点开 Stats |
| Workout | 底部 Tab | 体重卡（折线 + 点击取点）、当月训练热力图（可翻月，格子内显示当天体重）、今天的动作表（自动保存；抗阻动作填重量 kg + 组数×次数，非抗阻动作填一个数值 + 自己设的单位）、全部历史；点动作名进这个动作的统计页 |
| Exercise | Workout 页点动作名 | 抗阻动作：全部时间的重量折线（第一次 → 最近一次）；单字段动作：本月折线 + 本年的折线，右上角 `kg` 开关把体重折线叠到两张图上（虚线、独立刻度） |
| Note | 底部 Tab | 单个 markdown 笔记文件，点 `Edit` 才进编辑 |
| Stats | 点顶部日期，或 Habits 的 `Year ›` | 每个习惯一张 20 周 GitHub 式热力图 + 累计 / 连击 |
| Settings | 点右上角齿轮（或同步圆点） | 连接、习惯增删改与排序、习惯批注与周末休息、动作增删改与排序（点名字改类型）、强调色、笔记字号与行距 |

## 数据格式

app 指向一个 Git 仓库（默认 `habit-and-workout`），里面长这样：

```
habit/2026-11.md     每个习惯一行，按天分组
workout/2026-11.md   每个动作一行，按天分组
notes.md             单个笔记
habits.json          唯一的配置源：有哪些习惯、有哪些动作
```

### 习惯

```markdown
- [x] get up before 7:30 [mood:: 4] [note:: 有点累 感觉起来的时候] [date:: 2026-11-16]
- [ ] english speaking 10min [date:: 2026-11-16]
- [x] study 1h [date:: 2026-11-16]

- [x] get up before 7:30 [date:: 2026-11-15]
```

天与天之间只隔一个空行，没有日期标题——每行自带 `[date:: …]`，所以文件被手工打散、重排也不会失去含义。

后缀字段全部可选，顺序固定为 `mood` → `note` → `date`：

| 字段 | 含义 |
| --- | --- |
| `[mood:: 1-5]` | 心情。1 很差，5 很好；不选就没有这个字段 |
| `[note:: …]` | 一句话随记 |
| `[done:: no]` | 明确跳过。行里显示 ✗，但完成率与连击仍按"没做"算 |
| `[date:: YYYY-MM-DD]` | 这一天 |

### 健身

```markdown
- [x] Bench Press [weight:: 37.5kg] [reps:: 5x5] [date:: 2026-11-12]
- [x] Pull-up [reps:: 7,5,5] [date:: 2026-11-12]
- [x] Hanging Leg Raise [reps:: 5x10] [date:: 2026-11-12]

- [x] Squat [weight:: 60kg] [reps:: 3x5] [date:: 2026-11-10]
```

自重动作没有 `weight` 字段。`reps` 两种写法：`5x5` 表示组数 × 次数（每组相同），`7,5,5` 表示逐组次数。重量一律带 `kg`。

动作分两类，决定 Workout 页每天问什么：

- **抗阻训练**（默认）— 两个输入：重量（固定 `kg`）+ 组数×次数。写出来就是上面那种带 `[weight::]` 和 `[reps::]` 的行。
- **非抗阻训练** — 一个输入 + 一个自己设的单位（`km`、`min`、`次`…）。输入框里只填数字，单位是动作定义的一部分，写在设置里；md 里写成 `[reps:: 5km]`，不写 `weight`。

类型和单位都是动作的定义，不是某一行的属性：在设置里点动作名就能改，改完从下一次渲染起生效，历史行不动。

### 配置

```json
{
  "version": 2,
  "logDir": "habit",
  "workout": {
    "file": "workout",
    "linkHabit": null,
    "exercises": [
      "Squat",
      { "name": "Pull-up", "type": "simple" },
      { "name": "Running", "type": "simple", "unit": "km", "aliases": ["Jog"] }
    ]
  },
  "habits": [
    { "name": "get up before 7:30" },
    {
      "name": "study 1h",
      "minimum": "10 min",
      "launcher": ["打开电脑，只留一个窗口", "手机放远", "计时 10 分钟"],
      "annotation": "先坐下来，做 10 分钟就算赢。\n\n为什么：我想成为能想清楚一件事的人。"
    }
  ]
}
```

- `habits[].name` — 页面上显示的名字，也是写进日志行的名字
- `habits[].aliases` — 改名前的老名字。**改名时老的自动进这里**，所以历史记录继续算数，不需要重写任何 md 文件
- `habits[].minimum` — 最小要求（可选）。Habits 行列表的第一行，也显示在月度页的 About 里
- `habits[].launcher` — 启动步骤（可选，一行一步）。Habits 行按顺序逐条显示，也显示在月度页的 About 里
- `habits[].annotation` — 自由 markdown 批注（可选）。Habits 行只显示第一行（去掉 markdown 记号），完整的在月度页 About 里
- `habits[].weekendRest` — `"on"` / `"off"`（默认 off）。开着时，周六日不需要打卡：连击跨过周末不断，月度完成率不算这两天，热力图和日历上画成休息而不是缺勤；周末真做了也照记，算一天
- `workout.exercises` — Workout 页按这个顺序出空行，跟历史无关。写字符串就是抗阻训练；写对象可以带 `type: "simple"`（单字段）、`unit`（单字段的单位）和 `aliases`（改名留下的老名字，历史列会并到现名下）
- `workout.linkHabit` — 写了习惯名的话，训练日志里当天有动作行就把这个习惯自动勾上（默认 `null`，关）
- 习惯和动作的顺序就是数组顺序，设置页的 `↑ ↓` 直接改它
- 其余字段（`logDir`、`deferColor`、`weekendStreak`）是历史遗留，当前代码不读

批注是**定义级**的：它描述这个习惯，不参与每天的日志行，也不参与冲突合并。Habits 行的列表顺序固定为 minimum → launcher → annotation。

## 工作方式

```
┌─ Cloudflare Pages ───────────┐  只有静态文件：html / css / mjs / 图标
│  habit-app-2sm.pages.dev     │  没有进程、没有数据库，看不到你的数据
└──────────┬───────────────────┘
           │ 手机下载、在浏览器里跑
           ▼
┌─ iPhone ─────────────────────┐  localStorage 存三样东西：
│  主屏幕上的 PWA               │  ① 数据镜像 ② 待推送队列 ③ token
└──────────┬───────────────────┘
           │ 带 token 直连 api.github.com
           ▼
┌─ 私有 Git 仓库 ───────────────┐  唯一数据源
│  habit-and-workout            │
└───────────────────────────────┘
```

### 同步模型

每次改动不是"上传文件"，而是：

1. 改本地镜像，标记该文件为脏；
2. 1.5 秒防抖后推送；
3. 推送带 `sha`（Git 的乐观锁）。sha 变了说明远端被人改过 → 409/422；
4. 冲突就三方合并：按 `(日期, 习惯名)` 取并集，同一格以本地为准；纯文本文件同样本地优先；
5. 合并后重写，最多 4 轮。

离线时改动留在脏队列里，联网、切回前台都会自动重推。**本地镜像就是主副本**，所以断网也能正常打开和打卡。

### 写入纪律

- 只改目标那一行，其他字节原样保留：不重排、不格式化、不删空行；
- 解析不出目标行就报错，绝不整体重写文件；
- 同一天重复保存训练 = 覆盖那一天的那组行，不会追加重复。

## 本地开发

需要 Node 20+，零依赖。

```bash
npm test                 # 93 个测试，node:test，无框架
node scripts/dev-server.mjs   # http://127.0.0.1:8787/web/
```

`HOST=0.0.0.0 node scripts/dev-server.mjs` 可以让同网段的手机访问（但 iOS 只认 HTTPS 才允许安装，局域网调试只能看不能装）。

**两种运行模式**：没配仓库时进"预览"模式，读 `test/fixtures/` 里的真实数据样本，改动只留在内存里，刷新即复原——用来调界面不会碰到真数据。配了仓库就是实时模式。

## 构建与部署

```bash
npm run build     # web/ → dist/
npm run deploy    # build + 上传到 Cloudflare Pages
npm run serve:dist  # 本地起 dist/（:8788），验证线上形态
```

`npm run build` 不是编译，浏览器直接跑 `.mjs`，它只做四件事：

1. 去掉 `dev-data.mjs`（它要读 `../../test/fixtures`，线上没有），把 `app.mjs` 里的 import 换成一个必抛错的桩，于是没配置时照旧落到连接页；
2. 按实际产出的文件重新生成 `sw.js` 的预缓存清单——清单里有一个 404，`addAll` 就整体失败、Service Worker 装不上；
3. 缓存名换成内容指纹 `lift-<hash>`，发新版自动换缓存；
4. 写 `.nojekyll`。

部署目标是 Cloudflare Pages 项目 `habit-app`，`wrangler` 走 OAuth，token 存在本机 `~/.config/.wrangler/`。`npm run deploy:github` 是备选路径（把 `dist/` 强制推到一个 GitHub Pages 仓库），当前不用——那需要公开仓库，而代码不想公开。

## 装到 iPhone 上

1. Safari 打开站点（**必须 Safari**，Chrome 加不了主屏）；
2. 在连接页填 Owner / Repo / Branch / Token → `Connect`；
3. 分享 → 添加到主屏幕。

Token 是 GitHub fine-grained PAT：`Only select repositories` 里**只勾数据仓库**，权限只要 `Contents: Read and write`。它只存在这台设备的 `localStorage` 里，不经过 Cloudflare。换域名或换端口都要重新填一次（按 origin 隔离）。

## 代码结构

```
web/
  index.html            骨架：顶栏、底部 Tab、浮层容器
  app.mjs               全部界面逻辑（~2200 行）
  style.css             样式，含深浅色
  core/                 纯函数，零依赖，全部有测试
    habit-log.mjs         解析 / 生成 `- [x] name [date:: …]` 行、改单行
    habit-config.mjs      习惯定义：排序、最小要求 / 启动步骤 / 批注、改名与 alias
    workout-config.mjs    动作定义：字符串 / 对象归一化、两类输入、改名与 alias
    workout-table.mjs     旧宽表 → 行日志（迁移脚本和预览模式用，已跑完迁移）
    workout-names.mjs     中文动作名 → 英文
    merge.mjs             冲突时的三方合并
    markdown.mjs          笔记页的极简 Markdown 渲染（含 ==高亮==）
  sync.mjs              本地镜像 + 脏队列 + 防抖 + 重试
  transport.mjs         Git Contents API（GitHub / Gitee）
  dev-data.mjs          预览模式的数据源，构建时剔除
  sw.js                 离线缓存
scripts/
  build.mjs             web/ → dist/
  deploy.mjs            dist/ → GitHub Pages（备选）
  dev-server.mjs        零依赖静态服务器
  migrate-workout.mjs   一次性迁移脚本
test/
  *.test.mjs            node:test，含解析、写入、合并、传输、渲染
  fixtures/             真实格式的数据样本（含个人记录，仓库必须保持私有）
```

## 几个设计取舍

**为什么是行日志而不是表格**：表格每加一个动作就要加一列，历史行全部要跟着改；行日志加动作只是多一种名字，旧数据不动。同一套解析器还能同时服务习惯和训练。

**为什么要别名**：习惯名字会改（"english speaking" → "english speaking 10min"）。重写历史文件既危险又没必要，让新名字认得老名字就够了。

**为什么不做服务端**：真正的需求只有"手机能改、电脑能看"。有服务端就要有账号、部署、备份、续费，而文件在 Git 里本来就有版本历史。

**为什么周末休息是习惯级开关**：`read` / `study` 这类只在工作日做的习惯，按天算连击会被每个周末打断，连击就失去了意义。开关打开后，周末不进完成率的分母、不打断连击，做了还算一天；没打开的习惯完全照旧。

**颜色规则**：心情 1–5 是红 → 橙 → 黄 → 浅绿 → 绿；"完成了但没选心情"用强调色（默认紫，可在设置里换，但不能选绿）；强调色同时驱动进度条、体重曲线和训练热力图。绿色专属于 5 分和同步状态点（连接成功 = 绿点）。

## 已知边界

- `pages.dev` 在国内网络下不稳定；要长期可靠得搬到有备案域名的自有服务器。
- 每次同步是"读一个文件 + 写一个文件"，GitHub 认证后 5000 次/小时，个人使用差两个数量级；将来先撞墙的是这个，不是托管。
- 训练热力图的深浅按"当天动作数 / 当月最多"分五档，不是总容量——因为自重动作没有重量，按容量算会变成 0。
