---
name: habitonia-release
description: Habitonia 完整发版流程：Android APK 构建 + GitHub/Gitee 双推与 Release、版本号自动判定与四处同步、App 内更新弹窗文案、Cloudflare 部署和好友 CORS 验证。用户说"发个新版本""打包并发 Release""更新版本号""双推 GitHub 和 Gitee""发版"时使用。只说"重新打个 APK"时走简化流程，不 bump 版本、不发 Release。
---

# Habitonia 发版

把一次发版从头做到尾：定版本 → 改文案 → 双推 → 部署 → 出签名 APK → 两边 Release 附 APK。

## 什么时候不用这个 skill

- 用户只想要一个新 APK 装手机：走"重新打个 APK"，只构建，不动版本号、不提交、不发 Release。
- 工作区里有别的会话或未完成的改动：先停，把可疑文件列给用户，别带半成品发版。

## 0. 开跑前检查

```bash
git status --short
git log -1 --format='%h %cd %s' --date=format:%H:%M
```

- 最近 10 分钟有提交、文件还在变，或改动明显不属于本次发布 → 停下来问用户。
- 原生适配从 v1.0.0 起已随 `feat(android)` 入库。如果工作区里又被别的会话还原，先打补丁：

```bash
git apply ~/.config/habitonia/native-shell.patch
```

  确认这几处齐全：好友 API 绝对地址、Function CORS、备份导出走 Filesystem/Share、返回键接管、原生壳禁 SW。

- 凭据：`~/.config/habitonia/release.env` 存在且 `GITHUB_TOKEN`、`GITEE_TOKEN` 非空。
  缺了就停下，让用户按同目录的 `release.env.example` 填；**不要打印 token**。
- 签名：`~/.config/habitonia/habitonia-release.keystore` 与 `keystore.properties` 必须存在。
- `npm test` 全过才继续。

## 1. 判定版本号

基线是最后一个 `v*` tag；没有 tag 时用 `package.json` 的 `version`。

```bash
git tag -l 'v*' | sort -V | tail -1
git log --oneline <base>..HEAD
git diff --stat <base>..HEAD
```

规则：

- **minor**（1.x.0）：有用户可见的新功能 / 新页面 / 新能力
- **patch**（1.0.x）：只有修复、样式、文案、性能
- **major**（x.0.0）：存储格式不兼容或大改版 —— 先停下来问用户

`versionCode` 无条件 +1（当前是 1）。
如果自上个版本以来没有实质改动：不 bump、不发 Release，只重新出包并说明。

把判定和依据留到最后汇报。

## 2. 同步版本号与公告（四处）

1. `package.json` 的 `version`
2. `android/app/build.gradle` 的 `versionCode`（+1）和 `versionName`
3. `web/core/releases.mjs`：在 `RELEASES` 数组最前面插一条；`CURRENT_VERSION` 自动取第一条，不用改
4. `README.md` 的「当前版本 **vX.Y.Z**」，括号里补上 `android/app/build.gradle` 也在同步范围内

RELEASES 条目格式（`en` 和 `zh` 语义一致，面向用户，不写内部实现）：

```js
{
    version: '1.1.0',
    date: '2026-12-05',
    items: [
        {
            en: 'One user-visible change per bullet.',
            zh: '一条一个用户能感知的变化。',
        },
    ],
},
```

Release 正文直接用这些 `zh` 条目拼成 `- ...` 列表，标题 `Habitonia vX.Y.Z`。
两边 Release 与 App 内弹窗同源，不维护两套文案。

README 只在出现用户可见的新功能或新步骤时才改，不要为改而改。
`web/core/releases.mjs` 里的 `GITEE_RELEASES_URL` 是弹窗的下载入口，仓库地址变了才需要动。

## 3. 提交、双推、打 tag

- 只 add 本次发版相关文件。`android/` 和 `capacitor.config.json` 要入库；
  keystore、`release.env`、`android/app/build/`、`dist/` 不入库。
- 功能提交与发版提交分开；发版提交用 `chore(release): vX.Y.Z`，其余沿用 `feat:` / `fix:` / `docs:`。
- 推送与打 tag：

```bash
git push github main
git push gitee main
git tag -a vX.Y.Z -m "Habitonia vX.Y.Z"
git push github vX.Y.Z
git push gitee vX.Y.Z
```

不要 force push；tag 已存在就停下确认。

## 4. 部署并验证好友 CORS

```bash
npm run deploy
```

部署后必须实测，否则 APK 里好友页会挂：

```bash
curl -s -i -X OPTIONS https://habitonia.pages.dev/api/friends/state \
  -H 'Origin: https://localhost' -H 'Access-Control-Request-Method: GET'
```

期望 `204` 且带 `access-control-allow-origin: https://localhost`；再确认首页 `200`。

APK 的「版本落后」提示读的是构建生成的 `version.json`，部署后确认版本号已经是本次发布：

```bash
curl -s https://habitonia.pages.dev/version.json
# {"version":"X.Y.Z","date":"...","download":"https://gitee.com/.../releases"}
```

## 5. 出签名 APK

`npm run deploy` 已经构建过 dist，直接同步进原生工程：

```bash
npx cap sync android
cd android && ANDROID_HOME=~/Android/Sdk ./gradlew assembleRelease --no-daemon
```

复制一份带版本号的文件名（原文件保留）：

```bash
cp app/build/outputs/apk/release/app-release.apk \
   app/build/outputs/apk/release/habitonia-X.Y.Z.apk
```

缺一不可的验证：

```bash
$ANDROID_HOME/build-tools/37.0.0/apksigner verify --print-certs <apk>
$ANDROID_HOME/build-tools/37.0.0/aapt2 dump badging <apk> | head -1
sha256sum <apk>
```

确认：包名 `app.habitonia`、versionName 是本次版本、versionCode 已 +1、
证书 SHA-256 以 `88:EC:EA:F3` 开头、`not debuggable`。
没有连接设备就明说"未真机验证"，不要暗示已经跑过。

## 6. 建 Release 并上传 APK

先把正文写成文件，再跑脚本（token 只从 release.env 读，不打印）：

```bash
node .agents/skills/habitonia-release/scripts/publish-release.mjs \
  --version X.Y.Z \
  --apk android/app/build/outputs/apk/release/habitonia-X.Y.Z.apk \
  --notes /tmp/habitonia-X.Y.Z-notes.md \
  --dry-run
```

`--dry-run` 确认仓库、tag、附件名无误后去掉它真跑。
脚本会：GitHub 建 release + 上传 APK；Gitee 建发行版 + 上传附件；输出两个链接。

失败时读响应体排查，常见原因：token 权限不足、tag 没推到对应平台、
同 tag 的发行版已存在（脚本会复用已有 release，但附件上传仍可能受限）。

## 7. 汇报

- 版本判定和依据（一句话）
- GitHub 与 Gitee 两个 Release 链接
- APK 路径、大小、SHA-256
- 部署与 CORS 验证结果
- 没验证到的部分（如真机）

## 硬性禁止

- 不提交、不替换、不删除 `~/.config/habitonia/` 下的 keystore 和 `release.env`
- 不把其他会话的半成品带进提交和 Release
- tag 已存在时不重复发同版本
- 不对 main 做 force push