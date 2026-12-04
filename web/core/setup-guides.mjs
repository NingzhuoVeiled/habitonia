/**
 * setup-guides.mjs — 设置 → 同步与备份 里的内置连接教程（GitHub / Gitee）。
 *
 * 纯数据，英文 / 中文各一份，由 pages/settings.mjs 渲染。
 * 正文里用反引号包住仓库名、分支名这类代码，用 **双星号** 包住界面上的按钮。
 */

export const SETUP_GUIDES = {
    github: {
        title: 'GitHub',
        intro: {
            en: 'Habitonia keeps everything as markdown in a Git repository you own. This guide goes from creating the repository, through issuing a token that can only touch it, to filling in the connection form.',
            zh: 'Habitonia 把所有数据以 markdown 存在你自己的 Git 仓库里。下面从建仓库、生成只对这个仓库有权限的 token，到填连接表单，完整走一遍。',
        },
        steps: [
            {
                title: {
                    en: 'Create the data repository',
                    zh: '创建数据仓库',
                },
                body: {
                    en: 'Open GitHub and create a new repository, for example `habit-data`. Private is recommended — every habit, note, workout and weight entry you log is written here. Tick **Add a README file** while creating it: the app writes into a branch that already exists and cannot initialise a completely empty repository.',
                    zh: '打开 GitHub 新建仓库，比如 `habit-data`。建议选 Private——你记录的习惯、笔记、训练和体重都会写进这里。创建时勾上 **Add a README file**：应用只会往已存在的分支里写文件，无法初始化完全空的仓库。',
                },
                link: {
                    href: 'https://github.com/new',
                    en: 'Open github.com/new',
                    zh: '打开 github.com/new',
                },
            },
            {
                title: {
                    en: 'Create a fine-grained token',
                    zh: '创建 fine-grained token',
                },
                body: {
                    en: 'GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → **Generate new token**. Pick an expiry you are comfortable with. Under **Repository access** choose **Only select repositories** and select the data repository. Under **Repository permissions** set **Contents** to **Read and write** — Metadata is added automatically.',
                    zh: 'GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → **Generate new token**。选一个你能接受的过期时间。**Repository access** 选 **Only select repositories**，只勾数据仓库。**Repository permissions** 里把 **Contents** 设为 **Read and write**（Metadata 会自动带上）。',
                },
                link: {
                    href: 'https://github.com/settings/tokens?type=beta',
                    en: 'Open token settings',
                    zh: '打开令牌设置',
                },
            },
            {
                title: {
                    en: 'Copy the token',
                    zh: '复制 token',
                },
                body: {
                    en: 'Tap **Generate token** and copy it immediately — GitHub shows it only once. Fine-grained tokens start with `github_pat_`; classic tokens start with `ghp_` and need the `repo` scope instead.',
                    zh: '点 **Generate token** 后立刻复制——GitHub 只显示一次。Fine-grained token 以 `github_pat_` 开头；classic token 以 `ghp_` 开头，需要勾 `repo` 权限。',
                },
            },
            {
                title: {
                    en: 'Fill in the form',
                    zh: '填写连接表单',
                },
                body: {
                    en: 'In Habitonia open **Settings → Sync & backup → GitHub**. Owner is your GitHub username, not your email. Repository is the repository name only — no `https://github.com/` and no `.git`. Branch is `main` unless you renamed it. Paste the token into the last field.',
                    zh: '在 Habitonia 打开 **设置 → 同步与备份 → GitHub**。Owner 填 GitHub 用户名，不是邮箱。Repository 只填仓库名，不要带 `https://github.com/` 和 `.git`。Branch 一般是 `main`，改过就填改后的名字。Token 粘贴到最后一项。',
                },
            },
            {
                title: {
                    en: 'Connect',
                    zh: '连接',
                },
                body: {
                    en: 'Tap **Connect**. The app loads the repository and writes missing files as you check things in. If this device already has local data, export a backup first — connecting switches to the repository and does not merge local data into it.',
                    zh: '点 **Connect**。应用会读取仓库，之后打卡时自动补写缺少的文件。如果这台设备已有本地数据，请先导出备份——连接后会改用仓库，不会把本地数据合并进去。',
                },
            },
            {
                title: {
                    en: 'Check the connection',
                    zh: '确认连接成功',
                },
                body: {
                    en: 'The sync dot in the header turns green and **Settings → Sync & backup** shows `owner/repo`. Tap the dot to sync immediately; edits also sync automatically a moment after each change.',
                    zh: '顶栏的同步圆点变绿，**设置 → 同步与备份** 显示 `owner/repo` 就成功了。点圆点可以立即同步；平时每次修改后也会自动同步。',
                },
            },
        ],
        notes: {
            en: [
                'The token is stored in this browser only (localStorage). It is never uploaded to Cloudflare and never written into the repository.',
                'A private repository keeps the log private. A public repository makes all habits, notes, workouts and weight data public.',
                '`401 Bad credentials`: the token is wrong, expired or revoked — create a new one and connect again.',
                '`404`: the owner, repository or branch is wrong, or the token was not granted access to that repository.',
                'GitHub and Gitee are stored separately. Switching the host button keeps the other host’s owner, repository and token untouched.',
                'The token is tied to this origin. Opening the app from another domain or port asks for it again.',
            ],
            zh: [
                'Token 只保存在这个浏览器里（localStorage），不会上传到 Cloudflare，也不会写进仓库。',
                '私有仓库才能保证记录不公开；公开仓库会让所有习惯、笔记、训练和体重数据都公开。',
                '`401 Bad credentials`：token 错误、过期或被吊销，重新生成再连接。',
                '`404`：Owner、仓库名或分支不对，或者 token 没有勾选这个仓库。',
                'GitHub 和 Gitee 的配置分开保存。切换托管商按钮时，另一家的 Owner、仓库和 Token 原样保留。',
                'Token 按域名隔离；换域名或端口打开要重新填一次。',
            ],
        },
    },

    gitee: {
        title: 'Gitee',
        intro: {
            en: 'Gitee is a China-based Git host that works without a proxy. The flow is the same as GitHub: create a private repository, issue a personal token with repository access, then connect using the default branch Gitee creates.',
            zh: 'Gitee 是国内可直连的 Git 托管。流程和 GitHub 一样：建私有仓库、生成有仓库权限的私人令牌，再用 Gitee 默认创建的分支连接。',
        },
        steps: [
            {
                title: {
                    en: 'Create the repository',
                    zh: '创建仓库',
                },
                body: {
                    en: 'Create a repository on Gitee, for example `habit-data`. Private is recommended. Tick **使用 Readme 文件初始化这个仓库** so a default branch exists — the app cannot write into an empty repository. Gitee calls that branch `master` by default; note the name shown on the repository home page.',
                    zh: '在 Gitee 新建仓库，比如 `habit-data`，建议选私有。勾上 **使用 Readme 文件初始化这个仓库**，让默认分支先存在——应用无法往空仓库里写。Gitee 的默认分支默认叫 `master`，记一下仓库首页显示的分支名。',
                },
                link: {
                    href: 'https://gitee.com/projects/new',
                    en: 'Open gitee.com/projects/new',
                    zh: '打开 gitee.com/projects/new',
                },
            },
            {
                title: {
                    en: 'Create a private token',
                    zh: '创建私人令牌',
                },
                body: {
                    en: 'Gitee → 设置 → 安全设置 → 私人令牌 → **生成新令牌**. Select the `projects` scope — repository read/write is all Habitonia needs. Set an expiry, then generate.',
                    zh: 'Gitee → 设置 → 安全设置 → 私人令牌 → **生成新令牌**。勾选 `projects` 权限就够 Habitonia 读写仓库了。设置过期时间后生成。',
                },
                link: {
                    href: 'https://gitee.com/profile/personal_access_tokens',
                    en: 'Open token settings',
                    zh: '打开令牌设置',
                },
            },
            {
                title: {
                    en: 'Copy the token',
                    zh: '复制令牌',
                },
                body: {
                    en: 'Gitee shows the token only once. Copy it somewhere safe until the connection succeeds.',
                    zh: 'Gitee 只显示一次令牌。先复制到安全的地方，连接成功后再删掉。',
                },
            },
            {
                title: {
                    en: 'Fill in the form',
                    zh: '填写连接表单',
                },
                body: {
                    en: 'In Habitonia open **Settings → Sync & backup**, tap **Gitee**, then fill in: Owner is your Gitee username (the first part of `gitee.com/<owner>/<repo>`), Repository is the repository name only, Branch is `master` for a new Gitee repository (use `main` only if your repository really uses it), and paste the token into the last field.',
                    zh: '在 Habitonia 打开 **设置 → 同步与备份**，点 **Gitee**，然后填写：Owner 是 Gitee 用户名（`gitee.com/<owner>/<repo>` 的第一段），Repository 只填仓库名，Branch 新建的 Gitee 仓库填 `master`（仓库确实用 `main` 才填 `main`），最后粘贴令牌。',
                },
            },
            {
                title: {
                    en: 'Connect',
                    zh: '连接',
                },
                body: {
                    en: 'Tap **Connect**. The app loads the repository. Gitee must be reachable from this device; if the first request is slow, wait a moment and try again. Export a backup first if this device has local data you need to keep.',
                    zh: '点 **Connect**，应用会读取仓库。Gitee 接口偶尔较慢，第一次没反应可以稍等再点一次。如果本机有需要保留的本地数据，先导出备份。',
                },
            },
            {
                title: {
                    en: 'Check the connection',
                    zh: '确认连接成功',
                },
                body: {
                    en: 'The sync dot in the header turns green and **Settings → Sync & backup** shows `owner/repo`. Tap the dot to sync immediately; edits also sync automatically a moment after each change.',
                    zh: '顶栏的同步圆点变绿，**设置 → 同步与备份** 显示 `owner/repo` 就成功了。点圆点可以立即同步；平时每次修改后也会自动同步。',
                },
            },
        ],
        notes: {
            en: [
                'The token is stored in this browser only (localStorage). Gitee receives it inside the HTTPS request, and it is never written into the repository.',
                'A private repository keeps the log private; a public repository makes all habits, notes, workouts and weight data public.',
                '`401` / `403`: the token is invalid, expired, or missing the `projects` scope.',
                '`404`: the owner, repository or branch is wrong — the branch name is the usual suspect (`master` vs `main`).',
                'Create the repository on gitee.com first. The app cannot create repositories or branches.',
                'GitHub and Gitee are stored separately. Switching the host button keeps the other host’s owner, repository and token untouched.',
                'Gitee occasionally rate-limits API calls; wait a few minutes and sync again.',
            ],
            zh: [
                'Token 只保存在这个浏览器里（localStorage）。Gitee 在 HTTPS 请求里接收它，但不会写进仓库。',
                '私有仓库才能保证记录不公开；公开仓库会让所有习惯、笔记、训练和体重数据都公开。',
                '`401` / `403`：令牌无效、过期，或者没有勾 `projects` 权限。',
                '`404`：Owner、仓库名或分支不对，最常见的是分支名（`master` 和 `main`）。',
                '仓库必须先在 gitee.com 建好，应用不会自动创建仓库或分支。',
                'GitHub 和 Gitee 的配置分开保存。切换托管商按钮时，另一家的 Owner、仓库和 Token 原样保留。',
                'Gitee 偶尔会限制接口频率，等几分钟再同步。',
            ],
        },
    },
};
