"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  chatKey,
  loadChat,
  loadChatRemote,
  openingLines,
  presidentChips,
  presidentMood,
  presidentReply,
  presidentReplyAsync,
  saveChat,
  type PresMsg,
} from "@/lib/football/presidentTalk";
import { MOOD_AR, type PresFacts, type PresReply } from "@/lib/football/presidentLines";
import "./president-talk.css";

type Props = { facts: PresFacts; userId: string; clubId: string; onClose: () => void };

/**
 * The president's office as a conversation: he is already sitting there, you
 * answer him, and everything he says comes from the save you are playing.
 * The thread is kept on this device and copied up with the rest of the manager's
 * settings, so it is still there when the page is opened again.
 */
export default function PresidentTalkPanel({ facts, userId, clubId, onClose }: Props) {
  const key = useMemo(() => chatKey(userId, clubId), [userId, clubId]);
  const [msgs, setMsgs] = useState<PresMsg[]>([]);
  const [chips, setChips] = useState<string[]>([]);
  const [mood, setMood] = useState(() => presidentMood(facts));
  const [typing, setTyping] = useState(false);
  const [draft, setDraft] = useState("");
  const [ready, setReady] = useState(false);

  const seq = useRef(0);
  const run = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const factsRef = useRef(facts);
  factsRef.current = facts;
  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;
  const closed = useRef(false);

  const push = useCallback((from: PresMsg["from"], text: string) => {
    seq.current += 1;
    const at = Date.now();
    setMsgs((list) => [...list, { id: seq.current, from, text, at }].slice(-60));
  }, []);

  /** he types for a moment, then the line lands */
  const say = useCallback(
    (lines: string[], then: string[]) => {
      const mine = ++run.current;
      setChips([]);
      /* nothing to say is not "still typing": the dots used to run for ever because the last
         line that would have stopped them was never scheduled */
      if (!lines.length) {
        setTyping(false);
        setChips(then);
        return;
      }
      setTyping(true);
      let wait = 260;
      lines.forEach((line, i) => {
        wait += Math.min(1250, 320 + line.length * 14);
        window.setTimeout(() => {
          if (closed.current || run.current !== mine) return;
          push("pres", line);
          if (i === lines.length - 1) {
            setTyping(false);
            setChips(then);
          }
        }, wait);
      });
    },
    [push]
  );

  // the thread he already had, or the first thing the president says
  useEffect(() => {
    let alive = true;
    closed.current = false;
    const saved = loadChat(key);
    if (saved.length) {
      seq.current = saved.reduce((n, m) => Math.max(n, m.id), 0);
      setMsgs(saved);
      setChips(presidentChips(factsRef.current, ""));
      setReady(true);
      return () => { alive = false; };
    }
    void (async () => {
      const remote = await loadChatRemote(key);
      if (!alive) return;
      if (remote && remote.length) {
        seq.current = remote.reduce((n, m) => Math.max(n, m.id), 0);
        setMsgs(remote);
        setChips(presidentChips(factsRef.current, ""));
        setReady(true);
        return;
      }
      setReady(true);
      const first = factsRef.current;
      say(openingLines(first, false), presidentChips(first, ""));
      setMood(presidentMood(first));
    })();
    return () => { alive = false; closed.current = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // remember every line on this device and in the manager's saved settings
  useEffect(() => {
    if (!ready || !msgs.length) return;
    const id = window.setTimeout(() => saveChat(key, msgs), 400);
    return () => window.clearTimeout(id);
  }, [msgs, key, ready]);

  useEffect(() => {
    const el = log.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [msgs, typing]);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function send(text: string) {
    const said = text.trim();
    if (!said || typing) return;
    const mine = factsRef.current;
    const turn = msgs.filter((m) => m.from === "me").length + 1;
    // the server answers when the project has a model key, and says so at once when it has none
    const history = [...msgsRef.current, { id: -1, from: "me" as const, text: said, at: Date.now() }];
    push("me", said);
    setDraft("");
    setTyping(true);
    setChips([]);
    let reply: PresReply;
    try {
      reply = await presidentReplyAsync(said, mine, turn, history);
    } catch {
      // the route or the network let go: he still answers, from the save
      reply = presidentReply(said, mine, turn);
    }
    if (closed.current) return;
    setMood(reply.mood);
    say(reply.lines, presidentChips(mine, reply.intent));
  }

  const lastMood = typing ? mood : mood;

  return (
    <div className="ptx-backdrop" onClick={onClose} role="presentation">
      <section
        className={`ptx ptx-${lastMood}`}
        role="dialog"
        aria-modal="true"
        aria-label={`محادثة مع ${facts.president}، رئيس ${facts.club}`}
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <header className="ptx-head">
          <span className="ptx-face" aria-hidden="true">
            <img src="/images/president-static.webp" alt="" />
          </span>
          <span className="ptx-who">
            <b>{facts.president}</b>
            <small>
              رئيس {facts.club}
              <i className="ptx-dot" aria-hidden="true" />
              <em className={`ptx-mood is-${lastMood}`}>{MOOD_AR[lastMood]}</em>
            </small>
          </span>
          <button type="button" className="ptx-close" onClick={onClose} aria-label="اقفل المحادثة">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="ptx-log" ref={log} role="log" aria-live="polite" aria-relevant="additions">
          {msgs.map((m) => (
            <p key={m.id} className={`ptx-msg ptx-${m.from}`} dir="auto">
              {m.text}
            </p>
          ))}
          {typing && (
            <p className="ptx-msg ptx-pres ptx-typing" aria-label="الرئيس بيكتب">
              <i /><i /><i />
            </p>
          )}
        </div>

        {chips.length > 0 && !typing && (
          <div className="ptx-chips">
            {chips.map((c) => (
              <button key={c} type="button" onClick={() => void send(c)}>
                {c}
              </button>
            ))}
          </div>
        )}

        <form
          className="ptx-form"
          onSubmit={(e) => {
            e.preventDefault();
            void send(draft);
          }}
        >
          <input
            ref={input}
            className="ptx-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="اكتب للرئيس..."
            aria-label="اكتب رسالتك للرئيس"
            maxLength={240}
            enterKeyHint="send"
            autoComplete="off"
            dir="auto"
          />
          <button type="submit" className="ptx-send" disabled={!draft.trim() || typing} aria-label="إرسال">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M20 12L4 4l3.2 8L4 20z" fill="currentColor" />
            </svg>
          </button>
        </form>
      </section>
    </div>
  );
}
