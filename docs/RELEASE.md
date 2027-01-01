# Aeri 2.10.0 发布手册

## v2.10.0 亮点

- 在「个人资料 → 五宠陪伴总览」展开「全员像素纪念物图鉴」，可查看五只伙伴的 15 件纪念物，按收集状态筛选，查看小屋摆放位置，或切换伙伴去许愿。
- 「今日三件小事」用三段像素进度条显示完成情况。每只伙伴都有专属的快捷灵感，点击即可添加。删除单条任务后，可在 6 秒内撤销，恢复原位置和勾选状态。
- 「外观装扮」预览舞台下方可快速点播 8 个常用动作，再点一次即可重播。也可选「随机动作」，或从左上角的下拉框选择全部 13 个动作。
- 「通用设置 → 数据与备份」支持 2.0.0 至 2.10.0 十一版 v1 JSON 的导出、预览和恢复。默认导出 2.10.0，2.3.0 至 2.10.0 保留全部 v1 字段。备份不含 API 密钥。

## 本次本机构建

macOS arm64 应用和 DMG 均采用 ad-hoc 临时签名，未经 Apple 公证。应用标识为 `com.maka.aeri`，版本为 `2.10.0`。两者均通过严格签名校验，DMG 通过 `hdiutil verify`。只读挂载后，卷内应用再次通过严格签名校验，`diff -qr` 无差异，`Applications` 链接指向 `/Applications`。

对 `dist/`（54 个文件）、应用包（4 个文件）、签名后的 DMG 和只读挂载卷（5 个文件）逐一扫描，未检出下方脚本列出的四类本机路径。

另用本地 Git 历史中 2.0.0 至 2.9.0 各发布提交的备份模块做了 10 组往返测试。每组先由旧版恢复 2.10.0 的兼容备份并导出，再由 2.10.0 恢复并按原版本导出。五宠测试存档的 `data` 字段在往返前后均一致。

以下 SHA256 对应 `src-tauri/target/p24a/release/bundle/` 内的签名产物。重新打包或签名后须重新计算。

```text
81fd214ff5877af787476cb6062b252f521ceb25383fec69825baf4a1ceabb45  dmg/aeri_2.10.0_aarch64.dmg
9013670bb863eb18dd3c40bb2cf36825e43b6069f49acdb51760ca31009443bd  macos/aeri.app/Contents/MacOS/aeri
```

## 验收与发布

1. 在干净的 macOS 工作区核对 npm 与 Cargo 清单、锁文件、Tauri 配置和 `src/systems/release/version.ts`。应用标识始终为 `com.maka.aeri`。离线验收前备好 Node、Rust stable、Xcode 命令行工具、锁定版本的 npm 依赖、Chromium 及 Cargo 缓存。本次使用 Node 26.0.0。
2. 依次执行 `npm run test:motion`、`AERI_P24A_SHOTS=1 npm run test:room`、`npm run build` 和 `cargo test --locked --offline --quiet --manifest-path src-tauri/Cargo.toml`。在隔离用户下用测试密钥升级旧存档，确认重启后能读取、替换和清空。验证导出的 JSON 不含密钥、跨域恢复保留本机云端接口。备份包含聊天和记忆，请妥善保管。
3. 首次启用云端发布前，请由具备 GitHub `workflow` 权限的维护者将工作流模板 `docs/release-workflow.yml` 复制到 `.github/workflows/release.yml` 并提交。随后在 Actions 的 **Aeri macOS release** 选择已审核的分支手动演练。分支运行只上传构建产物。确认版本、架构、签名和真机安装结果后，由维护者创建并推送与清单匹配的 `v2.10.0` 标签。标签运行会自动创建公开 Release。限制标签创建权限，只允许可信代码使用发布密钥。
4. 下载对应架构的 DMG 或应用 ZIP。下载全部附件后执行 `shasum -a 256 -c SHA256SUMS.txt`。核对发布说明，测试断网、无 Release 和有新版的提示。客户端只在主动检查时读取固定仓库的最新版本，下载交给系统浏览器。

## 2.10.0 升级验收

- 运行 `AERI_P24A_SHOTS=1 npm run test:room`，检查日间宽屏 `tmp/p24a-general-day.png`（1080×860）和夜间窄屏 `tmp/p24a-general-night-390.png`（390×844）。核对 Aeri v2.10.0、十一版兼容提示和默认选项「当前版本 2.10.0」。向下滚动到「使用帮助」，确认页面快捷键说明完整，390px 下无横向溢出。截图只供本机验收，不提交 `tmp/`。
- 在「五宠陪伴总览」确认图鉴默认折叠。分别点击「像素纪念物」和「全员像素纪念物图鉴」，核对 15 段进度、全部／已收集／待收集三种筛选、摆放位标签和待收集剪影。点击「换它去许愿」，应切换到对应伙伴并打开「互动行为」。
- 切换伙伴，检查「今日三件小事」的快捷灵感随之更新、去重，点击可添加。逐项勾选，核对三段进度。删除已勾选的中间项，6 秒内撤销应静默恢复原位与勾选状态，不与新任务 ID 冲突。满额、超时、跨窗更新或跨过午夜后，撤销入口应消失。
- 在「外观装扮」点播 8 个常用动作，重复点同一动作应从头播放。核对点播条与 13 项动作下拉框双向同步，「随机动作」跳过待机与当前动作。使用自定义静态图或布置小屋时，点播条应隐藏。
- 核对菜单栏托盘提示为「Aeri 2.10」。检查更新时，`v2.9.0` 和 `v2.10.0` 不应提示升级，`v2.10.1` 和 `v2.11.0` 应提示升级。
- 逐一导出并导入 2.0.0、2.1.0、2.2.0、2.3.0、2.4.0、2.5.0、2.6.0、2.7.0、2.8.0、2.9.0、2.10.0 的 v1 JSON（最大 10 MB）。核对来源版本、五宠手账与偏好。2.3.0 及以后完整保留 v1 字段。2.2.0 及更早版本保留当前深浅色，省略自动昼夜和主人生日。2.1.0 及更早版本还省略环境轻音设置，2.0.0 另省略交互音效、饰品、健康记录及桌宠显示偏好。
- 预览进度较少的存档，核对成长点、纪念物、长期记忆、聊天和家具的增减，展开五宠明细。确认取消预览不改存档。即使选择了兼容导出，「先备份当前存档」也应导出完整的 2.10.0。已有本机密钥时，恢复不同来源的云端配置应保留本机接口和密钥。
- 确认隐藏桌宠、切换到自定义形象或开始专注后，托盘抛玩入口禁用。轻音开关恢复本次运行中上次选用的声景，首次默认跟随季节。开关反映设置状态，实际发声仍受主窗口音频解锁、仅专注播放、睡眠与音量设置控制。
- 在 260×280 桌面窗等专注自然结束。分别检查伸展动画、今日伸展次数和饮水杯数。关闭纸条、按 Escape 或超时均不应记入健康记录。
- 在 macOS 菜单栏隐藏桌宠，切换主伙伴，再从另一块屏幕的菜单栏唤回。核对主宠不重复、留在小屋的伙伴未出场、置顶偏好未改变。检查聊天窗、设置窗和退出操作。前端构建后可用 `AERI_BROWSER=webkit node tools/browser/flock.mjs` 在模拟的多窗口环境中检查托盘事件。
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

在未设置 Apple 发布凭据的 shell 中，从项目根目录执行以下命令。构建会刷新 `p24a` 输出目录，请先另存需要保留的同版本安装包。脚本映射 Rust 编译路径，只读挂载签名后的 DMG，比对应用并在退出时卸载。路径扫描跳过符号链接，预期无命中。

```sh
(
  set -eo pipefail
  dist_dir="$PWD/dist"
  export CARGO_TARGET_DIR="$PWD/src-tauri/target/p24a"
  export TMPDIR="$CARGO_TARGET_DIR/tmp" npm_config_cache="$CARGO_TARGET_DIR/npm-cache"
  mkdir -p "$TMPDIR"
  export RUSTFLAGS="--remap-path-prefix=$HOME=/build --remap-path-prefix=$PWD=/src --remap-path-prefix=/private/var/folders=/build/tmp --remap-path-prefix=/var/folders=/build/tmp"
  CI=true CARGO_NET_OFFLINE=true npm_config_offline=true APPLE_SIGNING_IDENTITY=- npm run tauri build -- --ci --bundles app,dmg -- --locked --offline
  cd "$CARGO_TARGET_DIR/release/bundle"
  codesign -dv --verbose=4 macos/aeri.app 2>&1 | grep -Fx "Signature=adhoc"
  codesign --verify --deep --strict macos/aeri.app
  test "$(lipo -archs macos/aeri.app/Contents/MacOS/aeri)" = arm64
  test "$(plutil -extract CFBundleIdentifier raw macos/aeri.app/Contents/Info.plist)" = com.maka.aeri
  test "$(plutil -extract CFBundleShortVersionString raw macos/aeri.app/Contents/Info.plist)" = 2.10.0
  dmg=dmg/aeri_2.10.0_aarch64.dmg
  codesign --sign - "$dmg"
  codesign -dv --verbose=4 "$dmg" 2>&1 | grep -Fx "Signature=adhoc"
  codesign --verify --deep --strict "$dmg"
  hdiutil verify "$dmg"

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
  shasum -a 256 "$dmg" macos/aeri.app/Contents/MacOS/aeri
)
```

应用的 `Signature=adhoc` 只表明存在临时签名，未经 Apple 公证。通过网络下载时 Gatekeeper 可能阻止打开。请核对来源和校验和，优先使用已验证公证票据的发布包，不要关闭系统安全检查。临时签名变化可能触发钥匙串重新授权。
