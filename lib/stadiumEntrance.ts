import { allClubs } from "@/lib/football/leagueClubs";
import type { StadiumClub } from "@/lib/stadiumTifo";
export type EntranceKind = "league" | "cup" | "euro" | "continental" | "shared" | "friendly";
export type EntranceFixture = { kind: EntranceKind; id: string; mine: StadiumClub; other: StadiumClub; line: string };
type Pair = { id: string; home_club: string; away_club: string };
const valid=(value:unknown):value is string=>typeof value==="string" && /^#[\da-f]{6}$/i.test(value);
const clubs=new Map(allClubs.map((club)=>[club.id,club]));
export function entranceClub(id:string):StadiumClub|null {
  const club=clubs.get(id);if(!club)return null;
  const raw=(club as {colors?:unknown[]}).colors;
  const colors:[string,string]=id==="zed"?["#178958","#ffffff"]:raw&&valid(raw[0])&&valid(raw[1])?[raw[0],raw[1]]:["#276b98","#e4eaf0"];
  return { ...club, colors };
}
export function entranceFixture(kind:EntranceKind,match:Pair|null|undefined,myClub:string,line:string):EntranceFixture|null {
  if(!match || (match.home_club!==myClub&&match.away_club!==myClub))return null;
  const mine=entranceClub(myClub),other=entranceClub(match.home_club===myClub?match.away_club:match.home_club);
  if(!mine||!other||mine.id===other.id)return null;
  return {kind,id:match.id,mine,other,line};
}
