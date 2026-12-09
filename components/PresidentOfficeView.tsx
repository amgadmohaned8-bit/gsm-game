"use client";

import Link from "next/link";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import "./president-office.css";

type Stage = "start" | "middle" | "end";

type Props = {
  /** the club he runs, and its crest for the lit circle on the wall */
  clubName: string;
  crest?: string;
  /** where he sits in the league, 1 is top */
  position: number | null;
  /** the last round that was played */
  matchday: number | null;
  /** his side first: "1 - 0" */
  lastScore: string | null;
  stage: Stage;
  seasonText?: string;
  onBack: () => void;
  onTalk: () => void;
  onResign: () => void;
};

const stageText: Record<Stage, string> = {
  start: "البداية",
  middle: "منتصف الموسم",
  end: "المرحلة الأخيرة",
};

/**
 * The president's office, as it looks: his photograph fills the screen and the
 * club's numbers sit on it in one navy panel. The page owns the season, the
 * chat with the president and the resignation.
 */
export default function PresidentOfficeView({ clubName, crest, position, matchday, lastScore, stage, seasonText, onBack, onTalk, onResign }: Props) {
  return (
    <main className="pof">
      {/* the whole room is the button: tap the president and he talks */}
      <button type="button" className="pof-scene" onClick={onTalk} aria-label="كلّم الرئيس">
        <span className="pof-pic">
          <picture>
            <source media="(orientation: landscape)" srcSet="/images/president-landscape.webp" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="pof-photo" src="/images/president-static.webp" alt="" draggable={false} />
          </picture>
        </span>
      </button>
      <div className="pof-shade" aria-hidden="true" />

      <header className="pof-top">
        <GameMenu />
        <button type="button" className="pof-back" onClick={onBack} aria-label="Go back">
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="pof-id">
          <span className="pof-kicker">{seasonText ? `${seasonText} · President's office` : "President's office"}</span>
          <h1 className="pof-name">{clubName}</h1>
        </div>
        <Link href="/game/manager" className="pof-plus" aria-label="الملف الشخصي ومهام الإدارة" title="الملف الشخصي ومهام الإدارة">+</Link>
      </header>

      <section className="pof-card" aria-label="ملخص النادي">
        <div className="pof-card-head">
          <h2 className="pof-office">مكتبك</h2>
          <span className="pof-who">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {crest && <span className="pof-plate"><img className="pof-crest" src={crest} alt="" draggable={false} /></span>}
            <span className="pof-club">{clubName}</span>
          </span>
        </div>
        <dl className="pof-stats">
          <div className="pof-stat">
            <dt>الجولة</dt>
            <dd>{matchday ?? "—"}</dd>
          </div>
          <div className="pof-stat is-quiet">
            <dt>مرحلة الموسم</dt>
            <dd>{stageText[stage]}</dd>
          </div>
          <div className="pof-stat">
            <dt>آخر مباراة</dt>
            <dd>{lastScore ?? "لسه ما لعبتش"}</dd>
          </div>
          <div className="pof-stat">
            <dt>ترتيب الدوري</dt>
            <dd>{position ? <><small>#</small>{position}</> : "—"}</dd>
          </div>
        </dl>
      </section>

      <div className="pof-actions">
        <button type="button" className="pof-talk" onClick={onTalk}>كلّم الرئيس</button>
        <button type="button" className="pof-quit" onClick={onResign}>
          <Icon name="logout" size={14} />
          تقديم الاستقالة
        </button>
      </div>
    </main>
  );
}
