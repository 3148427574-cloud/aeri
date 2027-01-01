# Aeri 2.6.0 发布手册

## v2.6.0 亮点

- 「外观装扮 → 布置小屋」新增「一键温馨布置」。用已有家具布置当前伙伴的小屋，8 秒内可撤销。若其他窗口保存了新布局，撤销不会覆盖新布局。
- 「互动行为 → 陪伴时光」新增近 7 天专注节奏条。五宠陪伴摘要汇总专注分钟数、次数和活跃天数，并显示连续陪伴天数和最常相伴的伙伴。
- 在「成长手账」中点击「导出手账」，即可离线生成当前伙伴的 Markdown 纪念册。导出时会遮盖名字中的密钥和常见用户目录路径，不包含聊天原文。分享前请复核昵称和相处记录。
- 「通用设置 → 数据与备份」支持 2.0.0 至 2.6.0 七版 v1 JSON 的预览、恢复和导出。默认导出 2.6.0，2.3.0 至 2.6.0 互通全部 v1 字段。备份不含 API 密钥。

## 本次本机构建

macOS arm64 应用和 DMG 均采用 ad-hoc 临时签名，未经 Apple 公证。应用标识为 `com.maka.aeri`，版本为 `2.6.0`。两者均通过严格签名校验，DMG 通过 `hdiutil verify`。只读挂载后，卷内应用再次通过严格签名校验，`diff -qr` 无差异，4 个文件的 SHA256 和权限与本地应用一致，`Applications` 链接指向 `/Applications`。

对 `dist/` 的 54 个文件、应用的 4 个文件、签名后的 DMG 和挂载卷内的 5 个文件及 1 个软链目标进行扫描，未检出 `/Users/`、`/var/folders/`、`/private/tmp/` 或 `/Volumes/`。

以下 SHA256 对应 `src-tauri/target/p16a/release/bundle/` 内的签名产物。重新打包或签名后须重新计算。

```text
80cbb7fde1a26308ab175440afeb39c7051f8fbd1d28bf14d28333b275a44413  dmg/aeri_2.6.0_aarch64.dmg
9369aaa72353d0a8171a03bd94da17d4870b57a517bf5dc127fb7bd5c54cdb85  macos/aeri.app/Contents/MacOS/aeri
```

## 验收与发布

1. 在干净的 macOS 工作区核对 npm 与 Cargo 清单、锁文件、Tauri 配置和 `src/systems/release/version.ts`。应用标识始终为 `com.maka.aeri`。使用 Node 24、Rust stable、Xcode 命令行工具，运行 `npm ci` 及 `npx playwright install chromium`。
2. 依次执行 `npm run test:motion`、`AERI_P16A_SHOTS=1 npm run test:room`、`npm run build` 和 `cargo test --locked --offline --quiet --manifest-path src-tauri/Cargo.toml`。在隔离用户下用测试密钥升级旧存档，确认重启后能读取、替换和清空。验证导出的 JSON 不含密钥、跨域恢复保留本机云端接口。备份包含聊天和记忆，请妥善保管。
3. 首次启用云端发布前，请由具备 GitHub `workflow` 权限的维护者将工作流模板 `docs/release-workflow.yml` 复制到 `.github/workflows/release.yml` 并提交。随后在 Actions 的 **Aeri macOS release** 选择已审核的分支手动演练。分支运行只上传构建产物。确认版本、架构、签名和真机安装结果后，由维护者创建并推送与清单匹配的 `v2.6.0` 标签。标签运行会自动创建公开 Release。限制标签创建权限，只允许可信代码使用发布密钥。
4. 下载对应架构的 DMG 或应用 ZIP。下载全部附件后执行 `shasum -a 256 -c SHA256SUMS.txt`。核对发布说明，测试断网、无 Release 和有新版的提示。客户端只在主动检查时读取固定仓库的最新版本，下载交给系统浏览器。

## 2.6.0 升级验收

- 运行 `AERI_P16A_SHOTS=1 npm run test:room`，检查日间宽屏 `tmp/p16a-general-day.png` 和夜间窄屏 `tmp/p16a-general-night-390.png`。确认版本号、七版兼容提示、默认导出选项和快捷键帮助行在 390px 下也清晰完整。截图仅供本机验收，不提交 `tmp/`。前端构建后可用 `AERI_BROWSER=webkit node tools/browser/flock.mjs` 在模拟的多窗口环境中检查托盘事件。
- 选择有家具的伙伴，点击「一键温馨布置」，在 8 秒内撤销并比对原布局。再次布置后等待 8 秒，确认撤销入口消失。另开窗口修改同一小屋，确认旧窗口无法撤销新布局。
- 用五只伙伴跨日的专注记录核对近 7 天节奏条、分钟数、次数、活跃天数及最常相伴的伙伴。空记录应显示提示。
- 断网打开成长手账，点击「导出手账」。核对 `aeri-journal-<伙伴 ID>-<日期>.md` 中的相处统计、纪念物和最近记录。用测试昵称验证密钥和用户路径脱敏，确认文件不含聊天原文。
- 切换昼夜、灯光和饰品后保存合影，核对 PNG 尺寸为小屋原始尺寸的 3 倍。喝水达到目标后，在 6 秒内撤销并重新打卡，确认杯数与近 7 天统计同步，暖星只发一次。
- 检查未配置密钥时的离线提示、本地模型和云端就绪状态。用测试配置核对连接成功、失败及超时提示。复制诊断后确认不含密钥、完整接口路径或聊天内容。
- 验证 05:59 到 06:00、18:59 到 19:00 两次切换。跨时段重新打开应用或恢复页面可见时，确认自动模式追上本地时钟。手动切换后，确认重启仍保留手动选择。
- 分别导入 2.0.0、2.1.0、2.2.0、2.3.0、2.4.0、2.5.0、2.6.0 的 v1 JSON（最大 10 MB），核对来源版本、五宠手账和偏好。默认导出 2.6.0。兼容导出 2.5.0、2.4.0 和 2.3.0 均保留全部 v1 字段，2.2.0 及更早版本保留当前深浅色，省略自动昼夜和主人生日。2.1.0 及更早版本还省略环境轻音设置，2.0.0 另省略交互音效、饰品、健康记录及桌宠显示偏好。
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

在未设置 Apple 发布凭据的 shell 中，从项目根目录执行以下命令。构建会刷新 `p16a` 输出目录，请先另存需要保留的同版本安装包。脚本映射 Rust 编译路径，只读挂载签名后的 DMG，比对应用并在退出时卸载。路径扫描跳过符号链接，预期无命中。

```sh
(
  set -eo pipefail
  dist_dir="$PWD/dist"
  export CARGO_TARGET_DIR="$PWD/src-tauri/target/p16a"
  export RUSTFLAGS="--remap-path-prefix=$HOME=/build --remap-path-prefix=$PWD=/src --remap-path-prefix=/private/var/folders=/build/tmp --remap-path-prefix=/var/folders=/build/tmp"
  CI=true CARGO_NET_OFFLINE=true npm_config_offline=true APPLE_SIGNING_IDENTITY=- npm run tauri build -- --ci --bundles app,dmg -- --locked --offline
  cd "$CARGO_TARGET_DIR/release/bundle"
  codesign -dv --verbose=4 macos/aeri.app
  codesign --verify --deep --strict macos/aeri.app
  test "$(lipo -archs macos/aeri.app/Contents/MacOS/aeri)" = arm64
  test "$(plutil -extract CFBundleIdentifier raw macos/aeri.app/Contents/Info.plist)" = com.maka.aeri
  test "$(plutil -extract CFBundleShortVersionString raw macos/aeri.app/Contents/Info.plist)" = 2.6.0
  dmg=dmg/aeri_2.6.0_aarch64.dmg
  codesign --sign - "$dmg"
  codesign -dv --verbose=4 "$dmg"
  codesign --verify --deep --strict "$dmg"
  hdiutil verify "$dmg"
  shasum -a 256 "$dmg" macos/aeri.app/Contents/MacOS/aeri

  mount_dir=$(mktemp -d "$CARGO_TARGET_DIR/check.XXXXXX")
  if ! hdiutil attach -readonly -nobrowse -noautoopen -mountpoint "$mount_dir" "$dmg" >/dev/null; then
    rmdir "$mount_dir"
    exit 1
  fi
  trap 'hdiutil detach "$mount_dir" && rmdir "$mount_dir"' EXIT
  mount | grep -F " on $mount_dir " | grep -F 'read-only'
  codesign --verify --deep --strict "$mount_dir/aeri.app"
  diff -qr macos/aeri.app "$mount_dir/aeri.app"
  test "$(readlink "$mount_dir/Applications")" = /Applications
  find "$dist_dir" macos/aeri.app "$dmg" "$mount_dir" -type f -print0 |
    while IFS= read -r -d '' file; do
      result=0
      LC_ALL=C grep -aEq '/Users/|/var/folders/|/private/tmp/|/Volumes/' "$file" || result=$?
      test "$result" -eq 1 || exit 1
    done
)
```

应用的 `Signature=adhoc` 只表明存在临时签名，未经 Apple 公证。通过网络下载时 Gatekeeper 可能阻止打开。请核对来源和校验和，优先使用已验证公证票据的发布包，不要关闭系统安全检查。临时签名变化可能触发钥匙串重新授权。
