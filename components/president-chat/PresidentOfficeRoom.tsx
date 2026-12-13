"use client";

import { useEffect, useRef } from "react";
import "./president-office-room.css";

type Props = {
  president: string;
  club: string;
  crest?: string;
  /** what the room says about the club right now, "المركز 4 · 35 نقطة" */
  status: string;
  /** he has talked before: the door says "continue", not "start" */
  returning: boolean;
  onTalk: () => void;
  onLeave: () => void;
};

/**
 * Walking into the office: the room he keeps, with the president behind his desk.
 * The desk plate carries the club, the trophies are on the wall behind him, and
 * tapping the man himself is what starts the conversation. The door back to the
 * hub is always in the corner.
 */
export default function PresidentOfficeRoom({ president, club, crest, status, returning, onTalk, onLeave }: Props) {
  const talk = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onLeave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onLeave]);

  return (
    <div className="por" role="dialog" aria-modal="true" aria-label={`مكتب ${president}، رئيس ${club}`}>
      <div className="por-room" aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="por-photo" src="/images/president-static.webp" alt="" draggable={false} />
        <span className="por-lamp" />
        <span className="por-shade" />
        <span className="por-grain" />
      </div>

      <header className="por-top">
        <button type="button" className="por-back" onClick={onLeave} aria-label="ارجع للرئيسية">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M14 6l-6 6 6 6" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>الرئيسية</span>
        </button>
        <span className="por-kicker">
          <i aria-hidden="true" />
          مكتب الرئيس
        </span>
      </header>

      {/* the man in the room: the one thing in here you can touch */}
      <button
        ref={talk}
        type="button"
        className="por-subject"
        onClick={onTalk}
        aria-label={`اتكلم مع ${president}`}
      >
        <span className="por-ring" aria-hidden="true" />
      </button>

      <div className="por-desk">
        <div className="por-plate">
          <span className="por-plate-crest">
            {crest ? <img src={crest} alt="" /> : <i aria-hidden="true" />}
          </span>
          <span className="por-plate-txt">
            <b>{president}</b>
            <small>{club}</small>
          </span>
        </div>
        {/* the way in sits down on the desk with him, never across his face */}
        <button type="button" className="por-say" onClick={onTalk}>
          <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
            <path d="M4 5.5h16v10H9.6L4 19.5z" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
          </svg>
          {returning ? "كمّل الكلام" : "اتكلم"}
        </button>
        <p className="por-hint">{status}</p>
      </div>
    </div>
  );
}
