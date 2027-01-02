import { ambientLabels, type AmbientMode } from "../../systems/audio/ambient";
import {
  activeAudioPreset, audioPresets, buildPresetPatch, captureAudioSnapshot, capturePcVoice,
  formatAudioProfileText, formatAudioSummary, isPcVoiceDefault, pcVoiceDefaults, voicePreviewLine,
  type AudioSnapshot, type PcVoiceSettings,
} from "../../systems/audio/presets";
import { companion } from "../../systems/companion/growth";
import { requestAmbientPreview } from "../../tauri/companion";
import { previewMs } from "../../tauri/ambient";
import { desktop } from "../../tauri/windows";
import { useSeasonSound } from "./useSeasonSound";
import { useEffect, useState } from "react";
import { shallow } from "zustand/shallow";
import { playSfx, useAudioStore } from "../../stores/useAudioStore";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { usePetStore } from "../../stores/usePetStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { ttsEngine } from "../../systems/audio/tts";
import { Group, Row, Slider, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

const presetIcons = { cozy: "heart", focus: "cloud", silent: "moon" } as const;
type Notice = { message: string; snapshot?: AudioSnapshot; expires: number };

export default function Voice() {
  const audio = useAudioStore();
  const seasonal = useSeasonSound();
  const [preview, setPreview] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [voiceUndo, setVoiceUndo] = useState<{ snapshot: PcVoiceSettings; expires: number }>();
  const [copiedAudio, setCopiedAudio] = useState(false);
  const pet = useProfileStore((p) => companion(p.petAvatar));
  const petName = useProfileStore((p) => p.petName);
  const previewText = voicePreviewLine(pet, petName);
  const active = activeAudioPreset(audio);
  const pcDefault = isPcVoiceDefault(audio);
  const audioSummary = formatAudioSummary(audio, seasonal);
  useEffect(() => {
    if (!copiedAudio) return;
    const timer = window.setTimeout(() => setCopiedAudio(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copiedAudio]);

  async function copyAudioProfile() {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(formatAudioProfileText(audio, seasonal));
      setCopiedAudio(true);
    } catch {
      setCopiedAudio(false);
    }
  }
  useEffect(() => {
    if (!notice) return;
    const clear = () => setNotice(undefined);
    const timer = window.setTimeout(clear, notice.expires - Date.now());
    // Include edits from other windows, but allow speech playback to start or finish.
    const unsubscribe = useAudioStore.subscribe(({ isSpeaking: _now, ...next }, { isSpeaking: _was, ...prev }) => {
      if (!shallow(next, prev)) clear();
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [notice]);

  useEffect(() => {
    if (!voiceUndo) return;
    const clear = () => setVoiceUndo(undefined);
    const timer = window.setTimeout(clear, voiceUndo.expires - Date.now());
    const unsubscribe = useAudioStore.subscribe((next, prev) => {
      if (!shallow(capturePcVoice(next), capturePcVoice(prev))) clear();
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, [voiceUndo]);

  function resetPcVoice() {
    if (pcDefault) return;
    const snapshot = capturePcVoice(audio);
    useAudioStore.setState(pcVoiceDefaults);
    setVoiceUndo({ snapshot, expires: Date.now() + 6000 });
  }

  function undoPcVoice() {
    if (!voiceUndo || Date.now() >= voiceUndo.expires) return setVoiceUndo(undefined);
    useAudioStore.setState(voiceUndo.snapshot);
    setVoiceUndo(undefined);
  }

  function apply(patch: Partial<AudioSnapshot>) {
    setPreview(false);
    // Publish one coherent set of preferences to storage and the ambient player.
    useAudioStore.setState(patch);
    if (patch.ttsEnabled === false) audio.stop();
  }

  function selectPreset({ id, title }: typeof audioPresets[number]) {
    if (active === id) return;
    const snapshot = captureAudioSnapshot(audio);
    apply(buildPresetPatch(id));
    setNotice({ message: `已切换为「${title}」`, snapshot, expires: Date.now() + 6000 });
  }

  function undo() {
    if (!notice?.snapshot || Date.now() >= notice.expires) return setNotice(undefined);
    apply(notice.snapshot);
    setNotice({ message: "已恢复原声音设置", expires: Date.now() + 3000 });
  }

  const sleeping = usePetStore((p) => p.currentState === "SLEEPING" || p.currentClipName === "sleep");
  const muted = sleeping || audio.ambientMode === "off" || !audio.ambientVolume;
  useEffect(() => {
    if (muted) setPreview(false);
    if (!preview || muted) return;
    requestAmbientPreview(true);
    const timer = window.setTimeout(() => setPreview(false), previewMs);
    return () => {
      window.clearTimeout(timer);
      requestAmbientPreview(false);
    };
  }, [preview, muted]);
  const connected = useHardwareStore((h) => h.connected);
  const [voices, setVoices] = useState(() => ttsEngine.getVoices());
  useEffect(() => {
    const sync = () => setVoices(ttsEngine.getVoices());
    window.speechSynthesis?.addEventListener("voiceschanged", sync);
    return () => {
      window.speechSynthesis?.removeEventListener("voiceschanged", sync);
      useAudioStore.getState().stop();
    };
  }, []);
  const pc = audio.outputChannel === "pc";
  const available = pc ? Boolean(window.speechSynthesis) : connected;
  return (
    <>
      <Group title="声音情景" action={
        <div className={s.presetAction}>
          <span role="status">{notice?.message}</span>
          {notice?.snapshot && (
            <button type="button" className={s.secondary} onClick={undo}>
              <Icon name="reset" size={16} />
              撤销情景
            </button>
          )}
        </div>
      }>
        <div className={s.presets} role="group" aria-label="声音情景">
          {audioPresets.map((preset) => (
            <button key={preset.id} type="button" aria-pressed={active === preset.id}
              aria-label={preset.title} aria-describedby={`preset-${preset.id}`}
              onClick={() => selectPreset(preset)}>
              <strong>
                <Icon name={presetIcons[preset.id]} size={18} />
                {preset.title}
                {active === preset.id && <i><Icon name="check" size={14} /></i>}
              </strong>
              <small id={`preset-${preset.id}`}>{preset.description}</small>
            </button>
          ))}
        </div>
        <div className={s.audioSummary}>
          <span>当前：{audioSummary}</span>
          <button
            type="button"
            className={s.copyAudio}
            aria-label="复制当前声音配置"
            data-copied={copiedAudio}
            onClick={copyAudioProfile}
          >
            <Icon name={copiedAudio ? "check" : "copy"} size={13} />
            {copiedAudio ? "已复制" : "复制配置"}
          </button>
        </div>
      </Group>
      <Group
        title="交互音效"
        action={
          <button className={s.secondary} aria-label="试听交互音效"
            disabled={!audio.sfxEnabled || !audio.sfxVolume} onClick={() => playSfx("note")}>
            <Icon name="sound" size={16} />
            试听
          </button>
        }
      >
        <Toggle title="开启交互音效" hint="专注和睡觉时保持安静" value={audio.sfxEnabled}
          change={audio.setSfxEnabled} />
        <Slider title="音效音量" min={0} max={100} value={Math.round(audio.sfxVolume * 100)}
          change={(v) => audio.setSfxVolume(v / 100)} />
      </Group>
      <Group title="环境轻音" action={
        <button className={s.secondary} disabled={muted} aria-pressed={preview}
          aria-label={preview ? "停止试听环境轻音" : "试听环境轻音"}
          onClick={() => setPreview(!preview)}>
          <Icon name="sound" size={16} />
          {preview ? "停止试听" : "试听"}
        </button>
      }>
        <Row title="声景" hint={sleeping ? "伙伴睡着了，醒来后可试听" : desktop && "首次播放前，轻触一下桌宠"}>
          <select className={s.ambientMode} aria-label="声景" value={audio.ambientMode}
            onChange={(e) => audio.setAmbientMode(e.target.value as AmbientMode)}>
            {(Object.keys(ambientLabels) as AmbientMode[]).map((id) => (
              <option key={id} value={id}>
                {id === "auto" ? `跟随季节（当前：${seasonal}）` : ambientLabels[id]}
              </option>
            ))}
          </select>
        </Row>
        <Toggle title="仅专注陪伴时播放" hint="开启后仅在专注计时期间柔和响起，平时保持安静"
          value={audio.ambientFocusOnly} change={audio.setAmbientFocusOnly} />
        <Slider title="环境音量" min={0} max={100} value={Math.round(audio.ambientVolume * 100)}
          change={(v) => audio.setAmbientVolume(v / 100)} />
      </Group>
      <Group title="语音朗读 (TTS)">
        <Toggle title="朗读回复" value={audio.ttsEnabled} change={audio.setTtsEnabled} />
        <Row title="输出设备">
          <select
            value={audio.outputChannel}
            aria-label="输出设备"
            onChange={(e) => audio.setOutputChannel(e.target.value === "pc" ? "pc" : "hardware")}
          >
            <option value="pc">电脑扬声器或耳机</option>
            <option value="hardware">STC-B 语音模块</option>
          </select>
        </Row>
        <Row
          title="试听声音"
          hint={
            available ? (
              previewText
            ) : pc ? (
              "当前环境不支持语音合成"
            ) : (
              <a href="#chip" className={s.link}>
                先连接 STC-B 开发板
              </a>
            )
          }
        >
          <button
            className={s.secondary}
            disabled={!available || !audio.ttsEnabled || (!pc && audio.isSpeaking)}
            onClick={() => (audio.isSpeaking ? audio.stop() : audio.speak(previewText))}
          >
            <Icon name="sound" size={17} />
            {audio.isSpeaking ? (pc ? "停止" : "播放中") : "试听"}
          </button>
        </Row>
      </Group>
      {pc && (
        <Group
          title="电脑音色"
          action={
            voiceUndo ? (
              <button type="button" className={s.secondary} onClick={undoPcVoice}>
                <Icon name="reset" size={16} />
                撤销恢复
              </button>
            ) : (
              <button
                type="button"
                className={s.secondary}
                aria-label="恢复默认电脑音色"
                disabled={pcDefault}
                onClick={resetPcVoice}
              >
                <Icon name="reset" size={16} />
                恢复默认
              </button>
            )
          }
        >
          <Row title="声音">
            <select
              aria-label="声音"
              value={audio.voiceURI}
              onChange={(e) => audio.setVoiceURI(e.target.value)}
            >
              <option value="">自动选择</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
          </Row>
          <Slider
            title="音量"
            min={0}
            max={100}
            value={Math.round(audio.volume * 100)}
            change={(v) => audio.setVolume(v / 100)}
          />
          <Slider
            title="语速"
            min={0.5}
            max={2}
            step={0.01}
            value={audio.rate}
            change={audio.setRate}
            suffix="×"
          />
          <Slider
            title="音调"
            min={0.5}
            max={2}
            step={0.05}
            value={audio.pitch}
            change={audio.setPitch}
            suffix="×"
          />
        </Group>
      )}
    </>
  );
}
