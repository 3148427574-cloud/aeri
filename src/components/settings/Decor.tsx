import { AccessoryIcon } from "../pet/PetAccessory";
import { accessories, accessoryIds, type Accessory } from "../../systems/companion/accessories";
import { playSfx } from "../../stores/useAudioStore";
import { useEffect, useRef, useState, type PointerEvent, type RefObject } from "react";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { species } from "../../systems/companion/growth";
import type { Pet } from "../../systems/animation/animations";
import {
  arrange,
  autoArrange,
  balance,
  basics,
  buy,
  buyAccessory,
  wear,
  catalog,
  festival,
  festivals,
  festivalSpot,
  filterShopAccessories,
  filterShopPieces,
  fitsPet,
  formatRoomSummary,
  formatRoomSummaryText,
  formatStarLedgerText,
  holidayDates,
  holidays,
  items,
  layer,
  nearest,
  resolveSeason,
  sameLayout,
  seasons,
  starLedger,
  type Festival,
  type Layout,
  type PieceId,
  type Point,
  type Season,
} from "../../systems/companion/decor";
import { editDecor, useDecorStore, useFamilyJournals } from "../../stores/useDecorStore";
import { useLocalDay } from "../pet/useLocalDay";
import Icon from "./Icon";
import s from "./Decor.module.css";

const art = import.meta.glob<string>("../../assets/studio/decor-*.png", { eager: true, import: "default" });
const src = (id: PieceId | "lights" | "fu" | "cakes") => art["../../assets/studio/decor-" + id + ".png"];
const renderOrder: PieceId[] = ["rug", ...items.filter((id) => id !== "rug")];
const tabs = ["布置", "商店", "配饰", "四季与节日"] as const;
const defaultSpot = (id: PieceId) =>
  catalog[id].zone === "wall" ? { x: 52, y: id === "vine" ? 44 : 52 } : { x: 244, y: 116 };
export function useDecorator(
  pet: Pet | undefined,
  indoors: boolean,
  stage: RefObject<HTMLDivElement | null>,
  open: boolean,
  setOpen: (v: boolean) => void,
) {
  const { data, error } = useDecorStore();

  const [tab, setTab] = useState<(typeof tabs)[number]>("布置");
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [selected, select] = useState<PieceId>();
  const [drag, setDrag] = useState<{ id: PieceId; point: Point }>();
  const [preview, setPreview] = useState<Festival>();
  const [trial, tryOn] = useState<Accessory>();
  const [message, say] = useState("");
  const [cozyUndo, setCozyUndo] = useState<{ previous?: Layout; applied: Layout }>();
  const pointer = useRef<{ id: number; start: Point; offset: Point; moved: boolean } | undefined>(undefined);
  const layout = pet ? (data.layouts[pet] ?? {}) : {};
  const inventory = data.owned.filter((id) => pet && fitsPet(id, pet));
  const active = !!pet && open && indoors;
  useEffect(() => {
    if (!cozyUndo) return;
    if (!active || tab !== "布置" || layout !== cozyUndo.applied) {
      setCozyUndo(undefined);
      return;
    }
    const timer = window.setTimeout(() => setCozyUndo(undefined), 8000);
    return () => window.clearTimeout(timer);
  }, [cozyUndo, active, tab, layout, pet]);
  function reset() {
    setOpen(false);
    tryOn(undefined);
    select(undefined);
    setDrag(undefined);
    setPreview(undefined);
    say("");
    pointer.current = undefined;
  }
  useEffect(() => {
    if (!active || tab !== "配饰") reset();
    else {
      tryOn(undefined);
      say("");
      select(undefined);
    }
  }, [pet, indoors]);
  useEffect(() => {
    if (active) stage.current?.scrollIntoView({ block: "nearest" });
  }, [active, stage]);
  useEffect(() => {
    if (!active && !ledgerOpen) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (ledgerOpen) setLedgerOpen(false);
      else reset();
    };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [active, ledgerOpen]);
  function place(id: PieceId, target?: Point) {
    if (!pet) return;
    setCozyUndo(undefined);
    select(target ? id : undefined);
    const ok = editDecor((d) => arrange(d, pet, id, target));
    if (ok && target) playSfx("place");
    say(ok ? catalog[id].name + (target ? "已摆好" : "已收起") : "这里放不下了，先收起一件吧。");
  }
  function toggleCozy() {
    if (!pet) return;
    if (cozyUndo) {
      const ok = editDecor((d) => {
        // Another window may have saved a newer layout before its storage event arrives.
        if (!sameLayout(d.layouts[pet], cozyUndo.applied)) return d;
        const layouts = { ...d.layouts };
        if (cozyUndo.previous) layouts[pet] = cozyUndo.previous;
        else delete layouts[pet];
        return { ...d, layouts };
      });
      setCozyUndo(undefined);
      select(undefined);
      say(ok ? "已撤销一键布置" : "未能撤销，已保留当前布置。");
      return;
    }

    let previous: Layout | undefined;
    let result: ReturnType<typeof autoArrange> | undefined;
    const ok = editDecor((d) => {
      previous = d.layouts[pet];
      result = autoArrange(d, pet, new Date());
      return result.data;
    });
    if (!ok || !result) {
      say(result && !result.changed ? "当前已是推荐的温馨布置啦。" : "未能保存布置，请再试一次。");
      return;
    }
    playSfx("place");
    select(undefined);
    setCozyUndo({ previous, applied: result.data.layouts[pet]! });
    const extra = result.skipped.length ? "，另有 " + result.skipped.length + " 件留在收藏" : "";
    say("已按推荐位置摆好 " + result.placed.length + " 件家具" + extra);
  }
  function point(e: { clientX: number; clientY: number }) {
    const box = stage.current!.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * 320) / box.width, y: ((e.clientY - box.top) * 132) / box.height };
  }
  function handle(id: PieceId, inventory = false) {
    function target(e: PointerEvent) {
      const p = point(e),
        offset = pointer.current!.offset;
      return { x: p.x + offset.x, y: p.y + offset.y };
    }
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!e.isPrimary || e.button !== 0 || !stage.current) return;
        const start = point(e);
        const old = inventory ? undefined : layout[id];
        pointer.current = {
          id: e.pointerId,
          start,
          offset: old ? { x: old.x - start.x, y: old.y - start.y } : { x: 0, y: 0 },
          moved: false,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
        select(id);
        say("");
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const ptr = pointer.current;
        if (!ptr || ptr.id !== e.pointerId || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const p = point(e);
        if (!ptr.moved && Math.hypot(p.x - ptr.start.x, p.y - ptr.start.y) < 2) return;
        if (!ptr.moved) setCozyUndo(undefined);
        ptr.moved = true;
        const drop = nearest(id, target(e), layout);
        if (drop) setDrag({ id, point: drop });
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const ptr = pointer.current;
        if (!ptr || ptr.id !== e.pointerId) return;
        if (ptr.moved) {
          const p = point(e);
          if (!inventory || (p.x >= 0 && p.x <= 320 && p.y >= 0 && p.y <= 132)) place(id, target(e));
        } else if (inventory && !layout[id]) place(id, defaultSpot(id));
        setDrag(undefined);
        pointer.current = undefined;
      },
      onPointerCancel() {
        setDrag(undefined);
        pointer.current = undefined;
      },
      onClick(e: React.MouseEvent) {
        if (e.detail === 0) {
          select(id);
          if (inventory && !layout[id]) place(id, defaultSpot(id));
        }
      },
      onKeyDown(e: React.KeyboardEvent) {
        const p = layout[id];
        if (!p) return;
        if (e.key === "Delete" || e.key === "Backspace") {
          e.preventDefault();
          place(id);
          return;
        }
        const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
        if (!arrow || catalog[id].zone === "rug") return;
        e.preventDefault();
        for (let i = 4; i <= 320; i += 4) {
          const to = nearest(id, { x: p.x + arrow[0] * i, y: p.y + arrow[1] * i }, layout);
          if (to && (to.x !== p.x || to.y !== p.y)) {
            place(id, to);
            break;
          }
        }
      },
    };
  }
  return {
    active,
    ledgerOpen,
    toggleLedger: () => setLedgerOpen((open) => !open),
    reset,
    begin: () => {
      setOpen(true);
      setTab(inventory.length ? "布置" : "商店");
    },
    tab,
    trial,
    tryOn,
    changeTab: (t: (typeof tabs)[number]) => {
      tryOn(undefined);
      setTab(t);
      say("");
      setPreview(undefined);
    },
    inventory,
    selected,
    select,
    drag,
    place,
    toggleCozy,
    canUndoCozy: !!cozyUndo,
    handle,
    point,
    layout,
    preview,
    setPreview,
    message,
    say,
    error,
  };
}
export type Editor = ReturnType<typeof useDecorator>;

function Star() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" width="17" height="17" shapeRendering="crispEdges">
      <path fill="#b2662e" d="M6 0h4v3h1v2h5v4h-2v2h-2v5H9v-2H7v2H4v-5H2V9H0V5h5V3h1z" />
      <path fill="#ffc24b" d="M7 1h2v3h1v2h5v2h-2v2h-2v4H9v-1H7v1H5v-4H3V8H1V6h5V4h1z" />
      <path fill="#fff6b0" d="M7 4h1v3H4v1H2V6h4V5h1z" />
    </svg>
  );
}
function Collection({ label, owned, total }: { label: string; owned: number; total: number }) {
  return (
    <div className={s.collection}>
      <span>{label}</span>
      <b>{owned} / {total}</b>
      <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={owned}>
        <div style={{ width: (owned / total) * 100 + "%" }} />
      </div>
    </div>
  );
}

function Ledger({ ledger }: { ledger: ReturnType<typeof starLedger> }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copyLedger() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatStarLedgerText(ledger));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  const rows = [
    ["初次入住", "+" + ledger.welcome],
    ["成长互动", "+" + ledger.growth],
    ["达成心愿", "+" + ledger.wishes],
    ["专注重逢", "+" + ledger.presence],
    ["喝水达标", "+" + ledger.water],
    ["已兑换", "-" + ledger.totalSpent],
  ];
  return (
    <section className={s.ledger} aria-label="暖星账本">
      <div className={s.ledgerHead}>
        <h2><Icon name="memory" size={16} />暖星账本<small>五宠共享</small></h2>
        <button
          type="button"
          className={s.copyLedger}
          aria-label="复制暖星账本"
          data-copied={copied}
          onClick={copyLedger}
        >
          <Icon name={copied ? "check" : "copy"} size={13} />
          <span>{copied ? "已复制" : "复制账本"}</span>
        </button>
      </div>
      <div className={s.collections}>
        <Collection label="家具收藏" owned={ledger.furnitureOwned} total={ledger.furnitureTotal} />
        <Collection label="配饰收藏" owned={ledger.accessoryOwned} total={ledger.accessoryTotal} />
      </div>
      <dl className={s.entries}>
        {rows.map(([label, amount]) => (
          <div key={label}><dt>{label}</dt><dd>{amount}</dd></div>
        ))}
      </dl>
      <p className={s.summary}>
        <span>累计获得 {ledger.totalEarned}</span> · <span>已兑换 {ledger.totalSpent}</span> · <strong>可用 {ledger.available}</strong>
      </p>
      {ledger.available < 12 && <p>陪小伙伴完成一次心愿，就能再攒 8 颗暖星。</p>}
    </section>
  );
}

function CopyRoomSummary({ text }: { text: string }) {
  const [status, setStatus] = useState<"writing" | "copied" | "failed">();
  const copied = status === "copied";

  useEffect(() => {
    if (status !== "copied" && status !== "failed") return;
    const timer = window.setTimeout(() => setStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    setStatus("writing");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("unavailable");
      await navigator.clipboard.writeText(text);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
  }

  return (
    <button
      type="button"
      className={s.copyRoom}
      aria-label="复制当前小屋概况"
      data-copied={copied}
      disabled={status === "writing"}
      onClick={copy}
    >
      <Icon name={copied ? "check" : "copy"} size={13} />
      {copied ? "已复制" : status === "failed" ? "无法复制" : "复制屋况"}
    </button>
  );
}

export function Workshop({ pet, editor: e }: { pet: Pet; editor: Editor }) {
  useLocalDay();
  const { data } = useDecorStore();
  const { night, update } = useSettingsStore();
  const ledger = starLedger(data, useFamilyJournals());
  const total = ledger.totalEarned - ledger.welcome;
  const stars = ledger.available;
  const today = new Date(),
    holiday = festival(today);
  const featured = e.preview ?? holiday;
  const [undo, setUndo] = useState<typeof e.layout>();
  const [shopAffordable, setShopAffordable] = useState(false);
  useEffect(() => {
    if (!e.active || Object.keys(e.layout).length) setUndo(undefined);
  }, [e.active, e.layout]);
  useEffect(() => {
    setShopAffordable(false);
  }, [pet, e.tab, e.active]);
  const shopIds: PieceId[] = [pet, ...basics, ...(holiday ? [holiday] : [])];
  const affordableShopCount = filterShopPieces(shopIds, data.owned, stars, true).length;
  const visibleShopIds = filterShopPieces(shopIds, data.owned, stars, shopAffordable);
  const resolvedSeason = resolveSeason(data.season, today);
  const activeHoliday = e.preview ?? (data.festive ? holiday : undefined);
  const roomInput = {
    pet,
    placedCount: Object.keys(e.layout).length,
    ownedCount: e.inventory.length,
    wearing: data.wearing?.[pet],
    season: data.season,
    resolvedSeason,
    holiday: activeHoliday,
  };
  const roomSummary = formatRoomSummary(roomInput);
  const roomSummaryText = formatRoomSummaryText(roomInput);
  function redeem(id: PieceId) {
    let placed = false;
    const ok = editDecor((d) => {
      const paid = buy(d, id, total, pet, new Date());
      if (paid === d) return d;
      const after = arrange(paid, pet, id, defaultSpot(id));
      placed = after !== paid;
      return after;
    });
    if (!ok) {
      e.say("无法兑换，请检查余额或节日日期。");
      return;
    }
    if (placed) playSfx("place");
    e.changeTab("布置");
    e.select(id);
    e.say(catalog[id].name + (placed ? "已摆好" : "已收藏，先收起一件家具再摆放。"));
  }
  return (
    <section className={s.workshop} aria-label="小屋装修">
      <div className={s.top}>
        <div className={s.name}>
          <Icon name="home" size={18} />
          {species[pet]}的小屋
        </div>
        <button type="button" className={s.balance} title="五宠共享的暖星"
          aria-expanded={e.ledgerOpen} aria-label="暖星账本明细" onClick={e.toggleLedger}>
          <Star />
          {stars} 暖星
          <Icon name="right" size={13} />
        </button>
        <button className={s.open} aria-expanded={e.active} onClick={e.active ? e.reset : e.begin}>
          <Icon name={e.active ? "check" : "edit"} size={15} />
          {e.active ? "完成布置" : "布置小屋"}
        </button>
      </div>
      {e.ledgerOpen && <Ledger ledger={ledger} />}
      {e.error && <p role="alert">装修存档暂时无法读写，原有布置未覆盖。</p>}
      {e.active && (
        <div className={s.panel}>
          <div className={s.tabs}>
            {tabs.map((t) => (
              <button key={t} aria-pressed={e.tab === t} onClick={() => e.changeTab(t)}>
                {t}
              </button>
            ))}
            <button
              className={s.light}
              title={night ? "切换到白天" : "切换到夜晚"}
              onClick={() => update({ night: !night })}
            >
              <Icon name={night ? "moon" : "sun"} size={16} />
            </button>
          </div>
          {e.tab === "布置" && (
            <>
              <div className={`${s.line} ${s.actions}`}>
                <span>
                  {e.selected === "rug"
                    ? "编织毯铺在房间中央。"
                    : e.inventory.length
                      ? "拖动家具，或选中后点房间摆放。"
                      : "先去商店挑一件家具吧。"}
                </span>
                {e.selected && e.layout[e.selected] && (
                  <button onClick={() => e.place(e.selected!)}>收起{catalog[e.selected].name}</button>
                )}
                <button
                  className={s.cozy}
                  disabled={!e.canUndoCozy && !e.inventory.length}
                  onClick={e.toggleCozy}
                >
                  {e.canUndoCozy ? "撤销布置" : "一键温馨布置"}
                </button>
                <button
                  disabled={!undo && !Object.keys(e.layout).length}
                  onClick={() => {
                    if (editDecor((d) => ({ ...d, layouts: { ...d.layouts, [pet]: undo ?? {} } }))) {
                      setUndo(undo ? undefined : e.layout);
                      e.select(undefined);
                      e.say(undo ? "已恢复布置" : "仅收起本屋家具，收藏仍保留。");
                    }
                  }}
                >
                  {undo ? "撤销收起" : "恢复默认布局"}
                </button>
              </div>
              <div className={s.roomSummary}>
                <span>当前：{roomSummary}</span>
                <CopyRoomSummary key={roomSummaryText} text={roomSummaryText} />
              </div>
              <div className={s.grid}>
                {e.inventory.map((id) => (
                  <button
                    key={id}
                    className={s.card}
                    data-owned="true"
                    aria-label={"布置" + catalog[id].name}
                    aria-pressed={e.selected === id}
                    {...e.handle(id, true)}
                  >
                    <img alt="" draggable={false} src={src(id)} />
                    <span>{catalog[id].name}</span>
                    <small>{e.layout[id] ? "已摆放" : "摆入小屋"}</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {e.tab === "商店" && (
            <>
              <div className={s.line}>
                <span>点击兑换并摆放。五宠共享暖星和通用家具。</span>
                <button
                  type="button"
                  className={s.filterToggle}
                  aria-pressed={shopAffordable}
                  onClick={() => setShopAffordable((v) => !v)}
                >
                  仅看可兑换 ({affordableShopCount})
                </button>
              </div>
              {visibleShopIds.length ? (
                <div className={s.grid}>
                  {visibleShopIds.map((id) => {
                    const piece = catalog[id],
                      owned = data.owned.includes(id);
                    return (
                      <button
                        key={id}
                        className={s.card}
                        aria-label={
                          owned ? piece.name + "已拥有" : "兑换" + piece.name + "，" + piece.price + "暖星"
                        }
                        disabled={owned || stars < piece.price}
                        onClick={() => redeem(id)}
                      >
                        <img alt="" draggable={false} src={src(id)} />
                        <span>{piece.name}</span>
                        <small>
                          {owned ? (
                            "已拥有"
                          ) : (
                            <>
                              <Star />
                              {piece.price}
                            </>
                          )}
                        </small>
                        {(id === pet || id === holiday) && <b>{id === pet ? "专属" : "节日"}</b>}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className={s.emptyFilter}>
                  <span>当前暖星暂无可兑换家具，完成心愿或专注可攒更多暖星。</span>
                  <button type="button" onClick={() => setShopAffordable(false)}>查看全部</button>
                </div>
              )}
              <div className={s.earn}>
                初次入住送 20 颗。每获成长点 +2，达成心愿 +8，完成专注 +10，相隔 3 天再见 +12。
              </div>
            </>
          )}
          {e.tab === "配饰" && <Wardrobe pet={pet} editor={e} total={total} />}
          {e.tab === "四季与节日" && (
            <>
              <div className={s.line}>窗外 · {seasons[resolveSeason(data.season, today)]}季</div>
              <div className={s.options}>
                {(Object.keys(seasons) as Season[]).map((id) => (
                  <button
                    key={id}
                    aria-pressed={data.season === id}
                    onClick={() => editDecor((d) => ({ ...d, season: id }))}
                  >
                    {seasons[id]}
                  </button>
                ))}
              </div>
              <div className={s.line}>
                {e.preview ? (
                  <>
                    正在预览 · {festivals[e.preview]}
                    <button onClick={() => e.setPreview(undefined)}>退出预览</button>
                  </>
                ) : (
                  <>
                    按日期显示节日装饰
                    <button
                      role="switch"
                      aria-checked={data.festive}
                      aria-label="自动节日装饰"
                      onClick={() => {
                        e.setPreview(undefined);
                        editDecor((d) => ({ ...d, festive: !d.festive }));
                      }}
                    >
                      {data.festive ? "自动开启" : "自动关闭"}
                    </button>
                  </>
                )}
              </div>
              <div className={s.options}>
                {holidays.map((id) => (
                  <button
                    key={id}
                    aria-pressed={e.preview === id}
                    onClick={() => e.setPreview(e.preview === id ? undefined : id)}
                  >
                    <img src={src(id)} alt="" />
                    {festivals[id]}
                  </button>
                ))}
              </div>
              <div className={s.earn}>
                {featured
                  ? (e.preview ? "预览 · " : "当季 · ") +
                    festivals[featured] +
                    "（" +
                    holidayDates[featured] +
                    "）"
                  : "点选节日装饰预览"}
                。节日里免费展示，可在商店永久收藏。预览随退出结束。
              </div>
            </>
          )}
          <div className={s.feedback} role="status">
            {e.message}
          </div>
        </div>
      )}
    </section>
  );
}

function Wardrobe({ pet, editor: e, total }: { pet: Pet; editor: Editor; total: number }) {
  const data = useDecorStore((s) => s.data);
  const current = data.wearing?.[pet];
  const stars = balance(data, total);
  const [affordableOnly, setAffordableOnly] = useState(false);
  useEffect(() => {
    setAffordableOnly(false);
  }, [pet]);
  const ownedAcc = data.accessories ?? [];
  const affordableCount = filterShopAccessories(accessoryIds, ownedAcc, stars, true).length;
  const visibleAcc = filterShopAccessories(accessoryIds, ownedAcc, stars, affordableOnly);

  function equip(id: Accessory, owned: boolean) {
    const remove = current === id;
    const ok = editDecor((before) => {
      const paid = owned ? before : buyAccessory(before, id, total);
      return wear(paid, pet, remove ? undefined : id);
    });
    if (!ok) return e.say("库存或余额有变化，请再试一次。");
    e.tryOn(undefined);
    if (!remove) playSfx("place");
    e.say((remove ? "已卸下" : owned ? "已戴上" : "已兑换并戴上") + accessories[id].name);
  }

  return (
    <>
      <div className={s.line}>
        {e.trial ? (
          <>
            <span>试戴中 · {accessories[e.trial].name}</span>
            <button onClick={() => e.tryOn(undefined)}>结束试戴</button>
          </>
        ) : (
          <>
            <span>点图试戴，兑换后五宠共享，各自佩戴。</span>
            <button
              type="button"
              className={s.filterToggle}
              aria-pressed={affordableOnly}
              onClick={() => setAffordableOnly((v) => !v)}
            >
              仅看可兑换 ({affordableCount})
            </button>
          </>
        )}
      </div>
      {visibleAcc.length ? (
        <div className={s.wardrobe}>
          {visibleAcc.map((id) => {
            const { name, price } = accessories[id];
            const owned = ownedAcc.includes(id);
            const worn = current === id;
            const trying = e.trial === id;
            const label = worn ? "卸下" : owned ? "佩戴" : "兑换";
            return (
              <div className={s.item} key={id} data-worn={worn} data-trying={trying}>
                <button className={s.try} aria-label={"试戴" + name} aria-pressed={trying}
                  onClick={() => {
                    e.say("");
                    e.tryOn(trying || worn ? undefined : id);
                  }}>
                  <AccessoryIcon id={id} />
                  {name}
                  {worn && <b>已佩戴</b>}
                </button>
                <button className={s.equip} disabled={!owned && stars < price}
                  aria-label={label + name + (owned ? "" : "，" + price + "暖星并佩戴")}
                  onClick={() => equip(id, owned)}>
                  {label}{!owned && <><Star />{price}</>}
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <div className={s.emptyFilter}>
          <span>当前暖星暂无可兑换配饰。</span>
          <button type="button" onClick={() => setAffordableOnly(false)}>查看全部</button>
        </div>
      )}
    </>
  );
}

export function Furnishings({
  pet,
  editor: e,
  visit,
  holiday,
}: {
  pet: Pet;
  editor?: Editor;
  visit: (id: PieceId) => void;
  holiday?: Festival;
}) {
  const layout = useDecorStore((s) => s.data.layouts[pet]);
  const placed = { ...layout };
  if (e?.drag) placed[e.drag.id] = e.drag.point;
  // Preview a full wall without altering the saved collection.
  let festive = festivalSpot(holiday, placed);
  if (e?.preview && !placed[e.preview] && !festive) {
    const replace = items.find((id) => placed[id] && catalog[id].zone === "wall");
    if (replace) {
      festive = placed[replace];
      delete placed[replace];
    }
  }
  return (
    <>
      {e?.tab === "布置" && (
        <div
          className={s.surface}
          onClick={(ev) => {
            if (e.selected) e.place(e.selected, e.point(ev));
          }}
        />
      )}
      {holiday === "moon" && <img className={s.cakes} alt="" src={src("cakes")} />}
      {holiday === "lantern" && <img className={s.fu} alt="" src={src("fu")} />}
      {holiday === "wreath" && <img className={s.lights} alt="" src={src("lights")} />}
      {festive && holiday && (
        <img
          className={s.festival}
          alt={festivals[holiday]}
          draggable={false}
          src={src(holiday)}
          style={{ left: festive.x / 3.2 + "%", top: festive.y / 1.32 + "%" }}
        />
      )}
      {renderOrder.map((id) => {
        const p = placed[id];
        if (!p) return null;
        const item = catalog[id];
        return (
          <button
            key={id}
            type="button"
            disabled={!!e && e.tab !== "布置"}
            className={s.piece}
            aria-label={(e ? "移动" : "拜访") + item.name}
            title={item.name}
            data-piece={id}
            data-zone={item.zone}
            data-selected={e?.tab === "布置" && e.selected === id}
            style={{
              left: p.x / 3.2 + "%",
              top: p.y / 1.32 + "%",
              width: item.width / 3.2 + "%",
              zIndex: item.zone === "rug" ? 0 : e ? 10 + p.y : layer(id, p),
            }}
            {...(e ? e.handle(id) : { onClick: () => visit(id) })}
          >
            <img alt="" draggable={false} src={src(id)} />
          </button>
        );
      })}
    </>
  );
}
