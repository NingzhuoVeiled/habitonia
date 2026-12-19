/**
 * releases.mjs — 版本号与更新记录。
 *
 * 发新版时：把新条目插到 RELEASES 最前面（version 用 1.1.0 / 1.2.0 这种），
 * CURRENT_VERSION 永远取第一条。用户看过的版本记在 localStorage 里，
 * 下一版版本号变了就会再弹一次更新窗口。
 */

export const RELEASES = [
    {
        version: '1.7.0',
        date: '2026-12-19',
        items: [
            {
                en: 'You can now record Miss marks between measures, between systems, and before or after the first and last system; each transition shows today\'s count and can be removed one at a time with undo.',
                zh: '现在可以在小节之间、系统之间以及首尾记录 Miss；每个过渡位置显示今日次数，可逐条删除并撤销。',
            },
            {
                en: 'The statistics table lists any transition with recorded misses as its own row (for example Measure 1 → 2 or System 1 → System 2) with the cumulative error count.',
                zh: '统计表会把有 Miss 记录的过渡位置单独列一行（如小节 1 → 2、系统 1 → 系统 2），显示累计错误次数。',
            },
        ],
    },
    {
        version: '1.6.0',
        date: '2026-12-18',
        items: [
            {
                en: 'Piano now opens as a score-like page for the selected piece: systems are drawn as five-line staves with measure cells, and tapping a system or measure records today\'s BPM in place.',
                zh: 'Piano 页改为选中曲目后的谱面视图：系统画成五线谱行、内部分成小节格；点系统或小节就地记录今天的 BPM。',
            },
            {
                en: 'Each system and measure now has a Miss button that adds one error mark for today; today\'s error count can be removed one at a time with undo.',
                zh: '每个系统和小节新增「错」按钮，点一次记今天一次错误标记；今日错误数可逐条删除并撤销。',
            },
            {
                en: 'Use the top-right toggle to switch between the score view and statistics for the current piece, including cumulative error counts; "Edit score" lets you manage pieces, systems and measures in place, and Copy duplicates a system with its measures as the next system.',
                zh: '右上角可一键在谱面记录与统计之间切换，统计包含累计错误次数；「编辑谱面」可就地维护曲目、系统和小节，系统旁的「复制」可连同小节复制为下一个系统。',
            },
        ],
    },
    {
        version: '1.5.0',
        date: '2026-12-18',
        items: [
            {
                en: 'New Piano tab: pick a piece, a system (one line of the score) or a measure, and record the BPM you practised today; tap a system or measure to add multiple BPM entries, and remove any entry with undo.',
                zh: '新增 Piano（钢琴）页：选择曲目、系统（一行谱）或小节，记录今天练到的 BPM；点系统或小节可连续录入多条 BPM，单条可删除并撤销。',
            },
            {
                en: 'The statistics table lists every preset system and measure with its highest BPM, latest BPM, practice days and last practice date, and can be filtered by piece.',
                zh: '统计表格列出全部预设的系统与小节，显示最高 BPM、最近 BPM、练习天数和最近日期，并可按曲目筛选。',
            },
            {
                en: 'Manage pieces, systems and measures in a dedicated subpage; renaming keeps the BPM history, and all records sync with your repository and backups.',
                zh: '在曲目管理子页维护曲目、系统和小节；改名不会丢掉历史记录，所有记录随现有数据一起同步和备份。',
            },
        ],
    },
    {
        version: '1.4.1',
        date: '2026-12-17',
        items: [
            {
                en: 'Renaming a task in Dida now updates its name in older focus and completed-task records too, so Habitonia only shows the current name.',
                zh: '在滴答里给任务改名后，Habitonia 的旧专注记录和已完成任务记录也会同步成新名字，不再同时出现旧名和新名。',
            },
        ],
    },
    {
        version: '1.4.0',
        date: '2026-12-06',
        items: [
            {
                en: 'New Focus Statistics page on Practice: today and lifetime earned Spirit stones and focus time, Day / Week / Month / Custom donut charts with Focus Ranking by List, Tag or Task, and a year heatmap you can filter by a specific list, tag or task.',
                zh: '修炼页新增「专注统计」：今日 / 累计获得灵石与专注时长，日 / 周 / 月 / 自定义环形图，Focus Ranking 可按清单 / 标签 / 任务切换，最下方年度热力图可按具体清单 / 标签 / 任务筛选。',
            },
            {
                en: 'Focus records now carry the Dida list name. Existing history is enriched with list names once, without adding or deleting sessions or changing Spirit stones; sessions with no list show as Unclassified.',
                zh: '专注记录会带上滴答清单名；历史记录会一次性补全清单，不新增 / 删除会话，也不改变灵石；拿不到清单的记录归为「未分类」。',
            },
            {
                en: 'A pomodoro that switches between tasks splits its time evenly; when a session has several tags, each tag counts the full session, so tag percentages can overlap.',
                zh: '一个番茄钟内切换多个任务时按任务数平均分摊；一次专注带多个标签时，每个标签都按整次专注计入，所以标签百分比可能重叠。',
            },
        ],
    },
    {
        version: '1.3.0',
        date: '2026-12-06',
        items: [
            {
                en: 'Repeat launches are much faster: the app shell now loads from the on-device cache instead of waiting for the network for every asset.',
                zh: '启动更快：再次打开时外壳直接读本机缓存，不再每个资源都等网络，几乎秒开。',
            },
            {
                en: 'Dida tag mapping now offers a dropdown of tags that already exist in your Dida account, so you no longer need to type tag names.',
                zh: '滴答标签映射支持直接下拉选择账号里已有的标签，不用再手动输入标签名。',
            },
        ],
    },
    {
        version: '1.2.0',
        date: '2026-12-06',
        items: [
            {
                en: 'New achievements: 39 fixed badges plus tag-mastery ladders across eight families. Unlock cards pop for seven days, and the trophy in Profile opens the gallery; badges never grant XP.',
                zh: '新增成就系统：8 个家族、39 个固定徽章，外加按标签累计的专精阶梯。新解锁的卡在 7 天内连弹，个人页奖杯打开展示柜；成就只给徽章，不加 XP。',
            },
            {
                en: 'New weekly caves on Practice: pick Shallow, Mid or Deep to see the price, pay Spirit stones and reveal the challenge. Success pays cave XP; failure only loses the entry fee. One cave per week, refreshed on Monday.',
                zh: '修炼页新增每周洞府：选浅层 / 中层 / 深层，付费后揭晓挑战。成功按洞府等级、深度和消耗发 XP，失败只损失入场灵石。每周一座，周一刷新。',
            },
            {
                en: 'Each pomodoro of at least 25 minutes earns one Spirit stone. Refining is gone; stones are now spent on caves, while legacy refine records still count for XP.',
                zh: '每个 ≥25 分钟的番茄钟得 1 灵石。炼化入口已移除，灵石改为洞府入场消耗；历史炼化记录和 XP 仍然保留。',
            },
            {
                en: 'The realm curve is about 50% longer (cap 71,175 XP) and Tribulation is split into early, mid, late and consummation. Cave XP counts toward total cultivation only.',
                zh: '境界曲线整体拉长约 50%（上限 71,175 XP），渡劫拆成初期 / 中期 / 后期 / 大圆满。洞府 XP 只加总修为，不进四维。',
            },
            {
                en: 'The Level tab is now Profile. Dimensions, Realms and the XP log share one fold-out arrow; dimension rows show today’s gain, and the today line adds today’s Spirit stones.',
                zh: '等级 Tab 改名为「个人 / Profile」。四维、境界、XP 收支统一从右下箭头展开；四维每行显示今日新增，今日 XP 旁显示今日获得的灵石。',
            },
            {
                en: 'The XP log is now an inline section with Today / Last 7 days / All time, listing habits, perfect days, tasks, streaks, caves and legacy refine XP.',
                zh: 'XP 收支改为页内分区，可切换今天 / 最近 7 天 / 全部时间，按天列出习惯、全勤、任务、连击、洞府和历史炼化。',
            },
            {
                en: 'Practice drops the task-XP hero and the separate 7-day task-XP chart. The focus chart now adds a mapped-task line, and its tooltip lists that day’s tasks as counted or not counted.',
                zh: '修炼页移除今日任务 XP 大卡和单独的任务 XP 柱状图。专注 7 天图新增有映射任务量折线，提示里列出当天任务并标出是否计入。',
            },
            {
                en: 'Settings → Guides now splits the core loop into seven topics and adds a separate Level & XP guide.',
                zh: '设置 → 攻略新增七个方向的核心玩法攻略，以及独立的等级与 XP 攻略。',
            },
            {
                en: 'Friend details now show last-7-day XP on the realm card, with the four-dimensions button inside the card and today’s gain in the popup.',
                zh: '好友详情在段位卡显示最近 7 天 XP，四维按钮移进卡内，弹窗里显示对方最近一天各维新增。',
            },
            {
                en: 'Focus records now keep Dida tags, so tag-mastery achievements and the focus chart tooltip work from historical sessions. Local backups now include cave records.',
                zh: '专注记录现在保留滴答标签，标签专精成就和专注图的任务提示都能从历史记录里算出来；本机备份现在包含洞府记录。',
            },
        ],
    },
    {
        version: '1.1.1',
        date: '2026-12-05',
        items: [
            {
                en: 'The sleep chart no longer plots a wake-up after noon near midnight: the average wake-up time is correct and the sleep line stays above the wake-up line. The axis now starts at 23:00.',
                zh: '睡眠图不再把中午以后的起床画到午夜附近：平均起床时间正确，睡觉线始终在起床线上方；纵轴从 23:00 开始。',
            },
        ],
    },
    {
        version: '1.1.0',
        date: '2026-12-04',
        items: [
            {
                en: 'Backfill has a Late night option: sleep after midnight is still counted on the previous day.',
                zh: '补记新增「熬夜」选项：过了午夜才睡，时间仍算前一天。',
            },
            {
                en: 'Chart tooltips shift toward the middle near the edges and are larger; sleep duration now sits on its own line.',
                zh: '图表节点提示靠近左右边界时会往中间偏移，框和文字加大；睡眠时长单独显示在下方。',
            },
        ],
    },
    {
        version: '1.0.0',
        date: '2026-12-04',
        items: [
            {
                en: 'Wake-up and sleep check-in on the Habits page, with swipe-to-undo/edit/delete, a 7-day backfill editor, and early-rising habits that auto-check on time or mark not done when late.',
                zh: '习惯页新增起床 / 睡觉打卡：左滑可撤销、改时间或删除，左上角可补记最近 7 天；早起习惯准时自动勾选，晚了自动标记未完成。',
            },
            {
                en: 'A sleep chart at the top of Practice: bedtime above, wake-up below, the sleep band filled in, plus this month’s averages.',
                zh: '修炼页顶部新增睡眠图：睡觉在上、起床在下，中间填充睡眠区间，并显示本月平均起床 / 睡觉 / 睡眠时长。',
            },
            {
                en: 'Settings → Sync & backup now switches between GitHub and Gitee with two buttons, and ships a step-by-step setup guide for each host.',
                zh: '设置里的连接改为「同步与备份」：托管商用 GitHub / Gitee 两个按钮切换，页尾内置两家各自的完整连接教程。',
            },
            {
                en: 'APK builds check for a newer release at launch; when behind, a download card appears, and Settings → What\'s new has a manual download button for the latest version.',
                zh: 'APK 启动时会检查线上新版本；版本落后就弹出下载卡，设置 → 关于 → 更新内容 里也有手动下载最新版本的按钮。',
            },
            {
                en: 'A state (mood) trend chart on each habit’s monthly page, following the month above it.',
                zh: '每个习惯的月度页新增状态（心情）折线图，月份跟着上方热力图走。',
            },
            {
                en: 'Notes now open from the Habits header; the bottom Note tab is gone.',
                zh: '笔记入口移到习惯页右上角，底部不再占一个 Tab。',
            },
            {
                en: 'Workout history breaks into a new line when the weight changes, and chart tooltips show the day’s sets.',
                zh: '健身历史在同一重量内合并、换重量换行；图表节点提示显示当天完整数据。',
            },
            {
                en: 'Safer sync and data handling: storage-full warnings, delete undo, and friend API rate limits.',
                zh: '同步与数据更稳：存储满提示、删除撤销、好友接口限流。',
            },
        ],
    },
    {
        version: '0.9.0',
        date: '2026-11-28',
        items: [
            {
                en: 'Cultivation levels with realms and four dimensions.',
                zh: '新增修为等级：境界与四维。',
            },
            {
                en: 'Dida completed tasks and focus time on the Practice page.',
                zh: '修炼页接入滴答已完成任务和专注时长。',
            },
            {
                en: 'Friend cards: share a code and see each other’s realm and last 7 days.',
                zh: '好友卡：好友码互看段位和最近 7 天。',
            },
            {
                en: 'Weight and exercise charts with point tooltips.',
                zh: '体重 / 动作折线图与节点提示。',
            },
        ],
    },
];

export const CURRENT_VERSION = RELEASES[0].version;

/** 下载入口：国内走 Gitee 的发行版页面；单条 release 可以覆盖 */
export const GITEE_RELEASES_URL = 'https://gitee.com/ningzhuo/habitonia/releases';

/** APK 启动时用它检查线上最新版本；构建时由 CURRENT_VERSION 生成 */
export const LATEST_VERSION_URL = 'https://habitonia.pages.dev/version.json';

export function releaseDownloadUrl(release) {
    return release?.download || GITEE_RELEASES_URL;
}

/** 数字版本比较：a 比 b 新返回 1，相同返回 0，更旧返回 -1 */
export function compareVersions(a, b) {
    const parse = (value) =>
        String(value ?? '')
            .replace(/^v/i, '')
            .split('.')
            .map((part) => parseInt(part, 10) || 0);
    const left = parse(a);
    const right = parse(b);
    for (let i = 0; i < Math.max(left.length, right.length); i++) {
        const x = left[i] ?? 0;
        const y = right[i] ?? 0;
        if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
}

/** 按当前语言取一条更新说明 */
export function releaseText(item, lang) {
    return lang === 'zh' ? item.zh : item.en;
}

/**
 * seen 之后的新版本（新 → 旧）。
 * seen 为空（第一次打开）只返回最新一版；seen 已是最新返回空；
 * seen 不在列表里（很久没更新 / 清理过缓存）返回全部。
 */
export function releasesSince(seen) {
    if (!seen) return RELEASES.slice(0, 1);
    const i = RELEASES.findIndex((r) => r.version === seen);
    if (i < 0) return RELEASES.slice();
    return RELEASES.slice(0, i);
}