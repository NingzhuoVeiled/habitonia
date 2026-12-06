/**
 * guides.mjs — 设置 → 攻略 的内置内容。
 *
 * 纯数据，中英双语，由 pages/settings.mjs 渲染。
 * 正文里用反引号包住文件名 / 按钮以外的代码，用 **双星号** 包住界面上的按钮。
 */

export const CORE_GUIDE = {
    intro: {
        en: 'Habitonia has one main loop: check in, and everything else is derived from those logs. This guide is split by area — open only the part you need.',
        zh: 'Habitonia 只有一条主循环：打卡，其他一切都从日志现算。下面按方向拆开，哪块不清楚就点哪块。',
    },
    topics: [
        {
            id: 'daily',
            title: { en: 'Daily loop', zh: '每日流程' },
            desc: {
                en: 'Wake up, check in, sync, focus.',
                zh: '起床、打卡、同步、专注。',
            },
            steps: [
                {
                    title: { en: 'Morning and evening', zh: '起床与睡觉' },
                    body: {
                        en: 'Use the sun and moon capsules at the top of Habits. Tap once to record the current time; swipe the capsule left to change or delete it. Waking up on time can auto-check a habit bound to early rising.',
                        zh: '习惯页顶部有太阳和月亮胶囊，点一下记下当前时间；左滑胶囊可以改时间或删除。按时起床会自动勾选绑定为早起习惯的那一项。',
                    },
                },
                {
                    title: { en: 'Check in habits', zh: '习惯打卡' },
                    body: {
                        en: 'Tap a habit row to mark it done, tap again to undo. A dashed circle means a rest day: it does not break the streak, and doing it anyway still counts.',
                        zh: '点习惯行就能完成，再点一下取消。虚线圆圈表示今天休息：不打不断连击，真做了也照样算一天。',
                    },
                },
                {
                    title: { en: 'Dida tasks', zh: '滴答任务' },
                    body: {
                        en: 'Connect Dida in Settings → Dida. Completed tasks with a mapped tag are worth XP; the refresh button above the focus card on Practice pulls tasks and focus records.',
                        zh: '在 设置 → 滴答 里连接。完成的滴答任务命中标签才有 XP；修炼页专注卡上方的刷新按钮会同时拉任务和专注记录。',
                    },
                },
                {
                    title: { en: 'Note', zh: '笔记' },
                    body: {
                        en: 'The note button sits at the top right of Habits, left of the check-in button. It is a single markdown note; tap **Edit** to change it, and leaving saves automatically.',
                        zh: '习惯页右上角、打卡按钮左边是笔记入口。只有一个 markdown 笔记；点 **Edit** 才进入编辑，离开会自动保存。',
                    },
                },
            ],
            notes: {
                en: [
                    'The daily minimum is just checking in. Everything else is optional.',
                    'All data is written as markdown to your own repository, or kept on this device in local mode.',
                ],
                zh: [
                    '每天最少只需要打卡，其他功能都可以不用。',
                    '所有数据都以 markdown 写进你自己的仓库，或者在本机模式下只留在这台设备。',
                ],
            },
        },
        {
            id: 'habits',
            title: { en: 'Habits & streaks', zh: '习惯与连击' },
            desc: {
                en: 'Check-ins, rest days, month view.',
                zh: '打卡、休息日、月度页。',
            },
            steps: [
                {
                    title: { en: 'Tap to check in', zh: '点一下打卡' },
                    body: {
                        en: 'Tap the row (anywhere except the round dot) to mark it done; tap again to undo. The dot shows today’s state.',
                        zh: '点习惯行（圆点以外都可以）完成，再点取消。圆点表示今天的状态。',
                    },
                },
                {
                    title: { en: 'Streaks', zh: '连击' },
                    body: {
                        en: 'A streak counts consecutive calendar days with a check-in. Habits with weekend rest skip weekends without breaking, and a streak of 7 days or more adds +5 XP on that day.',
                        zh: '连击按连续打卡的日历日算。开了周末休息的习惯会跳过周末且不断连击；连续 ≥7 天时，当天额外 +5 XP。',
                    },
                },
                {
                    title: { en: 'Month page', zh: '月度页' },
                    body: {
                        en: 'Tap a habit row to open its month page: heatmap, completion count, mood line and the raw records. Use the month arrows at the top to go back.',
                        zh: '点习惯行进入月度页：热力图、完成次数、心情折线和原始记录。顶部可以翻月。',
                    },
                },
                {
                    title: { en: 'Edit the habit', zh: '编辑习惯' },
                    body: {
                        en: 'Settings → Habits changes the name, dimension, minimum, launcher steps and weekend rest. Renaming keeps the old name as an alias, so history still matches.',
                        zh: '设置 → 习惯 可以改名字、维度、最小要求、启动步骤和周末休息。改名会保留旧名字作为别名，历史记录仍然对得上。',
                    },
                },
            ],
            notes: {
                en: [
                    'A broken streak is normal; the month page is there for the long view.',
                    'Weekend rest is per habit, so workday-only habits do not lose their streak every Saturday.',
                ],
                zh: [
                    '连击断了很正常，月度页看的是长期趋势。',
                    '周末休息是习惯级开关，只在工作日做的习惯不会每个周六都断连击。',
                ],
            },
        },
        {
            id: 'focus',
            title: { en: 'Focus & stones', zh: '专注与灵石' },
            desc: {
                en: 'Dida tasks, focus sessions, Spirit stones.',
                zh: '滴答任务、专注记录、灵石。',
            },
            steps: [
                {
                    title: { en: 'Map tags', zh: '标签映射' },
                    body: {
                        en: 'Settings → Dida maps each Dida tag to one of the four dimensions. A task with several tags uses the first matching rule; unmapped tasks are still logged but give 0 XP.',
                        zh: '设置 → 滴答 把每个滴答标签映射到四维之一。一个任务命中多个标签时按顺序取第一个；未映射的任务仍会记日志，但 0 XP。',
                    },
                },
                {
                    title: { en: 'Completed tasks', zh: '已完成任务' },
                    body: {
                        en: 'Every completed task with a mapped tag gives +5 XP. The english and study tasks are worth another +5 each when done, on top of the habit XP.',
                        zh: '每个命中标签的已完成任务 +5 XP。english 和 study 两个任务做完再各 +5，叠加在习惯 XP 之上。',
                    },
                },
                {
                    title: { en: 'Focus sessions', zh: '专注记录' },
                    body: {
                        en: 'Practice syncs pomodoro and timing sessions from Dida. Tap the refresh button to pull them; today’s sessions, last-7-day minutes and the month total are all here.',
                        zh: '修炼页会从滴答同步番茄钟和正计时。点刷新按钮拉取；今日会话、最近 7 天分钟数和本月累计都在这里。',
                    },
                },
                {
                    title: { en: 'Spirit stones', zh: '灵石' },
                    body: {
                        en: 'One completed pomodoro of at least 25 minutes earns one Spirit stone. Stones are spent opening weekly caves on Practice: each depth shows its cost, and the challenge is revealed after you open it. The three depths are always priced Shallow < Mid < Deep. The entry cost is not refunded, and the XP reward is revealed only when the challenge is completed. Deleting a focus record takes its stone back; if it was already spent in a cave, the balance can go negative.',
                        zh: '每个 ≥25 分钟的番茄钟得 1 灵石。灵石在修炼页开启每周洞府时消耗：三个深度会显示本周消耗，开启后才揭晓挑战要求；本周价格一定是 浅层 < 中层 < 深层。入场灵石不退，完成挑战后才揭晓 XP 奖励。删掉专注记录会收回灵石；如果已经花在洞府里，余额可能变负。',
                    },
                },
            ],
            notes: {
                en: [
                    'Pomodoros of at least 25 minutes count; 30 / 33 minutes do, 20 / 23 minutes and timing sessions do not.',
                    'Focus time itself is not XP and does not enter the four dimensions.',
                ],
                zh: [
                    '≥25 分钟的番茄钟算；30 / 33 分钟算，20 / 23 分钟和正计时都不算。',
                    '专注时长本身不加 XP，也不进四维。',
                ],
            },
        },
        {
            id: 'workout',
            title: { en: 'Workout', zh: '健身' },
            desc: {
                en: 'Sets, weight, history and charts.',
                zh: '组数、体重、历史和图表。',
            },
            steps: [
                {
                    title: { en: 'Today’s table', zh: '今日动作表' },
                    body: {
                        en: 'On Workout, fill in weight and reps for each exercise. Rows save automatically; use the buttons on the right to copy a set or add an empty one.',
                        zh: '在健身页按动作填重量和次数。每行自动保存；右侧按钮可以复制本组或新增空组。',
                    },
                },
                {
                    title: { en: 'Body weight', zh: '体重' },
                    body: {
                        en: 'The weight card records today’s weight with one tap. Tap a point on the line to read that day’s value.',
                        zh: '体重卡点一下记当天体重；点折线上的节点可以看那天的数值。',
                    },
                },
                {
                    title: { en: 'History', zh: '历史' },
                    body: {
                        en: 'The heatmap shows the current month; each cell also carries that day’s weight. Tap an exercise name to open its statistics page.',
                        zh: '热力图显示当月，格子里还带当天体重。点动作名进入这个动作的统计页。',
                    },
                },
                {
                    title: { en: 'Exercise charts', zh: '动作统计' },
                    body: {
                        en: 'Resistance exercises show an all-time weight line. Single-value exercises show this month and this year; the kg switch overlays body weight as a dashed line with its own scale.',
                        zh: '抗阻动作显示全部时间的重量折线；单字段动作显示本月和本年折线。右上角 kg 开关会把体重折线以虚线叠加，用独立刻度。',
                    },
                },
            ],
            notes: {
                en: [
                    'Weights are always in kg, and a new weight starts a new row in the history table.',
                    'Workout and weight data never go to the friend card.',
                ],
                zh: [
                    '重量统一用 kg；重量一变，历史表就换一行。',
                    '训练和体重数据不会进好友卡。',
                ],
            },
        },
        {
            id: 'profile',
            title: { en: 'Cultivation & achievements', zh: '修为与成就' },
            desc: {
                en: 'Total XP, four dimensions, realms, cards.',
                zh: '总修为、四维、境界、成就。',
            },
            steps: [
                {
                    title: { en: 'Total cultivation', zh: '总修为' },
                    body: {
                        en: 'The top card shows total XP and the current realm from Qi Refining to Tribulation. Today’s XP gain and today’s Spirit stones sit under the progress bar; the XP log breaks XP down by day.',
                        zh: '顶部卡显示总修为和当前境界（练气 → 渡劫）。进度条下面显示今日 XP 增量和今日获得的灵石；XP 收支按天拆开每一笔。',
                    },
                },
                {
                    title: { en: 'Four dimensions', zh: '四维' },
                    body: {
                        en: 'Open the arrow at the right of the today row and choose Dimensions, Realms, or XP log. Each habit day adds 10 to its dimension; mapped task XP goes to the same dimension.',
                        zh: '点今日行最右边的箭头，选「四维」「境界」或「XP 收支」。每个习惯完成一天给所属维度 +10；映射任务的 XP 也加进同一维。',
                    },
                },
                {
                    title: { en: 'Achievements', zh: '成就' },
                    body: {
                        en: 'The trophy at the top right opens the gallery. Only completed cards are shown, in a fixed family order; new unlocks pop one after another for 7 days.',
                        zh: '右上角奖杯打开成就页。只显示已完成的卡，家族顺序固定；新解锁的成就在 7 天内一张接一张弹。',
                    },
                },
                {
                    title: { en: 'Realm breakthrough', zh: '境界突破' },
                    body: {
                        en: 'Crossing a realm shows a floating card. It is a milestone only: it does not add XP or change any log.',
                        zh: '跨层时会弹境界突破悬浮窗。它只是里程碑，不加 XP，也不改任何日志。',
                    },
                },
            ],
            notes: {
                en: [
                    'Achievements and realms never grant XP.',
                    'Everything is derived from logs; deleting a log entry takes its XP and achievements with it.',
                ],
                zh: [
                    '成就和境界都不发 XP。',
                    '一切都是从日志现算；删掉一条记录，对应 XP 和成就也会消失。',
                ],
            },
        },
        {
            id: 'friends',
            title: { en: 'Friends & privacy', zh: '好友与隐私' },
            desc: {
                en: 'Friend codes, shared cards, what stays private.',
                zh: '好友码、共享卡片、隐私边界。',
            },
            steps: [
                {
                    title: { en: 'Add a friend', zh: '添加好友' },
                    body: {
                        en: 'Friends → + opens Add friend. Share your code or enter theirs; after they accept, you can see each other’s card.',
                        zh: '好友页 → 右上角 + 进入添加好友。分享自己的码或输入对方的码；对方接受后就能互相看到卡片。',
                    },
                },
                {
                    title: { en: 'What is shared', zh: '共享什么' },
                    body: {
                        en: 'A friend card carries realm, four dimensions, the last 14 days of habit states and last-7-day XP. That is enough to see how the week is going without sharing the content.',
                        zh: '好友卡只带境界、四维、最近 14 天习惯状态和最近 7 天 XP。足够看出这一周过得怎么样，又不用共享具体内容。',
                    },
                },
                {
                    title: { en: 'What stays private', zh: '什么不上传' },
                    body: {
                        en: 'Mood, notes, Dida task names, workout and weight, and tokens never leave this device. The friend server only stores and forwards the small card.',
                        zh: '心情、备注、滴答任务名、训练和体重、token 都不会离开这台设备。好友服务只保存和转发那张小卡片。',
                    },
                },
                {
                    title: { en: 'Refresh and stop sharing', zh: '刷新与停止共享' },
                    body: {
                        en: 'The Friends tab refreshes every 15 seconds while the app is open. Stop sharing from Add friend; the other side stops seeing new cards.',
                        zh: '应用在前台时，好友页每 15 秒刷新一次。在添加好友页可以停止共享；对方就看不到新卡片了。',
                    },
                },
            ],
            notes: {
                en: [
                    'Cards keep 14 days, so a friend who has not opened the app for a week is still readable.',
                    'Only the display name is public; change it in Settings → Profile.',
                ],
                zh: [
                    '卡片保留 14 天，对方一周没打开也还能看到最近 7 天。',
                    '公开的只有显示名；在 设置 → 个人 里修改。',
                ],
            },
        },
        {
            id: 'data',
            title: { en: 'Data & backup', zh: '数据与备份' },
            desc: {
                en: 'Where data lives, backups, conflicts.',
                zh: '数据存哪、备份、冲突。',
            },
            steps: [
                {
                    title: { en: 'Git repository', zh: 'Git 仓库' },
                    body: {
                        en: 'Settings → Sync & backup connects GitHub or Gitee. Habitonia writes plain markdown into your repository; there is no account and no server copy.',
                        zh: '设置 → 同步与备份 连接 GitHub 或 Gitee。Habitonia 把纯 markdown 写进你的仓库；没有账号，也没有服务端副本。',
                    },
                },
                {
                    title: { en: 'Local mode', zh: '本机模式' },
                    body: {
                        en: 'Without a repository the app still works: data stays in this browser’s localStorage. Export a backup before changing devices or clearing site data.',
                        zh: '不连仓库也能用：数据留在这个浏览器的 localStorage。换设备或清理网站数据前先导出备份。',
                    },
                },
                {
                    title: { en: 'Backup and restore', zh: '备份与恢复' },
                    body: {
                        en: 'Settings → Data exports every data file and display preference. To restore, switch to local mode first so a backup can never overwrite the Git repository.',
                        zh: '设置 → 数据 会导出全部数据文件和显示偏好。恢复前先切到本机模式，避免备份覆盖 Git 仓库。',
                    },
                },
                {
                    title: { en: 'Conflicts', zh: '冲突' },
                    body: {
                        en: 'When two devices edit the same files, the next sync does a three-way merge: rows are unioned by date and habit name, and on the same cell the local edit wins.',
                        zh: '两台设备改了同一批文件时，下次同步做三方合并：按日期和习惯名取并集；同一格冲突时以本机为准。',
                    },
                },
            ],
            notes: {
                en: [
                    'Tokens are never included in backups; the friend identity is.',
                    'The setup guides in Sync & backup walk through creating the repository and token.',
                ],
                zh: [
                    '备份里永远没有 Git 和滴答 token；好友身份会保留。',
                    '同步与备份里的连接教程会一步步讲建仓库和生成 token。',
                ],
            },
        },
    ],
};

export const XP_GUIDE = {
    intro: {
        en: 'XP is only ever derived from logs: habits, perfect days, streaks, Dida tasks and cave rewards. Here is how to earn more without changing the rules.',
        zh: 'XP 只从日志现算：习惯、全勤、连击、滴答任务和洞府奖励。下面是规则不变时怎么拿得更多。',
    },
    steps: [
        {
            title: { en: 'Habit base', zh: '习惯基础' },
            body: {
                en: 'Each completed habit gives +10 XP. With 5 habits the base is 50; when every habit due that day is done, the base doubles to 100.',
                zh: '每个完成的习惯 +10 XP。5 个习惯的基础是 50 XP；当天该做的习惯全部完成，基础翻倍到 100 XP。',
            },
        },
        {
            title: { en: 'Streak bonus', zh: '连击奖励' },
            body: {
                en: 'A habit on a streak of 7 days or more adds +5 XP that day. With 5 habits that is +25, added after the perfect-day double so it never multiplies.',
                zh: '连续 ≥7 天的习惯当天每个再 +5 XP。5 个习惯就是 +25；加在全勤双倍之后，不参与翻倍。',
            },
        },
        {
            title: { en: 'Dida tasks', zh: '滴答任务' },
            body: {
                en: 'A completed Dida task with a mapped tag gives +5 XP. Two mapped tasks add +10. Tasks do not count toward the perfect-day double.',
                zh: '完成的滴答任务命中映射标签 +5 XP；两个映射任务就是 +10。任务不参与全勤双倍。',
            },
        },
        {
            title: { en: 'Spirit stones', zh: '灵石' },
            body: {
                en: 'Each pomodoro of at least 25 minutes gives 1 Spirit stone. Spend stones to open a weekly cave: each depth shows its cost, and the challenge is revealed after you open it. The three depths are always priced Shallow < Mid < Deep. Success pays XP based on the cave level and depth; the entry cost is gone even if you fail, and the reward is revealed only on completion.',
                zh: '每个 ≥25 分钟的番茄钟得 1 灵石。灵石用来开启每周洞府：三个深度会显示本周消耗，开启后揭晓挑战要求；本周价格一定是 浅层 < 中层 < 深层。成功按洞府等级和深度发 XP；失败入场灵石不退，奖励只在完成时揭晓。',
            },
        },
        {
            title: { en: 'Putting it together', zh: '合起来算' },
            body: {
                en: 'A normal full day with 5 habits is 50 + 50 + 25 = 125 XP. Add two mapped Dida tasks for 135 XP that day.',
                zh: '5 个习惯全做且都已连击 ≥7 天：50 + 50 + 25 = 125 XP/天；再加两个映射任务就是 135 XP/天。',
            },
        },
    ],
    notes: {
        en: [
            'Habits alone at 125/day reach 45,625 in a year; with two mapped tasks (135/day) a year is 49,275. After the ×1.5 curve the cap is 71,175, so habits alone take about 1.4 years; caves get there much faster.',
            'For workday-only habits, turn on weekend rest: weekends will not break the streak or count against completion.',
            'Unmapped Dida tasks still appear but give 0 XP; map the tags you actually use in Settings → Dida.',
            'There is no anti-cheat: the logs are the source of truth, so editing or deleting a row recalculates XP immediately.',
            'Achievements and realm breakthroughs do not grant XP.',
        ],
        zh: [
            '只算 5 个习惯（125/天）一年是 45,625；加两个映射任务（135/天）一年是 49,275。曲线 ×1.5 后上限是 71,175，单靠习惯约 1.4 年；洞府会快很多。',
            '只在工作日做的习惯打开周末休息：周末不会打断连击，也不算缺勤。',
            '没映射的滴答任务仍会显示，但 0 XP；在 设置 → 滴答 里映射你实际用的标签。',
            '不设防作弊：日志就是唯一真相，改一行或删一行，XP 立刻重算。',
            '成就和境界突破都不发 XP。',
        ],
    },
};