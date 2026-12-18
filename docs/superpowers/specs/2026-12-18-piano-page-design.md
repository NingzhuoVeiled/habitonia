# Piano 页面设计

- 日期：2026-12-18
- 状态：方案已确认，待实现
- 范围：新增底部 Piano Tab、BPM 记录与统计；不改服务端、不联动 XP / 成就

## 1. 目标

在 Habitonia 里加一个钢琴练习记录页：

- 记录曲目下每个系统（乐谱的一行）和每个小节的 BPM 练习情况。
- 只记 BPM，不记时长；日期只有“今天”一种，不补记历史。
- 页面分两部分：今日记录、统计表格。
- 曲目 / 系统 / 小节结构由用户预设维护，录入时只能从预设里选。
- 数据跟现有数据一起存 Git、同步、参与备份与冲突合并。

## 2. 入口与页面结构

- 底部导航新增第 6 个 Tab **Piano**，加入 `TAB_KEYS` / `TAB_LABELS`，可在设置 → Tabs 显隐和排序；已有用户升级后补在末尾且默认显示。
- Piano 主页面上下两张卡片：
  1. 今日记录
  2. 统计表格
- 今日记录卡片标题旁有“曲目管理”入口，进入带返回键的独立子页面 `piano-pieces`。
- 页面中英文文案都补齐；新增 `piano.css`。

## 3. 今日记录

- 曲目以折叠列表展示：
  - 默认展开今天已有 BPM 记录的曲目；
  - 点曲目展开 / 折叠它的系统与小节；
  - 每个系统行右侧显示今天记录的 BPM 胶囊；小节缩进显示在系统下面。
- 点系统行或某个小节行 → 在行下就地展开 BPM 数字输入框；保存后追加一条记录。
- 同一天同一个系统 / 小节可以记多条 BPM（如 60、70、80）。
- 每个 BPM 胶囊带删除按钮，删除后显示撤销 Toast。
- 没有曲目时显示空态并引导去曲目管理。

## 4. 统计表格

- 顶部筛选：全部曲目 / 某一首曲目。
- 列：项目、最高 BPM、最近 BPM、练习天数、最近日期。
- 行按 曲目 → 系统 → 小节 分组，小节缩进；显示全部预设项，未练过的值显示 `—` / `0`。
- 统计口径（全部历史）：
  - 最高 BPM：历史最大值。
  - 最近 BPM：按日期排序后，同日按录入顺序取最后一条。
  - 练习天数：有记录的不同日期数。
  - 最近日期：最后一条记录的日期。
- 不做日期范围筛选。

## 5. 曲目管理子页面

- 路由 `piano-pieces`，从 today 卡片进入，返回 Piano 主页面。
- 树形管理：曲目 → 系统 → 小节。
  - 新建 / 改名 / 删除曲目。
  - 曲目下新建 / 改名 / 删除系统（默认名 `系统 N`）。
  - 系统下逐个添加 / 改名 / 删除小节（默认编号取已有数字最大值 + 1）。
- 记录用内部 ID 关联，改名不丢历史。
- 删除结构不物理清日志：旧 BPM 行留在月文件里，但因 ID 已不在配置中而不再出现在今日记录和统计表。

## 6. 数据模型

### 6.1 结构配置 `piano.json`

仓库根目录文件，和 `habits.json` 同级：

```json
{
  "version": 1,
  "pieces": [
    {
      "id": "p_xxx",
      "name": "曲名",
      "systems": [
        {
          "id": "s_xxx",
          "name": "系统 1",
          "measures": [{ "id": "m_xxx", "label": "1" }]
        }
      ]
    }
  ]
}
```

- ID 全局唯一，生成格式 `前缀_随机串`。
- 缺失 / 空配置按空配置处理；结构清洗、补齐 ID 在 `core/piano-config.mjs`。

### 6.2 BPM 日志 `piano/YYYY-MM.md`

按月一个文件，一行一条记录：

```
- [x] BPM 72 [id:: r_xxx] [date:: 2026-12-18] [bpm:: 72] [pid:: p_xxx] [piece:: 曲名] [sid:: s_xxx] [system:: 系统 1] [mid:: m_xxx] [measure:: 1]
```

系统级记录省略 `[mid::]` / `[measure::]`。文本字段用 `cleanText` 把方括号换成全角，避免破坏 token 语法。

- 解析只收 checked、带 `id` / `date` / `pid` / `sid` / 正数 `bpm` 的行。
- `indexPiano(months)` 生成按天与按 id 的索引；按月文件名排序、行序保留。

## 7. 同步、备份与本地模式

- `sync.mjs`：`piano/` 加入日志前缀；提交信息 `piano: YYYY-MM-DD`；冲突合并按记录 id 三方合并（`mergePiano`）。
- `piano.json` 走普通文件合并（与 `habits.json` 一致，本地优先）。
- `core/backup.mjs`：白名单允许 `piano.json` 和 `piano/YYYY-MM.md`。
- `local.mjs`：本地模式加载 / 导出 `piano.json` 与 `piano/` 月文件。
- 首屏镜像（`loadLiveMirror`）与完整加载（`loadLive`）都读取 `piano.json` 和 `piano/` 月文件；当月 `piano/YYYY-MM.md` 始终拉一次基线，保证第一条写入能被判脏推送。
- 新文件加入 `refreshDerived()` 的索引计算：`state.pianoCfg`、`state.piano`、`state.pianoByDate`、`state.pianoById`、`state.pianoEntries`。

## 8. 状态与交互

- `state.pianoOpen`：展开的曲目 id 列表；首次进入默认展开今日有记录的曲目。
- `state.pianoTarget`：当前正在录 BPM 的目标 `{ pieceId, systemId, measureId }`；为空表示没有展开输入框。
- `state.pianoFilter`：统计表曲目筛选，默认 `all`。
- BPM 校验：1–1000 的正整数；失败提示，成功追加并保持输入框打开便于连续录入。
- 曲目管理的新增 / 改名使用现有 overlay sheet 形式；删除前确认，并支持撤销。

## 9. 测试

- `test/piano-config.test.mjs`：解析 / 规范化 / CRUD / 默认小节编号。
- `test/piano-log.test.mjs`：行生成与解析、括号清洗、追加 / 删除、索引顺序、统计口径、今日分组、merge。
- 现有 `tab-prefs` / `backup` / `local` / `sync` 测试随新路径与新 Tab 更新。
- 跑 `npm test` 与 `npm run build` 验证。
