import { test, expect } from '@playwright/test';
import { CURRENT_VERSION, RELEASES } from '../web/core/releases.mjs';

const LATEST_NOTES = RELEASES[0].items[0].zh;

/** 和 App 一样用本地日期，避免跨时区对不上 */
function dayISO(delta = 0) {
    const d = new Date();
    d.setDate(d.getDate() + delta);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function todayISO() {
    return dayISO(0);
}

async function openApp(page) {
    await page.goto('/web/');
    // 第一次打开会弹更新窗口；点「不再提示这个版本」后继续
    const dismiss = page.locator('#releaseDismiss');
    await dismiss.waitFor({ state: 'visible', timeout: 8000 });
    await dismiss.click();
    await expect(
        page.getByRole('button', { name: /get up before 7:30/ }),
    ).toBeVisible();
}

/** 在打卡胶囊上向左拖，露出右侧动作 */
async function swipeClockLeft(page, key) {
    const fg = page.locator(`.clockswipe[data-clock-swipe="${key}"] .clockbig`);
    const box = await fg.boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.7, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.7 - 150, y, { steps: 12 });
    await page.mouse.up();
}

/** 关掉可能挡住操作的境界 / 成就弹窗 */
async function dismissPopups(page) {
    for (let i = 0; i < 10; i += 1) {
        const realm = page.locator('.realmcover #realmAccept');
        if (await realm.count()) {
            await realm.click();
            continue;
        }
        const later = page.locator('.achcover #achLater');
        if (await later.count()) {
            await later.click();
            continue;
        }
        break;
    }
}

test('更新弹窗：× 只是关掉，选择不再提示后本版本不再弹', async ({ page }) => {
    await page.goto('/web/');
    const sheet = page.locator('.releasesheet');
    const update = page.locator('.updatesheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText(`v${CURRENT_VERSION}`);

    // 默认跟随 App 语言（英文）；日期下方按钮切中文，再切回英文
    await expect(page.locator('.releasekicker')).toHaveText("What's new");
    await expect(page.locator('#releaseLang')).toContainText('中文');
    await page.locator('#releaseLang').click();
    await expect(page.locator('.releasekicker')).toHaveText('更新内容');
    await expect(page.locator('#releaseLang')).toContainText('English');
    await expect(sheet).toContainText(LATEST_NOTES);
    await page.locator('#releaseLang').click();
    await expect(page.locator('.releasekicker')).toHaveText("What's new");
    await expect(page.locator('#releaseLang')).toContainText('中文');

    // ×：这次关掉，下次打开还会出现
    await page.locator('#releaseClose').click();
    await expect(sheet).toHaveCount(0);
    // 浏览器 PWA 自动更新，不弹 APK 的下载窗
    await expect(update).toHaveCount(0);
    await page.reload();
    await expect(sheet).toBeVisible();

    // 不再提示这个版本：记住当前版本
    await page.locator('#releaseDismiss').click();
    await expect(sheet).toHaveCount(0);
    await expect(update).toHaveCount(0);
    await page.reload();
    await expect(sheet).toHaveCount(0);
    await expect(update).toHaveCount(0);
    await expect(
        page.getByRole('button', { name: /get up before 7:30/ }),
    ).toBeVisible();

    // 设置里能回看版本记录
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /What's new/ }).click();
    const entry = page.locator('.releaseentry').first();
    await expect(entry).toContainText(`v${CURRENT_VERSION}`);
    await expect(entry).toContainText('Current');

    // 页面最上方是去 Gitee 装最新版的按钮，下面是更新历史
    const download = page.locator('#releasesDownload');
    await expect(download).toContainText('Download the latest version');
    await expect(download).toHaveAttribute(
        'href',
        'https://gitee.com/ningzhuo/habitonia/releases',
    );
    await expect(download).toHaveAttribute('target', '_blank');
    const buttonBox = await download.boundingBox();
    const historyBox = await page.locator('.releasehistory').boundingBox();
    expect(buttonBox.y).toBeLessThan(historyBox.y);
});

test('更新弹窗默认跟随 App 语言设置', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('lift:prefs', JSON.stringify({ lang: 'zh' }));
    });
    await page.goto('/web/');
    const sheet = page.locator('.releasesheet');
    await expect(sheet).toBeVisible();
    await expect(page.locator('.releasekicker')).toHaveText('更新内容');
    await expect(page.locator('#releaseLang')).toContainText('English');
    await page.locator('#releaseDismiss').click();
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('.updatesheet')).toHaveCount(0);
});

/** 模拟 Capacitor 原生壳，并把线上版本号 mock 掉 */
async function openAsApk(page, versionInfo) {
    await page.addInitScript(() => {
        window.Capacitor = { isNativePlatform: () => true };
    });
    await page.route('https://habitonia.pages.dev/version.json*', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify(versionInfo),
        }),
    );
    await page.goto('/web/');
}

test('APK 版本落后：公告关掉后弹 Gitee 下载窗', async ({ page }) => {
    await openAsApk(page, {
        version: '9.9.9',
        date: '2026-12-10',
        download: 'https://gitee.com/ningzhuo/habitonia/releases',
    });

    const sheet = page.locator('.releasesheet');
    const update = page.locator('.updatesheet');
    await expect(sheet).toBeVisible();
    // 公告还开着，下载窗等它关
    await expect(update).toHaveCount(0);

    await page.locator('#releaseDismiss').click();
    await expect(sheet).toHaveCount(0);
    await expect(update).toBeVisible();
    await expect(update).toContainText(`v${CURRENT_VERSION}`);
    await expect(update).toContainText('v9.9.9');
    await expect(update).toContainText('2026-12-10');
    await expect(page.locator('#updateDownload')).toHaveAttribute(
        'href',
        'https://gitee.com/ningzhuo/habitonia/releases',
    );

    await page.locator('#updateClose').click();
    await expect(update).toHaveCount(0);
});

test('APK 已是最新版本：不弹下载窗', async ({ page }) => {
    let checked = false;
    await page.addInitScript(() => {
        window.Capacitor = { isNativePlatform: () => true };
    });
    await page.route('https://habitonia.pages.dev/version.json*', (route) => {
        checked = true;
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ version: '1.0.0' }),
        });
    });
    await page.goto('/web/');
    await page.locator('#releaseDismiss').click();
    await expect.poll(() => checked).toBe(true);
    await expect(page.locator('.updatesheet')).toHaveCount(0);
});

test('浏览器不查 APK 版本，也不弹下载窗', async ({ page }) => {
    let checked = false;
    await page.route('https://habitonia.pages.dev/version.json*', (route) => {
        checked = true;
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ version: '9.9.9' }),
        });
    });
    await page.goto('/web/');
    await page.locator('#releaseDismiss').click();
    await page.waitForTimeout(300);
    expect(checked).toBe(false);
    await expect(page.locator('.updatesheet')).toHaveCount(0);
});

test('五个 Tab 都能打开，笔记从习惯页顶栏进入', async ({ page }) => {
    await openApp(page);

    const nav = page.getByRole('navigation', { name: 'Primary' });
    for (const [label, title] of [
        ['Workout', 'Workout'],
        ['Practice', 'Practice'],
        ['Profile', 'Profile'],
        ['Friends', 'Friends'],
        ['Habits', 'Habits'],
    ]) {
        await nav.getByRole('button', { name: label, exact: true }).click();
        await expect(page.locator('#pageTitle')).toHaveText(title);
    }

    // 笔记不再是底部 Tab：习惯页右上角、打卡按钮左边进
    await expect(nav.getByRole('button', { name: 'Note', exact: true })).toHaveCount(0);
    await page.locator('#noteBtn').click();
    await expect(page.locator('.pushhead .pushtitle')).toHaveText('Note');
    await expect(page.locator('#tabbar')).toBeHidden();

    await page.locator('#backNote').click();
    await expect(page.locator('#pageTitle')).toHaveText('Habits');
    await expect(page.locator('#tabbar')).toBeVisible();
});

test('专注统计页：Practice 顶栏进入，四卡 / 环形 / 热力图 / 返回', async ({
    page,
}) => {
    await page.clock.install({ time: new Date('2026-12-06T12:00:00') });
    await openApp(page);

    await expect(page.locator('#focusStatsBtn')).toBeHidden();
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();
    await dismissPopups(page);
    await expect(page.locator('#focusStatsBtn')).toBeVisible();

    await page.locator('#focusStatsBtn').click();
    await expect(page.locator('.pushhead .pushtitle')).toHaveText(
        'Focus Statistics',
    );
    await expect(page.locator('#topbar')).toBeHidden();
    await expect(page.locator('#tabbar')).toBeHidden();
    await expect(page.locator('.fstcard')).toHaveCount(4);
    await expect(page.locator('.fsdonut')).toBeVisible();
    await expect(page.locator('.fsrankrow').first()).toBeVisible();
    await expect(page.locator('.fsheat')).toBeVisible();
    await expect(
        page.locator('.fsheatcell[data-date="2026-12-06"]'),
    ).toBeVisible();

    // 排行维度可切到 Tag
    await page.locator('#fstatsDim').selectOption('tag');
    await expect(page.locator('.fsrankrow').first()).toBeVisible();

    // 年度热力图可按具体清单筛选
    await page.locator('#fstatsHeat').selectOption({ label: 'List: 阅读' });
    await expect(page.locator('.fsheat')).toBeVisible();

    // 点格子显示日期 / 时长 / 次数
    await page.locator('.fsheatcell[data-date="2026-12-06"]').click();
    await expect(page.locator('#fsHeatCaption')).toContainText('Dec 6');

    await page.locator('#backFocusStats').click();
    await expect(page.locator('#pageTitle')).toHaveText('Practice');
    await expect(page.locator('#tabbar')).toBeVisible();
});

test('Profile 四维 / 境界默认折叠，选一个展开，离开再回来重新折叠', async ({
    page,
}) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    const toggle = page.locator('#toggleLevelSection');

    await nav.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.dims')).toHaveCount(0);
    await expect(page.locator('#levelRealms')).toHaveCount(0);
    // 灵石和炼化只在 Practice 页
    await expect(page.locator('.stonecard')).toHaveCount(0);
    // 总修为卡显示今日 XP 增量和今日灵石，不再显示 0/5 或全勤进度
    const meta = page.locator('.lvlhero .lvlmeta');
    await expect(meta).toHaveText(/Today \+0\s*Stones \+\d+/);
    await expect(page.locator('.lvlstone')).toBeVisible();
    await expect(meta).not.toContainText('Today 0/');
    await expect(meta).not.toContainText('perfect day double');
    // 底部四维今日增量行已移除，折叠按钮在卡片右下角
    await expect(page.locator('.lvltoday')).toHaveCount(0);
    await expect(meta.locator('#toggleLevelSection')).toBeVisible();

    // 点箭头出现两个选项；选四维
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('#levelSectionPick')).toBeVisible();
    await page.locator('[data-level-section="dims"]').click();
    await expect(page.locator('.dims')).toBeVisible();
    await expect(page.locator('.dims')).toContainText('Tier 4');
    await expect(page.locator('.dimrow .dimtoday')).toHaveCount(4);
    await expect(page.locator('.dimrow .dimtoday').first()).toHaveText('+0');
    await expect(page.locator('#levelRealms')).toHaveCount(0);
    // 总修为和具体数据之间不再有「四维」标题
    await expect(page.locator('#view .section')).toHaveCount(0);
    const dimsTop = await page
        .locator('#levelDims')
        .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

    // 选境界：四维收起，境界展开；只能有一个展开
    await page.locator('[data-level-section="realms"]').click();
    await expect(page.locator('#levelRealms')).toBeVisible();
    await expect(page.locator('#levelRealms .ladderrow')).toHaveCount(9);
    await expect(page.locator('.dims')).toHaveCount(0);
    // 也没有「境界」标题，卡片和四维在同一位置
    await expect(page.locator('#view .section')).toHaveCount(0);
    const realmsTop = await page
        .locator('#levelRealms')
        .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    expect(realmsTop).toBe(dimsTop);

    // 再点当前项：内容收起，选项还在
    await page.locator('[data-level-section="realms"]').click();
    await expect(page.locator('#levelRealms')).toHaveCount(0);
    await expect(page.locator('#levelSectionPick')).toBeVisible();

    // 点箭头：选项和内容一起收起
    await toggle.click();
    await expect(page.locator('#levelSectionPick')).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');

    // 展开四维后离开 Profile，再回来两个都收起
    await toggle.click();
    await page.locator('[data-level-section="dims"]').click();
    await expect(page.locator('.dims')).toBeVisible();
    await nav.getByRole('button', { name: 'Practice', exact: true }).click();
    await nav.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(page.locator('#toggleLevelSection')).toHaveAttribute(
        'aria-expanded',
        'false',
    );
    await expect(page.locator('.dims')).toHaveCount(0);
    await expect(page.locator('#levelRealms')).toHaveCount(0);
});

test('成就页：只展示已完成卡、家族顺序固定、连弹窗口', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    const achBtn = page.locator('#achievementsBtn');

    // 入口只在 Profile
    await expect(achBtn).toBeHidden();
    await nav.getByRole('button', { name: 'Profile', exact: true }).click();
    await expect(achBtn).toBeVisible();

    await achBtn.click();
    const sheet = page.locator('.achsheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toContainText('Achievements');

    // 家族顺序固定：连续在前，元在最后；没有已完成卡牌的家族显示 ???
    const fams = sheet.locator('.achfamname');
    await expect(fams.first()).toHaveText('Streak');
    await expect(fams.last()).toHaveText('???');

    // 只显示已完成的卡：连续家族只有启程，锁定的岁寒不出现
    const streakShelf = sheet
        .locator('.achfamily')
        .first()
        .locator('.achshelf');
    await expect(streakShelf.locator('.achcard')).toHaveCount(1);
    const firstCard = streakShelf.locator('.achcard').first();
    await expect(firstCard).toContainText('启程');
    await expect(firstCard).toContainText(
        '连续 7 天，每天至少完成一个习惯。',
    );
    await expect(firstCard.locator('.achcardrar')).toHaveText('Common');
    await expect(sheet).not.toContainText('岁寒');

    // 标签专精还没有已完成的卡：家族名 ???，不显示写作 / 阅读
    await expect(sheet).not.toContainText('写作');
    await expect(sheet).not.toContainText('阅读');

    await page.locator('#achClose').click();
    await expect(sheet).toHaveCount(0);

    // 连弹窗口：两张，左下稍后看，右下下一张 / 完成
    await page.evaluate(async () => {
        const m = await import('./pages/achievements.mjs');
        m.showAchievementQueue(
            [
                {
                    id: 'test-a',
                    family: 'streak',
                    kind: 'streak',
                    name: '测试成就',
                    desc: '这是第一张的介绍。',
                    rarity: 'rare',
                    seal: '测',
                    date: '2026-12-06',
                    target: 7,
                    unit: 'day',
                    unlocked: true,
                },
                {
                    id: 'test-b',
                    family: 'focus',
                    kind: 'focus',
                    name: '第二张',
                    desc: '这是第二张的介绍。',
                    rarity: 'legendary',
                    seal: '二',
                    date: '2026-12-06',
                    target: 100,
                    unit: 'min',
                    unlocked: true,
                },
            ],
            { persist: false },
        );
    });

    const big = page.locator('.achcardbig');
    await expect(big).toBeVisible();
    await expect(big).toContainText('测试成就');
    await expect(big).toContainText('这是第一张的介绍。');
    await expect(big).toContainText('1 / 2');
    await expect(page.locator('#achLater')).toHaveText('Later');
    await expect(page.locator('#achNext')).toHaveText('Next');

    await page.locator('#achNext').click();
    await expect(big).toContainText('第二张');
    await expect(big).toContainText('这是第二张的介绍。');
    await expect(big).toContainText('2 / 2');
    await expect(page.locator('#achNext')).toHaveText('Done');

    await page.locator('#achNext').click();
    await expect(big).toHaveCount(0);
});

test('境界突破：跨越一层弹悬浮窗，收下后记住', async ({ page }) => {
    // 让上次看到的境界停在练气三层；示例数据总修为 720 = 练气四层
    await page.addInitScript(() => {
        localStorage.setItem('lift:realm:seen', '2');
    });
    await openApp(page);

    const card = page.locator('.realmcard');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Realm breakthrough');
    await expect(card).toContainText('练气三层');
    await expect(card).toContainText('练气四层');
    await expect(card).toContainText('Cultivation 720');

    await page.locator('#realmAccept').click();
    await expect(card).toHaveCount(0);
    await expect
        .poll(() =>
            page.evaluate(() => localStorage.getItem('lift:realm:seen')),
        )
        .toBe('3');
});

test('录两组不同重量：历史格换行，顺序保持', async ({ page }) => {
    await openApp(page);
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Workout', exact: true })
        .click();

    // 找到 Bench Press 的第一组（动作配置顺序来自 fixtures，不写死索引）
    const firstSet = page
        .locator('.wrow')
        .filter({ has: page.locator('[data-ex-stat="Bench Press"]') });
    const weight = firstSet.locator('input[data-k="weight"]');
    const reps = firstSet.locator('input[data-k="reps"]');
    const i = await weight.getAttribute('data-i');

    await weight.fill('60');
    await reps.fill('5');
    await firstSet.locator('[data-wadd]').click();

    await page
        .locator(`input[data-i="${i}"][data-s="1"][data-k="weight"]`)
        .fill('65');
    await page
        .locator(`input[data-i="${i}"][data-s="1"][data-k="reps"]`)
        .fill('5');

    const row = page.locator(`table.history tbody tr[data-date="${todayISO()}"]`);
    await expect(row).toHaveCount(1);
    const headers = await page.locator('table.history thead th').allTextContents();
    const col = headers.indexOf('Bench Press');
    expect(col).toBeGreaterThan(0);
    const cellLocator = row.locator('td').nth(col);
    await expect(cellLocator).toContainText('60kg 5');
    await expect(cellLocator).toContainText('65kg 5');
    const cell = await cellLocator.innerText();
    expect(cell.indexOf('60kg 5')).toBeLessThan(cell.indexOf('65kg 5'));

    // 热力图要跟着记录一起更新，不能停留在“本月没有训练”
    await expect(page.locator('#wtrain .wocap')).toContainText('1 session');
});

test('跨午夜自动切到新的一天', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-03T23:59:00') });
    await openApp(page);
    await expect(page.locator('#date')).toContainText('Dec 3');

    await page.clock.fastForward('00:02:00');
    await expect(page.locator('#date')).toContainText('Dec 4');
});

test('图表悬停显示日期和数据', async ({ page }) => {
    await openApp(page);
    const nav = page.getByRole('navigation', { name: 'Primary' });
    await nav.getByRole('button', { name: 'Workout', exact: true }).click();

    // 体重折线
    const weightChart = page.locator('svg.wchart').first();
    await expect(weightChart).toBeVisible();
    const box = await weightChart.boundingBox();
    await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.5);
    const tip = page.locator('#charttip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('kg');

    // 动作统计折线：tooltip 带当天完整组
    await page.getByRole('button', { name: 'Stats for Bench Press' }).click();
    const chart = page.locator('svg.wchart').first();
    await expect(chart).toBeVisible();
    const box2 = await chart.boundingBox();
    await page.mouse.move(box2.x + box2.width * 0.6, box2.y + box2.height * 0.5);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('kg');
});

test('设置攻略：核心玩法分方向，升级攻略独立成页', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Settings' }).click();

    await expect(page.getByText('Guides', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Core gameplay/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('Core gameplay');
    const topics = page.locator('[data-settings^="guide-core-"]');
    await expect(topics).toHaveCount(7);

    // 方向页：步骤和注意事项都在，返回回到核心玩法列表
    await page.getByRole('button', { name: /Focus & stones/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('Focus & stones');
    await expect(page.locator('.guidesteps li')).toHaveCount(4);
    await expect(page.locator('.guidenotes')).toContainText(
        'at least 25 minutes',
    );
    await page.locator('#settingsBack').click();
    await expect(page.locator('.sethead h1')).toHaveText('Core gameplay');

    // 返回设置，再进升级攻略
    await page.locator('#settingsBack').click();
    await expect(page.locator('.settitle')).toHaveText('Settings');
    await page.getByRole('button', { name: /Level & XP/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('Level & XP');
    await expect(page.locator('.guidesteps li')).toHaveCount(5);
    await expect(page.locator('.guidenotes')).toContainText('71,175');
});

test('设置里调历史列顺序，表头跟着变', async ({ page }) => {
    await openApp(page);

    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Workout 6 exercises/ }).click();

    const names = page.locator('[data-hcol-up]');
    const before = await names.evaluateAll((els) =>
        els.map((e) => e.dataset.hcolUp),
    );
    expect(before.length).toBeGreaterThan(1);

    await page.locator('[data-hcol-down]').first().click();

    const after = await names.evaluateAll((els) =>
        els.map((e) => e.dataset.hcolUp),
    );
    expect(after[0]).toBe(before[1]);
    expect(after[1]).toBe(before[0]);

    // 回到 Workout 页，表头应该是新顺序
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Workout', exact: true })
        .click();
    const headers = page.locator('table.history thead th');
    await expect(headers.nth(1)).toHaveText(after[0]);
    await expect(headers.nth(2)).toHaveText(after[1]);
});

test('同步与备份：托管商按钮可切换，底部教程能进入并返回', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Settings' }).click();

    // 原来的“连接”改名成“同步与备份”
    await page.getByRole('button', { name: /Sync & backup/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('Sync & backup');

    // 托管商是按钮：GitHub 在左、Gitee 在右，点哪家高亮哪家
    const github = page.locator('[data-cfg-host="github"]');
    const gitee = page.locator('[data-cfg-host="gitee"]');
    await expect(github).toHaveClass(/on/);
    const gb = await github.boundingBox();
    const ib = await gitee.boundingBox();
    expect(gb.x).toBeLessThan(ib.x);

    await gitee.click();
    await expect(gitee).toHaveClass(/on/);
    await expect(github).not.toHaveClass(/on/);
    await expect(page.locator('#c-owner')).toBeVisible();
    await expect(page.locator('#c-token')).toBeVisible();
    // Gitee 新建仓库默认 master，空表单直接给对默认值
    await expect(page.locator('#c-branch')).toHaveValue('master');

    // 两家的表单内容分开暂存，切回来还在
    await page.locator('#c-owner').fill('alice');
    await github.click();
    await expect(page.locator('#c-owner')).toHaveValue('');
    await expect(page.locator('#c-branch')).toHaveValue('main');
    await page.locator('#c-owner').fill('bob');
    await gitee.click();
    await expect(page.locator('#c-owner')).toHaveValue('alice');
    await github.click();
    await expect(page.locator('#c-owner')).toHaveValue('bob');
    await gitee.click();

    // 页面最下方的操作文档：GitHub / Gitee 各一篇完整教程
    await page.getByRole('button', { name: /GitHub How to create a token and connect/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('GitHub setup');
    await expect(page.locator('.guidesteps li')).toHaveCount(6);
    await expect(page.locator('.guidelink').first()).toHaveAttribute(
        'href',
        'https://github.com/new',
    );
    await expect(page.locator('.guide').first()).toContainText('Contents');

    // 教程的返回键回同步与备份，不是设置首页
    await page.locator('#settingsBack').click();
    await expect(page.locator('.sethead h1')).toHaveText('Sync & backup');

    await page.getByRole('button', { name: /Gitee How to create a token and connect/ }).click();
    await expect(page.locator('.sethead h1')).toHaveText('Gitee setup');
    await expect(page.locator('.guidestepbody').first()).toContainText('master');
    await expect(page.locator('.guidenotes')).toContainText('projects');
});

test('删除动作要确认，删完 5 秒内可以撤销', async ({ page }) => {
    await openApp(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Workout 6 exercises/ }).click();

    page.once('dialog', (dialog) => dialog.accept());

    const squat = page.locator('[data-ex-edit="Squat"]');
    await expect(squat).toHaveCount(1);
    await page.locator('[data-ex="Squat"]').click();
    await expect(squat).toHaveCount(0);

    const undo = page.locator('#undo');
    await expect(undo).toBeVisible();
    await undo.getByRole('button', { name: 'Undo' }).click();

    await expect(squat).toHaveCount(1);
    await expect(undo).toBeHidden();
});

test('统计页周末休息格有描边，不会看起来少两行', async ({ page }) => {
    await openApp(page);

    // 把第一个习惯设为周末休息
    await page.locator('#openSettings').click();
    await page.getByRole('button', { name: /Habits 5 habits/ }).click();
    await page.locator('[data-habit="get up before 7:30"]').click();
    await page.locator('#ehWeekend').check();
    await page.locator('#saveHabitEdit').click();

    // 关闭设置，点日期进统计页
    await page.locator('#openSettings').click();
    await page.locator('#date').click();
    await expect(page.locator('.hcard')).toHaveCount(5);

    const rest = page.locator('.hcell.rest').first();
    await expect(rest).toBeVisible();
    const shadow = await rest.evaluate(
        (el) => getComputedStyle(el).boxShadow,
    );
    expect(shadow).not.toBe('none');
    expect(shadow).toContain('inset');
});

test('修炼页显示起床 / 睡觉月度图，节点带睡眠时长', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-03T23:40:00') });
    await openApp(page);

    // 12-03 晚上睡：23:40（直接点，不再有改时间输入）
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="sleep"]').click();
    await page.locator('#clockClose').click();

    // 过夜 7 小时 32 分 -> 12-04 早上 07:12 起
    await page.clock.fastForward('07:32:00');
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();
    await page.locator('#clockClose').click();

    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();

    const charts = page.locator('.clockchartcard svg.wchart');
    await expect(charts).toHaveCount(1);
    await expect(charts.first()).toBeVisible();

    // 右上角本月平均：起床 / 睡觉 / 睡眠
    const stats = page.locator('.clockstats');
    await expect(stats.locator('.clockstat')).toHaveCount(3);
    await expect(stats).toContainText('07:12');
    await expect(stats).toContainText('23:40');
    await expect(stats).toContainText('7h 32m');

    // 一晚的节点：昨天 → 今天、入睡 → 起床、睡眠时长
    await charts.first().scrollIntoViewIfNeeded();
    await charts.first().hover();
    const tip = page.locator('#charttip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Dec 3 → Dec 4');
    await expect(tip).toContainText('23:40 → 07:12');
    await expect(tip).toContainText('Slept 7h 32m');

    // 今日任务 XP 大数字已移除，同步按钮仍在状态行里
    await expect(page.locator('.prhero')).toHaveCount(0);
    await expect(page.locator('.prstatusrow #didaSync')).toBeVisible();

    // 睡眠图和同步状态行之间要有分区级间距
    const gap = await page
        .locator('.clockchartcard + .prstatusrow')
        .evaluate((el) => getComputedStyle(el).marginTop);
    expect(gap).toBe('22px');
});

test('修炼页专注 7 日图：任务折线，悬停区分映射与未映射', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-06T12:00:00') });
    await openApp(page);
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();
    await dismissPopups(page);

    // 原来单独的任务 XP 周图已移除
    await expect(page.locator('.prweek')).toHaveCount(0);

    const chart = page.locator('.focuschart');
    await expect(chart).toBeVisible();
    await expect(chart.locator('.fbar')).toHaveCount(5);
    await expect(chart.locator('.ftaskdot')).toHaveCount(7);

    // Nov 30：3 个任务，2 个有映射、1 个未映射
    await chart.scrollIntoViewIfNeeded();
    const box = await chart.boundingBox();
    await page.mouse.move(
        box.x + box.width * (10 / 340),
        box.y + box.height * 0.4,
    );
    const tip = page.locator('#charttip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Nov 30');
    await expect(tip).toContainText('Focus 30m · Tasks 2/3');
    await expect(tip.locator('.charttiprow.on')).toHaveCount(2);
    await expect(tip.locator('.charttiprow.off')).toHaveCount(1);
    await expect(tip).toContainText('整理本周笔记');
    await expect(tip).toContainText('采购日用品');
});

test('修炼页灵石：≥25 分钟番茄钟计数，练气也能进金丹洞府', async ({ page }) => {
    await openApp(page);
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();

    const card = page.locator('.stonecard');
    await expect(card).toBeVisible();
    // 夹具里 5 个 ≥25 分钟的番茄钟，历史上炼化过 1 个
    await expect(card.locator('.stonebal b')).toHaveText('4');
    await expect(card).toContainText('Deep focus 5');
    await expect(card).toContainText('Cave spent 0');
    // 炼化按钮已移除
    await expect(page.locator('#openRefine')).toHaveCount(0);

    // 洞府入口在顶栏；练气/筑基也进最低的金丹洞府
    await page.locator('#caveBtn').click();
    const cave = page.locator('.cavesheet');
    await expect(cave).toBeVisible();
    await expect(cave).toContainText('Golden Core Cave');
    await expect(cave.locator('.cavepick')).toHaveCount(3);
    await expect(cave).toContainText('Blind box');
    await page.locator('#caveClose').click();
    await expect(cave).toHaveCount(0);

    // 历史炼化仍然计入总修为，只是不再新增
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Profile', exact: true })
        .click();
    await expect(page.locator('.lvlxpline b')).toHaveText('720');
    // XP 收支也是折叠分区之一，和四维 / 境界并列
    await page.locator('#toggleLevelSection').click();
    await page.locator('[data-level-section="ledger"]').click();
    const xpLog = page.locator('.xplogcard');
    await expect(xpLog).toBeVisible();
    await expect(xpLog).toContainText('Refine');
    await expect(page.locator('#openXpLog')).toHaveCount(0);
    await expect(page.locator('[data-level-section="ledger"]')).toContainText('XP log');
    await page.locator('[data-level-section="dims"]').click();
    await expect(page.locator('#levelDims')).toBeVisible();
    await page.locator('[data-level-section="ledger"]').click();
    await expect(page.locator('.xplogcard')).toBeVisible();
});

test('修炼页平均起床：中午以后起床不会被当成半夜', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-05T12:11:00') });
    await openApp(page);

    // 今天 12:11 起床
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();
    await page.locator('#clockClose').click();

    // 补最近两夜：12-03 熬夜 01:00、12-04 23:30 睡 09:30 起
    await page.locator('#clockBtn').click();
    await page.locator('#clockBackfill').click();
    await page.locator('[data-back-sleep="2026-12-03"]').fill('01:00');
    await page.locator('[data-back-late="2026-12-03"]').check();
    await page.locator('[data-back-wake="2026-12-04"]').fill('09:30');
    await page.locator('[data-back-sleep="2026-12-04"]').fill('23:30');
    await page.locator('#clockBackSave').click();
    await expect(page.locator('.clockmsg')).toContainText('Backfill saved');
    await page.locator('#clockClose').click();
    await dismissPopups(page);

    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();

    // 平均起床 = (09:30 + 12:11) / 2 = 10:51，不是被绕到半夜的 22:51
    const stats = page.locator('.clockstats');
    await expect(stats.locator('.clockstat').first()).toContainText('10:51');

    // 纵轴上端画到 23:00；睡觉点始终在起床点上方（cy 更小），两条线不交叉
    const chart = page.locator('svg.wchart').first();
    await expect(chart.locator('.ytick').first()).toHaveText('23:00');
    const bedCy = await chart
        .locator('.wdot.bed')
        .evaluateAll((nodes) => nodes.map((n) => +n.getAttribute('cy')));
    const wakeCy = await chart
        .locator('.wdot.wake')
        .evaluateAll((nodes) => nodes.map((n) => +n.getAttribute('cy')));
    expect(bedCy.length).toBe(2);
    expect(wakeCy.length).toBe(2);
    expect(Math.min(...wakeCy)).toBeGreaterThan(Math.max(...bedCy));
});

test('起床打卡记录时间，并自动勾选绑定的早起习惯', async ({ page }) => {
    await openApp(page);

    // 设置里把第一个习惯标成早起习惯，目标 23:59（测试时总是准时）
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Habits 5 habits/ }).click();
    await page.locator('[data-habit="get up before 7:30"]').click();
    await page.locator('#ehEarly').check();
    await page.locator('#ehEarlyTarget').fill('23:59');
    await page.locator('#saveHabitEdit').click();

    // 回 Habits 页，用顶栏时钟按钮打卡
    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Habits', exact: true })
        .click();
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();

    await expect(page.locator('[data-clock="wake"] b')).toHaveText(
        /^\d{2}:\d{2}$/,
    );
    const row = page.locator('.row[data-name="get up before 7:30"]');
    await expect(row).toHaveClass(/\bon\b/);
    await expect(row.locator('.val')).toHaveText(/^\d{2}:\d{2}$/);

    // 误点可以撤销：左滑后点最左边的撤销，时间清掉，自动勾上的早起习惯也退回
    await swipeClockLeft(page, 'wake');
    const undo = page.locator('[data-clock-undo="wake"]');
    await expect(undo).toBeVisible();
    await undo.click();
    await expect(page.locator('[data-clock="wake"] b')).toHaveText(
        'Tap to record',
    );
    await expect(page.locator('[data-clock-undo="wake"]')).toHaveCount(0);
    await expect(row).not.toHaveClass(/\bon\b/);
    await expect(row.locator('.val')).toHaveCount(0);

    await page.locator('#clockClose').click();
});

test('晚于目标时间自动标记未完成，撤销可恢复', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-04T08:00:00') });
    await openApp(page);

    // 早起目标设成 00:00，08:00 打卡必定晚于目标
    await page.locator('#openSettings').click();
    await page.getByRole('button', { name: /Habits 5 habits/ }).click();
    await page.locator('[data-habit="get up before 7:30"]').click();
    await page.locator('#ehEarly').check();
    await page.locator('#ehEarlyTarget').fill('00:00');
    await page.locator('#saveHabitEdit').click();

    // 关闭设置，回 Habits 页打卡
    await page.locator('#openSettings').click();
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();

    const row = page.locator('.row[data-name="get up before 7:30"]');
    await expect(row).toHaveClass(/missed/);
    await expect(page.locator('.clockmsg')).toContainText('marked not done');

    // 撤销后回到打卡前的状态
    await swipeClockLeft(page, 'wake');
    await page.locator('[data-clock-undo="wake"]').click();
    await expect(row).not.toHaveClass(/missed/);
    await expect(page.locator('.clockmsg')).toContainText('restored');
});

test('打卡胶囊左滑：改时间 / 删除记录', async ({ page }) => {
    await openApp(page);
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();
    await expect(page.locator('[data-clock="wake"] b')).toHaveText(
        /^\d{2}:\d{2}$/,
    );

    const row = page.locator('.clockswipe[data-clock-swipe="wake"]');
    await swipeClockLeft(page, 'wake');
    await expect(row).toHaveClass(/open/);

    // 修改时间
    await page.locator('[data-clock-edit="wake"]').click();
    const editor = page.locator('[data-clock-editor="wake"]');
    await expect(editor).toBeVisible();
    await editor.locator('[data-clock-input="wake"]').fill('06:30');
    await editor.locator('[data-clock-save="wake"]').click();
    await expect(page.locator('[data-clock="wake"] b')).toHaveText('06:30');

    // 再左滑删除
    await swipeClockLeft(page, 'wake');
    await expect(row).toHaveClass(/open/);
    await page.locator('[data-clock-delete="wake"]').click();
    await expect(page.locator('[data-clock="wake"] b')).toHaveText(
        'Tap to record',
    );
    await expect(
        page.locator('.clockswipe[data-clock-swipe="wake"] .clockactions'),
    ).toHaveCount(0);
});

test('习惯月度页：状态折线跟着月份走', async ({ page }) => {
    await openApp(page);

    // 进第一个习惯的月度页
    await page.locator('.row[data-name="get up before 7:30"] .name').click();
    await expect(page.locator('.statecard')).toBeVisible();
    await expect(page.locator('.statecard')).toContainText(
        'No records this month',
    );

    // 给 12-01 记一个状态 4
    await page.locator('.hcal-cell[data-date="2026-12-01"]').click();
    await page.locator('[data-mood="4"]').click();
    await page.locator('#saveState').click();
    const chart = page.locator('.statecard svg.wchart');
    await expect(chart).toHaveCount(1);
    await chart.hover();
    const tip = page.locator('#charttip');
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('4/5');
    await expect(tip).toContainText('Good');

    // 切到 11 月：没有状态 → 空态；切回 12 月 → 折线回来
    await page.locator('[data-mcal="-1"]').click();
    await expect(page.locator('.statecard svg.wchart')).toHaveCount(0);
    await expect(page.locator('.statecard')).toContainText(
        'No records this month',
    );
    await page.locator('[data-mcal="1"]').click();
    await expect(page.locator('.statecard svg.wchart')).toHaveCount(1);
});

test('补记：编辑 / 删除最近一天的起床睡觉', async ({ page }) => {
    await openApp(page);
    await page.locator('#clockBtn').click();
    await page.locator('#clockBackfill').click();

    const yesterday = dayISO(-1);
    await expect(page.locator('.clockbfrow')).toHaveCount(7);
    const row = page.locator(`.clockbfrow[data-back-date="${yesterday}"]`);
    await expect(row).toHaveCount(1);

    // 填入并保存
    await row.locator('[data-back-wake]').fill('07:10');
    await row.locator('[data-back-sleep]').fill('23:30');
    await page.locator('#clockBackSave').click();
    await expect(page.locator('.clockmsg')).toContainText('Backfill saved');

    // 再打开补记，值已写回
    await page.locator('#clockBackfill').click();
    await expect(
        page.locator(
            `.clockbfrow[data-back-date="${yesterday}"] [data-back-wake]`,
        ),
    ).toHaveValue('07:10');
    await expect(
        page.locator(
            `.clockbfrow[data-back-date="${yesterday}"] [data-back-sleep]`,
        ),
    ).toHaveValue('23:30');

    // 删除这一天
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator(`[data-back-delete="${yesterday}"]`).click();
    await expect(page.locator('.clockmsg')).toContainText('Deleted');
    await expect(
        page.locator(
            `.clockbfrow[data-back-date="${yesterday}"] [data-back-wake]`,
        ),
    ).toHaveValue('');
    await expect(
        page.locator(
            `.clockbfrow[data-back-date="${yesterday}"] [data-back-sleep]`,
        ),
    ).toHaveValue('');
});

test('补记熬夜：凌晨睡觉仍算前一天，图表配对并避开边界', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-12-04T08:00:00') });
    await openApp(page);

    await page.locator('#clockBtn').click();
    await page.locator('#clockBackfill').click();

    // 先验证熬夜时间必须在 12:00 之前
    await page.locator('[data-back-wake="2026-12-03"]').fill('07:30');
    await page.locator('[data-back-sleep="2026-12-03"]').fill('23:00');
    await page.locator('[data-back-late="2026-12-03"]').check();
    await page.locator('#clockBackSave').click();
    await expect(page.locator('.clockmsg')).toContainText(
        'Late sleep must be before 12:00',
    );

    // 12-01 只补起床，用来检查左边界；12-03 的 01:00 勾熬夜
    await page.locator('[data-back-wake="2026-12-01"]').fill('06:30');
    await page.locator('[data-back-wake="2026-12-03"]').fill('07:30');
    await page.locator('[data-back-sleep="2026-12-03"]').fill('01:00');
    await page.locator('[data-back-late="2026-12-03"]').check();
    await page.locator('#clockBackSave').click();
    await expect(page.locator('.clockmsg')).toContainText('Backfill saved');

    // 再打开补记：熬夜标记和时间都写回了这一天
    await page.locator('#clockBackfill').click();
    const lateRow = page.locator('.clockbfrow[data-back-date="2026-12-03"]');
    await expect(lateRow.locator('[data-back-late]')).toBeChecked();
    await expect(lateRow.locator('[data-back-sleep]')).toHaveValue('01:00');
    await page.locator('#clockBack').click();
    await page.locator('#clockClose').click();

    // 今天 08:00 起床 → 图上应该是 01:00 → 08:00 的一夜
    await page.locator('#clockBtn').click();
    await page.locator('[data-clock="wake"]').click();
    await page.locator('#clockClose').click();

    await page
        .getByRole('navigation', { name: 'Primary' })
        .getByRole('button', { name: 'Practice', exact: true })
        .click();
    const chart = page.locator('svg.wchart').first();
    await expect(chart).toBeVisible();
    const box = await chart.boundingBox();
    const tip = page.locator('#charttip');

    // 左边界：提示框要往中间挪，字号比原来大
    await page.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.5);
    await expect(tip).toBeVisible();
    await expect(tip).toContainText('Nov 30 → Dec 1');
    let tipBox = await tip.boundingBox();
    expect(tipBox.x + tipBox.width / 2).toBeGreaterThan(
        box.x + box.width * 0.2,
    );
    const fontSize = await tip.evaluate(
        (el) => getComputedStyle(el).fontSize,
    );
    expect(fontSize).toBe('13px');

    // 右边界：整夜信息在下方多一行睡眠时长，提示框也往左挪
    await page.mouse.move(box.x + box.width * 0.95, box.y + box.height * 0.5);
    await expect(tip).toContainText('Dec 3 → Dec 4');
    await expect(tip).toContainText('01:00 → 08:00');
    await expect(tip).toContainText('Slept 7h');
    tipBox = await tip.boundingBox();
    expect(tipBox.x + tipBox.width / 2).toBeLessThan(
        box.x + box.width * 0.8,
    );
});
test('滴答标签映射：直接选滴答里已有的标签，不用手输', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('lift:dida', JSON.stringify({ token: 'tok' }));
    });
    await page.route('https://api.dida365.com/open/v1/tag', (route) =>
        route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify([
                { name: 'computer-science', label: 'Computer Science', sortOrder: 1 },
                { name: 'course', label: 'Course', sortOrder: 2 },
            ]),
        }),
    );

    await openApp(page);
    await page.locator('#openSettings').click();
    await page.locator('[data-settings="dida"]').click();

    // 下拉里是账号里已有的标签：value 用 name，显示用 label
    const picker = page.locator('select#d-newtag');
    await expect(picker).toBeVisible();
    await expect(picker.locator('option')).toHaveText([
        'Choose a tag',
        'Computer Science',
        'Course',
    ]);

    await picker.selectOption('course');
    await page.locator('#d-add').click();
    await expect(page.locator('.didarow .didaname').last()).toHaveText('course');
});
