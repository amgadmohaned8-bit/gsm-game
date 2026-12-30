"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import type { Progress } from "@/lib/football/badges";
import "./manager-profile.css";
import ManagerPhoto from "./ManagerPhoto";

export type ManagerStat = { value: string | number; label: string };

type Props = {
  name: string;
  face?: string | null;
  clubName?: string;
  clubLogo?: string;
  leagueName?: string;
  leagueCountry?: string;
  seasonText?: string;
  level: number;
  levelPct: number;
  doneCount: number;
  totalCount: number;
  boostPct: number;
  stats: ManagerStat[];
  next: Progress[];
  recent: Progress[];
  note?: string;
  friends?: ReactNode;
  draft: string;
  busy: boolean;
  dirty: boolean;
  onDraft: (value: string) => void;
  onSave: () => void;
  onPickFile: (file?: File) => void;
  onBack: () => void;
};

const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/** A picture, or nothing when there is none: the letters stand in for it. */
function Picture({ src, className, alt = "" }: { src?: string | null; className: string; alt?: string }) {
  if (!src) return null;
  /* a photo stored while the bucket was public now comes through the signed route */
  return <ManagerPhoto value={src} className={className} alt={alt} />;
}

/**
 * The manager profile, broadcast look: the name and the record on one card,
 * the coach level ring, the six numbers, then achievements, friends and the
 * edit form. The page owns loading and saving; this owns the screen.
 */
export default function ManagerView({
  name, face, clubName, clubLogo, leagueName, leagueCountry, seasonText,
  level, levelPct, doneCount, totalCount, boostPct, stats, next, recent, note,
  friends, draft, busy, dirty, onDraft, onSave, onPickFile, onBack,
}: Props) {
  return (
    <main className="mpf">
      <div className="mpf-bg" aria-hidden="true" />
      <div className="mpf-shade" aria-hidden="true" />

      <header className="mpf-top">
        <button type="button" className="mpf-back" onClick={onBack} aria-label="Go back">
          <Icon name="arrow-left" size={20} />
        </button>
        <div className="mpf-id">
          <span className="mpf-kicker">Manager profile</span>
          <span className="mpf-sub">{seasonText ?? ""}</span>
        </div>
        <GameMenu />
      </header>

      <div className="mpf-wrap">
        {/* the card: who he is, where he is, how far he has come */}
        <section className="mpf-hero">
          <div className="mpf-face">
            <Picture src={face} className="mpf-face-img" />
            {face ? null : <span>{name.slice(0, 1).toUpperCase()}</span>}
            <button type="button" className="mpf-pen" onClick={() => go("mpf-edit")} aria-label="Edit your photo and name">
              <Icon name="pen" size={14} />
            </button>
          </div>

          <div className="mpf-who">
            <h1>{name}</h1>
            <div className="mpf-club">
              <Picture src={clubLogo} className="mpf-club-logo" />
              <span>
                <b>{clubName || "No club"}</b>
                <small>{leagueName}{leagueCountry ? ` · ${leagueCountry}` : ""}</small>
              </span>
            </div>
          </div>

          <Link href="/game/achievements" className="mpf-level" aria-label={`Coach level ${level}. Open achievements`}>
            <span className="mpf-ring">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle cx="60" cy="60" r="52" className="bg" />
                <circle cx="60" cy="60" r="52" className="fg" strokeDasharray={`${(levelPct / 100) * 326.7} 326.7`} />
              </svg>
              <b>{level}</b>
            </span>
            <span className="mpf-lv">
              <small>Coach level</small>
              <em>{doneCount} of {totalCount} achievements</em>
              <em>training +{boostPct}%</em>
            </span>
          </Link>
        </section>

        {/* the record */}
        <ul className="mpf-stats" id="mgr-history">
          {stats.map((s) => (
            <li key={s.label}><b>{s.value}</b><span>{s.label}</span></li>
          ))}
        </ul>

        <nav className="mpf-nav" aria-label="Sections">
          <button type="button" onClick={() => go("mpf-ach")}>Achievements</button>
          <button type="button" onClick={() => go("mpf-friends")}>Friends</button>
          <button type="button" onClick={() => go("mpf-edit")}>Edit profile</button>
        </nav>

        {note ? <p className="mpf-note" role="status">{note}</p> : null}

        <section id="mpf-ach" className="mpf-sec">
          <header className="mpf-sh">
            <div><span className="mpf-kicker">Earn coach levels</span><h2>Achievements</h2></div>
            <Link href="/game/achievements" className="mpf-more">See all {totalCount} <Icon name="arrow-right" size={14} /></Link>
          </header>
          <div className="mpf-ach">
            <div className="mpf-panel">
              <h3>Next up</h3>
              <ul className="mpf-next">
                {next.map((r) => (
                  <li key={r.id} className={`t-${r.tier}`}>
                    <span className="mpf-ico" aria-hidden="true">{r.icon}</span>
                    <span className="mpf-nx">
                      <strong>{r.name}</strong>
                      <small>{r.desc}</small>
                      <i><em style={{ width: `${Math.round(r.ratio * 100)}%` }} /></i>
                    </span>
                    <b>{r.value}<i>/{r.target}</i></b>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mpf-panel">
              <h3>Your best</h3>
              <ul className="mpf-medals">
                {recent.length
                  ? recent.map((r) => <li key={r.id} className={`t-${r.tier}`} title={`${r.name}: ${r.desc}`}><span>{r.icon}</span></li>)
                  : <li className="mpf-empty">Nothing unlocked yet.</li>}
              </ul>
            </div>
          </div>
        </section>

        <section id="mpf-friends" className="mpf-sec">
          <header className="mpf-sh"><div><span className="mpf-kicker">Play together</span><h2>Friends</h2></div></header>
          <div className="mpf-panel mpf-friends">{friends}</div>
        </section>

        <section id="mpf-edit" className="mpf-sec">
          <header className="mpf-sh"><div><span className="mpf-kicker">Your details</span><h2>Edit profile</h2></div></header>
          <div className="mpf-panel mpf-edit">
            <label className="mpf-photo">
              <Picture src={face} className="mpf-photo-img" alt="Your photo" />
              {face ? null : <span>{name.slice(0, 1).toUpperCase()}</span>}
              <i><Icon name="upload" size={14} /> Change</i>
              <input type="file" accept="image/*" onChange={(e) => onPickFile(e.target.files?.[0])} />
            </label>
            <div className="mpf-field">
              <label htmlFor="mpf-name">Manager name</label>
              <input id="mpf-name" value={draft} maxLength={40} onChange={(e) => onDraft(e.target.value)} />
              <button type="button" className="mpf-btn" onClick={onSave} disabled={busy || !dirty}>
                {busy ? "Saving..." : "Save changes"}
              </button>
              <small>Your name and photo show to your friends and in rooms.</small>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
