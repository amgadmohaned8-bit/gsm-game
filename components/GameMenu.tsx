"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import { GAME_NAV, type NavItem } from "@/lib/gameNav";
import { supabase } from "@/lib/supabase";
import { roomUnread } from "@/lib/football/roomChat";
import { preloadStadium, wantedVariant } from "@/lib/stadium";
import "./gamemenu.css";

/**
 * The burger and the drawer with the game menu, the same on every page of a league or a cup.
 * `items` lets a cup show its own shorter list; a page that passes nothing gets the whole menu.
 */
export default function GameMenu({ items: given }: { items?: NavItem[] } = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  /** messages waiting in the room: counted when the drawer opens, never on a timer */
  const [unread, setUnread] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    let off = false;
    void (async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user || off) return;
        const waiting = await roomUnread(supabase, data.user.id);
        if (!off) setUnread(waiting);
      } catch {
        /* a menu that cannot count shows no dot */
      }
    })();
    return () => {
      off = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const items: NavItem[] = given ?? GAME_NAV;

  function go(item: NavItem) {
    setOpen(false);
    if (item.href) router.push(item.href);
    else if (item.action) router.push(`/game/dashboard?open=${item.action}`);
  }

  return (
    <>
      <button type="button" className="gm-burger" onClick={() => setOpen(true)} aria-label="Open game menu" aria-expanded={open} aria-controls="gm-drawer">
        <Icon name="menu" size={22} />
      </button>
      {open && <div className="gm-scrim" onClick={() => setOpen(false)} aria-hidden="true" />}
      <aside id="gm-drawer" className={`gm-drawer ${open ? "is-open" : ""}`} aria-label="Game menu" aria-hidden={!open} inert={!open}>
        <header>
          <h2>Game menu</h2>
          <button type="button" ref={closeRef} onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="close" size={22} /></button>
        </header>
        <nav>
          {items.map((item) => (
            <button key={item.label} type="button" onMouseEnter={item.href === "/game/sponsors" ? () => void preloadStadium(wantedVariant()) : undefined} onFocus={item.href === "/game/sponsors" ? () => void preloadStadium(wantedVariant()) : undefined} onClick={() => go(item)}>
              <Icon name={item.icon} size={22} />
              <span><strong>{item.label}{item.href === "/game/room" && unread > 0 && <i className="gm-dot">{unread}</i>}</strong><small>{item.note}</small></span>
              <Icon name="chevron-right" size={18} />
            </button>
          ))}
        </nav>
      </aside>
    </>
  );
}
