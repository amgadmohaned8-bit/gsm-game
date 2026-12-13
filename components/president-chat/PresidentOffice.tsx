"use client";

/**
 * The president's office: the room he keeps, and the conversation inside it.
 *
 * Tapping the man behind the desk opens the real conversation in the room itself,
 * not as a panel over the hub. The thread is the same one the game has always kept
 * for him (presidentTalk: chatKey / loadChat / saveChat), so walking in again shows
 * the same messages.
 */
import { useEffect, useState } from "react";
import PresidentOfficeRoom from "./PresidentOfficeRoom";
import PresidentTalkPanel from "./PresidentTalkPanel";
import { chatKey, loadChat } from "@/lib/football/presidentTalk";
import type { PresFacts } from "@/lib/football/presidentLines";
import "./president-office.css";

type Props = {
  facts: PresFacts;
  userId: string;
  clubId: string;
  president: string;
  club: string;
  crest?: string;
  status: string;
  onLeave: () => void;
};

export default function PresidentOffice({ facts, userId, clubId, president, club, crest, status, onLeave }: Props) {
  const [talking, setTalking] = useState(false);
  const [returning, setReturning] = useState(false);

  useEffect(() => {
    try {
      setReturning(loadChat(chatKey(userId, clubId)).length > 0);
    } catch {
      setReturning(false);
    }
  }, [userId, clubId]);

  return (
    <div className="poff" role="dialog" aria-modal="true" aria-label={`مكتب ${president}`}>
      <PresidentOfficeRoom
        president={president}
        club={club}
        crest={crest}
        status={status}
        returning={returning}
        onTalk={() => setTalking(true)}
        onLeave={onLeave}
      />
      {talking ? (
        <div className="poff-talk">
          <PresidentTalkPanel facts={facts} userId={userId} clubId={clubId} onClose={() => setTalking(false)} />
        </div>
      ) : null}
    </div>
  );
}
