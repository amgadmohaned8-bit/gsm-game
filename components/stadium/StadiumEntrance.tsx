"use client";

import { createContext, useContext, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { readSettings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { type EntranceFixture } from "@/lib/stadiumEntrance";
import { createKickoffGate } from "@/lib/stadiumKickoffGate.mjs";
import { BEAT_MINE_GOAL, BEAT_MINE_LEFT, BEAT_MINE_RIGHT, BEAT_AWAY_GOAL, BEAT_AWAY_LEFT, BEAT_AWAY_RIGHT, SEQUENCE_MS } from "@/lib/stadiumDirector";
import { SECTIONS, type StadiumClub, type StadiumTifos } from "@/lib/stadiumTifo";
import type { mountStadiumDisplay } from "./stadiumDisplayScene";
import "./stadiumEntrance.css";

type Renderer=ReturnType<typeof mountStadiumDisplay>;
type Art={mine: StadiumTifos;away:StadiumTifos};
type Prepared={spec:EntranceFixture;art?:Art};
type Controller={warm:()=>()=>void;prepare:(plan:Prepared)=>void;start:(spec:EntranceFixture|null,original:()=>void)=>void};
const ENTRANCE_TRACK="/entrance/entrance-bed.mp3";
const SOUND_KEY="gsm-entrance-sound";
const Ctx=createContext<Controller|null>(null);
const keyOf=(s:EntranceFixture)=>`${s.kind}:${s.id}:${s.mine.id}:${s.other.id}`;
const EMPTY:StadiumTifos={};

/* Only his own settings switch the entrance off. A phone that reports little memory, a
   data-saver flag or a reduced-motion preference used to drop the whole cinematic without a
   word, which is why a match could start with no entrance at all; those now only mean the
   card shows over the stadium still until the 3D arrives. */
function cinematicAllowed() {
  const {entrance,speed}=readSettings();
  return entrance && speed!=="instant";
}
const houseBoards=new Map<string,string>();
/* An AI opponent has no uploaded artwork and no manager to make one, so the away end gets a house
   board: the club's own crest on its own colours, drawn here. It is their badge, not an invented
   print, and a club that has uploaded its own tifo keeps it. */
export function houseBoardFor(club:StadiumClub):Promise<string>{
  return new Promise((resolve,reject)=>{
    const W=1024,H=768;
    const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
    const g=canvas.getContext("2d");
    if(!g){reject(new Error("no canvas"));return;}
    g.fillStyle=club.colors[0];g.fillRect(0,0,W,H);
    g.fillStyle=club.colors[1];g.fillRect(0,H*.34,W,H*.30);
    const logo=new Image();logo.crossOrigin="anonymous";
    logo.onload=()=>{
      const size=Math.min(H*.62,W*.62);
      g.save();g.globalAlpha=.94;g.fillStyle="#f7f7f7";
      g.beginPath();g.arc(W/2,H*.47,size*.56,0,Math.PI*2);g.fill();g.restore();
      g.drawImage(logo,(W-size)/2,H*.47-size/2,size,size);
      g.fillStyle=club.colors[0];
      g.font=`bold ${Math.round(H*.10)}px system-ui, sans-serif`;
      g.textAlign="center";g.textBaseline="middle";
      g.fillText(club.name.toUpperCase(),W/2,H*.88,W*.92);
      resolve(canvas.toDataURL("image/jpeg",.9));
    };
    logo.onerror=()=>reject(new Error("logo"));
    logo.src=club.logo;
  });
}
/* The opponent gets the same three stands he has. A club that uploaded its own artwork keeps it;
   every other club gets the house board - its crest on its own colours - in all three stands. */
function awayArt(api:Renderer,plan:Prepared) {
  const art={...(plan.art?.away??{})};
  if(SECTIONS.every((section)=>art[section]))return art;
  const other=plan.spec.other;
  const cached=houseBoards.get(other.id);
  if(!cached){void houseBoardFor(other).then((url)=>{houseBoards.set(other.id,url);paint(api,plan);}).catch(()=>{});return art;}
  for(const section of SECTIONS){
    if(!art[section]) art[section]={section,version:`house:${other.id}`,imageUrl:cached,updatedAt:"",style:"cloth"};
  }
  return art;
}
/* Set while the entrance waits for the print: the beats do not start until it is up, so his
   tifo is in his goal end from the first frame instead of turning up halfway through. */
let artPending=false;
/* The print is fetched the moment the artwork arrives, in parallel with the stadium model, so
   it is already decoded when the scene is ready to hang it. */
const warmedArt=new Set<string>();
function warmArt(url:string|null|undefined){
  if(!url||warmedArt.has(url)||typeof Image==="undefined")return;
  warmedArt.add(url);
  const image=new Image();image.decoding="async";image.src=url;
}
function paint(api:Renderer,plan:Prepared) {
  if(plan.art) artPending=false;
  const mine=plan.art?.mine??EMPTY;
  const away=awayArt(api,plan);
  for(const section of SECTIONS){warmArt(mine[section]?.imageUrl);warmArt(away[section]?.imageUrl);}
  api.update({colors:plan.spec.mine.colors,awayColors:plan.spec.other.colors,focus:null,tifos:mine,awayTifos:away});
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
  /* The entrance has its own crowd track, so it keeps its own switch: a manager who turned the
     game's short sounds off still gets the stadium, and can silence it from here in one tap. */
  const track=useRef<HTMLAudioElement|null>(null);
  const startedAt=useRef(0);
  const [soundOn,setSoundOn]=useState(true);
  const soundRef=useRef(true);
  useEffect(()=>{
    let stored=true;
    try{stored=localStorage.getItem(SOUND_KEY)!=="0";}catch{/* first run */}
    soundRef.current=stored;setSoundOn(stored);
  },[]);
  const trackVolume=()=>{
    const {volume}=readSettings();
    return volume==="low"?0.4:volume==="high"?0.92:0.68;
  };
  /* One audio element for the whole app: created while the stadium warms up, so the file is in
     the browser cache before the tap and the entrance never waits on sound. */
  const armTrack=useCallback(()=>{
    if(track.current || typeof window==="undefined")return;
    const el=new Audio(ENTRANCE_TRACK);
    el.preload="auto";el.loop=false;el.volume=trackVolume();
    el.setAttribute("playsinline","");
    track.current=el;
  },[]);
  const stopTrack=useCallback(()=>{
    const el=track.current;
    if(!el)return;
    /* fade instead of a cut when he skips halfway through the crowd */
    const from=el.volume, at=performance.now();
    const step=()=>{
      if(!track.current||track.current!==el)return;
      const k=Math.min(1,(performance.now()-at)/180);
      el.volume=from*(1-k);
      if(k<1)requestAnimationFrame(step);
      else{el.pause();el.currentTime=0;el.volume=trackVolume();}
    };
    requestAnimationFrame(step);
  },[]);
  const playTrack=useCallback((fromSeconds=0)=>{
    armTrack();
    const el=track.current;
    if(!el||!soundRef.current)return;
    try{el.currentTime=Math.max(0,Math.min(fromSeconds,el.duration||SEQUENCE_MS/1000));}catch{/* not seekable yet */}
    el.volume=trackVolume();
    void el.play().catch(()=>{/* the tap that started the entrance already allows audio; if the browser still refuses, the entrance runs silently */});
  },[armTrack]);
  const toggleSound=useCallback(()=>{
    const next=!soundRef.current;
    soundRef.current=next;setSoundOn(next);
    try{localStorage.setItem(SOUND_KEY,next?"1":"0");}catch{/* device storage full */}
    if(next&&activeRef.current) playTrack((performance.now()-startedAt.current)/1000);
    else stopTrack();
  },[playTrack,stopTrack]);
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
      core.current=mountStadiumDisplay(node,{ready:()=>{if(epoch!==loadEpoch.current)return;ready.current=true;if(activeRef.current)setFallback(false);},unavailable:failed,artError:()=>{}},true);
      core.current.cinematicFrame(0);
      const warmed=prepared.current.get(lastPrepared.current);
      if(warmed)paint(core.current,warmed);
    }).catch(failed).finally(()=>{if(epoch===loadEpoch.current)pending.current=false;});
  },[]);
  const warm=useCallback(()=>{
    enabled.current+=1;
    armTrack();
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
    const key=keyOf(next.spec);
    // One artwork per fixture: a tie warmed earlier keeps its cloth when another tie is prepared.
    if(prepared.current.get(key)?.art && !next.art)return;
    prepared.current.set(key,next);
    lastPrepared.current=key;
    /* Artwork that arrives after the entrance has started still goes up: the print belongs in
       the stand for his whole side of the entrance, not only on the last frame. */
    if(core.current && (!activeRef.current || keyOf(activeRef.current)===key))paint(core.current,next);
  },[]);
  const close=useCallback((commit:boolean)=>{
    if(!activeRef.current)return;
    activeRef.current=null;
    stopTrack();
    setActive(null);
    if(commit)callback.current.commit(performance.now());
    else {callback.current.cancel();lastFocus.current?.focus({preventScroll:true});}
    if(!enabled.current) { loadEpoch.current++;ready.current=false;pending.current=false;core.current?.destroy();core.current=null; }
  },[]);
  const start=useCallback((spec:EntranceFixture|null,original:()=>void)=>{
    /* The entrance plays whether or not the scene finished loading: a slow phone gets the card
       over the stadium still straight away instead of being taken to the match with no cinematic. */
    /* Official matches only: a friendly goes straight to its result, with no entrance and no tifo. */
    if(spec?.kind==="friendly"){original();return;}
    const canShow=!!(spec && cinematicAllowed());
    const scene=!!(ready.current && core.current && !document.hidden);
    if(callback.current.request(spec?keyOf(spec):"original",canShow,original,performance.now())!=="entrance" || !spec)return;
    activeRef.current=spec;
    if(!scene)load();
    lastFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const plan=prepared.current.get(keyOf(spec));
    if(core.current){paint(core.current,plan&&keyOf(plan.spec)===keyOf(spec)?plan:{spec});core.current.cinematicFrame(0);}
    if(!(plan&&keyOf(plan.spec)===keyOf(spec)&&plan.art)){
      artPending=true;
    }
    setFallback(!scene);setBeat(0);setActive(spec);
    startedAt.current=performance.now();
    playTrack(0);
  },[load]);
  useEffect(()=>{
    if(pathname===oldPath.current)return;
    oldPath.current=pathname;
    close(false);
  },[pathname,close]);
  useEffect(()=>()=>{loadEpoch.current++;callback.current.cancel();core.current?.destroy();core.current=null;ready.current=false;},[]);
  /* Off-screen the frames stop, and the kickoff gate is still holding the match behind this
     overlay: an entrance nobody is watching ends and the match starts instead. */
  useEffect(()=>{
    if(!active)return;
    const onHidden=()=>{if(document.hidden)close(true);};
    document.addEventListener("visibilitychange",onHidden);
    return ()=>document.removeEventListener("visibilitychange",onHidden);
  },[active,close]);
  useEffect(()=>{
    if(!active)return;
    focus.current?.focus({preventScroll:true});
    const startAt=performance.now();
    let frame=0, previousBeat=-1, paintedAt=0;
    /* However the scene behaves - a frame that throws, a phone that stops drawing - the entrance
       ends and the match starts: the gate is holding the kickoff until this closes. */
    const watchdog=window.setTimeout(()=>close(true),SEQUENCE_MS+2_500);
    const update=(now:number)=>{
      const waited=Math.min(Math.max(0,now-startAt),SEQUENCE_MS);
      /* Hold on the opening shot for at most 1.6s while the print is still arriving. */
      const elapsed=artPending&&waited<1_600?0:waited;
      const next=elapsed<BEAT_MINE_GOAL?0:elapsed<BEAT_MINE_LEFT?1:elapsed<BEAT_MINE_RIGHT?2:elapsed<BEAT_AWAY_GOAL?3:elapsed<BEAT_AWAY_LEFT?4:elapsed<BEAT_AWAY_RIGHT?5:6;
      if(next!==previousBeat){previousBeat=next;setBeat(next);}
      /* A slow camera move does not need 60 draws a second: 30 holds it smooth on a phone and
         halves the work the GPU does while the entrance runs. */
      if(now-paintedAt>=32){
        paintedAt=now;
        try{core.current?.cinematicFrame(elapsed);}
        catch(e){console.error("stadium frame",e);close(true);return;}
      }
      if(elapsed<SEQUENCE_MS)frame=requestAnimationFrame(update);
    };
    frame=requestAnimationFrame(update);
    return ()=>{window.clearTimeout(watchdog);cancelAnimationFrame(frame);};
  },[active,close]);
  function key(e:KeyboardEvent<HTMLElement>) {
    if(e.key==="Escape"){e.preventDefault();close(false);}
    if(e.key!=="Tab")return;
    const controls=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    if(!controls.length)return;
    const first=controls[0],last=controls.at(-1)!;
    if(e.shiftKey && document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey && document.activeElement===last){e.preventDefault();first.focus();}
  }
  const caption=active?["Stadium","Behind the goal","Left stand","Right stand","Their goal end","Their left stand","Their right stand"][beat]??"":"";
  return <Ctx.Provider value={{warm,prepare,start}}>
    {children}
    <section className={`stadium-entrance${active?" is-active":""}`} role={active?"dialog":undefined} aria-modal={active?true:undefined} aria-label={active?"Match entrance":undefined} aria-hidden={!active} onKeyDown={key}>
      <div className="stadium-entrance-canvas" ref={host} aria-hidden="true" style={fallback?{opacity:0}:undefined}/>
      {active&&<>
        <div className="stadium-entrance-top"><span>{caption}</span>
          <div className="stadium-entrance-actions">
            <button className="stadium-entrance-sound" type="button" aria-pressed={soundOn} aria-label={soundOn?"Sound on":"Sound off"} title={soundOn?"Sound on":"Sound off"} onClick={toggleSound}>
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M4 9.5h3.2L12 5.6v12.8L7.2 14.5H4z" fill="currentColor"/>
                {soundOn
                  ? <path d="M15.4 8.6a4.6 4.6 0 0 1 0 6.8M18 6a8 8 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>
                  : <path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/>}
              </svg>
            </button>
            <button ref={focus} type="button" onClick={()=>close(true)}>Skip</button>
          </div>
        </div>
        {(beat===6||fallback)&&<div className="stadium-entrance-card">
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
  // a match he may not play. Warm once the screen has painted, or as soon as he touches it.
  useEffect(()=>{
    if(!enabled || spec?.kind==="friendly") return;
    let id:number|undefined;
    const w=window as Window & { requestIdleCallback?:(cb:()=>void,opts?:{timeout:number})=>number };
    if(w.requestIdleCallback) id=w.requestIdleCallback(()=>void warm?.(),{timeout:1200});
    else id=window.setTimeout(()=>void warm?.(),900);
    const onFirst=()=>{ if(id!==undefined) window.clearTimeout(id); void warm?.(); };
    window.addEventListener("pointerdown",onFirst,{once:true,passive:true});
    return ()=>{ if(id!==undefined) window.clearTimeout(id); window.removeEventListener("pointerdown",onFirst); };
  },[enabled,warm]);
  useEffect(()=>{
    if(!enabled || !spec || spec.kind==="friendly" || !prepare || !cinematicAllowed())return;
    prepare({spec});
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

