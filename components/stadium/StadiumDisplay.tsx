"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { supabase } from "@/lib/supabase";
import { MAX_TIFO_UPLOAD, SECTIONS, SECTION_NAMES, type StadiumManifest, type StadiumSection, type TifoImage } from "@/lib/stadiumTifo";
import type { mountStadiumDisplay } from "./stadiumDisplayScene";

type Scene = ReturnType<typeof mountStadiumDisplay>;
const API = "/api/stadium/tifo";
const DEFAULT_COLORS:[string,string] = ["#178958", "#e7f7f4"];
class FetchIssue extends Error { constructor(message:string,public status:number) { super(message); } }

async function call<T>(method: string, options: { path?: string; scope?: string; file?: File; signal?: AbortSignal } = {}):Promise<T> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new FetchIssue("Sign in and choose a club to manage your tifos.",401);
  const headers: Record<string,string> = { Authorization:`Bearer ${data.session.access_token}` };
  if (options.scope) headers["X-Stadium-Scope"] = options.scope;
  if (options.file) headers["Content-Type"]="application/octet-stream";
  const response = await fetch(API+(options.path??""), { method, headers, body:options.file, signal:options.signal, cache:"no-store" });
  const reply = await response.json().catch(()=>null);
  if (!response.ok || !reply) throw new FetchIssue(reply?.error??"Couldn't finish that request. Try again.",response.status);
  return reply as T;
}

export default function StadiumDisplay() {
  const mount = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const scene=useRef<Scene|null>(null);
  const manifestEpoch=useRef(0);
  const [ready,setReady]=useState(false);
  const [sceneUnavailable,setSceneUnavailable]=useState(false);
  const [manifest,setManifest]=useState<StadiumManifest|null>(null);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [section,setSection]=useState<StadiumSection>("goal_end");
  const [focus,setFocus]=useState<StadiumSection|null>(null);
  const [sceneEpoch,setSceneEpoch]=useState(0);
  const selected=manifest?.tifos[section];
  const latestView=useRef({ colors:DEFAULT_COLORS, tifos:manifest?.tifos??{}, focus });

  const refresh = useCallback(async (signal?:AbortSignal, quiet=false) => {
    const epoch=++manifestEpoch.current;
    if(!quiet)setNotice("");
    try {
      const next=await call<StadiumManifest>("GET",{signal});
      if(!signal?.aborted && epoch===manifestEpoch.current) {
        setManifest(next);
        if (SECTIONS.some((stand)=>next.tifos[stand]&&!next.tifos[stand]?.imageUrl)) setNotice("A saved image couldn't load. Refresh to try again.");
      }
    } catch(error) {
      if(signal?.aborted || epoch!==manifestEpoch.current)return;
      if(error instanceof FetchIssue && [401,403].includes(error.status))setManifest(null);
      if(!quiet)setNotice(error instanceof Error?error.message:"Couldn't read your tifos.");
    }
  }, []);
  useEffect(()=>{
    const abort=new AbortController();
    void refresh(abort.signal);
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event)=>{
      if(event==="SIGNED_OUT"){++manifestEpoch.current;setManifest(null);setNotice("Sign in to manage your tifos.");}
    });
    return ()=>{abort.abort();subscription.unsubscribe();};
  },[refresh]);
  useEffect(()=>{
    const el=mount.current;
    if(!el)return;
    let active=true;
    const fallback=()=>{if(active){setReady(false);setSceneUnavailable(true);}};
    void import("./stadiumDisplayScene").then(({ mountStadiumDisplay })=>{
      if(!active)return;
      scene.current=mountStadiumDisplay(el,{ready:()=>{if(active)setReady(true);},unavailable:fallback, artError:()=>{if(active)setNotice("A saved image couldn't load. Refresh to try again.");}});
      scene.current.update(latestView.current);
    }).catch(fallback);
    return ()=>{active=false;scene.current?.destroy();scene.current=null;};
  },[sceneEpoch]);
  useEffect(()=>{
    latestView.current={colors:manifest?.club.colors??DEFAULT_COLORS,tifos:manifest?.tifos??{},focus};
    scene.current?.update(latestView.current);
  },[manifest,focus]);

  const refreshScreen=()=>{
    if(sceneUnavailable){setSceneUnavailable(false);setSceneEpoch((n)=>n+1);}
    void refresh();
  };
  const pickSection=(next:StadiumSection)=>{setSection(next);setFocus(next);setConfirm(false);setNotice("");};
  const change=async (image?:File)=>{
    if(!manifest || busy || (!image && !selected))return;
    if (image && (!/^image\/(jpeg|png|webp)$/.test(image.type) || image.size>MAX_TIFO_UPLOAD)) {setNotice("Choose a JPEG, PNG or WebP smaller than 4 MB.");return;}
    ++manifestEpoch.current;
    setBusy(true);setConfirm(false);setNotice("");
    const query=new URLSearchParams({section});
    if(selected)query.set("version",selected.version);
    try {
      const {tifo}=await call<{tifo:TifoImage|null}>(image?"PUT":"DELETE",{path:`?${query}`,scope:manifest.scopeKey,file:image});
      setManifest((last)=>{
        if(!last || last.scopeKey!==manifest.scopeKey)return last;
        const tifos={...last.tifos};
        if(tifo)tifos[section]=tifo;else delete tifos[section];
        return {...last,tifos};
      });
      setNotice(tifo&&!tifo.imageUrl?"Saved, but the image couldn't load. Refresh to see it.":image?(selected?"Tifo replaced.":"Tifo added."):"Tifo removed.");
    }catch(error){
      setNotice(error instanceof Error?error.message:"This stand couldn't be updated.");
      if(error instanceof FetchIssue && [401,403,409].includes(error.status))void refresh(undefined,true);
    }finally{setBusy(false);}
  };
  const chooseFile=(event: ChangeEvent<HTMLInputElement>)=>{
    const image=event.target.files?.[0];event.target.value="";if(image)void change(image);
  };
  const filled=manifest? SECTIONS.filter((stand)=>!!manifest.tifos[stand]).length : 0;
  return <main className="stadium-display" data-stadium-render={ready?"3d":"still"}>
    {/* The still is visible before the JS or GLB loads. It stays in place if WebGL fails. */}
    <div className="stadium-display-still" aria-hidden="true" />
    <div ref={mount} className={`stadium-display-view${ready?" is-rendered":""}`} role="region" aria-label="Stadium camera. Drag or use the arrow keys to orbit." tabIndex={ready?0:-1}/>
    <div role="banner" className="stadium-display-header">
      <Link className="stadium-display-back" href="/game/dashboard" aria-label="Back to club">←</Link>
      <div className="stadium-display-heading"><span>CLUB STADIUM</span><h1>Stadium Display</h1></div>
      {manifest&&<div className="stadium-display-club"><img src={manifest.club.logo} alt=""/><div><strong>{manifest.club.name}</strong><span>{manifest.mode==="room"?"Room career":"Solo career"}</span></div></div>}
    </div>
    {ready&&<button type="button" className="stadium-display-orbit" onClick={()=>setFocus(null)}>↔ <span>Drag to orbit</span></button>}
    <section className="stadium-display-panel" aria-label="Club tifos">
      <div className="stadium-display-panelhead"><div><span className="stadium-display-eyebrow">SUPPORTER DISPLAY</span><h2>Club tifos</h2></div>{manifest&&<span className="stadium-display-count">{filled} of 3 stands</span>}</div>
      <div className="stadium-display-stands" role="group" aria-label="Club stands">
        {SECTIONS.map((stand)=><button type="button" key={stand} aria-pressed={section===stand} onClick={()=>pickSection(stand)} disabled={busy}>
          <span><i className={manifest?.tifos[stand]?"is-filled":""}/>{SECTION_NAMES[stand]}</span><small>{!manifest?"Stand":manifest.tifos[stand]?"Tifo active":"Empty"}</small>
        </button>)}
      </div>
      <div className="stadium-display-actions">
        <p>{confirm?`Remove the tifo from ${SECTION_NAMES[section].toLowerCase()}?`:selected?`${SECTION_NAMES[section]} · Competitive matches only`:`${SECTION_NAMES[section]} · One image per stand`}</p>
        <div className="stadium-display-buttons">
          {confirm?<><button type="button" onClick={()=>setConfirm(false)}>Keep tifo</button><button type="button" className="stadium-display-danger" onClick={()=>void change()}>Remove tifo</button></>:
          <><button type="button" className="stadium-display-primary" disabled={!manifest||busy} onClick={()=>file.current?.click()}>{busy?"Saving…":selected?"Replace image":"Add tifo"}</button>{selected&&<button type="button" disabled={busy} onClick={()=>setConfirm(true)}>Remove</button>}</>}
        </div>
      </div>
      {(notice||sceneUnavailable)&&<div className="stadium-display-status" aria-live="polite"><span>{notice||(sceneUnavailable?"The interactive view is unavailable. You can still manage your tifos.":"")}</span><button type="button" disabled={busy} onClick={refreshScreen}>Refresh</button></div>}
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={chooseFile} />
    </section>
  </main>;
}
