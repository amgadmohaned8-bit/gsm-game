import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { type Player } from "@/lib/football/squads";
import { savedEleven, loadSim, type DayCtx } from "@/lib/football/strength";
import { availableSquad } from "@/lib/football/availability";
import { friendlyEleven, savedLineupRow, type FriendlyEleven } from "@/lib/football/friendlyLineup";

/** the lineup saved on this device, read once so the rules that judge it all read the same row */
function storedLineup(user:string,club:string,raw?:string):unknown {
  try { return JSON.parse(raw??localStorage.getItem(`gsm-lineup:${user}:${club}`)??"null"); } catch { return null; }
}

/**
 * The eleven a friendly fields on this device: the lineup the Lineups screen saved, or the best
 * eleven that screen shows when nothing has been saved yet. A brand-new career has no saved row and
 * still has an eleven, so it must be able to play; only a club that cannot put eleven players on
 * the pitch comes back with ok:false (see lib/football/friendlyLineup.ts).
 */
export function readFriendlyEleven(user:string,club:string,squad:Player[]):FriendlyEleven {
  return friendlyEleven(squad,storedLineup(user,club));
}

export function exactSavedEleven(user:string,club:string,squad:Player[],day?:DayCtx,raw?:string) {
  if(!user||!club||squad.length<11)return false;
  try {
    const row=savedLineupRow(storedLineup(user,club,raw));
    if(!row)return false;
    const scope=day&&!day.noAbsence?availableSquad(squad,day.key,day.season,day.matchday):squad;
    const exact=new Set(scope.map(p=>p.id));
    return row.starters.every((id:unknown)=>typeof id==="string"&&exact.has(id)) && !!savedEleven(row,scope);
  }catch{return false;}
}

type LineupScope={user:string;club:string;league?:string|null;room?:string|null;season:string;day:number|null;shared?:boolean};
export function useKickoffRoster(scope:LineupScope|null) {
  const key=scope?JSON.stringify(scope):"";
  const [record,setRecord]=useState<{key:string;squad:Player[];remote?:string}|null>(null);
  useEffect(()=>{
    if(!scope)return;
    let on=true;
    const timer=window.setTimeout(()=>{
      const preference=scope.shared?supabase.from("manager_prefs").select("v").eq("user_id",scope.user).eq("k",`gsm-lineup:${scope.user}:${scope.club}`).maybeSingle():null;
      void Promise.all([loadSim(supabase,{userId:scope.user,clubId:scope.club,roomId:scope.room,leagueId:scope.league,season:scope.season,matchday:scope.day,readOnly:true}),preference]).then(([sim,remote])=>{
        if(on&&sim.squads?.[scope.club])setRecord({key,squad:sim.squads[scope.club],remote:remote?.data?.v??undefined});
      }).catch(()=>{});
    },130);
    return()=>{on=false;clearTimeout(timer);};
    // Scope is represented by the stable key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[key]);
  if(!scope || !record || record.key!==key)return null;
  const day=scope.day===null?undefined:{key:scope.room??scope.user,season:scope.season,matchday:scope.day};
  if(scope.shared){
    try {
      if(!record.remote || JSON.stringify(JSON.parse(record.remote))!==JSON.stringify(JSON.parse(localStorage.getItem(`gsm-lineup:${scope.user}:${scope.club}`)??"null")))return null;
    }catch{return null;}
  }
  return exactSavedEleven(scope.user,scope.club,record.squad,day)?record.squad:null;
}

type Intent={path:string;fixture:string;user:string;until:number};
let intent:Intent|null=null;
export function markDashboardKickoff(path:string,fixture:string,user:string) {
  intent={path,fixture,user,until:performance.now()+45_000};
}
export function takeDashboardKickoff(path:string,fixture:string|undefined,user:string) {
  if(!intent||intent.path!==path)return false;
  const copy=intent;intent=null;
  return copy.until>=performance.now() && copy.fixture===fixture && copy.user===user;
}
