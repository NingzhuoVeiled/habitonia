# Habitonia

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![CI](https://github.com/NingzhuoVeiled/habitonia/actions/workflows/ci.yml/badge.svg)](https://github.com/NingzhuoVeiled/habitonia/actions/workflows/ci.yml)

**Habitonia**（习惯之国）是一个极简的习惯 + 健身打卡 PWA。加到 iPhone 主屏幕上用，数据是**纯 markdown**，存在你自己的私有 Git 仓库或这台设备上——没有账号体系，也没有第二份数据模型。好友层另有一个只存“卡片 + 好友关系”的 Cloudflare D1 小服务，不存日志。

> A minimalist habit + workout tracker PWA. Your data is plain markdown in your own Git repo — no accounts, no server-side logs.

已在线运行：<https://habitonia.pages.dev>

## 三个不变量

1. **数据就是 markdown 文件**。app 读写的是你在 Obsidian 里已经用手写的那种行，不是从数据库导出/同步出来的副本。关掉这个 app，那些文件依然可以被人手编辑、被 Dataview 查询、被 git 记录。
2. **手机是唯一写者**。obsidian 那边只读；写入路径只有一条，所以不需要处理多人并发，只需要处理"同一个人在两台设备上先后改"。
3. **数据没有服务端；好友层只有一个很小的卡片服务端**。托管 Pages 发静态文件，外加一个只转发好友卡的 Function；数据读写从手机直连 Git（或只留在本机）。好友之间互看时，只把段位、四维、每个习惯的维度、最近 14 天的习惯状态和当天各维 XP 写进 Cloudflare D1——不传心情、备注、任务名、训练和 token。

## 页面

| 页面 | 打开方式 | 内容 |
| --- | --- | --- |
| Habits | 底部 Tab | 今天每个习惯一行，点圆点完成（完成后可补心情 1–5 和一句备注）；行下方按顺序用 `- ` 列表显示最小要求 / 启动步骤 / 批注；右上角时钟按钮记录起床/睡觉时间（起床胶囊是太阳、睡觉胶囊是月亮；记录后左滑可撤销 / 改时间 / 删除），起床不晚于目标时间会自动勾选绑定的早起习惯，晚了会自动标记未完成；下方是 Last 7 days，最近 7 天全勤的那一行会亮起来（扫光 + 闪电） |
| Habit month | 点 Habits 行（圆点以外） | 月度热力图、打卡统计、状态（心情）折线图、习惯记录；顶部可翻月，折线图跟着上方热力图的月份走 |
| Workout | 底部 Tab | 体重卡（折线 + 点击取点）、当月训练热力图（可翻月，格子内显示当天体重）、今天的动作表（自动保存；抗阻动作每行一组，填重量 kg + 次数，行右侧有复制本组 / 新增空组的按钮；非抗阻动作填一个数值 + 自己设的单位）、全部历史；点动作名进这个动作的统计页 |
| Exercise | Workout 页点动作名 | 抗阻动作：全部时间的重量折线（第一次 → 最近一次）；单字段动作：本月折线 + 本年的折线，右上角 `kg` 开关把体重折线叠到两张图上（虚线、独立刻度） |
| Note | Habits 页右上角 · 打卡按钮左边 | 单个 markdown 笔记文件，点 `Edit` 才进编辑；左上角返回键回 Habits |
| Practice | 底部 Tab | 页面最上方是本月睡眠折线：睡觉在上、起床在下，两条线中间填充睡眠区间，右上角图例左边显示本月平均起床 / 平均睡觉 / 平均睡眠，点节点看「昨天 → 今天」、入睡/起床时刻和睡眠时长。下面是滴答清单里已完成的任务：今天列表、最近 7 天；每项 +5，不设上限。专注卡片显示今日专注时长、最近 7 天分钟数、今日会话和本月累计；专注只统计，不计 XP |
| Level | 底部 Tab | 总修为（练气 → 筑基 → … → 渡劫）和四个维度（肉身 / 韧性 / 智慧 / 灵魂）的 1–9 阶，维度按阶数从高到低排；每个习惯完成 +10；当天该做的习惯全做，习惯 XP 翻倍（6 个全做 = 120）；命中标签的滴答任务再 +5（english / study 两个任务也做完 = 130/天）。境界卡右上角 `XP log` 打开收支明细：顶部可切换今天 / 最近 7 天 / 全部时间（默认全部时间），按天列出习惯 / 全勤双倍 / 滴答任务的每一笔 XP，并汇总所选范围的收入、支出、净收入 |
| Friends | 底部 Tab | 好友列表和待处理请求；右上角 `+` 进入 Add friend 页（My code / 输入好友码 / 分享 / 停止共享）。点好友从底部弹出 3/4 屏详情：对方的段位 + 最近 7 天习惯卡片，段位卡右上角「四维」按钮弹出四维悬浮窗，卡底显示四维今天的 XP 增加（习惯 + 任务，按好友卡最近一次更新），下拉把手 / 点背景 / 点 × 都能关；连击 ≥ 7 的行和 Habits 页一样扫光 + 闪电。前台每 15 秒自动刷新 |
| Stats | 点顶部日期 | 每个习惯一张 20 周 GitHub 式热力图 + 累计 / 连击 |
| Settings | 点右上角齿轮（或同步圆点） | 先进入设置导航，再进子页：Profile（好友看到的显示名）、Sync & backup（GitHub / Gitee 托管商与本机模式 + 内置连接教程）、Data（备份与恢复）、Friends（好友列表 / 删除好友）、Habits、Workout、Dida、Appearance、Tabs（底部标签的显隐与左右顺序，至少保留一个）、Language（English / 中文）、Note、About → What's new（版本记录）。子页标题加大加粗，返回键回导航；齿轮或 Done 关闭 |

## 版本更新 / What's new

- 当前版本 **v1.0.0**（`package.json`、`android/app/build.gradle` 和 `web/core/releases.mjs` 保持一致）。
- 版本号与更新记录在 `web/core/releases.mjs`：`RELEASES` 第一条就是当前版本（`CURRENT_VERSION`）。
- 发新版：在数组最前面加一条 `{ version, date, items: [{ en, zh }] }`。版本号变了，用户下次打开 App 会看到大悬浮更新窗口；窗口里会显示 `旧版本 → 新版本`。
- 弹窗默认跟随 App 当前语言；日期下面有「中文 / English」切换按钮，可以在中英文更新内容之间来回切，只影响这个弹窗，不改 App 的语言设置。
- 只有点「不再提示这个版本」才会把当前版本记到本机 `lift:releaseSeen`；点 × 或背景只是本次关闭，下次打开还会弹。下一版版本号不同，会重新走一遍。
- 公告关掉后会接着弹第二张「下载新版」卡片：上方是 `本机版本 → 线上最新版本`，下方的大胶囊按钮显示「更新版本」，点击跳到 `GITEE_RELEASES_URL`（`https://gitee.com/ningzhuo/habitonia/releases`）。单条 release 可以用 `download` 字段覆盖这个地址。
- 这张下载卡只给 **Capacitor 原生壳（APK）** 用：启动时 `checkApkUpdate()` 会拉 `https://habitonia.pages.dev/version.json`（构建时由 `CURRENT_VERSION` 生成，含 `version` / `date` / `download`），比内置版本新才弹；浏览器 PWA 走 Service Worker 自动更新，不查也不弹。APK 已是最新版本时两个窗口都不出现。
- 设置 → About → What's new 页面最上方另有一个常驻的「下载最新版本」按钮，任何平台都能手动跳到同一个 Gitee 发行版页面；不依赖版本检查。
- 设置 → About → What's new 可以随时回看全部版本记录。

## 数据格式

app 指向一个 Git 仓库（默认 `habit-and-workout`），里面长这样：

```
habit/2026-11.md     每个习惯一行，按天分组
workout/2026-11.md   每个动作一行，按天分组
dida/2026-11.md      滴答已完成任务，一行一个
focus/2026-11.md     滴答专注记录，一行一次
notes.md             单个笔记
habits.json          唯一的配置源：有哪些习惯、有哪些动作、哪些标签算修为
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

### 起床 / 睡觉

Habits 页右上角的时钟按钮记录当天的起床和睡觉时间，写在 `habit/` 月文件里：

```markdown
- [x] clock [wake:: 07:12] [sleep:: 23:40] [date:: 2026-12-04]
- [x] clock [wake:: 07:30] [sleep:: 01:00] [late:: yes] [date:: 2026-12-03]
```

- `clock` 是固定的记录行，不算习惯，不参与完成率与连击。
- `wake` 用来判定绑定为"早起习惯"的习惯：不晚于目标时间自动勾选完成，晚于目标时间自动标记未完成（周末休息日除外）。
- 睡觉时间只记录，不做目标判断。
- 起床胶囊用太阳背景、睡觉胶囊用月亮背景；胶囊里直接点一下记录当前时间。
- 记录后向左滑胶囊，右边滑出三个动作：撤销、修改时间、删除。修改时间会弹出一行时间输入，保存后写回；撤销和删除都会清掉对应时间。
- 弹层左上角「补记」可以编辑最近 7 天（不含今天）的起床 / 睡觉：填入或留空保存，垃圾桶可以直接删除某一天；补记不会回头自动勾选早起习惯。
- 补记的睡觉时间左边有「熬夜」勾选：凌晨 1 点才睡时勾上，时间仍写在当天（`late:: yes`），表示这一觉属于当天夜里、发生在次日凌晨；不勾则按普通记录处理。
- 起床时间的撤销 / 删除还会把这次自动勾上的早起习惯退回去（打卡前本来就勾着的不动）；两个时间都清空时，这行 `clock` 一起从 md 里删掉。
- 修炼（Practice）页最上方是一张合并折线：睡觉时间在上、起床时间在下，两条线中间填充睡眠区间；右上角图例左边是本月平均起床 / 平均睡觉 / 平均睡眠时长。点任意节点显示「昨天 → 今天」的日期、入睡 → 起床时刻，以及自动算出的睡眠时长。时长按"入睡 → 次日起床"算；普通凌晨记录和带 `late:: yes` 的补记都会归到昨天那一夜。
- 配置里对应的字段：`{ "name": "get up before 7:30", "early": true, "earlyTarget": "07:30" }`

### 健身

```markdown
- [x] Bench Press [weight:: 37.5kg] [reps:: 5] [date:: 2026-11-12]
- [x] Bench Press [weight:: 37.5kg] [reps:: 5] [date:: 2026-11-12]
- [x] Pull-up [reps:: 7] [date:: 2026-11-12]
- [x] Pull-up [reps:: 5] [date:: 2026-11-12]

- [x] Squat [weight:: 60kg] [reps:: 5] [date:: 2026-11-10]
```

自重动作没有 `weight` 字段。抗阻动作**一行一组**，`reps` 就是这一组的次数。旧写法仍然能读：`5x5` 会拆成 5 组 × 5 次，`7,5,5` 会拆成 7 / 5 / 5 三组。重量一律带 `kg`。

动作分两类，决定 Workout 页每天问什么：

- **抗阻训练**（默认）— 每行一组，两个输入：重量（固定 `kg`）+ 次数。写给 Git 时一组一行，带 `[weight::]` 和 `[reps::]`。行右侧两个按钮：复制本组（填入同样的数据）和新增空组，只有这一行有数据时才能点。
- **非抗阻训练** — 一个输入 + 一个自己设的单位（`km`、`min`、`次`…）。输入框里只填数字，单位是动作定义的一部分，写在设置里；md 里写成 `[reps:: 5km]`，不写 `weight`。

类型和单位都是动作的定义，不是某一行的属性：在设置里点动作名就能改，改完从下一次渲染起生效，历史行不动。

### 滴答任务

```markdown
- [x] 写完周报 [id:: 69a850f8b9061f374d54a046] [tag:: 学习] [tag:: 工作] [project:: 工作] [time:: 14:30] [date:: 2026-11-30]
- [x] 整理桌面 [id:: 69a8511eb9061f374d54a047] [tag:: 生活] [project:: 生活] [time:: 22:10] [date:: 2026-11-30]
```

只读：App 从滴答的 `POST /open/v1/task/completed` 拉已完成任务，写进这份日志；不会创建、勾选或修改滴答里的任务。

| 字段 | 含义 |
| --- | --- |
| `[id:: …]` | 滴答 task id。去重和冲突合并的键；同名任务不会互相覆盖 |
| `[tag:: …]` | 任务标签，可以出现多次。经验由标签映射现算，不写在行上 |
| `[project:: …]` | 清单名，只为了在日志里看得懂；认不出来时省略 |
| `[time:: HH:MM]` | 完成时间（手机本地时区） |
| `[date:: YYYY-MM-DD]` | 完成日期（手机本地时区）；跨月任务写进对应月份文件 |

没有命中任何映射标签的任务也会保留——以后加映射时，历史任务还能算进来。标题里的 `[` `]` 会换成全角，避免和字段语法冲突。

第一次接入只从**接入当天**开始查，不回溯以前的滴答历史。打开 App、切回前台时同步；10 分钟内不重复请求。反勾选只回滚最近两天，更早的算已入账。

### 滴答专注

```markdown
- [x] Focus 25m [id:: f1] [type:: pomodoro] [start:: 09:00] [end:: 09:25] [min:: 25] [task:: 写完周报] [note:: Deep work] [date:: 2026-12-02]
- [x] Focus 90m [id:: f2] [type:: timing] [start:: 14:00] [end:: 15:30] [min:: 90] [task:: 阅读] [date:: 2026-12-02]
```

只读：App 从滴答的 `GET /open/v1/focus?from=…&to=…&type=0|1` 拉专注记录，写进 `focus/YYYY-MM.md`；`type=0` 是番茄钟，`type=1` 是正计时。不会创建、修改或删除滴答里的专注记录。

| 字段 | 含义 |
| --- | --- |
| `[id:: …]` | 滴答 focus id；和 `type` 一起组成去重键 `type:id`，番茄钟和正计时同 id 不会互相覆盖 |
| `[type:: pomodoro\|timing]` | 番茄钟 / 正计时 |
| `[start:: HH:MM]` / `[end:: HH:MM]` | 本地开始 / 结束时间；跨零点的会话归到开始日 |
| `[min:: N]` | 专注分钟数（`duration / 60` 四舍五入，最少 1）。官方文档写 `duration` 是秒，真实接口返回毫秒；同步时用开始 / 结束的墙钟时间判断单位，两种格式都兼容 |
| `[task:: …]` | 关联任务或计时器名，可以出现多次 |
| `[note:: …]` | 滴答专注备注，清洗后最多 500 字 |
| `[date:: YYYY-MM-DD]` | 开始日期（手机本地时区）；跨月写进对应月份文件 |

专注接口单次最多查 30 天，同步按 30 天切窗；番茄钟和正计时分别查。第一次同步只从**接入当天**开始，不补历史；`lift:dida:focus:since` 记这个日期，`lift:dida:focus:last` 记上次同步时间（都在本机 `localStorage`，断开滴答时清掉，日志文件保留）。今日 / 昨日在滴答里删掉的会话会在下次同步时回滚；同一个 `type:id` 的时长 / 备注在同步窗口内会替换原行，窗口外没重新拉到的保持原样。

专注**不参与修为**：没有每日上限、没有标签映射、不进 Level 页和好友卡。Practice 页只展示今日总时长、会话数、最近 7 天分钟柱状图、今日会话列表和本月累计。

### 配置

```json
{
  "version": 2,
  "logDir": "habit",
  "cultivation": { "since": "2026-09-01" },
  "dida": {
    "since": "2026-11-30",
    "tags": [
      { "tag": "学习", "soul": "智慧" },
      { "tag": "生活", "soul": "灵魂" }
    ]
  },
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
    { "name": "get up before 7:30", "soul": "韧性" },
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
- `habits[].soul` — 这个习惯归到哪个维度，四选一（肉身 / 韧性 / 智慧 / 灵魂）。设置里点习惯名就能改；不写就是未映射，历史 XP 仍算总修为，但不进任何一维
- `habits[].aliases` — 改名前的老名字。**改名时老的自动进这里**，所以历史记录继续算数，不需要重写任何 md 文件
- `habits[].minimum` — 最小要求（可选）。Habits 行列表的第一行，也显示在月度页的 About 里
- `habits[].launcher` — 启动步骤（可选，一行一步）。Habits 行按顺序逐条显示，也显示在月度页的 About 里
- `habits[].annotation` — 自由 markdown 批注（可选）。Habits 行显示完整批注：按空行分段、去掉 markdown 记号、自动换行；完整原文也在月度页 About 里
- `habits[].weekendRest` — `"on"` / `"off"`（默认 off）。开着时，周六日不需要打卡：连击跨过周末不断，月度完成率不算这两天，热力图和日历上画成休息而不是缺勤；周末真做了也照记，算一天
- `habits[].early` / `earlyTarget` — 早起习惯。`early: true` 时，起床打卡不晚于 `earlyTarget`（默认 `07:30`）就自动勾选完成，晚了自动标记未完成；只在设置 → Habits → 点习惯名里改
- `workout.exercises` — Workout 页按这个顺序出空行，跟历史无关。写字符串就是抗阻训练；写对象可以带 `type: "simple"`（单字段）、`unit`（单字段的单位）和 `aliases`（改名留下的老名字，历史列会并到现名下）
- `workout.historyOrder` — 历史表列的顺序（动作名数组，可选）。设置 → Workout 里的「历史列顺序」↑ ↓ 直接改它；没列到的动作按"最近出现过"排在后面，改名后旧名字也能认
- `workout.linkHabit` — 写了习惯名的话，训练日志里当天有动作行就把这个习惯自动勾上（默认 `null`，关）
- `cultivation.since` — 总修为从哪一天开始算（默认今天）。之前的记录不算；改这个日期等于重置修为
- `dida.since` — 滴答任务从哪一天开始算（接入当天）。它和 `cultivation.since` 各算各的，最后相加；改这个日期等于重置任务经验
- `dida.tags` — 标签 → 维度。一个任务命中多个标签时，按这里的顺序取第一个；没命中的任务照样记日志，但 0 XP
- 滴答 API token **不写在 habits.json 里**：它在设备的 `localStorage`（`lift:dida`），和 GitHub PAT 同级
- 习惯和动作的顺序就是数组顺序，设置页的 `↑ ↓` 直接改它（只影响 Habits / Workout 页的动作行；历史表的列顺序单独存在 `workout.historyOrder`）
- 其余字段（`logDir`、`deferColor`、`weekendStreak`）是历史遗留，当前代码不读

批注是**定义级**的：它描述这个习惯，不参与每天的日志行，也不参与冲突合并。Habits 行的列表顺序固定为 minimum → launcher 每一步 → annotation 每一段。

## 本地模式与好友

### 本地模式

不是所有人都想维护一个 Git 仓库。Settings → Sync & backup 里有 `Use local mode`；Settings → Language 可以切换 English / 中文（默认跟随系统语言，按设备保存）：

- 数据仍然用同一套 markdown（`habits.json` + `habit/*.md` + `workout/*.md` + `dida/*.md` + `focus/*.md` + `notes.md`），存在这台设备的 `localStorage`，不需要 GitHub、不需要 token。
- 页面、解析、修为、滴答同步全部复用同一套代码；区别只是没有 transport。
- Settings → Data 可以 `Export backup` / `Restore backup`。备份是一个 `habitonia-backup-YYYY-MM-DD.json`，内含所有数据文件原文 + 显示偏好 + 好友身份；**Git 和滴答 token 永远不在里面**。iPhone 上优先走系统分享存到“文件”/iCloud。
- localStorage 可能被系统清理，换手机也不会自动同步；本地模式要定期导出备份。恢复只允许在本地模式做，避免把备份直接推到 Git 仓库。

### 好友

1. 先在 Settings → Profile 填显示名（好友看到的名字）；然后 Friends 页右上角 `+` → Add friend → `Create my code`，得到一个 10 位好友码（去掉 0/1/I/O）。
2. 对方同样在 Add friend 页输入这个码 → 发送请求；你在 Friends 页的 Requests 里 Accept/Decline。接受后双方列表同时出现。
3. 每次打卡 / 滴答同步 / 改配置后，app 用 2 秒防抖把**好友卡**上传到 Cloudflare D1；Friends 页在前台时每 15 秒拉一次。
4. 删除好友在 Settings → Friends；确认后双方的连接一起删除。
4. 好友详情显示对方的境界和最近 7 天习惯状态；段位卡右上角「四维」按钮弹出四维阶数悬浮窗，卡底显示四维今天的 XP 增加。连击 ≥ 7 的行套用和 Habits 页一样的扫光 + 闪电。

好友卡（`web/core/friend-card.mjs`）只有这些字段：

```json
{
  "v": 1,
  "name": "Ning",
  "updated": "2026-12-01T12:00:00.000Z",
  "xp": 2500,
  "dims": [{ "name": "肉身", "xp": 420 }],
  "days": ["2026-11-18", "…", "2026-12-01"],
  "habits": [{ "name": "study 1h", "soul": "智慧", "states": [1, 0, 2, 3], "streak": 12 }],
  "today": { "date": "2026-12-01", "tasks": [{ "name": "智慧", "xp": 5 }] }
}
```

`states`：`1` done / `0` missed / `2` rest（周末休息）/ `3` unknown（那天习惯还没建立）。卡片保留 **14 天**，查看端总能截出“最近 7 天”，也能容忍对方最多 7 天没打开 app。卡片还带每个习惯所属的维度和当天各维的任务 XP 汇总，用来在好友详情底部显示“四维今日增加”。心情、备注、任务名、训练、体重、token 都不会上传。

**服务端**在 `functions/api/friends/`，只有三张表（`users` / `friends` / `requests`）：

- 注册时客户端生成 secret，只把 SHA-256 发给服务端；之后写卡片、请求、接受都用 `Authorization: Bearer <secret>`。
- 好友码是公开的；请求/接受决定谁出现在列表里，接受之前只能看到对方的名字和段位，看不到习惯明细。
- 服务端只存卡片和关系，不存任何日志原文。D1 的 schema 在 `server/schema.sql`，Function 第一次请求也会自动建表。

“实时”的边界：双方 app 都打开时，约 15–20 秒看到对方更新；对方 app 关闭时不会后台更新（iOS PWA 限制），看到的是最后一次上传。这不是 WebSocket 秒推。

## 工作方式

```
┌─ Cloudflare Pages ─────────────┐  静态文件 + 好友 Function
│  habitonia.pages.dev           │  /api/friends/* 只转发好友卡
└──────────┬─────────────────────┘
           │ 手机下载、在浏览器里跑
           ▼
┌─ iPhone ───────────────────────┐  localStorage：
│  主屏幕上的 PWA                 │  ① 数据镜像 ② 待推送队列
│                                │  ③ GitHub / 滴答 token ④ 好友码 + secret
└───────┬───────────────┬────────┘
        │               │
        │ 带 token 直连  │ 只上传卡片（Bearer secret）
        ▼               ▼
┌─ 私有 Git 仓库 ──┐  ┌─ Cloudflare D1 ───────────┐
│ habit-and-workout │  │ users / friends / requests │
│ 或本机 localStorage│  │ 段位、四维、14 天状态、今日各维 XP │
└───────────────────┘  └────────────────────────────┘
```

好友卡和日志各走各的：日志在 Git / 本机，卡片在 D1。D1 挂了不影响打卡和修为，只是好友看不到最新状态；下一次上传会补上。

### 同步模型

每次改动不是"上传文件"，而是：

1. 改本地镜像，标记该文件为脏；
2. 1.5 秒防抖后推送；
3. 推送带 `sha`（Git 的乐观锁）。sha 变了说明远端被人改过 → 409/422；
4. 冲突就三方合并：按 `(日期, 习惯名)` 取并集，同一格以本地为准；纯文本文件同样本地优先；
5. 合并后重写，最多 4 轮。

离线时改动留在脏队列里，联网、切回前台都会自动重推。**本地镜像就是主副本**，所以断网也能正常打开和打卡。

打开 App 时先用 localStorage 镜像渲染首屏，再后台拉远端；已配置过的设备不用等 GitHub（首次安装 / 每月第一天还没有当月基线时才显示 Loading）。滴答日志同样在后台加载，多一个数据源不会拖慢打开速度。

### 写入纪律

- 只改目标那一行，其他字节原样保留：不重排、不格式化、不删空行；
- 解析不出目标行就报错，绝不整体重写文件；
- 同一天重复保存训练 = 覆盖那一天的那组行，不会追加重复。

### 修为怎么算

修为不存计数器，每次渲染都从 `habit/*.md` 和 `dida/*.md` 现算，所以手改 md、换设备、冲突合并都不会让经验和日志对不上：

- 每天每个习惯完成 +10；当天所有该做的习惯都做了，习惯 XP 翻倍。6 个全做 = 120 XP/天（5 个全做 = 100 XP/天）；english / study 各自对应的滴答任务也完成，再各 +5，全满 130 XP/天
- 滴答任务每个命中标签映射的 +5，总修为和对应维度都加；**不设每日上限**
- 总修为 = 习惯从 `cultivation.since` 起、任务从 `dida.since` 起，两边相加 → 练气一层 … 渡劫大圆满；6 个习惯 + 两个任务全满一年（130/天）正好 47,450 到顶，任务更多会更快
- 每一维 = 归到这一维的习惯完成天数 × 10 + 映射到这一维的任务 XP → 1–9 阶；每天做约一年到 9 阶，任务会让它提前
- 一个习惯全勤一年 3,650 XP，足以把它所在的维度撑到 9 阶（3,600）；6 个习惯 + 两个任务全满一年到 47,450 上限；全勤之外再做任务，会超过这条基准线
- 没做的天加 0，不扣；只有取消勾选（改错）才会退 10；滴答任务最近两天反勾选会退 5，更早的不回滚
- 全勤奖励只加总修为，不进任何一维：6 个全做那天总修为 +120，各维仍只按完成的习惯加 +10（共 60）
- 周末休息的习惯在周末不进「全勤」的分母；真做了照样 +10
- 标签映射按 `dida.tags` 的顺序取第一个命中的；一个任务最多算一维，不会因为多个标签重复加分

`cultivation.since` 之前的习惯记录整段不算，`dida.since` 之前的任务记录也不算；想重新开始，改这两个日期就行，不用删日志。

## 本地开发

需要 Node 20+，零依赖。

```bash
npm test                 # 259 个测试，node:test，无框架
node scripts/dev-server.mjs   # http://127.0.0.1:8787/web/
npm run dev:api          # build + wrangler pages dev，全栈 + 本地 D1（:8789）
```

`HOST=0.0.0.0 node scripts/dev-server.mjs` 可以让同网段的手机访问（但 iOS 只认 HTTPS 才允许安装，局域网调试只能看不能装）。

**三种运行模式**：

- **预览**：没配仓库也没选本地模式，读 `test/fixtures/` 里的合成数据样本（结构真实、内容虚构），改动只留在内存里，刷新即复原——用来调界面不会碰到真数据。
- **本地**：设置里选 `Use local mode`，数据写 `localStorage` 的 `lift:file:*`，不需要 Git；Friends 仍可用。
- **Git**：配了仓库就是原来的实时模式。

只起 `dev-server.mjs` 时没有 Pages Functions，Friends 页的服务器请求会失败；要验收好友流程用 `wrangler pages dev` 那条。

## 构建与部署

```bash
npm run build     # web/ → dist/
npm run deploy    # build + 上传到 Cloudflare Pages
npm run serve:dist  # 本地起 dist/（:8788），验证线上形态
```

`npm run build` 不是编译，浏览器直接跑 `.mjs`，它只做四件事：

1. 去掉 `dev-data.mjs`（它要读 `../../test/fixtures`，线上没有），把 `app.mjs` 里的 import 换成一个必抛错的桩，于是没配置时照旧落到连接页；
2. 按实际产出的文件重新生成 `sw.js` 的预缓存清单——清单里有一个 404，`addAll` 就整体失败、Service Worker 装不上；
3. 缓存名换成内容指纹 `habitonia-<hash>`，发新版自动换缓存；
4. 写 `.nojekyll`。

部署目标是 Cloudflare Pages 项目 `habitonia`，`wrangler` 走 OAuth，token 存在本机 `~/.config/.wrangler/`。`npm run deploy:github` 是备选路径（把 `dist/` 强制推到一个 GitHub Pages 仓库），当前不用——GitHub Pages 没有 Pages Functions，好友功能在那里不可用。

### 好友服务端（一次性）

`functions/` 必须放在仓库根目录（不能放进 `dist/`），`wrangler pages deploy` 会把它和静态文件一起编译。`wrangler.toml` 已经把 `DB` 绑到 D1 `habitonia-friends`，`npm run deploy` 会带上这个绑定；当前账号的数据库已经建好并执行过 `server/schema.sql`。

换账号、重建数据库或改库名时，把新的 `database_id` 填回 `wrangler.toml`，或者在 Pages → habitonia → Settings → Functions → D1 database bindings 里手动绑定 `DB`：

```bash
npx --yes wrangler@latest d1 create habitonia-friends
# 把输出的 database_id 填进 wrangler.toml 的 [[d1_databases]]
npx --yes wrangler@latest d1 execute habitonia-friends --remote --file=server/schema.sql
```

建表也可以不手动跑：Function 第一次请求会执行 `CREATE TABLE IF NOT EXISTS`（每个 isolate 一次）。绑定没配好时 `/api/friends/*` 会返回 500，其他页面和打卡完全不受影响。

## 装到 iPhone 上

1. Safari 打开站点（**必须 Safari**，Chrome 加不了主屏）；
2. 在 Settings → Sync & backup 里选 GitHub 或 Gitee，填 Owner / Repo / Branch / Token → `Connect`；或者点 `Use local mode`，数据只放这台设备；
3. （可选）设置 → Dida → 填个人 API Token；在滴答网页版「设置 → 账户 → API Token」生成，再回设置里加标签映射；
4. （可选）Settings → Profile 填显示名；Friends → 右上角 `+` → `Create my code`，把好友码发给朋友；
5. 分享 → 添加到主屏幕。

托管商在 Sync & backup 顶部用 GitHub / Gitee 两个按钮切换，页面最下方的 **Setup guide（操作文档）** 有内置的分步教程：建仓库 → 生成令牌 → 填表单 → 确认同步，两家的差异（默认分支 `main` vs `master`、令牌权限）也都写在里面。

Token 是 GitHub fine-grained PAT：`Only select repositories` 里**只勾数据仓库**，权限只要 `Contents: Read and write`；Gitee 则在「设置 → 私人令牌」生成，勾 `projects` 权限。GitHub / Gitee 的 Owner、Repo、Branch、Token **分开保存**，切换托管商按钮时另一家的内容原样留着；表单改动只有点 `Connect` 才会替换当前连接。Token 只存在这台设备的 `localStorage` 里，不经过 Cloudflare。换域名或换端口都要重新填一次（按 origin 隔离）。滴答的 token 同样只在本机。

## 代码结构

```
web/
  index.html            骨架：顶栏（习惯页右上角：笔记 / 打卡 / 同步 / 设置）、底部 Tab（Habits / Workout / Practice / Level / Friends）、浮层容器
  app.mjs               组合根：加载数据、注册页面、全局事件
  runtime.mjs           共享状态、数据派生、显示偏好、修为计算、外壳
  pages/                每个页面的渲染与交互
    habits.mjs            Habits / 单个习惯月度页 / Stats
    workout.mjs           Workout / 体重 / 训练热力图 / 动作统计
    note.mjs              Note
    settings.mjs          设置导航 / Profile / Sync & backup / 连接教程 / Data / Friends / 习惯与动作编辑 / 显示偏好
    practice.mjs          Practice
    level.mjs             Level
    friends.mjs           Friends 列表 / 请求 / Add friend 页 / 好友详情 sheet
  style.css             样式，含深浅色
  core/                 纯函数，零依赖，全部有测试
    habit-log.mjs         解析 / 生成 `- [x] name [date:: …]` 行、改单行
    habit-config.mjs      习惯定义：排序、最小要求 / 启动步骤 / 批注、改名与 alias
    workout-config.mjs    动作定义：字符串 / 对象归一化、两类输入、改名与 alias
    cultivation.mjs       修为：每天经验、九重境界、四维 1–9 阶、任务标签映射、XP 收支明细
    friend-card.mjs       好友卡：白名单字段、维度与今日 XP 汇总、14 天窗口、最近 7 天、指纹
    friend-identity.mjs   好友码归一化、secret 生成与 SHA-256
    backup.mjs            本地备份：文件白名单、偏好、好友身份
    dida-api.mjs          滴答 Open API：清单、已完成任务、专注记录、日期窗口、200 条二分
    dida-log.mjs          滴答任务行：生成 / 解析 / 去重 / 按 id 删除
    focus-log.mjs         滴答专注行：生成 / 解析 / 按 type:id 去重 / 分钟汇总
    workout-table.mjs     旧宽表 → 行日志（迁移脚本和预览模式用，已跑完迁移）
    workout-names.mjs     中文动作名 → 英文
    merge.mjs             冲突时的三方合并（习惯 / 训练 / 滴答任务 / 专注）
    markdown.mjs          笔记页的极简 Markdown 渲染（含 ==高亮==）
    i18n.mjs              全局语言：英文原文 → 中文查表、系统语言检测
    tab-prefs.mjs         底部 Tab 的顺序与显隐：归一化、左右移动、至少保留一个
    git-config.mjs        Git 配置：GitHub / Gitee 各存一份，切换 Host 不互相覆盖
    setup-guides.mjs      Settings → 同步与备份 内置的 GitHub / Gitee 连接教程（英文 / 中文）
  sync.mjs              本地镜像 + 脏队列 + 防抖 + 重试
  transport.mjs         Git Contents API（GitHub / Gitee）
  friends-api.mjs       好友服务端客户端：注册 / 上传 / state / 请求
  friends-runtime.mjs   好友卡片生成、上传节流、轮询、缓存
  local.mjs             本地模式：种子配置、镜像读写、备份文件
  dev-data.mjs          预览模式的数据源，构建时剔除
  sw.js                 离线缓存
functions/
  api/friends/[[path]].js   Pages Function 适配层
  _lib/friends-core.mjs     路由 / 校验 / D1 store / 内存 store
server/
  schema.sql             D1 schema（Function 也会自动建表）
scripts/
  build.mjs             web/ → dist/
  deploy.mjs            dist/ → GitHub Pages（备选）
  dev-server.mjs        零依赖静态服务器
  migrate-workout.mjs   一次性迁移脚本
test/
  *.test.mjs            node:test，含解析、写入、合并、传输、渲染、好友卡、备份、服务端
  fixtures/             合成数据样本（结构真实、内容虚构，不含个人记录）
```

## 几个设计取舍

**为什么是行日志而不是表格**：表格每加一个动作就要加一列，历史行全部要跟着改；行日志加动作只是多一种名字，旧数据不动。同一套解析器还能同时服务习惯和训练。

**为什么要别名**：习惯名字会改（"english speaking" → "english speaking 10min"）。重写历史文件既危险又没必要，让新名字认得老名字就够了。

**为什么数据仍然不做服务端**：真正的需求只有"手机能改、电脑能看"。有服务端就要有账号、部署、备份、续费，而文件在 Git 里本来就有版本历史。本地模式再把"必须会 Git"这个门槛也去掉了。

**为什么好友层有一个小服务端**：互看 + 自动更新需要双方把最新状态写到同一个地方，手动互发卡片做不到。这个服务端只存聚合卡（段位、四维、14 天状态）和好友关系，不存日志、心情、备注、滴答、训练，也不做账号密码——好友码 + secret 就是全部身份。D1 挂了只影响好友刷新，不影响打卡。

**为什么好友卡是 14 天**：查看端要能截出"今天往前 7 天"，所以卡片至少要多带一周；这样即使对方 7 天没打开 app，最近 7 天仍然是真实的，不会把"没上传"误画成"没做"。

**为什么好友卡由本机现算**：和修为一样，卡片只是日志的一个投影。每次打卡后重新生成、指纹没变就不上传；手改 md、冲突合并、换设备都不会让好友看到和本地对不上的段位。

**为什么周末休息是习惯级开关**：`read` / `study` 这类只在工作日做的习惯，按天算连击会被每个周末打断，连击就失去了意义。开关打开后，周末不进完成率的分母、不打断连击，做了还算一天；没打开的习惯完全照旧。

**颜色规则**：心情 1–5 是红 → 橙 → 黄 → 浅绿 → 绿；"完成了但没选心情"用强调色（默认紫，可在设置里换，但不能选绿）；强调色同时驱动进度条、体重曲线和训练热力图。绿色专属于 5 分和同步状态点（连接成功 = 绿点）。

**为什么修为从日志推导**：存一个 XP 计数器，它总会在某次冲突、手改或换设备时和日志分叉，然后就要写迁移和修复工具。现算没有第二份真相：改了勾选，修为立刻跟着变；`cultivation.since` 是唯一的开关。

**为什么首屏先读镜像**：GitHub API 的往返延迟不可控（国内网络下尤其慢），而 localStorage 是同步的。先画镜像再后台刷新，打开就是秒开；代价是开头几秒可能看到上一次的数据，同步点会显示 `Refreshing…`。滴答日志也放在后台加载，不占首屏。

**为什么全勤奖励只加总修为**：四维是四条独立的线，各自只该对归到自己的习惯负责；翻倍奖励的是"今天该做的习惯都做了"这个整体事件，记在总修为上，不替任何一维刷分。

**为什么滴答任务单独一份日志**：任务是事件，习惯是每天的底线。混进 `habit/` 会让全勤、连击和热度图失真；单独 `dida/` 又能让经验继续从 md 现算，API 挂了、换设备、手改都不丢。专注也单独放 `focus/`：它和任务没有一一对应（正计时可以没有任务，一个任务也可以多次专注），混进任务行会把"完成"和"投入时长"两种事实搅在一起。

**为什么按标签而不是按清单映射维度**：清单经常按场景分（工作 / 生活），标签更接近"这件事修炼的是什么"。同一个清单里的任务可以进不同维度，改标签也不用移动任务。一个任务命中多个标签时按配置顺序取第一个，避免一个任务重复加分。

**为什么任务不自动勾习惯**：完成一个"study 1h"的任务不代表今天真的坐下来了一小时；自动勾选会把习惯的全勤变成任务数量的函数。任务和习惯各自记录，各算各的经验。

## 已知边界

- `pages.dev` 在国内网络下不稳定；要长期可靠得搬到有备案域名的自有服务器。
- 每次同步是"读一个文件 + 写一个文件"，GitHub 认证后 5000 次/小时，个人使用差两个数量级；将来先撞墙的是这个，不是托管。
- 训练热力图的深浅按"当天动作数 / 当月最多"分五档，不是总容量——因为自重动作没有重量，按容量算会变成 0。
- 滴答已完成任务接口单次最多 200 条；同步按 7 天分段，某段满 200 条就二分，避免截断。
- 滴答任务从**接入当天**起算，不回溯；反勾选只在最近两天内自动扣回，更早的已经入账。
- 滴答专注接口单次最多 30 天，同步按 30 天切窗；第一次同步也只从接入当天开始，不补历史。同一个 `type:id` 在同步窗口内会替换原行，今日 / 昨日删掉的会话会回滚；窗口外没重新拉到的保持原样。专注不计 XP。
- 滴答的 API token 是账号级的，只存在本机 `localStorage`；泄露了要去滴答网页版设置里吊销重发。
- Dida 的标签映射是**现算**的：改 `dida.tags` 会改变历史任务的经验，和改 `cultivation.since` 一样属于重置口径。
- 好友码是**能力码**：拿到码的人可以给你发请求；接受之前对方只能看到你的名字和段位，看不到习惯明细。码泄露了就换一个（后续加“重置码”），旧码对应的关系要先移除。
- 好友“实时”是 15 秒轮询：双方 app 都打开时约 15–20 秒看到更新；对方 app 关闭时不会后台更新。真秒推需要 WebSocket/SSE，且解决不了 app 关闭的问题。
- D1 主库不在国内，好友读写可能 100–300ms；本地打卡完全不依赖它。
- 本地模式的 `localStorage` 可能被系统清理，换手机也不会自动同步；备份文件里含好友 secret，和密码一样保管。
- 睡觉时间按点击时的本地日期记录；凌晨直接点睡觉会算到新的一天（图表仍会配成前一夜）。要把凌晨的觉明确算回前一天，用「补记 → 熬夜」。
- 备份只允许在本地模式恢复；Git 模式下恢复会绕过仓库的历史，容易把远端覆盖掉。

## 许可证

[MIT](LICENSE) © 2026 Ningzhuo

仓库里的 `test/fixtures/` 全部是合成数据，不对应任何真实个人记录。
