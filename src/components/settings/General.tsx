import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import ConfirmButton from "../ConfirmButton";
import Icon from "./Icon";
import { refreshArchive, storageDefaults } from "../../tauri/sync";
import {
  backupVersions,
  compareBackup,
  exportBackup,
  legacyVersions,
  maxBytes,
  parseBackup,
  restoreBackup,
  summary,
  type Backup,
  type BackupDiff,
  type BackupTarget,
} from "../../systems/release/backup";
import { species } from "../../systems/companion/growth";
import { allowedRelease, appVersion, formatVersionSummary, newer, type Update } from "../../systems/release/version";
import { useSettingsStore, useConnectionStore, useKeyStatus } from "../../stores/useSettingsStore";
import { autostart, desktop, setOnTop } from "../../tauri/windows";
import { Group, Row, Toggle } from "./Controls";
import s from "./Studio.module.css";

export default function General() {
  const { onTop, night, autoDayNight, update } = useSettingsStore();
  const [startup, setStartup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (desktop)
      autostart()
        .then(setStartup)
        .catch(() => setError("无法读取开机启动状态"));
  }, []);
  async function apply(key: "startup" | "top", enabled: boolean) {
    setBusy(true);
    setError("");
    try {
      if (key === "startup") setStartup(await autostart(enabled));
      else {
        await setOnTop(enabled);
        update({ onTop: enabled });
      }
    } catch (e) {
      setError("无法应用设置，请检查系统权限。" + String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Group title="界面">
        <Toggle
          title="深色模式"
          hint="同步切换预览场景、设置、聊天和回复气泡"
          value={night}
          change={(night) => update({ night })}
        />
        <Toggle
          title="按时间自动切换昼夜"
          hint="每天 19:00 自动进入夜色小屋，06:00 回到白天；手动切换后会暂停自动"
          value={autoDayNight}
          change={(autoDayNight) => update({ autoDayNight })}
        />
      </Group>
      <Archive />
      <Version />
      <Group title="启动与窗口">
        <Toggle
          title="开机启动"
          hint="登录系统后自动启动 Aeri"
          value={startup}
          disabled={!desktop || busy}
          change={(v) => apply("startup", v)}
        />
        <Toggle
          title="桌宠始终置顶"
          hint="将桌宠显示在其他窗口上方"
          value={onTop}
          disabled={!desktop || busy}
          change={(v) => apply("top", v)}
        />
      </Group>
      {!desktop && <p className={s.note}>浏览器正在预览设置界面。启动、置顶和串口控制需在桌面版中操作。</p>}
      {error && (
        <p role="alert" className={s.error}>
          {error}
        </p>
      )}
      <Group title="使用帮助">
        <Row title="菜单栏托盘">切宠、抛玩具、环境轻音、专注、记喝水</Row>
        <Row title="移动桌宠">按住并拖动</Row>
        <Row title="打开设置">右击桌宠或点击齿轮</Row>
        <Row title="页面快捷键">⌘ / Ctrl + 1–9 快速切换设置页</Row>
        <Row title="快速跳转">⌘ / Ctrl + K 搜索页面、切宠与场景</Row>
        <Row title="打开独立对话窗">悬停后点击聊天图标</Row>
        <Row title="保存偏好">除模型连接外，修改后自动保存到本机</Row>
      </Group>
    </>
  );
}

const fullBackupHint = `保留全部 v1 备份字段，与 ${appVersion} 完全互通`;
const legacyHints = {
  "2.0.0": "不含自动昼夜、主人生日、环境音、交互音效、饰品、健康记录及桌宠显示偏好",
  "2.1.0": "不含自动昼夜、主人生日与环境轻音设置",
  "2.2.0": "不含自动昼夜与主人生日",
  "2.3.0": "保留自动昼夜、主人生日与环境轻音设置",
  "2.4.0": fullBackupHint,
  "2.5.0": fullBackupHint,
  "2.6.0": fullBackupHint,
  "2.7.0": fullBackupHint,
  "2.8.0": fullBackupHint,
  "2.9.0": fullBackupHint,
  "2.10.0": fullBackupHint,
  "2.11.0": fullBackupHint,
  "2.12.0": fullBackupHint,
  "2.13.0": fullBackupHint,
  "2.14.0": fullBackupHint,
  "2.15.0": fullBackupHint,
  "2.16.0": fullBackupHint,
  "2.17.0": fullBackupHint,
  "2.18.0": fullBackupHint,
  "2.19.0": fullBackupHint,
  "2.20.0": fullBackupHint,
  "2.21.0": fullBackupHint,
  "2.22.0": fullBackupHint,
  "2.23.0": fullBackupHint,
  "2.24.0": fullBackupHint,
};

const petNames = { ...species, cat: "小橘猫", bunny: "小白兔", custom: "自定义" };
const providers = { cloud: "云端", local: "本地" };

function MetricCard({ label, metric, unit = "" }: {
  label: string;
  metric: BackupDiff["points"];
  unit?: string;
}) {
  const { current, incoming, delta } = metric;
  return (
    <div>
      <dt>
        {label}
        <span className={delta > 0 ? s.gain : delta < 0 ? s.drop : s.same}>
          {delta > 0 ? "+" + delta : delta || "不变"}
        </span>
      </dt>
      <dd>{current}{unit} → {incoming}{unit}</dd>
    </div>
  );
}

function ArchiveDiff({ diff, busy, save }: { diff: BackupDiff; busy: boolean; save: () => void }) {
  const { activePet, connection, changedPetsCount } = diff;
  const { currentProvider, incomingProvider, providerChanged, keptLocalCloudOrigin, hasLocalKey } = connection;
  return (
    <>
      <dl className={s.diffGrid} aria-label="本机与备份对比">
        <div>
          <dt>活跃伙伴{!activePet.changed && <span className={s.same}>不变</span>}</dt>
          <dd>{petNames[activePet.current]} → {petNames[activePet.incoming]}</dd>
        </div>
        <MetricCard label="累计成长点" metric={diff.points} />
        <MetricCard label="像素纪念物" metric={diff.keepsakes} unit="/15" />
        <MetricCard label="长期记忆" metric={diff.memories} />
        <MetricCard label="聊天消息" metric={diff.messages} />
        <MetricCard label="小屋家具" metric={diff.furniture} />
      </dl>
      <div className={s.diffSecurity}>
        <Icon name="cloud" size={17} />
        <div>
          <b>AI 连接：{providerChanged
            ? providers[currentProvider] + " → " + providers[incomingProvider]
            : "保持" + providers[currentProvider]}</b>
          <span>{keptLocalCloudOrigin
            ? "本机 API 密钥将保留，备份中的不同云端地址不会覆盖当前接口"
            : hasLocalKey ? "本机 API 密钥安全保留" : "备份不含 API 密钥"}</span>
        </div>
      </div>
      {diff.hasRegression && (
        <div className={s.diffWarn}>
          <span>此备份的「{diff.regressions.join("、")}」少于当前本机，建议先导出当前存档再恢复。</span>
          <button className={s.secondary} disabled={busy} onClick={save}>
            <Icon name="download" size={15} />
            先备份当前存档
          </button>
        </div>
      )}
      <details className={s.diffPets}>
        <summary>
          <Icon name="right" size={16} />
          五宠明细对比
          <span>{changedPetsCount ? changedPetsCount + " 只变化" : "五宠进度一致"}</span>
        </summary>
        {diff.perPet.map((row) => (
          <div key={row.pet} data-changed={row.changed}>
            <b title={species[row.pet]}>{petNames[row.pet]}</b>
            <span>成长点 {row.currentPoints} → {row.incomingPoints}</span>
            <span>纪念物 {row.currentKeepsakes}/3 → {row.incomingKeepsakes}/3</span>
          </div>
        ))}
      </details>
    </>
  );
}

function Archive() {
  const picker = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<BackupTarget>("current");
  const [backup, preview] = useState<Backup>();
  const [message, notify] = useState("");
  const [busy, setBusy] = useState(false);
  const status = useKeyStatus((s) => s.status);
  const connection = useConnectionStore();
  const diff = useMemo(() => backup && compareBackup(localStorage, backup, connection), [backup, connection]);
  const counts = backup && summary(backup);
  const blocked = status === "failed" || status === "loading";

  async function download(version: BackupTarget) {
    setBusy(true);
    try {
      const json = exportBackup(localStorage, connection.config.apiKey, version);
      if (desktop) {
        const name = await invoke<string>("save_backup", { json });
        notify("已保存到「文稿」 · " + name);
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        link.download = "aeri-backup-" + new Date().toLocaleDateString("sv-SE") + ".json";
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        notify("已开始下载 · " + link.download);
      }
    } catch (e) {
      notify(
        e instanceof Error && e.name === "Error"
          ? e.message
          : "导出失败，请检查存档内容、10 MB 大小限制和文稿写入权限。",
      );
    } finally {
      setBusy(false);
    }
  }

  async function select(file: File) {
    preview(undefined);
    notify("");
    setBusy(true);
    try {
      if (file.size > maxBytes) throw Error("请选择不超过 10 MB 的备份文件。");
      const json = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      preview(parseBackup(json));
    } catch (e) {
      notify(e instanceof Error && e.name === "Error" ? e.message : "无法读取文件，请选择有效的 JSON 备份。");
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    if (!backup || blocked) return;
    try {
      restoreBackup(localStorage, backup, useConnectionStore.getState(), storageDefaults());
      refreshArchive();
      preview(undefined);
      notify("存档已恢复，本机 API 密钥已保留。");
    } catch (e) {
      notify(e instanceof Error ? e.message : "请检查存储权限后重试。");
    }
  }

  return (
    <Group title="数据与备份">
      <Row title="导出版本" hint={target === "current" ? undefined : legacyHints[target]}>
        <select aria-label="导出版本" value={target} disabled={busy}
          onChange={(e) => setTarget(e.target.value as BackupTarget)}>
          <option value="current">当前版本 {appVersion}</option>
          {[...legacyVersions].reverse().map((version) => (
            <option key={version} value={version}>兼容 {version}</option>
          ))}
        </select>
      </Row>
      <Row
        title={target === "current" ? "全部存档" : "兼容存档"}
        hint={
          <>
            包含五宠手账、记忆、<span style={{ whiteSpace: "nowrap" }}>小屋与偏好</span>，不含 API 密钥
          </>
        }
      >
        <button className={s.secondary} disabled={busy} onClick={() => download(target)}>
          {target === "current" ? "导出全部存档" : "导出兼容存档"}
        </button>
      </Row>
      <Row title="恢复存档" hint={
        <>兼容 {backupVersions[0]}–{appVersion} <span style={{ whiteSpace: "nowrap" }}>共 {backupVersions.length} 版</span> · <span style={{ whiteSpace: "nowrap" }}>JSON ≤ 10 MB</span></>
      }>
        <input
          type="file"
          hidden
          ref={picker}
          accept=".json,application/json"
          aria-label="选择备份文件"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void select(file);
          }}
        />
        <button className={s.secondary} disabled={busy} onClick={() => picker.current?.click()}>
          导入备份恢复
        </button>
      </Row>
      {backup && counts && diff && (
        <div className={s.archive} role="status">
          <div className={s.diffHeader}>
            <strong>
              <Icon name="paw" size={16} />
              备份预览 · v{backup.appVersion}
            </strong>
            <time dateTime={backup.exportedAt}>
              {new Date(backup.exportedAt).toLocaleString("zh-CN", { hour12: false })}
            </time>
            <p>
              {counts.pets} 只宠物档案 · {counts.memories} 条记忆 · {counts.furniture} 件家具
            </p>
            <b>本机 → 备份</b>
          </div>
          <ArchiveDiff diff={diff} busy={busy} save={() => download("current")} />
          <div className={s.inline}>
            <button className={s.link} disabled={busy} onClick={() => preview(undefined)}>
              取消
            </button>
            <ConfirmButton
              className={s.primary}
              disabled={blocked || busy}
              question="用备份替换全部存档和连接设置？本机密钥会保留，已有密钥的云端接口不会跨域更换。"
              confirm="确认替换"
              onConfirm={restore}
            >
              恢复此备份
            </ConfirmButton>
          </div>
        </div>
      )}
      {backup && blocked && <div className={s.notice}>请先在「对话与 AI」中确认钥匙串可用。</div>}
      {message && (
        <div role="status" className={s.notice}>
          {message}
        </div>
      )}
    </Group>
  );
}

function Version() {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, notify] = useState("");
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyVersion() {
    try {
      if (!navigator.clipboard?.writeText) return;
      const span = `${backupVersions[0]}–${appVersion}`;
      await navigator.clipboard.writeText(formatVersionSummary(desktop ? "desktop" : "browser", span));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  async function check() {
    if (!desktop) return notify("浏览器预览暂不检查更新，请在桌面端操作。");
    setBusy(true);
    setUrl("");
    try {
      const result = await invoke<Update>("check_for_update");
      if (
        result.hasUpdate &&
        result.latestVersion &&
        newer(result.latestVersion) &&
        allowedRelease(result.releaseUrl)
      ) {
        notify("发现新版本 v" + result.latestVersion);
        setUrl(result.releaseUrl);
      } else if (result.status === "preview") notify("当前已是最新预览版 v" + appVersion);
      else if (result.status === "current") notify("当前已是最新版本 v" + appVersion);
      else if (result.status === "offline") notify("当前离线，联网后可检查更新。");
      else notify("暂时无法获取版本信息，请稍后再试。");
    } catch {
      notify("暂时无法检查更新，请稍后再试。");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Group title="版本与更新">
      <Row
        title={"Aeri v" + appVersion}
        hint={
          desktop
            ? import.meta.env.VITE_AERI_DISTRIBUTION === "developer-id"
              ? "桌面端 · Developer ID 签名，公证状态见发布页"
              : "桌面端 · macOS 本地包采用临时签名，未经 Apple 公证"
            : "浏览器预览"
        }
      >
        <div className={s.inline}>
          <button
            type="button"
            className={s.secondary}
            aria-label="复制版本信息"
            onClick={copyVersion}
          >
            <Icon name={copied ? "check" : "copy"} size={15} />
            {copied ? "已复制" : "复制版本"}
          </button>
          <button className={s.secondary} disabled={busy} onClick={check}>
            <Icon name="reset" size={15} />
            {busy ? "正在检查…" : "检查更新"}
          </button>
        </div>
      </Row>
      <p className={s.note} style={{ marginBottom: 12 }}>
        现在可以一键清空已完成小事（支持撤销）、快捷切换自动昼夜，并按进度筛选陪伴里程碑。
      </p>
      {message && (
        <div className={s.notice} role="status">
          {message}
          {url && (
            <button
              className={s.link}
              onClick={() =>
                void invoke("open_release", { url }).catch(() => notify("打开失败，请稍后重试。"))
              }
            >
              前往发布页
              <Icon name="right" size={13} />
            </button>
          )}
        </div>
      )}
    </Group>
  );
}
