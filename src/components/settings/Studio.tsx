import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { requestFocus, requestHealth } from "../../tauri/companion";
import { desktop } from "../../tauri/windows";
import { companion } from "../../systems/companion/growth";
import { isQuickJumpShortcut, pageTitles } from "../../systems/release/quickJump";
import { pageKeys, shortcutPage } from "../../systems/release/shortcuts";
import { useAudioStore } from "../../stores/useAudioStore";
import { usePresenceStore } from "../../stores/usePresenceStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { useSettingsStore } from "../../stores/useSettingsStore";
import { useWaterStore } from "../../stores/useWaterStore";
import { ProfileImage } from "./Controls";
import Appearance, { ResetAppearance } from "./Appearance";
import Behavior from "./Behavior";
import Connection from "./Connection";
import General from "./General";
import Hardware from "./Hardware";
import Memory from "./Memory";
import Profile from "./Profile";
import Voice from "./Voice";
import Water from "./Water";
import Icon from "./Icon";
import QuickJump from "./QuickJump";
import s from "./Studio.module.css";

const pages = {
  shirt: Appearance,
  paw: Behavior,
  chat: Connection,
  sound: Voice,
  memory: Memory,
  water: Water,
  chip: Hardware,
  gear: General,
  user: Profile,
} as const;
const pageFor = (key: string) => pageKeys.find((page) => page === key) ?? "shirt";

function isEditable(element: EventTarget | null) {
  return element instanceof HTMLElement &&
    (element.matches("input, textarea, select") || element.isContentEditable);
}

export default function Studio() {
  const [page, setPage] = useState(() => pageFor(location.hash.slice(1)));
  const [open, setOpen] = useState(false);
  const [jumpOpen, setJumpOpen] = useState(false);
  const main = useRef<HTMLElement>(null);
  const userName = useProfileStore((p) => p.userName);
  const petAvatar = useProfileStore((p) => p.petAvatar);
  const updateProfile = useProfileStore((p) => p.updateProfile);
  const night = useSettingsStore((st) => st.night);
  const autoDayNight = useSettingsStore((st) => st.autoDayNight);
  const indoors = useSettingsStore((st) => st.indoors);
  const focusMinutes = useSettingsStore((st) => st.focusMinutes);
  const focusing = usePresenceStore((s) => !!s.focus);
  const canFocus = !!companion(petAvatar);
  const cupsToday = useWaterStore(({ journal }) => journal.history[journal.day] ?? 0);
  const dailyGoal = useWaterStore((s) => s.journal.dailyGoal);
  const stretchToday = useWaterStore((s) => s.journal.stretchToday);
  const updateSettings = useSettingsStore((st) => st.update);
  const sfxEnabled = useAudioStore((a) => a.sfxEnabled);
  const ttsEnabled = useAudioStore((a) => a.ttsEnabled);
  const ambientMode = useAudioStore((a) => a.ambientMode);
  const setSfxEnabled = useAudioStore((a) => a.setSfxEnabled);
  const setTtsEnabled = useAudioStore((a) => a.setTtsEnabled);
  const setAmbientMode = useAudioStore((a) => a.setAmbientMode);
  const allMuted = !sfxEnabled && !ttsEnabled && ambientMode === "off";
  const title = pageTitles[page];
  const View = pages[page];

  useEffect(() => {
    const navigate = (event: KeyboardEvent) => {
      if (isQuickJumpShortcut(event)) {
        event.preventDefault();
        if (!event.repeat) setJumpOpen((visible) => !visible);
        return;
      }
      if (jumpOpen) {
        if (shortcutPage(event)) event.preventDefault();
        return;
      }
      const { key, metaKey, ctrlKey, altKey, shiftKey, isComposing } = event;
      const target = shortcutPage({
        key, metaKey, ctrlKey, altKey, shiftKey, isComposing,
        editable: isEditable(event.target) || isEditable(document.activeElement),
      });
      if (!target) return;
      event.preventDefault();
      setOpen(false);
      location.hash = "#" + target;
    };
    window.addEventListener("keydown", navigate);
    return () => window.removeEventListener("keydown", navigate);
  }, [jumpOpen]);
  useEffect(() => {
    const update = () => {
      setPage(pageFor(location.hash.slice(1)));
      setOpen(false);
      setJumpOpen(false);
    };
    window.addEventListener("hashchange", update);
    // Navigation can finish while the lazy settings chunk is mounting.
    update();
    const remove =
      desktop &&
      listen<string>("settings-page", ({ payload }) => {
        location.hash = pageFor(payload);
      });
    return () => {
      window.removeEventListener("hashchange", update);
      if (remove) void remove.then((f) => f());
    };
  }, []);
  useEffect(() => {
    document.title = title + " · Aeri";
    main.current?.scrollTo(0, 0);
  }, [page, title]);

  return (
    <div className={s.stage} data-native={desktop} onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <div className={s.shell}>
        {open && <button className={s.scrim} aria-label="关闭菜单" onClick={() => setOpen(false)} />}
        <aside className={s.sidebar} data-open={open}>
          <a href="#shirt" className={s.brand} onClick={() => setOpen(false)}>
            <img alt="" src="/paw.svg" />
            Aeri
          </a>
          <button className={s.jumpTrigger} aria-label="快速跳转" aria-haspopup="dialog" onClick={() => setJumpOpen(true)}>
            <Icon name="search" size={16} />
            快速跳转
            <kbd>⌘K</kbd>
          </button>
          <nav aria-label="设置">
            {pageKeys.map(
              (key) =>
                key !== "user" && (
                  <a
                    key={key}
                    href={"#" + key}
                    aria-current={key === page ? "page" : undefined}
                    onClick={() => setOpen(false)}
                  >
                    <Icon name={key} />
                    {pageTitles[key]}
                  </a>
                ),
            )}
          </nav>
          <a
            href="#user"
            className={s.account}
            aria-current={page === "user" ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <ProfileImage />
            <div>
              <strong>{userName}</strong>
              <small>个人资料</small>
            </div>
            <Icon name="right" size={16} />
          </a>
        </aside>
        <main ref={main} className={s.main}>
          <header className={s.header}>
            <button
              className={s.menu}
              aria-label="打开菜单"
              aria-expanded={open}
              onClick={() => setOpen(true)}
            >
              <Icon name="menu" />
            </button>
            <h1>{title}</h1>
            <button className={s.jumpMobile} aria-label="快速跳转" aria-haspopup="dialog" onClick={() => setJumpOpen(true)}>
              <Icon name="search" size={18} />
            </button>
            {page === "shirt" && <ResetAppearance />}
          </header>
          <div key={page} className={s.content}>
            <View />
          </div>
        </main>
      </div>
      {jumpOpen && (
        <QuickJump
          currentPage={page}
          currentPet={petAvatar}
          night={night}
          indoors={indoors}
          muted={allMuted}
          quick={{ cupsToday, dailyGoal, stretchToday, autoDayNight, canFocus, focusing, focusMinutes }}
          onClose={() => setJumpOpen(false)}
          onJump={(target) => {
            setJumpOpen(false);
            setOpen(false);
            location.hash = "#" + target;
          }}
          onToggleNight={() => {
            updateSettings({ night: !night });
            setJumpOpen(false);
            setOpen(false);
          }}
          onToggleAutoDaylight={() => {
            updateSettings({ autoDayNight: !autoDayNight });
            setJumpOpen(false);
            setOpen(false);
          }}
          onToggleIndoors={() => {
            updateSettings({ indoors: !indoors });
            setJumpOpen(false);
            setOpen(false);
          }}
          onToggleMute={() => {
            if (allMuted) {
              setSfxEnabled(true);
              setTtsEnabled(true);
            } else {
              setSfxEnabled(false);
              setTtsEnabled(false);
              setAmbientMode("off");
            }
            setJumpOpen(false);
            setOpen(false);
          }}
          onLogDrink={() => {
            void requestHealth("drink").catch(console.error);
            setJumpOpen(false);
            setOpen(false);
          }}
          onLogStretch={() => {
            void requestHealth("stretch").catch(console.error);
            setJumpOpen(false);
            setOpen(false);
          }}
          onToggleFocus={() => {
            if (canFocus) void requestFocus(focusing ? 0 : focusMinutes).catch(console.error);
            setJumpOpen(false);
            setOpen(false);
          }}
          onSwitchPet={(pet) => {
            updateProfile({ petAvatar: pet });
            setJumpOpen(false);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
