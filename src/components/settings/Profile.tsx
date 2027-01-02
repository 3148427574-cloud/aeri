import { useState } from "react";
import ConfirmButton from "../ConfirmButton";
import { useProfileStore, PRESET_AVATARS } from "../../stores/useProfileStore";
import { useAvatar } from "../pet/avatars";
import { Group, NameInput, ProfileImage, Row, Upload } from "./Controls";
import { birthdayDays, daysUntilBirthday, isBirthday, suggestedPetName } from "../../systems/companion/passport";
import { useLocalDay } from "../pet/useLocalDay";
import FamilyPassport from "./FamilyPassport";
import passport from "./FamilyPassport.module.css";
import Icon from "./Icon";
import s from "./Studio.module.css";

function BirthdayPicker({ month, day, setDate }: {
  month: number;
  day: number;
  setDate: (month: number, day: number) => void;
}) {
  return (
    <div className={passport.picker}>
      <select aria-label="生日月份" value={month || ""} onChange={(e) => setDate(+e.target.value, day)}>
        <option value="">未设置</option>
        {birthdayDays.map((_, i) => <option key={i} value={i + 1}>{i + 1} 月</option>)}
      </select>
      <select aria-label="生日日期" disabled={!month} value={day || ""} onChange={(e) => setDate(e.target.value ? month : 0, +e.target.value)}>
        <option value="">未设置</option>
        {Array.from({ length: birthdayDays[month - 1] ?? 0 }, (_, i) => (
          <option key={i} value={i + 1}>{i + 1} 日</option>
        ))}
      </select>
      {month > 0 && <button className={s.link} onClick={() => setDate(0, 0)} aria-label="清除生日">清除</button>}
    </div>
  );
}

function BirthdayCard() {
  return (
    <div className={passport.greeting} role="status">
      <svg width="48" height="36" viewBox="0 0 24 18" shapeRendering="crispEdges" aria-hidden="true">
        <path fill="#e5aa3d" d="M2 4h1v1h1v1H3v1H2V6H1V5h1zm18-2h1v1h1v1h-1v1h-1V4h-1V3h1zM11 0h1v1h1v3h-2z"/>
        <path fill="#9e5144" d="M10 4h4v4h5v2h1v5h2v2H2v-2h2v-5h1V8h5z"/>
        <path fill="#ffb47c" d="M5 10h14v5H5z"/>
        <path fill="#e16864" d="M11 4h2v4h-2zM5 13h14v1H5zM6 7h3v2H6zm9 0h3v2h-3z"/>
        <path fill="#fff9db" d="M6 9h12v1h1v1h-2v1h-2v-1h-2v1h-2v-1H9v1H7v-1H5v-1h1zM3 15h18v1H3z"/>
      </svg>
      <div><strong>生日快乐！</strong>我们五个把蜡烛点好啦，许个愿吧。</div>
    </div>
  );
}

export default function Profile() {
  const { userName, userAvatar, petName, petAvatar, birthday, updateProfile } = useProfileStore();
  useLocalDay();
  const defaultPetName = suggestedPetName(petAvatar, petName);
  const daysLeft = daysUntilBirthday(birthday, new Date());
  const birthdayHint = daysLeft === 0 ? "今天就是你的生日，五只伙伴正在为你庆祝！" : (
    <>生日当天五只伙伴会为你送上祝福{daysLeft !== null && <span className={passport.countdown}> · 还有 {daysLeft} 天</span>}</>
  );
  // A month alone must not trigger a greeting on the first of the month.
  const [draftMonth, setDraftMonth] = useState(0);
  const [month, day] = isBirthday(birthday) ? birthday.split("-").map(Number) : [draftMonth, 0];
  function setDate(m: number, d: number) {
    setDraftMonth(d ? 0 : m);
    if (m && !d) return;
    const pad = (n: number) => String(n).padStart(2, "0");
    updateProfile({ birthday: m ? pad(m) + "-" + pad(Math.min(d, birthdayDays[m - 1])) : undefined });
  }
  const image = useAvatar();
  return (
    <>
      {daysLeft === 0 && <BirthdayCard />}
      <Group title="我的资料">
        <Row title="聊天昵称">
          <NameInput key={userName} label="聊天昵称" value={userName} change={(userName) => updateProfile({ userName })} />
        </Row>
        <Row title="我的头像">
          <ProfileImage />
          <Upload
            label="上传头像"
            className={s.secondary}
            change={(userAvatar) => updateProfile({ userAvatar })}
          >
            上传头像
          </Upload>
        </Row>
        <div className={s.faces} role="group" aria-label="选择预设头像">
          {PRESET_AVATARS.map((face) => (
            <button
              key={face}
              aria-pressed={userAvatar === face}
              onClick={() => updateProfile({ userAvatar: face })}
            >
              {face}
            </button>
          ))}
        </div>
        <Row title="我的生日" hint={birthdayHint}>
          <BirthdayPicker month={month} day={day} setDate={setDate} />
        </Row>
      </Group>
      <FamilyPassport />
      <Group title="桌宠资料">
        <Row title="桌宠昵称" hint="聊天时会使用这个名字">
          <div className={s.petNameControl}>
            <NameInput key={petName} label="桌宠昵称" value={petName} change={(petName) => updateProfile({ petName })} />
            {defaultPetName && (
              <button
                type="button"
                className={s.secondary}
                aria-label="使用当前伙伴默认称呼"
                onClick={() => updateProfile({ petName: defaultPetName })}
              >
                用「{defaultPetName}」
              </button>
            )}
          </div>
        </Row>
        <Row title="当前形象">
          <img className={s.smallPet} src={image} alt={petName} />
          <a className={s.link} href="#shirt">
            更换形象
            <Icon name="right" size={14} />
          </a>
        </Row>
      </Group>
      <ConfirmButton
        className={s.secondary}
        question="恢复默认昵称和个人头像，并清除生日？"
        confirm="恢复"
        onConfirm={() => {
          setDraftMonth(0);
          updateProfile({ userName: "主人", birthday: undefined, userAvatar: "🦊", petName: "Aeri" });
        }}
      >
        恢复默认资料
      </ConfirmButton>
    </>
  );
}
