import { useProfileStore } from "../../stores/useProfileStore";
import { useRef, useState, type ReactNode } from "react";
import Icon, { type IconName } from "./Icon";
import s from "./Studio.module.css";

export function Group({
  title,
  children,
  action,
}: {
  title?: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <section>
      {title && (
        <div className={s.sectionHead}>
          <h2>{title}</h2>
          {action}
        </div>
      )}
      <div className={s.group}>{children}</div>
    </section>
  );
}

export function Row({
  title,
  hint,
  icon,
  children,
}: {
  title: string;
  hint?: ReactNode;
  icon?: IconName;
  children: ReactNode;
}) {
  return (
    <div className={s.row}>
      {icon && <Icon name={icon} size={19} />}
      <div className={s.label}>
        {title}
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

export function Toggle({
  title,
  hint,
  value,
  change,
  disabled,
}: {
  title: string;
  hint?: ReactNode;
  value: boolean;
  change: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <Row title={title} hint={hint}>
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={value}
        disabled={disabled}
        className={s.toggle}
        onClick={() => change(!value)}
      />
    </Row>
  );
}

export function Slider({
  title,
  icon,
  min,
  max,
  step = 1,
  value,
  change,
  suffix = "%",
}: {
  title: string;
  icon?: IconName;
  min: number;
  max: number;
  step?: number;
  value: number;
  change: (value: number) => void;
  suffix?: string;
}) {
  const amount = ((value - min) * 100) / (max - min);
  return (
    <Row title={title} icon={icon}>
      <div className={s.slider}>
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          aria-label={title}
          value={value}
          style={{ backgroundSize: amount + "% 100%" }}
          onChange={(e) => change(+e.target.value)}
        />
        <output>
          {value}
          {suffix}
        </output>
      </div>
    </Row>
  );
}

export function Upload({
  label,
  children,
  change,
  className,
}: {
  label: string;
  children: ReactNode;
  change: (value: string) => void;
  className?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  async function load(file: File) {
    setError("");
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      setError("请选择不超过 5 MB 的 PNG、JPG 或 WebP 图片");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 320 / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      change(canvas.toDataURL("image/png"));
    } catch {
      setError("图片读取或保存失败，请换一张图片重试");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return (
    <>
      <input
        ref={ref}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        aria-label={label + "文件"}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void load(file);
          e.target.value = "";
        }}
      />
      <button
        className={className}
        aria-label={label}
        title={label + " · PNG / JPG / WebP，最大 5 MB"}
        type="button"
        onClick={() => ref.current?.click()}
      >
        {children}
      </button>
      {error && (
        <div role="alert" className={s.error}>
          {error}
        </div>
      )}
    </>
  );
}

export function NameInput({
  label,
  value,
  change,
}: {
  label: string;
  value: string;
  change: (name: string) => void;
}) {
  const [text, setText] = useState(value);
  return (
    <input
      aria-label={label}
      value={text}
      maxLength={16}
      className={s.name}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setText(value);
      }}
      onBlur={() => {
        const clean = text.trim() || value;
        setText(clean);
        if (clean !== value) change(clean);
      }}
    />
  );
}

export function ProfileImage() {
  const image = useProfileStore((p) => p.userAvatar);
  return (
    <span className={s.profileImage}>
      {image.startsWith("data:image/") || image.startsWith("http") ? <img src={image} alt="" /> : image}
    </span>
  );
}
