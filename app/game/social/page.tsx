"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { allClubs as clubs } from "@/lib/football/leagueClubs";
import { activeSeason } from "@/lib/football/season";
import { kitOf } from "@/lib/football/kits";
import { loadFeed, type Feed, type Post, type RoundTifos, type Slide, type Story } from "@/lib/football/social";
import type { StadiumSection, StadiumTifos } from "@/lib/stadiumTifo";
import type { Tone } from "@/lib/football/press";
import {
  activityFor, addComment, ago, deleteComment, deletePost, emptySocial, loadSocial, setLike, MAX_COMMENT,
  loadReactions, setPostLike, addPostComment,
  type RComment, type RPost, type RReaction, type PostReactions, type Social,
} from "@/lib/football/socialPosts";
import SocialArt from "@/components/SocialArt";
import SocialComposer from "@/components/SocialComposer";
import StoryViewer from "@/components/StoryViewer";
import Icon, { type IconName } from "@/components/Icon";
import GsmMark from "@/components/GsmMark";
import "./social.css";
import "@/app/game/scale.css";

/** what /api/stadium/round answers: the round, the club captures that exist, and the stands
    still to be rendered - the shape the page needs, without importing the server module */
type RoundManifest = {
  matchday: number;
  season: string;
  complete: boolean;
  clubs: {
    id: string;
    name: string;
    logo: string;
    colors: [string, string];
    hasTifo: boolean;
    capture: { section: StadiumSection; url: string } | null;
    need: { section: StadiumSection; tifo: { version: string; imageUrl: string | null; style: "cloth" | "cutout" } | null } | null;
  }[];
};

/**
 * Renders the stands this round is still missing and sends them to the server.
 *
 * One stadium mount, one frame per club, then the scene is thrown away. It runs behind a feed
 * that is already on screen, so a slow phone pays nothing visible for it, and every other
 * manager in the room gets the stored picture instead of rendering anything.
 */
async function captureStands(manifest: RoundManifest): Promise<boolean> {
  const missing = manifest.clubs.filter((club) => club.need);
  if (!missing.length) return false;
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2) return false;
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return false;
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:480px;height:320px;pointer-events:none;visibility:hidden";
  document.body.appendChild(host);
  let stored = false;
  try {
    const { mountStadiumDisplay } = await import("@/components/stadium/stadiumDisplayScene");
    const view = await new Promise<ReturnType<typeof mountStadiumDisplay> | null>((resolve) => {
      const timer = window.setTimeout(() => resolve(null), 20000);
      const scene = mountStadiumDisplay(host, {
        ready: () => { window.clearTimeout(timer); resolve(scene); },
        unavailable: () => { window.clearTimeout(timer); resolve(null); },
        artError: () => undefined,
      });
    });
    if (!view) return false;
    for (const club of missing) {
      const need = club.need!;
      const tifos: StadiumTifos = need.tifo
        ? { [need.section]: { section: need.section, version: need.tifo.version, imageUrl: need.tifo.imageUrl, updatedAt: new Date().toISOString(), style: need.tifo.style } }
        : {};
      view.update({ colors: club.colors, tifos, focus: need.section });
      // the camera settles and the print decodes before the frame is taken
      await new Promise((settle) => window.setTimeout(settle, 1400));
      const blob = await view.grab(need.section);
      if (!blob) continue;
      const sent = await fetch(`/api/stadium/round?matchday=${manifest.matchday}&club=${club.id}&section=${need.section}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/octet-stream" },
        body: blob,
      });
      if (sent.ok) stored = true;
    }
    view.destroy();
  } catch { /* the feed reads fine without the picture; the next open tries again */ }
  finally { host.remove(); }
  return stored;
}

const toneName: Record<Tone, string> = { confident: "Confident", humble: "Humble", fiery: "Fiery", calm: "Calm", silent: "No comment" };
/** which stand a capture was taken from, in the words the feed uses for it */
const STAND_NAME: Record<string, string> = { goal_end: "ورا المرمى", left_sideline: "المدرج الشمال", right_sideline: "المدرج اليمين" };
const nameOf = (id: string) => clubs.find((c) => c.id === id)?.name ?? id;
const logoOf = (id: string) => clubs.find((c) => c.id === id)?.logo ?? "";
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}K` : String(n));

type Mine = { liked: string[]; saved: string[]; comments: Record<string, string[]> };
/* a generated post nobody has reacted to yet still reads and writes the shared reactions */
const NO_REACTIONS: PostReactions = { likes: 0, liked: false, comments: [] };
const KEY = "gsm-social";
function readMine(): Mine {
  try { return { liked: [], saved: [], comments: {}, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; } catch { return { liked: [], saved: [], comments: {} }; }
}
function writeMine(m: Mine) { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private mode */ } }

const svg = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const Heart = ({ on }: { on: boolean }) => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...svg} fill={on ? "currentColor" : "none"}>
    <path d="M12 20.5s-7.5-4.6-9-9.6C2 7.500 4.200 5 7 5c2 0 3.700 1.100 5 3 1.300-1.900 3-3 5-3 2.800 0 5 2.500 4 5.900-1.500 5-9 9.600-9 9.600z" />
  </svg>
);
const Bubble = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...svg}><path d="M20.500 12a8.500 8.500 0 0 1-12.300 7.600L3.500 20.500l1-4.400A8.500 8.500 0 1 1 20.500 12z" /></svg>);
const Send = () => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...svg}><path d="M21 3 10 14M21 3l-6.500 18-4-7-7-4z" /></svg>);
/** the world market has no crest: it gets the tag that stands for a price, at the size of one */
const Tag = () => (
  <svg className="sc-crest-tag" viewBox="0 0 24 24" aria-hidden="true" {...svg}>
    <path d="M3.5 12.2 12 3.7h8.3v8.3l-8.5 8.5z" />
    <circle cx="16.6" cy="7.4" r="1.35" fill="currentColor" stroke="none" />
  </svg>
);
const Mark = ({ on }: { on: boolean }) => (<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" {...svg} fill={on ? "currentColor" : "none"}><path d="M6 3.500h12v17l-6-4.500-6 4.500z" /></svg>);

function SlideView({ s }: { s: Slide }) {
  if (s.kind === "roundup") {
    const word = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE", "TEN"][s.moves] ?? String(s.moves);
    return (
      <div className="sc-slide sc-roundup">
        {s.still && <img className="sc-frame" src={s.still} alt="" loading="lazy" />}
        <span className="sc-veil" aria-hidden="true" />
        <span className="sc-ghost" aria-hidden="true">{s.md}</span>
        <div className="sc-card">
          <div className="sc-card-top">
            <img className="sc-ora" src="/ultras/ora.webp" alt="" />
            <span><b>ora.transfer</b><small>official &middot; every move of the round</small></span>
            <em>MD {s.md}</em>
          </div>
          <div className="sc-card-foot">
            <span className="sc-kick">Transfer round-up</span>
            <h3>{word} MOVE{s.moves === 1 ? "" : "S"}</h3>
            <span className="sc-badge"><span>moved</span><b>{s.total}</b></span>
            <i className="sc-rule" aria-hidden="true" />
            {s.biggest && <p className="sc-big">{s.biggest}</p>}
            <span className="sc-hint">Swipe for every move &rarr;</span>
          </div>
        </div>
      </div>
    );
  }
  if (s.kind === "rest") {
    return (
      <div className="sc-slide sc-rest">
        <div className="sc-card sc-rest-card">
          <span className="sc-kick">Also this round</span>
          <ul>
            {s.moves.map((m, i) => (
              <li key={i}><b>{m.name}</b><span>{m.to}</span><em>{m.fee}</em></li>
            ))}
          </ul>
        </div>
      </div>
    );
  }
  if (s.kind === "signing") {
    const kit = kitOf(s.to.id) as [string, string] | undefined;
    return (
      <div className="sc-slide sc-signing">
        {s.still ? (
          <img className="sc-frame" src={s.still} alt="" loading="lazy" />
        ) : (
          <>
            <span className="sc-colours" aria-hidden="true" style={{ background: `linear-gradient(160deg, ${kit?.[0] ?? "#0b2b22"}, ${kit?.[1] ?? "#04120e"})` }} />
            <img className="sc-fallback-crest" src={s.to.logo} alt="" loading="lazy" />
          </>
        )}
        <span className="sc-veil" aria-hidden="true" />
        {s.number > 0 && <span className="sc-ghost" aria-hidden="true">{s.number}</span>}
        <div className="sc-card">
          <div className="sc-card-foot">
            <h3>{s.name}</h3>
            <span className="sc-badge"><span>fee</span><b>{s.fee}</b></span>
            <i className="sc-rule" aria-hidden="true" />
            <div className="sc-crests">
              {s.from.id === "market" ? <Tag /> : <img src={s.from.logo} alt="" />}
              <span>{s.from.name}</span>
              <em>&rarr;</em>
              <img src={s.to.logo} alt="" /><span>{s.to.name}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }
  if (s.kind === "still") {
    return (
      <div className="sc-slide sc-still">
        <img src={s.image} alt="" style={{ objectPosition: s.focus }} loading="lazy" />
      </div>
    );
  }
  if (s.kind === "tifo") {
    return (
      <div className="sc-slide sc-tifo">
        <img src={s.image} alt={s.label} loading="lazy" />
        {s.club && (
          <>
            <span className="sc-tifo-shade" aria-hidden="true" />
            <span className="sc-tifo-who">
              <img src={s.club.logo} alt="" />
              <span>
                <b>{s.club.name}</b>
                <small className={s.hasTifo ? "" : "is-none"}>{s.hasTifo ? STAND_NAME[s.stand ?? ""] ?? "" : "مدرج من غير تيفو"}</small>
              </span>
            </span>
          </>
        )}
      </div>
    );
  }
  if (s.kind === "score") {
    return (
      <div className="sc-slide sc-score">
        <small>{s.label} · Full time</small>
        <div>
          <figure><img src={logoOf(s.home)} alt="" /><figcaption>{nameOf(s.home)}</figcaption></figure>
          <strong><b>{s.hs}</b><i>-</i><b>{s.as}</b></strong>
          <figure><img src={logoOf(s.away)} alt="" /><figcaption>{nameOf(s.away)}</figcaption></figure>
        </div>
      </div>
    );
  }
  return (
    <div className="sc-slide sc-quote">
      <img className="sc-hall" src="/studio/press-hall.jpg" alt="" loading="lazy" />
      <div className="sc-glass">
        <p className="sc-q" dir="rtl" lang="ar">{s.q}</p>
        <blockquote dir="rtl" lang="ar">“{s.a}”</blockquote>
        <span className={`sc-tone is-${s.tone}`}>{toneName[s.tone]}</span>
      </div>
    </div>
  );
}

/**
 * The phone's own share sheet where there is one, the clipboard on a desktop.
 * A desktop browser can expose navigator.share with nothing behind it, which is
 * how a button ends up doing nothing, so the sheet is only asked for on a touch
 * screen and the clipboard is always the way out. Every card shares through here,
 * so a post the manager wrote shares the same way a press card does.
 */
async function shareLine(text: string, onNote: (m: string) => void) {
  const url = `${window.location.origin}/game/social`;
  const touch = window.matchMedia("(pointer: coarse)").matches;
  if (touch && typeof navigator.share === "function") {
    try {
      await navigator.share({ title: "GSM", text, url });
      return;
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return; // backing out is not a failure
    }
  }
  const line = `${text} ${url}`;
  /** the old way of copying, for a browser that refuses the modern one */
  const copyByHand = () => {
    const box = document.createElement("textarea");
    box.value = line;
    box.setAttribute("readonly", "");
    box.style.position = "fixed";
    box.style.opacity = "0";
    document.body.appendChild(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  };
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard api");
    await navigator.clipboard.writeText(line);
  } catch {
    if (!copyByHand()) return onNote("This browser would not copy the post.");
  }
  onNote("Copied to the clipboard.");
}

function PostCard({
  post, mine, update, meName, me, react, onLike, onComment, onNote,
}: {
  post: Post;
  mine: Mine;
  update: (m: Mine) => void;
  meName: string;
  me: string;
  react?: PostReactions;
  onLike: (key: string, on: boolean) => void;
  onComment: (key: string, body: string) => void;
  onNote: (t: string) => void;
}) {
  const [idx, setIdx] = useState(0);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const rail = useRef<HTMLDivElement>(null);
  /* once the database answers, the like and the comments are the shared ones: every manager
     who can see me sees the same count and the same replies */
  const liked = react ? react.liked : mine.liked.includes(post.id);
  const saved = mine.saved.includes(post.id);
  const extra = react
    ? react.comments.map((c) => ({ who: c.name, text: c.body, me: c.uid === me }))
    : (mine.comments[post.id] ?? []).map((t) => ({ who: meName, text: t, me: true }));
  const toggle = (key: "liked" | "saved") => {
    if (key === "liked" && react) return onLike(post.id, !react.liked);
    const list = mine[key];
    update({ ...mine, [key]: list.includes(post.id) ? list.filter((x) => x !== post.id) : [...list, post.id] });
  };
  const add = () => {
    const t = text.trim();
    if (!t) return;
    if (react) onComment(post.id, t.slice(0, 160));
    else update({ ...mine, comments: { ...mine.comments, [post.id]: [...(mine.comments[post.id] ?? []), t.slice(0, 160)] } });
    setText("");
    setOpen(true);
  };
  const all = [...post.comments, ...extra];
  const inputRef = useRef<HTMLInputElement>(null);
  const reply = (who: string) => { setText(`@${who} `); setOpen(true); inputRef.current?.focus(); };
  const share = () => void shareLine(`${post.handle}: ${post.caption}`, onNote);
  const shown = open ? all : all.slice(-2);

  return (
    <article className="sc-post">
      <header>
        <span className={`sc-ava is-${post.role}${post.avatarFit === "contain" ? " is-mark" : ""}`}><img src={post.logo} alt="" /></span>
        <div>
          <strong dir="auto">{post.kicker ? post.name : post.handle}</strong>
          <small dir="auto">{post.kicker ?? `${post.name} · Matchday ${post.matchday}`}</small>
        </div>
        {post.tag && <em className="sc-tag" dir="auto">{post.tag}</em>}
      </header>

      <div className="sc-media">
        <div className="sc-rail" ref={rail} onScroll={(e) => { const el = e.currentTarget; setIdx(Math.round(el.scrollLeft / el.clientWidth)); }}>
          {post.slides.map((s, i) => <SlideView key={i} s={s} />)}
        </div>
        {post.slides.length > 1 && <span className="sc-count">{idx + 1}/{post.slides.length}</span>}
        {post.slides.length > 1 && idx < post.slides.length - 1 && (
          <button type="button" className="sc-next" aria-label="Next slide" onClick={() => rail.current?.scrollTo({ left: (idx + 1) * rail.current.clientWidth, behavior: "smooth" })}>
            <Icon name="chevron-right" size={18} />
          </button>
        )}
      </div>

      {post.slides.length > 1 && (
        <div className="sc-dots" aria-hidden="true">{post.slides.map((_, i) => <i key={i} className={i === idx ? "is-on" : ""} />)}</div>
      )}

      <div className="sc-actions">
        <button type="button" className={liked ? "is-liked" : ""} aria-pressed={liked} aria-label="Like" onClick={() => toggle("liked")}><Heart on={liked} /></button>
        <button type="button" aria-label="Comments" onClick={() => setOpen(true)}><Bubble /></button>
        <button type="button" aria-label="Share" onClick={share}><Send /></button>
        <button type="button" className={`sc-save ${saved ? "is-liked" : ""}`} aria-pressed={saved} aria-label="Save" onClick={() => toggle("saved")}><Mark on={saved} /></button>
      </div>

      {!post.hideLikes && <p className="sc-likes">{(post.likes + (react ? react.likes : liked ? 1 : 0)).toLocaleString("en")} likes</p>}
      {/* a card with no invented number still says when somebody has liked it: the like button
          works, so the count it writes is shown rather than the button looking inert */}
      {post.hideLikes && (react?.likes ?? 0) > 0 && <p className="sc-likes">{react!.likes.toLocaleString("en")} {react!.likes === 1 ? "like" : "likes"}</p>}
      <p className="sc-caption" dir="auto"><b>{post.handle}</b> {post.caption}</p>
      {post.captionEn && <p className="sc-caption-en" dir="ltr">{post.captionEn}</p>}
      {all.length > 2 && !open && <button type="button" className="sc-more" onClick={() => setOpen(true)}>View all {all.length} comments</button>}
      <ul className="sc-comments">
        {shown.map((c, i) => (
          <li key={i} dir="auto"><b>{c.who}</b> {c.text}{!c.me && <button type="button" className="sx-reply" onClick={() => reply(c.who)}>Reply</button>}</li>
        ))}
      </ul>
      <form className="sc-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a comment..." dir="auto" maxLength={160} aria-label="Add a comment" />
        <button type="submit" disabled={!text.trim()}>Post</button>
      </form>
    </article>
  );
}


function RealPostCard({
  post, me, meName, club, refresh, onDelete, onNote,
}: {
  post: RPost; me: string; meName: string; club: string; refresh: () => Promise<void>; onDelete: (p: RPost) => void; onNote: (t: string) => void;
}) {
  const [text, setText] = useState("");
  const [target, setTarget] = useState<RComment | null>(null);
  const [open, setOpen] = useState(false);
  const [liked, setLiked] = useState(post.liked);
  const [likes, setLikes] = useState(post.likes);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setLiked(post.liked); setLikes(post.likes); }, [post.liked, post.likes]);

  const tops = post.comments.filter((c) => !c.parent);
  const repliesOf = (id: string) => post.comments.filter((c) => c.parent === id);
  const shownTops = open ? tops : tops.slice(-2);
  const mineOwn = post.uid === me;

  async function like() {
    const on = !liked;
    setLiked(on);
    setLikes((n) => n + (on ? 1 : -1));
    try { await setLike(supabase, me, post.id, on); } catch { await refresh(); }
  }
  async function send() {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr("");
    try {
      await addComment(supabase, { userId: me, name: meName, post: post.id, body, parent: target ? target.parent ?? target.id : null, replyTo: target?.name ?? null });
      setText("");
      setTarget(null);
      setOpen(true);
      await refresh();
    } catch {
      setErr("The comment was not sent. Run supabase/023_social.sql and try again.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(c: RComment) {
    try { await deleteComment(supabase, c.id); await refresh(); } catch { setErr("Could not delete that comment."); }
  }
  const line = (c: RComment, reply = false) => (
    <li key={c.id} className={reply ? "sx-rep" : ""} dir="auto">
      <b>{c.name}</b> {c.replyTo && <em className="sx-to">@{c.replyTo}</em>} {c.body}
      <span className="sx-meta">{ago(c.at)}
        <button type="button" onClick={() => { setTarget(c); setOpen(true); inputRef.current?.focus(); }}>Reply</button>
        {(c.uid === me || mineOwn) && <button type="button" onClick={() => remove(c)}>Delete</button>}
      </span>
    </li>
  );

  return (
    <article className="sc-post">
      <header>
        <span className={`sc-ava ${mineOwn ? "is-you" : "is-manager"}`}><img src={logoOf(post.club ?? club)} alt="" /></span>
        <div>
          <strong>{post.name}</strong>
          <small>{nameOf(post.club ?? club)} · {ago(post.at)}</small>
        </div>
        {mineOwn && <button type="button" className="sx-del" aria-label="Delete this post" onClick={() => onDelete(post)}>Delete</button>}
      </header>
      <div className="sc-media"><div className="sc-rail"><div className="sc-slide"><SocialArt image={post.image} bg={post.bg} text={post.image ? "" : post.caption} /></div></div></div>
      <div className="sc-actions">
        <button type="button" className={liked ? "is-liked" : ""} aria-pressed={liked} aria-label="Like" onClick={like}><Heart on={liked} /></button>
        <button type="button" aria-label="Comments" onClick={() => { setOpen(true); inputRef.current?.focus(); }}><Bubble /></button>
        <button type="button" aria-label="Share" onClick={() => void shareLine(post.caption ? `${post.name}: ${post.caption}` : `${post.name} on GSM`, onNote)}><Send /></button>
      </div>
      <p className="sc-likes">{likes.toLocaleString("en")} {likes === 1 ? "like" : "likes"}</p>
      {post.image && post.caption && <p className="sc-caption" dir="auto"><b>{post.name}</b> {post.caption}</p>}
      {tops.length > 2 && !open && <button type="button" className="sc-more" onClick={() => setOpen(true)}>View all {post.comments.length} comments</button>}
      <ul className="sc-comments">
        {shownTops.map((c) => (
          <li key={c.id} className="sx-thread">
            <ul>{[line(c), ...(open || tops.length <= 2 ? repliesOf(c.id).map((r) => line(r, true)) : [])]}</ul>
          </li>
        ))}
      </ul>
      {target && (
        <p className="sx-target">Replying to <b>{target.name}</b> <button type="button" onClick={() => setTarget(null)}>Cancel</button></p>
      )}
      <form className="sc-add" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder={target ? `Reply to ${target.name}...` : "Add a comment..."} dir="auto" maxLength={MAX_COMMENT} aria-label="Add a comment" />
        <button type="submit" disabled={!text.trim() || busy}>{busy ? "..." : "Post"}</button>
      </form>
      {err && <p className="sx-err" role="alert">{err}</p>}
    </article>
  );
}

const tabs: { icon: IconName; label: string; href: string }[] = [
  { icon: "home", label: "Home", href: "/game/dashboard" },
  { icon: "calendar", label: "Fixtures", href: "/game/fixtures" },
  { icon: "news", label: "Feed", href: "/game/social" },
  { icon: "table", label: "League", href: "/game/standings" },
  { icon: "squad", label: "Lineups", href: "/game/squad" },
];

export default function SocialPage() {
  const router = useRouter();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [soc, setSoc] = useState<Social>(emptySocial);
  const [uid, setUid] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<string | null>(null);
  const [mine, setMine] = useState<Mine>({ liked: [], saved: [], comments: {} });
  const [react, setReact] = useState<Record<string, PostReactions>>({});
  const [seen, setSeen] = useState<string[]>([]);
  const [seenStories, setSeenStories] = useState<string[]>([]);
  const [compose, setCompose] = useState<null | "post" | "story">(null);
  const [viewer, setViewer] = useState<null | { list: RPost[]; mine: boolean }>(null);
  const [bell, setBell] = useState(false);
  const [lastLook, setLastLook] = useState(0);
  const [toast, setToast] = useState("");
  /* the round's missing pictures are rendered once per visit, not once per refresh */
  const captured = useRef(false);
  /* the stories rail runs past the column: the chevrons say so and move it */
  const stories = useRef<HTMLDivElement>(null);
  const [storyNav, setStoryNav] = useState({ back: false, on: false });
  const syncStoryNav = useCallback(() => {
    const el = stories.current;
    if (!el) return;
    setStoryNav({
      back: el.scrollLeft > 4,
      on: el.scrollLeft + el.clientWidth < el.scrollWidth - 4,
    });
  }, []);
  useEffect(() => {
    syncStoryNav();
    const el = stories.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => syncStoryNav());
    ro.observe(el);
    return () => ro.disconnect();
    // the rail is empty on the first pass: it has to be measured again once the accounts are in it
  }, [syncStoryNav, feed, soc.stories.length]);
  const nudgeStories = (dir: number) => {
    const el = stories.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(140, el.clientWidth * 0.6), behavior: "smooth" });
  };

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) {
      setSoc(await loadSocial(supabase, data.user.id));
      setReact(await loadReactions(supabase, data.user.id));
    }
  }, []);

  useEffect(() => {
    setMine(readMine());
    try { setSeen(JSON.parse(localStorage.getItem("gsm-social-seen") || "[]")); } catch { /* ignore */ }
    try { setSeenStories(JSON.parse(localStorage.getItem("gsm-story-seen") || "[]")); } catch { /* ignore */ }
    try { setLastLook(Number(localStorage.getItem("gsm-social-look") || "0")); } catch { /* ignore */ }
    let off = false;
    (async () => {
      try {
        /* a look at the screen with no database behind it: only when the build
           carries the demo flag and the URL asks for it */
        if (process.env.NEXT_PUBLIC_SOCIAL_DEMO === "1" && new URLSearchParams(window.location.search).get("demo") === "1") {
          const { demoFeed, demoSocial } = await import("@/lib/football/socialFixture");
          if (off) return;
          setUid("demo");
          setFeed(demoFeed());
          setSoc(demoSocial);
          return;
        }
        const { data } = await supabase.auth.getUser();
        if (!data.user) return router.replace("/");
        setUid(data.user.id);
        const { data: c } = await supabase
          .from("manager_contracts")
          .select("manager_name, selected_club, selected_league, room_id")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (!c?.selected_club) return router.replace("/game/dashboard");
        const league = c.selected_league || "premier-league";
        const season = await activeSeason(supabase, data.user.id, league);
        /* the round's stand captures, one per club in the room, so the terraces recap is the
           stadium itself and not an uploaded picture pasted into a card */
        let roundTifos: RoundTifos | undefined;
        let pending: RoundManifest | null = null;
        try {
          const { data: sess } = await supabase.auth.getSession();
          const token = sess.session?.access_token;
          if (token) {
            const r = await fetch("/api/stadium/round", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
            if (r.ok) {
              const m = (await r.json()) as RoundManifest;
              const done = m.clubs.filter((entry) => entry.capture?.url);
              if (done.length) {
                roundTifos = {
                  matchday: m.matchday,
                  clubs: done.map((entry) => ({
                    id: entry.id, name: entry.name, logo: entry.logo,
                    section: entry.capture!.section, url: entry.capture!.url, hasTifo: entry.hasTifo,
                  })),
                };
              }
              if (m.clubs.some((entry) => entry.need)) pending = m;
            }
          }
        } catch { /* a round with no pictures yet is not an error */ }
        const [f, sc, rc] = await Promise.all([
          loadFeed(supabase, data.user.id, { club: c.selected_club, league, season, name: c.manager_name ?? "Manager", roomId: c.room_id ?? null, roundTifos }),
          loadSocial(supabase, data.user.id),
          loadReactions(supabase, data.user.id),
        ]);
        if (off) return;
        setFeed(f);
        setSoc(sc);
        setReact(rc);
        /* The round's pictures are made once, by the first manager who opens the feed after
           the round: the stands that are still missing are rendered here, offscreen, and
           stored, so everyone else gets the same file without rendering anything. */
        if (pending && !captured.current) {
          captured.current = true;
          const work = pending;
          window.setTimeout(() => {
            void captureStands(work).then((stored) => { if (stored && !off) void refresh(); });
          }, 1800);
        }
      } catch {
        if (!off) setError("Could not load the feed. Check your connection and try again.");
      }
    })();
    // other coaches post and reply while this page is open
    const timer = window.setInterval(() => { if (!document.hidden) refresh().catch(() => undefined); }, 25000);
    return () => { off = true; window.clearInterval(timer); };
  }, [router, refresh]);

  const save = (m: Mine) => { setMine(m); writeMine(m); };
  const flash = (t: string) => { setToast(t); window.setTimeout(() => setToast(""), 2600); };

  /* a like or a comment on a generated post goes to the database, like the real posts do,
     so the next manager to open the feed reads it */
  const reactTo = async (key: string, on: boolean) => {
    setReact((m) => {
      const cur = m[key] ?? { likes: 0, liked: false, comments: [] };
      return { ...m, [key]: { ...cur, liked: on, likes: Math.max(0, cur.likes + (on ? 1 : -1)) } };
    });
    try { await setPostLike(supabase, uid, key, on); } catch { await refresh(); }
  };
  const commentOn = async (key: string, body: string) => {
    setReact((m) => {
      const cur = m[key] ?? { likes: 0, liked: false, comments: [] };
      const row: RReaction = { id: `tmp-${Date.now()}`, post: key, uid, name: shortName, parent: null, replyTo: null, body, at: Date.now() };
      return { ...m, [key]: { ...cur, comments: [...cur.comments, row] } };
    });
    try { await addPostComment(supabase, { userId: uid, name: shortName, post: key, body }); } catch { await refresh(); }
  };

  const myStories = useMemo(() => soc.stories.filter((p) => p.uid === uid), [soc.stories, uid]);
  const groups = useMemo(() => {
    const map = new Map<string, RPost[]>();
    soc.stories.filter((p) => p.uid !== uid).forEach((p) => map.set(p.uid, [...(map.get(p.uid) ?? []), p]));
    return [...map.entries()].map(([id, list]) => ({ id, list }));
  }, [soc.stories, uid]);
  const activity = useMemo(() => activityFor(uid, soc.posts), [uid, soc.posts]);
  const unread = activity.filter((a) => a.at > lastLook).length;

  function markStories(list: RPost[]) {
    const ids = [...new Set([...seenStories, ...list.map((p) => p.id)])].slice(-200);
    setSeenStories(ids);
    try { localStorage.setItem("gsm-story-seen", JSON.stringify(ids)); } catch { /* ignore */ }
  }
  function watch(list: RPost[], own: boolean) {
    if (!list.length) return;
    setViewer({ list, mine: own });
    markStories(list);
  }
  const open = (s: Story) => {
    const real = groups.find((g) => `m:${g.id}` === s.account);
    if (real) return watch(real.list, false);
    const next = filter === s.account ? null : s.account;
    setFilter(next);
    /* the ring is about one post, not one account: reading this round's post leaves the ring
       grey, and next round's post lights it again */
    const read = s.key ?? s.account;
    if (next && !seen.includes(read)) {
      const list = [...seen, read].slice(-200);
      setSeen(list);
      try { localStorage.setItem("gsm-social-seen", JSON.stringify(list)); } catch { /* ignore */ }
    }
  };
  function openBell() {
    setBell((v) => !v);
    const now = Date.now();
    setLastLook(now);
    try { localStorage.setItem("gsm-social-look", String(now)); } catch { /* ignore */ }
  }
  async function removePost(p: RPost) {
    if (!window.confirm(p.kind === "story" ? "Delete this story?" : "Delete this post?")) return;
    try {
      await deletePost(supabase, p);
      if (viewer) setViewer(null);
      await refresh();
    } catch {
      flash("Could not delete. Try again.");
    }
  }

  const meName = feed?.me.name ?? "Manager";
  const meClub = feed?.me.club ?? "";
  const shortName = meName.split(" ")[0].toLowerCase();

  const generated = useMemo(() => (feed ? feed.posts.filter((p) => !filter || p.account === filter) : []), [feed, filter]);
  const real = useMemo(() => soc.posts.filter((p) => !filter || filter === `m:${p.uid}`), [soc.posts, filter]);
  /* One stream, newest first. A manager's own post carries the moment he wrote it and a
     generated card carries the kickoff of the round it talks about, so a post from three weeks
     ago no longer sits above tonight's press conference just because it was written by a person. */
  const stream = useMemo(() => {
    const rows: ({ kind: "real"; at: number; post: RPost } | { kind: "gen"; at: number; post: Post })[] = [
      ...real.map((post) => ({ kind: "real" as const, at: post.at, post })),
      ...generated.map((post) => ({ kind: "gen" as const, at: post.at ?? 0, post })),
    ];
    return rows.sort((a, b) => b.at - a.at);
  }, [real, generated]);
  const generatedStories = (feed?.stories ?? []).filter((s) => s.account !== `m:${uid}` && !groups.some((g) => `m:${g.id}` === s.account));

  return (
    <main className="sc">
      <div className="sc-bg" aria-hidden="true" />
      <div className="sc-col">
        <header className="sc-top">
          <button type="button" className="sc-brand" onClick={() => router.push("/game/dashboard")} aria-label="Back to the game">
            <GsmMark size={30} /><span>Incagram</span>
          </button>
          <div className="sx-top-act">
            <button type="button" className="sc-icon sx-bell" aria-label={`Activity${unread ? `, ${unread} new` : ""}`} onClick={openBell}>
              <Icon name="mail" size={22} />
              {unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
            </button>
            <button type="button" className="sc-icon" aria-label="Back" onClick={() => router.back()}><Icon name="arrow-left" size={22} /></button>
          </div>
        </header>

        {bell && (
          <section className="sx-bellbox" aria-label="Activity">
            {activity.length === 0 ? (
              <p>Comments and replies from other coaches will show here.</p>
            ) : (
              <ul>
                {activity.map((a) => (
                  <li key={a.id}>
                    <b>{a.who}</b> {a.kind === "reply" ? "replied to you" : "commented on your post"}: <span dir="auto">{a.text}</span>
                    <small>{ago(a.at)}</small>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {!feed && !error && <div className="sc-state" role="status">Loading the feed…</div>}
        {error && <div className="sc-state" role="alert">{error}</div>}

        {feed && (
          <>
            <div className="sc-storywrap">
              {storyNav.back && (
                <button type="button" className="sc-storynav is-prev" aria-label="Earlier accounts" onClick={() => nudgeStories(-1)}>
                  <Icon name="chevron-left" size={15} />
                </button>
              )}
            <div className="sc-stories" role="list" aria-label="Stories" ref={stories} onScroll={syncStoryNav}>
              <div role="listitem" className="sc-story sx-mine">
                <button type="button" className={`sx-mine-btn ${myStories.length && !myStories.every((p) => seenStories.includes(p.id)) ? "" : "is-seen"}`} onClick={() => (myStories.length ? watch(myStories, true) : setCompose("story"))} aria-label={myStories.length ? "View your story" : "Add to your story"}>
                  <span className="sc-ring"><span><img src={logoOf(meClub)} alt="" /></span></span>
                </button>
                <button type="button" className="sx-plus" onClick={() => setCompose("story")} aria-label="Add a story">+</button>
                <small>Your story</small>
              </div>
              {groups.map((g) => {
                const first = g.list[0];
                const fresh = !g.list.every((p) => seenStories.includes(p.id));
                return (
                  <button type="button" role="listitem" key={g.id} className={`sc-story ${fresh ? "" : "is-seen"}`} onClick={() => watch(g.list, false)}>
                    <span className="sc-ring"><span><img src={logoOf(first.club ?? "")} alt="" /></span></span>
                    <small>{first.name}</small>
                    <em>New</em>
                  </button>
                );
              })}
              {generatedStories.map((s) => {
                const isSeen = seen.includes(s.key ?? s.account) || !s.fresh;
                return (
                  <button type="button" role="listitem" key={s.account} className={`sc-story ${isSeen ? "is-seen" : ""} ${filter === s.account ? "is-on" : ""}`} onClick={() => open(s)} aria-pressed={filter === s.account}>
                    <span className="sc-ring"><span><img className={s.fit === "contain" ? "" : "is-face"} src={s.logo} alt="" /></span></span>
                    <small>{s.name}</small>
                    {s.label && <em>{s.label}</em>}
                  </button>
                );
              })}
            </div>
              {storyNav.on && (
                <button type="button" className="sc-storynav is-next" aria-label="More accounts" onClick={() => nudgeStories(1)}>
                  <Icon name="chevron-right" size={15} />
                </button>
              )}
            </div>

            <div className="sx-bar">
              <span className="sc-ava is-you"><img src={logoOf(meClub)} alt="" /></span>
              <button type="button" className="sx-prompt" onClick={() => setCompose("post")}>What is on your mind, coach?</button>
              <button type="button" className="sx-photo-btn" onClick={() => setCompose("post")} aria-label="Post a photo"><Icon name="upload" size={20} /></button>
            </div>

            <div className="sc-feed">
              {filter && (
                <button type="button" className="sx-clear" onClick={() => setFilter(null)}>Showing one account. Show everything</button>
              )}
              {stream.length === 0 ? (
                <div className="sc-state">Nothing posted here yet. Share your first post, or play a match and face the press.</div>
              ) : (
                stream.map((item) => item.kind === "real" ? (
                  <RealPostCard key={`r-${item.post.id}`} post={item.post} me={uid} meName={meName} club={meClub} refresh={refresh} onDelete={removePost} onNote={flash} />
                ) : (
                  <PostCard
                    key={`g-${item.post.id}`}
                    post={item.post}
                    mine={mine}
                    update={save}
                    meName={shortName}
                    me={uid}
                    react={react[item.post.id] ?? NO_REACTIONS}
                    onLike={reactTo}
                    onComment={commentOn}
                    onNote={flash}
                  />
                ))
              )}
            </div>
          </>
        )}
      </div>

      {compose && uid && (
        <SocialComposer
          userId={uid}
          name={meName}
          club={meClub}
          start={compose}
          onClose={() => setCompose(null)}
          onPosted={async (kind) => {
            setCompose(null);
            await refresh();
            flash(kind === "story" ? "Your story is up for 24 hours." : "Posted. Your league can see it now.");
          }}
        />
      )}
      {viewer && (
        <StoryViewer stories={viewer.list} mine={viewer.mine} onClose={() => setViewer(null)} onDelete={removePost} />
      )}
      {toast && <div className="sx-toast" role="status">{toast}</div>}

      <nav className="sc-tabs" aria-label="Game">
        {tabs.map((t) => (
          <button type="button" key={t.label} aria-current={t.label === "Feed" ? "page" : undefined} onClick={() => t.label !== "Feed" && router.push(t.href)}>
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </main>
  );
}
