"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CHAT_MOOD_LABEL, opening, reply, understand, type ChatCtx, type ChatMood, type Choice, type Turn } from "@/lib/football/presidentChat";
import "./presidentchat.css";

type Msg = { id: number; from: "pres" | "me"; text: string };

type Props = { ctx: ChatCtx; onClose: () => void };

/** A conversation with the president: he talks first, you answer with the suggested replies or type your own. */
export default function PresidentChat({ ctx, onClose }: Props) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [replies, setReplies] = useState<Choice[]>([]);
  const [mood, setMood] = useState<ChatMood>("normal");
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  const seq = useRef(0);
  const run = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const ctxRef = useRef(ctx);
  ctxRef.current = ctx;

  const push = useCallback((from: Msg["from"], t: string) => {
    seq.current += 1;
    setMsgs((m) => [...m, { id: seq.current, from, text: t }].slice(-30));
  }, []);

  /** he "types" each line for a moment, then it appears */
  const say = useCallback((turn: Turn) => {
    const mine = ++run.current;
    setReplies([]);
    setTyping(true);
    setMood(turn.mood);
    let delay = 0;
    turn.lines.forEach((line, i) => {
      delay += Math.min(1400, 450 + line.length * 18);
      window.setTimeout(() => {
        if (run.current !== mine) return;
        push("pres", line);
        if (i === turn.lines.length - 1) { setTyping(false); setReplies(turn.replies); }
      }, delay);
    });
  }, [push]);

  useEffect(() => {
    say(opening(ctxRef.current));
    return () => { run.current += 1; };
  }, [say]);

  useEffect(() => {
    const el = box.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  function choose(c: Choice) {
    if (typing) return;
    push("me", c.label);
    say(reply(c.id, ctxRef.current));
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t || typing) return;
    setText("");
    push("me", t);
    say(reply(understand(t), ctxRef.current));
  }

  return (
    <section className={`pc pc-${mood}`} aria-label={`محادثة مع ${ctx.president}`}>
      <header className="pc-head">
        <div>
          <strong>{ctx.president}</strong>
          <small>رئيس {ctx.club} · <span className="pc-mood">{CHAT_MOOD_LABEL[mood]}</span></small>
        </div>
        <button type="button" className="pc-close" onClick={onClose} aria-label="إغلاق المحادثة">×</button>
      </header>

      <div className="pc-log" ref={box} role="log" aria-live="polite">
        {msgs.map((m) => (
          <p key={m.id} className={`pc-msg pc-${m.from}`} dir="auto">{m.text}</p>
        ))}
        {typing && <p className="pc-msg pc-pres pc-typing" aria-label="الرئيس بيكتب"><i /><i /><i /></p>}
      </div>

      {replies.length > 0 && (
        <div className="pc-replies">
          {replies.map((r) => (
            <button key={r.id} type="button" onClick={() => choose(r)}>{r.label}</button>
          ))}
        </div>
      )}

      <form className="pc-form" onSubmit={send}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="اكتب للرئيس..."
          maxLength={120}
          aria-label="اكتب رسالتك للرئيس"
          enterKeyHint="send"
          autoComplete="off"
        />
        <button type="submit" disabled={!text.trim() || typing}>إرسال</button>
      </form>
    </section>
  );
}
