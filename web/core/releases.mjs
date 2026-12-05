/**
 * releases.mjs — 版本号与更新记录。
 *
 * 发新版时：把新条目插到 RELEASES 最前面（version 用 1.1.0 / 1.2.0 这种），
 * CURRENT_VERSION 永远取第一条。用户看过的版本记在 localStorage 里，
 * 下一版版本号变了就会再弹一次更新窗口。
 */

export const RELEASES = [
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