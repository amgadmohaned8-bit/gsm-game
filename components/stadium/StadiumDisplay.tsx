"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { supabase } from "@/lib/supabase";
import { clampTifoSize, MAX_TIFO_UPLOAD, SECTIONS, SECTION_NAMES, TIFO_SIZES, tifoSizeLabel, type StadiumManifest, type StadiumSection, type TifoImage, type TifoStyle } from "@/lib/stadiumTifo";
import type { mountStadiumDisplay } from "./cairoSceneAdapter";

type Scene = ReturnType<typeof mountStadiumDisplay>;
const API = "/api/stadium/tifo";
const DEFAULT_COLORS:[string,string] = ["#178958", "#e7f7f4"];
class FetchIssue extends Error { constructor(message:string,public status:number) { super(message); } }

/* A phone hands over a camera-sized file. Sending 3-4 MB up a mobile connection is what made
   adding a tifo feel slow; the server keeps the picture at 1024x768 anyway, so it is shrunk
   here first and only a couple of hundred kilobytes leave the phone. */
const MAX_EDGE = 1024;
async function forUpload(image: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(image);
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); return image; }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
    return blob && blob.size > 0 && blob.size < image.size ? blob : image;
  } catch { return image; }
}

async function call<T>(method: string, options: { path?: string; scope?: string; file?: Blob; signal?: AbortSignal } = {}):Promise<T> {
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
  const bar = useRef<HTMLElement>(null);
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
  const [view,setView]=useState<"pitch"|"air"|"stand">("pitch");
  const [styleBusy,setStyleBusy]=useState(false);
  const [sizeBusy,setSizeBusy]=useState(false);
  const [sceneEpoch,setSceneEpoch]=useState(0);
  const selected=manifest?.tifos[section];
  const latestView=useRef({ colors:DEFAULT_COLORS, tifos:manifest?.tifos??{}, focus, view });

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
    void import("./cairoSceneAdapter").then(({ mountStadiumDisplay })=>{
      if(!active)return;
      scene.current=mountStadiumDisplay(el,{ready:()=>{if(active)setReady(true);},unavailable:fallback, artError:()=>{if(active)setNotice("A saved image couldn't load. Refresh to try again.");}});
      scene.current.update(latestView.current);
    }).catch(fallback);
    return ()=>{active=false;scene.current?.destroy();scene.current=null;};
  },[sceneEpoch]);
  useEffect(()=>{
    latestView.current={colors:manifest?.club.colors??DEFAULT_COLORS,tifos:manifest?.tifos??{},focus,view};
    scene.current?.update(latestView.current);
  },[manifest,focus,view]);

  /* The kickoff banner follows the manager through every screen and parks in the bottom-right
     corner, which is where this bar now sits. Publish the height the bar occupies - the notice
     row counts too when it is up - so the banner can sit above it instead of on top of it. */
  useEffect(()=>{
    const el=bar.current;
    if(!el)return;
    const publish=()=>{
      const notice=el.querySelector<HTMLElement>(".stadium-display-notice");
      const top=Math.min(el.getBoundingClientRect().top, notice?notice.getBoundingClientRect().top:Infinity);
      document.documentElement.style.setProperty("--sd-bar-h", `${Math.max(0,Math.round(window.innerHeight-top))}px`);
    };
    publish();
    const watch=new ResizeObserver(publish);
    watch.observe(el);
    const rows=new MutationObserver(publish);
    rows.observe(el,{childList:true});
    window.addEventListener("resize",publish);
    return ()=>{watch.disconnect();rows.disconnect();window.removeEventListener("resize",publish);document.documentElement.style.removeProperty("--sd-bar-h");};
  },[]);

  const refreshScreen=()=>{
    if(sceneUnavailable){setSceneUnavailable(false);setSceneEpoch((n)=>n+1);}
    void refresh();
  };
  /* picking a stand frames it from the pitch, so the print he is working on is in front of him */
  const pickSection=(next:StadiumSection)=>{setSection(next);setFocus(next);setView("pitch");setConfirm(false);setNotice("");};
  const change=async (image?:File)=>{
    if(!manifest || busy || (!image && !selected))return;
    if (image && (!/^image\/(jpeg|png|webp)$/.test(image.type) || image.size>MAX_TIFO_UPLOAD)) {setNotice("Choose a JPEG, PNG or WebP smaller than 4 MB.");return;}
    ++manifestEpoch.current;
    setBusy(true);setConfirm(false);setNotice("");
    const query=new URLSearchParams({section});
    if(selected)query.set("version",selected.version);
    try {
      const body = image ? await forUpload(image) : undefined;
      const {tifo}=await call<{tifo:TifoImage|null}>(image?"PUT":"DELETE",{path:`?${query}`,scope:manifest.scopeKey,file:body});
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
  /* The style belongs to the artwork of one stand: two stands can hang a cloth and the third a cut-out. */
  const chooseStyle=async (next:TifoStyle)=>{
    if(!manifest || !selected || busy || styleBusy || selected.style===next)return;
    setStyleBusy(true);setNotice("");
    const query=new URLSearchParams({section,version:selected.version,style:next});
    /* A board may sit at 35% but a cloth may not, so switching to a cloth lifts the number to the
       smallest size a cloth can carry rather than showing him a print that cannot exist. */
    const lifted=clampTifoSize(next,selected.size??1);
    try {
      const {tifo}=await call<{tifo:TifoImage|null}>("PATCH",{path:`?${query}`,scope:manifest.scopeKey});
      if(lifted!==(selected.size??1)) await call<{tifo:TifoImage|null}>("PATCH",{path:`?${new URLSearchParams({section,version:selected.version,size:String(lifted)})}`,scope:manifest.scopeKey});
      setManifest((last)=>{
        if(!last || last.scopeKey!==manifest.scopeKey)return last;
        const tifos={...last.tifos};
        if(tifo)tifos[section]=tifo;
        return {...last,tifos};
      });
      setNotice(next==="cutout"?"This stand now shows a cut-out.":next==="sheets"?"This stand is now held up as sheets.":"This stand now shows a cloth.");
    }catch(error){
      setNotice(error instanceof Error?error.message:"That stand couldn't be changed.");
      if(error instanceof FetchIssue && [401,403,409].includes(error.status))void refresh(undefined,true);
    }finally{setStyleBusy(false);}
  };
  /* One number per stand: how much of the tier the print covers. 100% is the size every tifo had
     before this control, so nothing that is already up moves until he asks it to. */
  const chooseSize=async (next:number)=>{
    if(!manifest || !selected || busy || styleBusy || sizeBusy)return;
    const style=(selected.style??"cloth") as TifoStyle;
    const size=clampTifoSize(style,next);
    if((selected.size??1)===size)return;
    setSizeBusy(true);setNotice("");
    const query=new URLSearchParams({section,version:selected.version,size:String(size)});
    try {
      const {tifo}=await call<{tifo:TifoImage|null}>("PATCH",{path:`?${query}`,scope:manifest.scopeKey});
      setManifest((last)=>{
        if(!last || last.scopeKey!==manifest.scopeKey)return last;
        const tifos={...last.tifos};
        if(tifo)tifos[section]=tifo;
        return {...last,tifos};
      });
      setNotice(`This stand now covers ${tifoSizeLabel(size)} of the tier.`);
    }catch(error){
      setNotice(error instanceof Error?error.message:"That size couldn't be saved.");
      if(error instanceof FetchIssue && [401,403,409].includes(error.status))void refresh(undefined,true);
    }finally{setSizeBusy(false);}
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
    <section ref={bar} className="stadium-display-bar" aria-label="Club tifos">
      {(notice||sceneUnavailable)&&<div className="stadium-display-notice" aria-live="polite"><span>{notice||"The interactive view is unavailable. You can still manage your tifos."}</span><button type="button" disabled={busy} onClick={refreshScreen}>Refresh</button></div>}
      <div className="stadium-display-meta">
        <strong>Club tifos</strong>
        <span>{confirm?`Remove the tifo from ${SECTION_NAMES[section].toLowerCase()}?`:manifest?`${filled} of 3 stands · competitive matches only`:"Sign in to manage your tifos"}</span>
      </div>
      <div className="stadium-display-views" role="group" aria-label="Camera view">
        {([["pitch","From the pitch"],["air","From the air"],["stand","From the stand"]] as const).map(([id,label])=>
          <button type="button" key={id} aria-pressed={view===id} onClick={()=>setView(id)} disabled={!ready}>{label}</button>
        )}
      </div>
      <div className="stadium-display-stands" role="group" aria-label="Club stands">
        {SECTIONS.map((stand)=>{
          const art=manifest?.tifos[stand];
          return <button type="button" key={stand} aria-pressed={section===stand} data-filled={art?"true":"false"} onClick={()=>pickSection(stand)} disabled={busy}>
            <span className="stadium-display-thumb">
              {art?.imageUrl&&<img src={art.imageUrl} alt=""/>}
              {art&&section===stand&&<b className="stadium-display-tick" aria-hidden="true">✓</b>}
            </span>
            <span className="stadium-display-name">{SECTION_NAMES[stand]}</span>
          </button>;
        })}
      </div>
      {selected&&<div className="stadium-display-style" role="group" aria-label={`How the ${SECTION_NAMES[section].toLowerCase()} tifo is shown`}>
        <button type="button" aria-pressed={(selected.style??"cloth")==="cloth"} disabled={busy||styleBusy} onClick={()=>void chooseStyle("cloth")}>Cloth</button>
        <button type="button" aria-pressed={selected.style==="cutout"} disabled={busy||styleBusy} onClick={()=>void chooseStyle("cutout")}>Cut-out</button>
        <button type="button" aria-pressed={selected.style==="sheets"} disabled={busy||styleBusy} onClick={()=>void chooseStyle("sheets")}>Sheets</button>
      </div>}
      {selected&&<div className="stadium-display-size" role="group" aria-label={`How much of the ${SECTION_NAMES[section].toLowerCase()} tier the tifo covers`}>
        <span className="stadium-display-size-label">Size</span>
        {TIFO_SIZES.map((size)=>{
          const style=(selected.style??"cloth") as TifoStyle;
          const allowed=size>=clampTifoSize(style,size)-1e-9; // every stop is above both floors today
          return <button type="button" key={size} aria-pressed={Math.abs(clampTifoSize(style,selected.size??1)-size)<1e-9} disabled={busy||styleBusy||sizeBusy||!allowed} onClick={()=>void chooseSize(size)}>{tifoSizeLabel(size)}</button>;
        })}
      </div>}
      <div className="stadium-display-actions">
        {confirm?<><button type="button" onClick={()=>setConfirm(false)}>Keep tifo</button><button type="button" className="stadium-display-danger" onClick={()=>void change()}>Remove tifo</button></>:
        <><button type="button" className="stadium-display-primary" disabled={!manifest||busy} onClick={()=>file.current?.click()}>{busy?"Saving…":selected?"Replace image":"Add tifo"}</button>{selected&&<button type="button" disabled={busy} onClick={()=>setConfirm(true)}>Remove</button>}</>}
      </div>
      <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={chooseFile} />
    </section>
  </main>;
}

