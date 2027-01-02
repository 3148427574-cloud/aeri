import { avatars } from "../pet/avatars";
import { useProfileStore } from "../../stores/useProfileStore";
import { useConnectionStore, useKeyStatus } from "../../stores/useSettingsStore";
import {
  formatMemoriesMarkdown,
  formatMemoriesSummaryText,
  memoryOwner,
  memoryScopeCounts,
} from "../../systems/memory/export";
import {
  countCoreMemories,
  isCoreMemory,
  memoryCategoryCounts,
  memorySortLabels,
  memoryTemplates,
  sortMemories,
  type MemorySort,
} from "../../systems/memory/organize";
import { companion, species } from "../../systems/companion/growth";
import ConfirmButton from "../ConfirmButton";
import { useEffect, useState } from "react";
import { useMemoryStore } from "../../stores/useMemoryStore";
import { CATEGORY_LABELS, maxMemories, type MemoryCategory, type MemoryItem } from "../../systems/memory/types";
import { Group, Slider, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

const categories = Object.keys(CATEGORY_LABELS) as MemoryCategory[];

function CopyMemoriesSummary({
  disabled,
  getText,
}: {
  disabled: boolean;
  getText: () => string;
}) {
  const [status, setStatus] = useState<"writing" | "copied" | "failed">();
  const copied = status === "copied";

  useEffect(() => {
    const clear = () => setStatus(undefined);
    window.addEventListener("aeri-restored", clear);
    return () => window.removeEventListener("aeri-restored", clear);
  }, []);

  useEffect(() => {
    if (status !== "copied" && status !== "failed") return;
    const timer = window.setTimeout(() => setStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    if (disabled) return;
    setStatus("writing");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(getText());
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      className={s.secondary + " " + s.copyMemorySummary}
      aria-label="复制摘要清单"
      title="复制当前筛选的脱敏记忆摘要"
      data-copied={copied}
      disabled={disabled || status === "writing"}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} size={15} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制摘要"}
    </button>
  );
}

export default function Memory() {
  const memory = useMemoryStore();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const current = useProfileStore((p) => p.petAvatar);
  const [scope, setScope] = useState("");
  const [coreOnly, setCoreOnly] = useState(false);
  const [sortBy, setSortBy] = useState<MemorySort>("recent");
  const [copiedId, setCopiedId] = useState("");
  const [notice, setNotice] = useState<{ message: string; deleted?: MemoryItem }>();
  const [exportFailed, setExportFailed] = useState(false);
  const keyStatus = useKeyStatus((s) => s.status);
  const blocked = keyStatus === "loading" || keyStatus === "failed";
  const { total, shared, byOwner, percent } = memoryScopeCounts(memory.memories);
  const owners = [...avatars];
  if (current === "custom" || byOwner.custom)
    owners.push({ id: "custom", label: "自定义", image: "" });
  const scopes = [
    { id: "", label: "全部", image: "", count: total },
    { id: "shared", label: "全员共享", image: "", count: shared },
    ...owners.map((owner) => ({ ...owner, count: byOwner[owner.id] ?? 0 })),
  ];
  const [draft, setDraft] =
    useState<Pick<MemoryItem, "id" | "category" | "importance" | "content" | "avatar">>();
  const scopedMemories = scope
    ? memory.memories.filter((m) => memoryOwner(m) === scope)
    : memory.memories;
  const categoryCounts = memoryCategoryCounts(scopedMemories);
  const coreCount = countCoreMemories(scopedMemories);
  const activeCategories = categories.filter((k) => categoryCounts[k] > 0 || filter === k);
  const query = search.trim().toLowerCase();
  const matches = scopedMemories.filter(
    (m) =>
      (!filter || m.category === filter) &&
      (!coreOnly || isCoreMemory(m)) &&
      m.content.toLowerCase().includes(query),
  );
  const visible = sortMemories(matches, sortBy);

  useEffect(() => {
    if (!copiedId) return;
    const clear = () => setCopiedId("");
    const timer = window.setTimeout(clear, 2000);
    window.addEventListener("aeri-restored", clear);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("aeri-restored", clear);
    };
  }, [copiedId]);

  useEffect(() => {
    if (!notice) return;
    const clear = () => setNotice(undefined);
    const timer = window.setTimeout(clear, notice.deleted ? 6000 : 2500);
    window.addEventListener("aeri-restored", clear);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("aeri-restored", clear);
    };
  }, [notice]);

  function clearFilters() {
    setScope("");
    setSearch("");
    setFilter("");
    setCoreOnly(false);
  }

  function startDraft(template?: typeof memoryTemplates[number]) {
    setDraft({
      id: "",
      category: template?.category ?? "preference",
      importance: template?.importance ?? 3,
      content: template?.content ?? "",
      avatar: scope === "shared" ? undefined : scope || current,
    });
  }

  function undoDelete() {
    if (!notice?.deleted) return;
    const restored = memory.restoreMemory(notice.deleted);
    setNotice({ message: restored ? "已恢复该条记忆" : "无法恢复，可能已达容量上限或已存在重复记忆" });
  }

  async function copyItem(m: MemoryItem) {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(m.content);
      setCopiedId(m.id);
    } catch {
      setNotice({ message: "暂时无法复制，请检查剪贴板权限" });
    }
  }

  function download() {
    if (blocked || !visible.length) return;
    setExportFailed(false);
    try {
      const { filename, content } = formatMemoriesMarkdown(
        { memories: visible, scope, now: new Date(), preserveOrder: true },
        useConnectionStore.getState().config.apiKey,
      );
      const link = document.createElement("a");
      link.download = filename;
      const url = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
      try {
        link.href = url;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setExportFailed(true);
    }
  }

  return (
    <>
      <Group title="长期记忆">
        <Toggle
          title="使用记忆"
          hint="聊天时把相关记忆随对话发送给模型"
          value={memory.enabled}
          change={(enabled) => memory.setConfig({ enabled })}
        />
        <Toggle
          title="自动归纳"
          hint="每次对话后额外调用模型，提取值得记住的内容"
          disabled={!memory.enabled}
          value={memory.autoExtract && memory.enabled}
          change={(autoExtract) => memory.setConfig({ autoExtract })}
        />
        <Slider
          title="每次最多引用"
          value={memory.maxInjectCount}
          min={1}
          max={10}
          suffix=" 条"
          change={(maxInjectCount) => memory.setConfig({ maxInjectCount })}
        />
      </Group>
      <Group
        title={`记忆库 · ${total} / ${maxMemories}`}
        action={
          <div className={s.memoryTools}>
            <CopyMemoriesSummary
              key={`${scope}|${filter}|${coreOnly}|${query}|${sortBy}|${visible.map((m) => m.id).join(",")}`}
              disabled={!visible.length || blocked}
              getText={() => formatMemoriesSummaryText(
                { memories: visible, scope, category: filter, coreOnly, query },
                useConnectionStore.getState().config.apiKey,
              )}
            />
            <button
              className={s.secondary}
              aria-label="导出记忆"
              title="导出当前筛选的记忆 (Markdown)"
              disabled={!visible.length || blocked}
              onClick={download}
            >
              <Icon name="download" size={15} />
              导出
            </button>
            <button className={s.secondary} onClick={() => startDraft()}>
              <Icon name="plus" size={15} />
              添加记忆
            </button>
          </div>
        }
      >
        {visible.length > 0 && (keyStatus === "failed" || exportFailed) && (
          <p role="alert" className={s.error}>
            {keyStatus === "failed"
              ? "无法读取钥匙串，恢复访问后再导出记忆。"
              : "这次没能导出记忆，请稍后重试。"}
          </p>
        )}
        {total >= maxMemories && (
          <p role="alert" className={s.error}>
            已达 {maxMemories} 条上限，清理后可继续添加和自动归纳。
          </p>
        )}
        {draft && (
          <form
            className={s.form}
            onSubmit={(e) => {
              e.preventDefault();
              const { id, category, importance, content } = draft;
              const item = { category, importance, content: content.trim(), avatar: draft.avatar };
              if (!item.content) return;
              if (id) memory.updateMemory(id, item);
              else {
                if (!memory.addMemory(item)) return;
                setNotice(undefined);
              }
              clearFilters();
              setDraft(undefined);
            }}
          >
            <label className={s.scopeSelect}>
              归属范围
              <select
                value={draft.avatar || ""}
                onChange={(e) => setDraft({ ...draft, avatar: e.target.value || undefined })}
              >
                <option value="">所有伙伴共享</option>
                {owners.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}专属{id === current ? "（当前伙伴）" : ""}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              autoFocus
              aria-label="记忆内容"
              required
              value={draft.content}
              placeholder="有什么想让我记住的事？"
              onChange={(e) => setDraft({ ...draft, content: e.target.value })}
            />
            <div className={s.inline + " " + s.memoryActions}>
              <select
                aria-label="记忆分类"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value as MemoryCategory })}
              >
                {categories.map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k].name}
                  </option>
                ))}
              </select>
              <select
                aria-label="重要度"
                value={draft.importance}
                onChange={(e) => setDraft({ ...draft, importance: +e.target.value })}
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    重要度 {n}
                  </option>
                ))}
              </select>
              <button className={s.primary} disabled={!draft.content.trim()}>
                保存记忆
              </button>
              <button className={s.secondary} type="button" onClick={() => setDraft(undefined)}>
                取消
              </button>
            </div>
          </form>
        )}
        {total > 0 && (
          <div>
            <div
              className={s.capacity}
              role="progressbar"
              aria-label="记忆库容量"
              aria-valuenow={Math.min(total, maxMemories)}
              aria-valuemax={maxMemories}
              data-warning={percent >= 85}
            >
              <span style={{ width: percent + "%" }} />
            </div>
            <div className={s.pills + " " + s.scopes} role="group" aria-label="按归属筛选">
              {scopes.map(({ id, label, image, count }) => (
                <button key={id} aria-pressed={scope === id} onClick={() => setScope(id)}>
                  {image && <img src={image} alt="" />}
                  <span>{label}{count > 0 && <small> {count}</small>}</span>
                </button>
              ))}
            </div>
            {(activeCategories.length > 0 || coreCount > 0 || coreOnly) && (
              <div className={s.pills + " " + s.memoryCats}>
                {(coreCount > 0 || coreOnly) && (
                  <button
                    type="button"
                    aria-pressed={coreOnly}
                    title="仅看重要度 4–5 的核心记忆"
                    onClick={() => setCoreOnly((v) => !v)}
                  >
                    <span>
                      核心记忆
                      <small> {coreCount}</small>
                    </span>
                  </button>
                )}
                {activeCategories.length > 0 && (
                  <div className={s.pills} role="group" aria-label="按分类速览">
                    {activeCategories.map((k) => (
                      <button
                        key={k}
                        aria-pressed={filter === k}
                        onClick={() => setFilter(filter === k ? "" : k)}
                      >
                        <span>
                          {CATEGORY_LABELS[k].name}
                          <small> {categoryCounts[k]}</small>
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className={s.row + " " + s.memoryFilters}>
              <input
                className={s.search}
                type="search"
                aria-label="搜索记忆"
                placeholder="搜索记忆"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select aria-label="筛选记忆" value={filter} onChange={(e) => setFilter(e.target.value)}>
                <option value="">全部分类</option>
                {categories.map((k) => (
                  <option key={k} value={k}>
                    {CATEGORY_LABELS[k].name}
                  </option>
                ))}
              </select>
              <select aria-label="排序方式" value={sortBy} onChange={(e) => setSortBy(e.target.value as MemorySort)}>
                {Object.entries(memorySortLabels).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            {(scope || filter || query || coreOnly) && (
              <div className={s.memorySummary}>
                <span aria-live="polite">已筛选 {visible.length} / {total} 条</span>
                <button className={s.link} onClick={clearFilters}>清空筛选</button>
              </div>
            )}
          </div>
        )}
        {notice && (
          <div role="status" className={s.memoryNotice}>
            <span>{notice.message}</span>
            {notice.deleted && (
              <button className={s.secondary} onClick={undoDelete}>
                <Icon name="reset" size={15} />
                撤销删除
              </button>
            )}
          </div>
        )}
        {total > 0 && !visible.length && !draft && (
          <p className={s.empty}>没有匹配的记忆，试试其他关键词或分类。</p>
        )}
        {!total && !draft && (
          <div className={s.memoryIntro}>
            <p>还没有记忆</p>
            <p className={s.note}>选个模板写下喜好，编辑后再点「保存记忆」。</p>
            <div className={s.pills + " " + s.memoryTemplates} role="group" aria-label="快捷记忆模板">
              {memoryTemplates.map((template) => (
                <button key={template.label} onClick={() => startDraft(template)}>
                  <Icon name="plus" size={14} />
                  {template.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {visible.map((m) => (
          <div key={m.id} className={s.item}>
            <div>
              <small>
                <span className={s.owner} data-shared={!m.avatar}>
                  {m.avatar ? (species[companion(m.avatar)!] ?? "自定义") + "专属" : "全员共享"}
                </span>
                {CATEGORY_LABELS[m.category]?.name} · 重要度 {m.importance} ·{" "}
                {m.source === "manual" ? "手动添加" : "自动归纳"}
              </small>
              {m.content}
            </div>
            <span className={s.itemActions}>
              <button
                type="button"
                aria-label={copiedId === m.id ? "已复制记忆" : "复制记忆"}
                title="复制记忆内容"
                data-copied={copiedId === m.id}
                onClick={() => copyItem(m)}
              >
                <Icon name={copiedId === m.id ? "check" : "copy"} size={16} />
              </button>
              <button aria-label="编辑记忆" onClick={() => setDraft(m)}>
                <Icon name="edit" size={17} />
              </button>
              <ConfirmButton
                aria-label="删除记忆"
                question="删除这条记忆？"
                confirm="删除"
                onConfirm={() => {
                  if (draft?.id === m.id) setDraft(undefined);
                  memory.deleteMemory(m.id);
                  setNotice({ message: "已删除 1 条记忆", deleted: m });
                }}
              >
                <Icon name="remove" size={18} />
              </ConfirmButton>
            </span>
          </div>
        ))}
      </Group>
      {total > 0 && (
        <div>
          <ConfirmButton
            className={s.danger}
            question="清空全部记忆？操作无法撤销。"
            confirm="清空"
            onConfirm={() => {
              memory.clearAllMemories();
              setNotice(undefined);
              clearFilters();
              setDraft(undefined);
              setExportFailed(false);
            }}
          >
            清空全部记忆
          </ConfirmButton>
        </div>
      )}
    </>
  );
}
