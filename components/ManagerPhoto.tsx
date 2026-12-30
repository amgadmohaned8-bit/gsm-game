"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { isLegacyAvatar, legacyAvatarSrc, legacyAvatarTicket } from "@/lib/avatar/legacy";

/**
 * A manager's photo, from wherever it is stored now.
 *
 * The old photos sit in a bucket that used to be public and is not any more, so their stored
 * address no longer loads. This draws them through the signed route instead, and leaves any
 * other address alone. Until the ticket arrives the picture is not drawn at all: an empty frame
 * for a moment beats a broken image.
 */

async function askForTicket() {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  const answer = await fetch("/api/avatar/legacy/ticket", { headers: { Authorization: `Bearer ${token}` } });
  if (!answer.ok) return null;
  return (await answer.json()) as { ticket?: string; exp?: number };
}

export default function ManagerPhoto({
  value,
  className = "",
  alt = "",
}: {
  value: string | null | undefined;
  className?: string;
  alt?: string;
}) {
  const legacy = isLegacyAvatar(value);
  const [ticket, setTicket] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
    if (!legacy) return;
    let live = true;
    legacyAvatarTicket(askForTicket).then((held) => { if (live) setTicket(held); });
    return () => { live = false; };
  }, [value, legacy]);

  const src = legacyAvatarSrc(value, ticket);
  if (!src || failed) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={className} src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />;
}
