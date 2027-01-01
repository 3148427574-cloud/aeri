import { useDecorStore, useFamilyJournals } from "../../stores/useDecorStore";
import { useProfileStore } from "../../stores/useProfileStore";
import { accessories } from "../../systems/companion/accessories";
import { buildFamilyPassport } from "../../systems/companion/passport";
import { keepsakes } from "../../systems/companion/wishes";
import { avatars } from "../pet/avatars";
import Keepsake from "../pet/Keepsake";
import FamilyPortrait from "./FamilyPortrait";
import s from "./FamilyPassport.module.css";
import studio from "./Studio.module.css";

export default function FamilyPassport() {
  const { petAvatar, updateProfile } = useProfileStore();
  const decor = useDecorStore((state) => state.data);
  const journals = useFamilyJournals();
  const passport = buildFamilyPassport({ activeAvatar: petAvatar, ...journals, decor });
  const { members, totals } = passport;
  return (
    <section className={s.passport} aria-label="五宠陪伴总览">
      <div className={studio.sectionHead}>
        <h2>五宠陪伴总览</h2>
        <FamilyPortrait data={passport} />
      </div>
      <dl className={s.totals}>
        <div><dt>累计成长点</dt><dd>{totals.totalPoints}</dd></div>
        <div><dt>累计专注</dt><dd>{totals.totalFocusMinutes} <small>分钟</small></dd></div>
        <div><dt>像素纪念物</dt><dd>{totals.totalKeepsakes} <small>/ 15</small></dd></div>
        <div><dt>可用暖星</dt><dd>{totals.availableStars}</dd></div>
      </dl>
      <div className={s.family}>
        {members.map(({ pet, species, stageLabel, persona, days, keepsakesCount, wearing, active }) => (
          <article key={pet} aria-label={species} className={s.member} data-active={active}>
            <div className={s.identity}>
              <img src={avatars.find((a) => a.id === pet)!.image} alt="" />
              <div>
                <strong>{species}</strong><span>{stageLabel}</span>
                <div>{persona}</div>
              </div>
            </div>
            <div className={s.detail}>
              <span>相伴 {days} 天</span>
              {wearing && <span title="正在穿戴">{accessories[wearing].name}</span>}
            </div>
            <div className={s.footer}>
              <div className={s.collection} role="group" aria-label={`纪念物 ${keepsakesCount}/3`}>
                {keepsakes[pet].map((name, i) =>
                  journals.growths[pet].data.wish?.counts[i] ? (
                    <span key={name} title={name}><Keepsake pet={pet} index={i} size={16} /></span>
                  ) : <i key={name} aria-hidden="true" />,
                )}
                {keepsakesCount}/3
              </div>
              <button
                type="button"
                aria-pressed={active}
                aria-disabled={active}
                onClick={() => !active && updateProfile({ petAvatar: pet })}
              >
                {active ? "当前陪伴中" : "换它陪伴"}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
