"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import GsmMark from "@/components/GsmMark";
import "./avatar.css";

/**
 * The avatar studio.
 *
 * One picture in, a manager out: the server cuts the head from the picture, composites it onto a
 * body in the club's own shirt and stores the result in a private bucket. The page never draws the
 * avatar itself and never calls a model; it hands over a picture and shows what comes back.
 *
 * The head is drawn by the image service first, then cut and composited here. When the service is
 * not connected, or its daily budget is spent, the page says which of the two it is and offers the
 * head cut straight from the photo instead: it never dresses a photo up as a drawing.
 */

type Status = {
  status: "none" | "ready" | "approved";
  updatedAt: string | null;
  avatarUrl: string | null;
  thumbUrl: string | null;
  photoUrl: string | null;
  club: { id: string; name: string; colors: [string, string] };
};

const MAX_BYTES = 8 * 1024 * 1024;

export default function AvatarPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [state, setState] = useState<Status | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<{ avatarUrl: string; thumbUrl: string } | null>(null);
  const [busy, setBusy] = useState<"" | "make" | "approve">("");
  const [note, setNote] = useState("");
  const [failed, setFailed] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const access = data.session?.access_token;
      if (!access) return router.replace("/");
      setToken(access);
      const response = await fetch("/api/avatar", { headers: { Authorization: `Bearer ${access}` } });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error ?? "Could not load your avatar.");
      setState(body as Status);
      if (body.avatarUrl) setResult({ avatarUrl: body.avatarUrl, thumbUrl: body.thumbUrl });
    } catch (error) {
      setFailed(error instanceof Error ? error.message : "Could not load your avatar.");
    }
  }, [router]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function pick(next: File | undefined) {
    if (!next) return;
    if (!next.type.startsWith("image/")) return setNote("Choose a photo: JPEG, PNG or WebP.");
    if (next.size > MAX_BYTES) return setNote("Choose a photo smaller than 8 MB.");
    setNote("");
    setFile(next);
    setResult(null);
  }

  async function make() {
    if (!file || !token) return;
    setBusy("make");
    setNote("");
    try {
      /* Drawn first. If the image service cannot do it, the reason it gives is what the manager
         sees, and the plain cut is offered as a clearly-labelled alternative rather than a
         substitute that pretends to be the drawing. */
      const drawnForm = new FormData();
      drawnForm.append("photo", file);
      const drawn = await fetch("/api/avatar?generate", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: drawnForm });
      const drawnBody = await drawn.json().catch(() => null);
      if (drawn.ok) {
        setResult({ avatarUrl: drawnBody.avatarUrl, thumbUrl: drawnBody.thumbUrl });
        setState((current) => (current ? { ...current, status: "ready" } : current));
        setNote("Here is your manager, drawn from your photo. Save it if you like it, or pick another photo.");
        return;
      }

      const why = typeof drawnBody?.error === "string" ? drawnBody.error : "The cartoon step did not finish.";
      const form = new FormData();
      form.append("photo", file);
      const response = await fetch("/api/avatar", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error ?? why);
      setResult({ avatarUrl: body.avatarUrl, thumbUrl: body.thumbUrl });
      setState((current) => (current ? { ...current, status: "ready" } : current));
      setNote(`${why} This one has the head cut from your photo instead, so it is not the drawing.`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not build your avatar.");
    } finally {
      setBusy("");
    }
  }

  async function approve() {
    if (!token) return;
    setBusy("approve");
    try {
      const response = await fetch("/api/avatar?approve", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const body = await response.json();
      if (!response.ok) throw new Error(body?.error ?? "Could not save your avatar.");
      setState((current) => (current ? { ...current, status: "approved" } : current));
      setNote("Saved. This is the manager you will see from now on.");
      setFile(null);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Could not save your avatar.");
    } finally {
      setBusy("");
    }
  }

  const shown = result?.avatarUrl || state?.avatarUrl || preview || state?.photoUrl || "";
  const shirt = state?.club.colors ?? ["#1f4d46", "#ffffff"];

  return (
    <main className="av">
      <div className="av-bg" aria-hidden="true" />
      <div className="av-wrap">
        <header className="av-head">
          <button type="button" className="av-back" onClick={() => router.push("/game/manager")}>‹ Profile</button>
          <p>Your manager</p>
          <h1>Avatar</h1>
          {state && (
            <span className="av-club">
              <i style={{ background: shirt[0] }} />
              <i style={{ background: shirt[1] }} />
              {state.club.name}
            </span>
          )}
        </header>

        {failed && <p className="av-note is-bad">{failed}</p>}

        <section className="av-stage">
          {shown ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="av-shot" src={shown} alt="Your manager avatar" />
          ) : (
            <div className="av-empty">
              <GsmMark size={44} />
              <span>No avatar yet</span>
            </div>
          )}
          {state?.status === "approved" && !result && <span className="av-badge">Saved</span>}
        </section>

        <section className="av-card">
          <h2>{result ? "Happy with it?" : "Make your manager"}</h2>
          <p className="av-help">
            A clear photo of your face, looking at the camera, nothing covering it. The head is cut out and put on a
            body in {state?.club.name ?? "your club"}&rsquo;s colours.
          </p>

          <input
            ref={input}
            className="av-file"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="user"
            onChange={(event) => pick(event.target.files?.[0])}
          />
          <button type="button" className="av-btn is-ghost" onClick={() => input.current?.click()} disabled={!!busy}>
            {file ? file.name.slice(0, 28) : "Choose a photo"}
          </button>

          {result ? (
            <div className="av-actions">
              <button type="button" className="av-btn" onClick={approve} disabled={!!busy || state?.status === "approved"}>
                {busy === "approve" ? "Saving…" : state?.status === "approved" ? "Saved" : "Use this avatar"}
              </button>
              <button type="button" className="av-btn is-ghost" onClick={() => { setFile(null); setResult(null); setNote(""); }} disabled={!!busy}>
                Another photo
              </button>
            </div>
          ) : (
            <button type="button" className="av-btn" onClick={make} disabled={!file || !!busy}>
              {busy === "make" ? "Creating…" : "Create My Manager Avatar"}
            </button>
          )}

          {busy === "make" && <div className="av-progress" aria-label="Working"><i /></div>}
          {note && <p className="av-note">{note}</p>}
        </section>

        <p className="av-fine">
          The head is drawn from your photo in the game&rsquo;s cartoon style, then cut out and put on the shirt. If the
          drawing service cannot run, the page says why and offers the photo&rsquo;s own head instead.
        </p>
      </div>
    </main>
  );
}
