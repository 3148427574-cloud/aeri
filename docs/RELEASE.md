# Aeri 2.4.0 发布手册

## v2.4.0 亮点

- 设置页按 ⌘ / Ctrl + 1–9，依次打开外观装扮、互动行为、对话与 AI、语音设置、记忆管理、喝水提醒、硬件连接、通用设置和个人资料。窄屏菜单会自动收起。输入、选择、输入法组字或同时按住 Alt / Shift 时不切页。
- 没有配置模型时，可以和伙伴离线轻聊。独立对话窗支持导出当前伙伴的聊天记录。
- 在书桌记下今天的三件小事，勾选时伙伴会为你加油。清单保存在本机，每天零点清空，不随 v1 备份迁移。
- 记忆库展示容量和记忆归属分布，支持按当前筛选结果导出脱敏 Markdown。分享前请复核正文中的个人信息。
- 通用设置支持五版 v1 备份预览、恢复和导出，默认导出 2.4.0。

## 本次本机构建

macOS arm64 应用和 DMG 均采用 ad-hoc 临时签名，未经 Apple 公证。两者的严格签名校验及 DMG 校验均已通过。只读挂载后，应用内 4 个文件的 SHA256 与权限均和本地应用一致。前端产物、应用、DMG 和挂载内容中未检出本机用户目录或临时构建路径。

下列 SHA256 对应本次签名后的 DMG，重新打包或签名后须重新计算。

```text
c2930071a7e62133c0a850259e3a1f03fecc467dd6f0ba834ccfc12437c56299  aeri_2.4.0_aarch64.dmg
```

## 验收与发布

1. 在干净的 macOS 工作区核对 npm 与 Cargo 清单、锁文件、Tauri 配置和 `src/systems/release/version.ts`。应用标识始终为 `com.maka.aeri`。使用 Node 24、Rust stable、Xcode 命令行工具，运行 `npm ci` 及 `npx playwright install chromium`。
2. 依次执行 `npm run test:motion`、`npm run test:room`、`npm run build` 和 `cargo test --locked --offline --quiet --manifest-path src-tauri/Cargo.toml`。在隔离用户下用测试密钥升级旧存档，确认重启后能读取、替换和清空。验证导出的 JSON 不含密钥、跨域恢复保留本机云端接口。备份包含聊天和记忆，请妥善保管。
3. 首次启用云端发布前，请由具备 GitHub `workflow` 权限的维护者将工作流模板 `docs/release-workflow.yml` 复制到 `.github/workflows/release.yml` 并提交。随后在 Actions 的 **Aeri macOS release** 选择已审核的分支手动演练。分支运行只上传构建产物。确认版本、架构、签名和真机安装结果后，由维护者创建并推送与清单匹配的 `v2.4.0` 标签。标签运行会自动创建公开 Release。限制标签创建权限，只允许可信代码使用发布密钥。
4. 下载对应架构的 DMG 或应用 ZIP。下载全部附件后执行 `shasum -a 256 -c SHA256SUMS.txt`。核对发布说明，测试断网、无 Release 和有新版的提示。客户端只在主动检查时读取固定仓库的最新版本，下载交给系统浏览器。

## 2.4.0 升级验收

- 运行 `AERI_P12A_SHOTS=1 npm run test:room`，在 `tmp/` 复核白天和夜间 390px 的版本号、五版兼容提示和快捷键帮助行。前端构建后可用 `AERI_BROWSER=webkit node tools/browser/flock.mjs` 在模拟的多窗口环境中检查托盘事件。
- 验证 05:59 到 06:00、18:59 到 19:00 两次切换。跨时段重新打开应用或恢复页面可见时，确认自动模式追上本地时钟。手动切换后，确认重启仍保留手动选择。
- 分别导入 2.0.0、2.1.0、2.2.0、2.3.0、2.4.0 的 v1 JSON（最大 10 MB），核对来源版本、五宠手账和偏好。默认导出 2.4.0。兼容导出 2.3.0 保留全部 v1 字段，2.2.0 及更早版本保留当前深浅色，省略自动昼夜和主人生日。2.1.0 及更早版本还省略环境轻音设置，2.0.0 另省略交互音效、饰品、健康记录及桌宠显示偏好。
- 确认隐藏桌宠、切换到自定义形象或开始专注后，托盘抛玩入口禁用。轻音开关恢复本次运行中上次选用的声景，首次默认跟随季节。开关反映设置状态，实际发声仍受主窗口音频解锁、仅专注播放、睡眠与音量设置控制。
- 在 260×280 桌面窗等专注自然结束。分别检查伸展动画、今日伸展次数和饮水杯数。关闭纸条、按 Escape 或超时均不应记入健康记录。
- 在 macOS 菜单栏隐藏桌宠，切换主伙伴，再从另一块屏幕的菜单栏唤回。核对主宠不重复、留在小屋的伙伴未出场、置顶偏好未改变。检查聊天窗、设置窗和退出操作。
- 核对设置页与菜单栏双向同步。菜单栏固定开始 25 分钟专注，退出期间暂停计时，重启从最近一次保存的进度继续。切宠结束专注。当天首次达到喝水目标奖励 6 暖星，继续记录不重复奖励。

## Apple 签名与公证

在 GitHub Actions 的 Secrets 中配置下列项目。证书、私钥和密码不得进入仓库、命令参数或构建日志。

| Secret | 内容 |
| --- | --- |
| APPLE_CERTIFICATE | 含 Developer ID Application 证书及私钥的 .p12 文件的 Base64 内容 |
| APPLE_CERTIFICATE_PASSWORD | .p12 导出密码 |
| APPLE_SIGNING_IDENTITY | 钥匙串中完整的 Developer ID Application 身份名 |
| APPLE_ID | 开发者 Apple 账户 |
| APPLE_PASSWORD | Apple 账户的 App 专用密码 |
| APPLE_TEAM_ID | 开发团队 ID |

前三项不齐时构建临时签名包。前三项齐全时启用 Developer ID，后三项也齐全时由 Tauri 提交公证，并用 `xcrun stapler validate` 核验应用。签名或公证执行失败会中止发布。公证描述仅适用于验证过的应用，DMG 另行核验。

## Tauri 更新签名

1. 在受保护的离线环境运行 `npx tauri signer generate -w "$HOME/.tauri/aeri.key"`，按提示设置密码。离线保管私钥和恢复副本。Apple 签名与更新签名使用两套独立凭据。
2. 将私钥内容和密码分别存入 Actions Secrets 的 `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`，公钥文件内容存入 Actions Variables 的 `TAURI_SIGNING_PUBLIC_KEY`。
3. 公私钥齐全时工作流开启 `bundle.createUpdaterArtifacts`，生成应用压缩包和 .sig。检查 `latest.template.json` 的架构、版本、URL 和签名。未配密钥时模板含占位符，不能作为更新源。若后续启用安装器，还需在客户端集成 updater 插件、固定公钥和 HTTPS 清单地址，并先验证签名失败时拒绝安装。

## 本机临时签名

在未设置 Apple 发布凭据的 shell 运行下列命令。构建会刷新输出目录，请先另存需要保留的历史安装包。映射 Rust 编译路径，避免将本机用户目录写入二进制文件。

```sh
export CARGO_TARGET_DIR="$PWD/src-tauri/target/p12a"
export RUSTFLAGS="--remap-path-prefix=$HOME=/build --remap-path-prefix=$PWD=/src --remap-path-prefix=/private/var/folders=/build/tmp --remap-path-prefix=/var/folders=/build/tmp"
CI=true CARGO_NET_OFFLINE=true npm_config_offline=true APPLE_SIGNING_IDENTITY=- npm run tauri build -- --ci --bundles app,dmg -- --locked --offline
cd "$CARGO_TARGET_DIR/release/bundle"
codesign -dv --verbose=4 macos/aeri.app
codesign --verify --deep --strict macos/aeri.app
dmg=dmg/aeri_2.4.0_aarch64.dmg
codesign --sign - "$dmg"
codesign --verify --deep --strict "$dmg"
hdiutil verify "$dmg"
shasum -a 256 "$dmg" macos/aeri.app/Contents/MacOS/aeri
```

只读挂载到构建目录，比对应用并在退出时卸载。路径扫描跳过符号链接，预期无命中。

```sh
(
  set -e
  mount_dir=$(mktemp -d "$CARGO_TARGET_DIR/check.XXXXXX")
  hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$mount_dir" "$dmg" >/dev/null
  trap 'hdiutil detach "$mount_dir" && rmdir "$mount_dir"' EXIT
  codesign --verify --deep --strict "$mount_dir/aeri.app"
  diff -qr macos/aeri.app "$mount_dir/aeri.app"
  test "$(readlink "$mount_dir/Applications")" = /Applications
  find macos/aeri.app "$dmg" "$mount_dir" -type f -print0 |
    while IFS= read -r -d '' file; do
      result=0
      LC_ALL=C grep -aEq '/Users/|/var/folders/|/private/tmp/|/Volumes/' "$file" || result=$?
      test "$result" -eq 1 || exit 1
    done
)
```

应用的 `Signature=adhoc` 只表明存在临时签名，未经 Apple 公证。通过网络下载时 Gatekeeper 可能阻止打开。请核对来源和校验和，优先使用已验证公证票据的发布包，不要关闭系统安全检查。临时签名变化可能触发钥匙串重新授权。
