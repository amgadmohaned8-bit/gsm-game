"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { readSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { type EntranceFixture } from "@/lib/stadiumEntrance";
import { createKickoffGate } from "@/lib/stadiumKickoffGate.mjs";
import { CREST_CARD_MS, SEQUENCE_MS } from "@/lib/stadiumDirector";
import { type StadiumTifos } from "@/lib/stadiumTifo";
import type { mountStadiumDisplay } from "./stadiumDisplayScene";
import "./stadiumEntrance.css";

type Renderer=ReturnType<typeof mountStadiumDisplay>;
type Art={mine: StadiumTifos;away:StadiumTifos};
type Prepared={spec:EntranceFixture;art?:Art};
type Controller={warm:()=>()=>void;prepare:(plan:Prepared)=>void;start:(spec:EntranceFixture|null,original:()=>void)=>void};
const Ctx=createContext<Controller|null>(null);
const keyOf=(s:EntranceFixture)=>`${s.kind}:${s.id}:${s.mine.id}:${s.other.id}`;
const EMPTY:StadiumTifos={};

function cinematicAllowed() {
  // the entrance has its own setting now; the old studio key is only kept so a stored
  // settings object still parses, and it must never switch the entrance off on its own
  const {entrance,speed}=readSettings();
  const nav=navigator as Navigator&{ deviceMemory?:number;connection?:{saveData?:boolean} };
  return entrance && speed!=="instant" && !nav.connection?.saveData && !(nav.deviceMemory && nav.deviceMemory<3) && !matchMedia("(prefers-reduced-motion: reduce)").matches;
}
function paint(api:Renderer,plan:Prepared) {
  api.update({colors:plan.spec.mine.colors,awayColors:plan.spec.other.colors,focus:null,tifos:plan.art?.mine??EMPTY,awayTifos:plan.art?.away??EMPTY});
}

export function StadiumEntranceProvider({children}:{children:ReactNode}) {
  const host=useRef<HTMLDivElement>(null);
  const focus=useRef<HTMLButtonElement>(null);
  const lastFocus=useRef<HTMLElement|null>(null);
  const core=useRef<Renderer|null>(null);
  const ready=useRef(false);
  const pending=useRef(false);
  const enabled=useRef(0);
  const loadEpoch=useRef(0);
  const prepared=useRef(new Map<string,Prepared>());
  const lastPrepared=useRef("");
  const activeRef=useRef<EntranceFixture|null>(null);
  const callback=useRef(createKickoffGate());
  const [active,setActive]=useState<EntranceFixture|null>(null);
  const [beat,setBeat]=useState(0);
  const [fallback,setFallback]=useState(false);
  const pathname=usePathname();
  const oldPath=useRef(pathname);
  const load=useCallback(()=>{
    const node=host.current;
    if(!enabled.current || !node || core.current || pending.current || document.hidden || !cinematicAllowed())return;
    pending.current=true;
    const epoch=loadEpoch.current;
    const failed=()=>{
      if(epoch!==loadEpoch.current)return;
      ready.current=false;
      if(activeRef.current) setFallback(true);
    };
    void import("./stadiumDisplayScene").then(({mountStadiumDisplay})=>{
      if(epoch!==loadEpoch.current || !enabled.current)return;
      core.current=mountStadiumDisplay(node,{ready:()=>{if(epoch===loadEpoch.current)ready.current=true;},unavailable:failed,artError:()=>{}},true);
      core.current.cinematicFrame(0);
      const warmed=prepared.current.get(lastPrepared.current);
      if(warmed)paint(core.current,warmed);
    }).catch(failed).finally(()=>{if(epoch===loadEpoch.current)pending.current=false;});
  },[]);
  const warm=useCallback(()=>{
    enabled.current+=1;
    // No initializer, GL load, or fetch runs from the kickoff tap itself.
    const timer=window.setTimeout(()=>{
      if(window.requestIdleCallback) window.requestIdleCallback(load,{timeout:700}); else load();
    },170);
    document.addEventListener("visibilitychange",load);
    return ()=>{
      clearTimeout(timer); document.removeEventListener("visibilitychange",load);
      enabled.current=Math.max(0,enabled.current-1);
      if(!enabled.current&&!activeRef.current){
        loadEpoch.current++;ready.current=false;pending.current=false;prepared.current.clear();lastPrepared.current="";
        core.current?.destroy();core.current=null;
      }
    };
  },[load]);
  const prepare=useCallback((next:Prepared)=>{
    if(activeRef.current)return;
    const key=keyOf(next.spec);
    // One artwork per fixture: a tie warmed earlier keeps its cloth when another tie is prepared.
    if(prepared.current.get(key)?.art && !next.art)return;
    prepared.current.set(key,next);
    lastPrepared.current=key;
    if(core.current)paint(core.current,next);
  },[]);
  const close=useCallback((commit:boolean)=>{
    if(!activeRef.current)return;
    activeRef.current=null;
    setActive(null);
    if(commit)callback.current.commit(performance.now());
    else {callback.current.cancel();lastFocus.current?.focus({preventScroll:true});}
    if(!enabled.current) { loadEpoch.current++;ready.current=false;pending.current=false;core.current?.destroy();core.current=null; }
  },[]);
  const start=useCallback((spec:EntranceFixture|null,original:()=>void)=>{
    /* The stadium is for official matches only: a friendly goes straight to the kickoff. */
    if(spec?.kind==="friendly"){original();return;}
    const warmed=!!(spec && ready.current && core.current && !document.hidden && cinematicAllowed());
    if(callback.current.request(spec?keyOf(spec):"original",warmed,original,performance.now())!=="entrance" || !spec)return;
    activeRef.current=spec;
    lastFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const plan=prepared.current.get(keyOf(spec));
    if(core.current){paint(core.current,plan&&keyOf(plan.spec)===keyOf(spec)?plan:{spec});core.current.cinematicFrame(0);}
    setFallback(false);setBeat(0);setActive(spec);
  },[]);
  useEffect(()=>{
    if(pathname===oldPath.current)return;
    oldPath.current=pathname;
    close(false);
  },[pathname,close]);
  useEffect(()=>()=>{loadEpoch.current++;callback.current.cancel();core.current?.destroy();core.current=null;ready.current=false;},[]);
  useEffect(()=>{
    if(!active)return;
    focus.current?.focus({preventScroll:true});
    const startAt=performance.now();
    let frame=0, previousBeat=-1;
    const update=(now:number)=>{
      const elapsed=Math.min(Math.max(0,now-startAt),SEQUENCE_MS);
      const next=elapsed<4100?0:elapsed<8100?1:elapsed<CREST_CARD_MS?2:3;
      if(next!==previousBeat){previousBeat=next;setBeat(next);}
      core.current?.cinematicFrame(elapsed);
      if(elapsed<SEQUENCE_MS)frame=requestAnimationFrame(update);
    };
    frame=requestAnimationFrame(update);
    return ()=>cancelAnimationFrame(frame);
  },[active]);
  function key(e:KeyboardEvent<HTMLElement>) {
    if(e.key==="Escape"){e.preventDefault();close(false);}
    if(e.key!=="Tab")return;
    const controls=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if(!controls.length)return;
    const first=controls[0],last=controls.at(-1)!;
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
  }
  const caption=active?["Stadium",`${active.mine.name} supporters`,`${active.other.name} supporters`,""][beat]:"";
  return <Ctx.Provider value={{warm,prepare,start}}>
    {children}
    <section className={`stadium-entrance${active?" is-active":""}`} role={active?"dialog":undefined} aria-modal={active?true:undefined} aria-label={active?"Match entrance":undefined} aria-hidden={!active} onKeyDown={key}>
      <div className="stadium-entrance-canvas" ref={host} aria-hidden="true" style={fallback?{opacity:0}:undefined}/>
      {active&&<>
        <div className="stadium-entrance-top"><span>{caption}</span><button ref={focus} type="button" onClick={()=>close(true)}>Skip</button></div>
        {(beat===3||fallback)&&<div className="stadium-entrance-card">
          <div className="stadium-entrance-line">{active.line}</div>
          <div className="stadium-entrance-pair"><strong><img src={active.mine.logo} alt=""/>{active.mine.name}</strong><span>VS</span><strong>{active.other.name}<img src={active.other.logo} alt=""/></strong></div>
          <button className="stadium-entrance-start" type="button" onClick={()=>close(true)}>Start match</button>
        </div>}
        <button type="button" className="stadium-entrance-back" onClick={()=>close(false)}>Back</button>
      </>}
    </section>
  </Ctx.Provider>;
}

/** Warm the visual independently of the existing legal kickoff handler. No friendly calls the artwork API. */
export function useStadiumKickoff(spec:EntranceFixture|null,enabled:boolean,alsoPrepare?:EntranceFixture[]|null) {
  const controller=useContext(Ctx);
  const warm=controller?.warm,prepare=controller?.prepare,start=controller?.start;
  const specKey=spec?keyOf(spec):"";
  // The 3D model and its engine are only needed when he actually starts a match: warming them
  // the moment the screen opens cost every visit 354 KB of stadium and a megabyte of engine for
  // a match he may not play. Warm it once the screen has settled, or as soon as he touches it.
  useEffect(()=>{
    if(!enabled) return;
    // Warm as soon as the screen has painted (a friendly or a league match is one tap away),
    // and immediately on the first touch if that comes sooner. Waiting for the touch alone left
    // the scene still loading when PLAY MATCH was pressed, so the entrance opened on the card
    // with no stadium and no tifo in it.
    let id:number|undefined;
    const w=window as Window & { requestIdleCallback?:(cb:()=>void,opts?:{timeout:number})=>number };
    if(w.requestIdleCallback) id=w.requestIdleCallback(()=>void warm?.(),{timeout:1200});
    else id=window.setTimeout(()=>void warm?.(),900);
    const onFirst=()=>{ if(id!==undefined){ window.clearTimeout(id); } void warm?.(); };
    window.addEventListener("pointerdown",onFirst,{once:true,passive:true});
    return ()=>{ if(id!==undefined) window.clearTimeout(id); window.removeEventListener("pointerdown",onFirst); };
  },[enabled,warm]);
  useEffect(()=>{
    if(!enabled || !spec || !prepare || !cinematicAllowed())return;
    prepare({spec});
    if(spec.kind==="friendly")return;
    const abort=new AbortController();
    const timer=window.setTimeout(()=>void (async()=>{
      try {
        const {data}=await supabase.auth.getSession();
        if(!data.session || abort.signal.aborted)return;
        const query=new URLSearchParams({competition:spec.kind,fixture:spec.id});
        const result=await fetch(`/api/stadium/tifo?${query}`,{headers:{Authorization:`Bearer ${data.session.access_token}`},signal:abort.signal,cache:"no-store"});
        if(!result.ok)return;
        const art=await result.json() as Art;
        if(!abort.signal.aborted)prepare({spec,art});
      }catch{/* stadium remains ready without artwork */}
    })(),220);
    return ()=>{clearTimeout(timer);abort.abort();};
  // The identity key is stable across matchday clock renders.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[enabled,prepare,specKey]);
  // Other ties on the same screen get their cloth fetched too, so tapping any of them shows its own artwork.
  const extraKeys=(alsoPrepare??[]).map(keyOf).join("|");
  useEffect(()=>{
    if(!enabled || !prepare || !cinematicAllowed())return;
    const list=(alsoPrepare??[]).filter((item)=>item.kind!=="friendly");
    if(!list.length)return;
    const abort=new AbortController();
    const timer=window.setTimeout(()=>void (async()=>{
      try {
        const {data}=await supabase.auth.getSession();
        if(!data.session || abort.signal.aborted)return;
        for(const item of list){
          if(abort.signal.aborted)return;
          const query=new URLSearchParams({competition:item.kind,fixture:item.id});
          const result=await fetch(`/api/stadium/tifo?${query}`,{headers:{Authorization:`Bearer ${data.session.access_token}`},signal:abort.signal,cache:"no-store"});
          if(!result.ok)continue;
          const art=await result.json() as Art;
          if(!abort.signal.aborted)prepare({spec:item,art});
        }
      }catch{/* the stadium stays ready without artwork */}
    })(),420);
    return ()=>{clearTimeout(timer);abort.abort();};
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[enabled,prepare,extraKeys]);
  return (original:()=>void,picked:EntranceFixture|null=spec)=> start?start(picked,original):original();
}
