import { useEffect, useState } from "react";
import { playSfx, useAudioStore } from "../../stores/useAudioStore";
import { useHardwareStore } from "../../stores/useHardwareStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { ttsEngine } from "../../systems/audio/tts";
import { Group, Row, Slider, Toggle } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export default function Voice() {
  const audio = useAudioStore();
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
            !available &&
            (pc ? (
              "当前环境不支持语音合成"
            ) : (
              <a href="#chip" className={s.link}>
                先连接 STC-B 开发板
              </a>
            ))
          }
        >
          <button
            className={s.secondary}
            disabled={!available || !audio.ttsEnabled || (!pc && audio.isSpeaking)}
            onClick={() =>
              audio.isSpeaking
                ? audio.stop()
                : audio.speak("你好呀，我是" + useProfileStore.getState().petName + "，很高兴见到你！")
            }
          >
            <Icon name="sound" size={17} />
            {audio.isSpeaking ? (pc ? "停止" : "播放中") : "试听"}
          </button>
        </Row>
      </Group>
      {pc && (
        <Group title="电脑音色">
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
