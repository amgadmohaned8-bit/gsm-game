"use client";

/**
 * The room's chat: what the managers of one room say to each other, and what they say about each
 * other's results. One stream, one composer.
 *
 * A message is either plain talk in the room or a comment on one match of the room's season. The
 * comment is the same row with the match named on it (supabase/083), so both are read in one place
 * and neither needs a screen of its own.
 *
 * Nothing here can change a result: this page only reads results and writes messages.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import GameMenu from "@/components/GameMenu";
import Icon from "@/components/Icon";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { clubNameAr } from "@/lib/football/egyptAr";
import { myRoom, type RoomMember } from "@/lib/football/rooms";
import { seasonLabel } from "@/lib/football/season";
import {
  deleteMessage,
  loadMessages,
  loadRoomResults,
  markRoomRead,
  readMark,
  sendMessage,
  type RoomMessage,
  type RoomResult,
} from "@/lib/football/roomChat";
import {
  canSend,
  cleanBody,
  clockOf,
  dayKey,
  dayLabel,
  firstUnreadId,
  fixtureKey,
  MAX_BODY,
  rowFixture,
  type FixtureRef,
} from "@/lib/football/roomChatRules";
import "./room.css";
import "@/app/game/scale.css";

const clubOf = (id: string | null | undefined) => (id ? clubs.find((c) => c.id === id) : undefined);
const clubLabel = (id: string) => {
  const c = clubOf(id);
  return c ? clubNameAr(id, c.name) : id;
};
const clubCrest = (id: string) => clubOf(id)?.logo ?? "";

const NO_ROOM = "انت مش في روم دلوقتي. الروم بيتعمل من صفحة البطولات، وبعدين تبعت الكود لصحابك.";
const OFFLINE = "الشات مش شغال دلوقتي. باقي الروم زي ما هو، وجرب تاني بعد شوية.";
const FAILED = "الرسالة مبعتتش. جرب تاني.";

/** the room this screen draws: myRoom's own answer, so the two can never disagree */
type Room = NonNullable<Awaited<ReturnType<typeof myRoom>>>;

export default function RoomChatPage() {
  const router = useRouter();

  const [phase, setPhase] = useState<"loading" | "ready" | "no-room" | "signed-out">("loading");
  const [me, setMe] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [results, setResults] = useState<RoomResult[]>([]);
  /** where the read mark stood when he opened the room: the "new" line stays put for this visit */
  const [visitMark, setVisitMark] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [target, setTarget] = useState<FixtureRef | null>(null);
  const [note, setNote] = useState("");
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);

  const thread = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const roomId = room?.id ?? null;

  const nameOf = useCallback(
    (member: RoomMember | undefined) => member?.name?.trim() || "مدرب",
    []
  );

  /* ---------- reading ---------- */

  const first = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) {
      setPhase("signed-out");
      router.replace("/");
      return;
    }
    const userId = auth.user.id;
    setMe(userId);

    const { data: contract } = await supabase
      .from("manager_contracts")
      .select("room_id")
      .eq("user_id", userId)
      .maybeSingle();
    const id = (contract as { room_id?: string | null } | null)?.room_id ?? null;
    if (!id) {
      setPhase("no-room");
      return;
    }

    const info = await myRoom(supabase, id);
    if (!info) {
      setPhase("no-room");
      return;
    }
    setRoom(info);

    const [mark, rows, played] = await Promise.all([
      readMark(supabase, userId, id),
      loadMessages(supabase, id).catch(() => {
        setOffline(true);
        return [] as RoomMessage[];
      }),
      loadRoomResults(supabase, id, info.season, info.members.map((m) => m.club_id)),
    ]);
    setVisitMark(mark);
    setMessages(rows);
    setResults(played);
    setPhase("ready");
    // what he has just been shown is read: the mark moves up, the "new" line stays where it was
    if (rows.length) void markRoomRead(supabase, userId, id);
  }, [router]);

  useEffect(() => {
    void first();
  }, [first]);

  /* a new message from a friend shows up without a reload, and only while the room is on screen */
  useEffect(() => {
    if (phase !== "ready" || !roomId || !me) return;
    let off = false;
    const tick = async () => {
      if (document.hidden) return;
      try {
        const rows = await loadMessages(supabase, roomId);
        if (off) return;
        setMessages(rows);
        if (!document.hidden) void markRoomRead(supabase, me, roomId);
      } catch {
        /* a poll that fails leaves the thread as it is */
      }
    };
    const timer = window.setInterval(() => void tick(), 15_000);
    const back = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      off = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [phase, roomId, me]);

  /* the thread opens at the bottom, where the newest message is: the page itself is the scroller
     (.gsm-teal > main), so the bottom is the end of the column, not of the thread element */
  const toBottom = useCallback(() => {
    const el = thread.current;
    if (!el) return;
    const scroller = el.closest("main") ?? el;
    scroller.scrollTop = scroller.scrollHeight;
  }, []);
  useEffect(() => {
    if (phase === "ready") toBottom();
  }, [phase, toBottom]);

  /* ---------- writing ---------- */

  async function send() {
    if (!roomId || !me || busy) return;
    const body = cleanBody(draft);
    if (!body) return;
    setBusy(true);
    setNote("");
    const problem = await sendMessage(supabase, { roomId, me, body, fixture: target });
    setBusy(false);
    if (problem === "missing") {
      setOffline(true);
      setNote(OFFLINE);
      return;
    }
    if (problem) {
      setNote(problem === "empty" ? "" : FAILED);
      return;
    }
    setDraft("");
    setTarget(null);
    try {
      const rows = await loadMessages(supabase, roomId);
      setMessages(rows);
      toBottom();
      void markRoomRead(supabase, me, roomId);
    } catch {
      /* the message landed; the thread catches up on the next poll */
    }
  }

  async function remove(id: string) {
    setConfirming(null);
    const ok = await deleteMessage(supabase, id);
    if (!ok) {
      setNote(FAILED);
      return;
    }
    setMessages((list) => list.filter((m) => m.id !== id));
  }

  function comment(result: RoomResult) {
    setTarget({ season: result.season, matchday: result.matchday, home_club: result.home_club, away_club: result.away_club });
    setNote("");
    box.current?.focus();
  }

  /* ---------- the thread, grouped by day ---------- */

  const newestUnread = useMemo(() => firstUnreadId(messages, me, visitMark), [messages, me, visitMark]);
  const scoreOf = useMemo(() => {
    const map = new Map<string, RoomResult>();
    for (const r of results) map.set(fixtureKey(r), r);
    return map;
  }, [results]);
  const commentsOn = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of messages) {
      const key = fixtureKey(rowFixture(m));
      if (key) map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [messages]);

  const memberOf = useCallback(
    (userId: string) => room?.members.find((m) => m.user_id === userId),
    [room]
  );

  const targetScore = target ? scoreOf.get(fixtureKey(target)) : undefined;
  const targetLabel = target
    ? `${clubLabel(target.home_club)} ${targetScore ? `${targetScore.home_score}-${targetScore.away_score}` : "×"} ${clubLabel(target.away_club)}`
    : "";

  if (phase === "loading") {
    return (
      <main className="rc" dir="rtl" lang="ar">
        <div className="rc-boot" aria-hidden="true" />
      </main>
    );
  }

  if (phase === "signed-out") return null;

  if (phase === "no-room") {
    return (
      <main className="rc" dir="rtl" lang="ar">
        <header className="rc-top">
          <GameMenu />
          <div className="rc-head">
            <h1>شات الروم</h1>
          </div>
        </header>
        <section className="rc-empty-room">
          <Icon name="chat" size={34} />
          <p>{NO_ROOM}</p>
          <button type="button" className="rc-go" onClick={() => router.push("/game/leagues")}>
            البطولات
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="rc" dir="rtl" lang="ar">
      <header className="rc-top">
        <GameMenu />
        <div className="rc-head">
          <h1>شات الروم</h1>
          <p>
            {room ? `${seasonLabel(room.season)} · كود ${room.code} · ${room.members.length} مدرب` : ""}
          </p>
        </div>
      </header>

      {room && room.members.length > 0 && (
        <ul className="rc-members" aria-label="مدربين الروم">
          {room.members.map((m) => {
            const c = clubOf(m.club_id);
            return (
              <li key={m.user_id} className={m.user_id === me ? "is-me" : ""}>
                {m.avatar ? (
                  <img src={m.avatar} alt="" />
                ) : (
                  <span className="rc-initial">{(nameOf(m) || "م").slice(0, 1)}</span>
                )}
                <b>{m.user_id === me ? "انت" : nameOf(m)}</b>
                <small>{c ? clubNameAr(c.id, c.name) : m.club_id}</small>
              </li>
            );
          })}
        </ul>
      )}

      {results.length > 0 && (
        <section className="rc-results" aria-label="علّق على نتيجة">
          <h2>علّق على نتيجة</h2>
          <div className="rc-results-row">
            {results.map((r) => {
              const key = fixtureKey(r);
              const on = target ? fixtureKey(target) === key : false;
              const count = commentsOn.get(key) ?? 0;
              return (
                <button
                  key={key}
                  type="button"
                  className={`rc-result${on ? " is-on" : ""}`}
                  onClick={() => comment(r)}
                  aria-pressed={on}
                  aria-label={`${clubLabel(r.home_club)} ${r.home_score} ${clubLabel(r.away_club)} ${r.away_score}، الجولة ${r.matchday}`}
                >
                  <span className="rc-result-clubs">
                    {clubCrest(r.home_club) && <img src={clubCrest(r.home_club)} alt="" />}
                    <em>{clubLabel(r.home_club)}</em>
                    <b>
                      {r.home_score}-{r.away_score}
                    </b>
                    <em>{clubLabel(r.away_club)}</em>
                    {clubCrest(r.away_club) && <img src={clubCrest(r.away_club)} alt="" />}
                  </span>
                  <span className="rc-result-meta">
                    الجولة {r.matchday}
                    {count > 0 ? ` · ${count} تعليق` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="rc-thread" ref={thread} role="log" aria-live="polite" aria-label="كلام الروم">
        {offline && <p className="rc-off">{OFFLINE}</p>}
        {!offline && messages.length === 0 && <p className="rc-none">لسه محدش كتب حاجة. ابدأ انت.</p>}

        {messages.map((m, i) => {
          const mine = m.user_id === me;
          const fixture = rowFixture(m);
          const score = fixture ? scoreOf.get(fixtureKey(fixture)) : undefined;
          const day = dayKey(m.created_at);
          const newDay = i === 0 || dayKey(messages[i - 1].created_at) !== day;
          const member = memberOf(m.user_id);
          const canDelete = mine || room?.owner_id === me;
          return (
            <div key={m.id} className="rc-block">
              {newDay && (
                <p className="rc-day">
                  <span>{dayLabel(m.created_at)}</span>
                </p>
              )}
              {m.id === newestUnread && <p className="rc-new">جديد</p>}
              <article className={`rc-msg${mine ? " is-mine" : ""}`}>
                {!mine && (
                  <span className="rc-face" aria-hidden="true">
                    {member?.avatar ? <img src={member.avatar} alt="" /> : (nameOf(member) || "م").slice(0, 1)}
                  </span>
                )}
                <div className="rc-bubble">
                  <header>
                    <b>{mine ? "انت" : nameOf(member)}</b>
                    <time dateTime={m.created_at}>{clockOf(m.created_at)}</time>
                    {canDelete && (
                      confirming === m.id ? (
                        <span className="rc-ask">
                          <button type="button" onClick={() => void remove(m.id)}>امسح</button>
                          <button type="button" className="is-ghost" onClick={() => setConfirming(null)}>لأ</button>
                        </span>
                      ) : (
                        <button type="button" className="rc-del" onClick={() => setConfirming(m.id)} aria-label="امسح الرسالة">
                          <Icon name="close" size={14} />
                        </button>
                      )
                    )}
                  </header>
                  {fixture && (
                    <div className="rc-on">
                      {clubCrest(fixture.home_club) && <img src={clubCrest(fixture.home_club)} alt="" />}
                      <em>{clubLabel(fixture.home_club)}</em>
                      <b>{score ? `${score.home_score}-${score.away_score}` : "×"}</b>
                      <em>{clubLabel(fixture.away_club)}</em>
                      {clubCrest(fixture.away_club) && <img src={clubCrest(fixture.away_club)} alt="" />}
                    </div>
                  )}
                  <p>{m.body}</p>
                </div>
              </article>
            </div>
          );
        })}
      </div>

      <form
        className="rc-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {target && (
          <div className="rc-target">
            <span>بتعلّق على: {targetLabel}</span>
            <button type="button" onClick={() => setTarget(null)} aria-label="الغي التعليق">
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
        <div className="rc-line">
          <textarea
            ref={box}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              if (note) setNote("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={MAX_BODY}
            disabled={offline}
            placeholder={offline ? "الشات مقفول دلوقتي" : target ? "اكتب تعليقك على النتيجة" : "اكتب في الروم"}
            aria-label="رسالتك"
          />
          <button type="submit" className="rc-send" disabled={offline || busy || !canSend(draft)}>
            ابعت
          </button>
        </div>
        <div className="rc-foot">
          <span className="rc-count" aria-hidden={draft.length === 0}>
            {draft.length > 0 ? `${cleanBody(draft).length}/${MAX_BODY}` : ""}
          </span>
          <span className="rc-note" role="status">
            {note}
          </span>
        </div>
      </form>
    </main>
  );
}
