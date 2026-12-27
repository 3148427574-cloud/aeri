import ConfirmButton from "../ConfirmButton";
import { useProfileStore, PRESET_AVATARS } from "../../stores/useProfileStore";
import { useAvatar } from "../pet/avatars";
import { Group, NameInput, ProfileImage, Row, Upload } from "./Controls";
import Icon from "./Icon";
import s from "./Studio.module.css";

export default function Profile() {
  const { userName, userAvatar, petName, updateProfile } = useProfileStore();
  const image = useAvatar();
  return (
    <>
      <Group title="我的资料">
        <Row title="聊天昵称">
          <NameInput label="聊天昵称" value={userName} change={(userName) => updateProfile({ userName })} />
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
        <div className={s.faces}>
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
      </Group>
      <Group title="桌宠资料">
        <Row title="桌宠昵称" hint="聊天时会使用这个名字">
          <NameInput label="桌宠昵称" value={petName} change={(petName) => updateProfile({ petName })} />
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
        question="恢复默认昵称和个人头像？"
        confirm="恢复"
        onConfirm={() => updateProfile({ userName: "主人", userAvatar: "🦊", petName: "Aeri" })}
      >
        恢复默认资料
      </ConfirmButton>
    </>
  );
}
