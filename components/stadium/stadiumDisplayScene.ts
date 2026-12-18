import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";
import { SECTIONS, type StadiumSection, type StadiumTifos } from "@/lib/stadiumTifo";
import { stadiumShot } from "@/lib/stadiumDirector";
import { tifoClothGeometry, tifoCutoutGeometry } from "@/lib/stadiumTifoGeometry";

const SOURCE = "/stadium-display/crowd-v2.webp";
type View = { colors: [string, string]; tifos: StadiumTifos; focus: StadiumSection | null; awayColors?: [string,string]; awayTifos?: StadiumTifos };
type ClothKey = `${"mine"|"away"}:${StadiumSection}`;
const vertexShader = `
  varying vec3 pos; varying vec3 normalWorld; varying vec2 texCoord;
  uniform float seconds; uniform int kind;
  void main(){ vec3 p=position; if(kind==5) p.x+=.55*uv.x*sin(6.*uv.x+seconds*4.4+p.z*.37); pos=(modelMatrix*vec4(p,1.)).xyz; normalWorld=mat3(modelMatrix)*normal; texCoord=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }
`;
const fragmentShader = `
  varying vec3 pos; varying vec3 normalWorld; varying vec2 texCoord;
  uniform sampler2D surface; uniform sampler2D crowdTile; uniform int kind;
  uniform vec3 tone; uniform vec3 clubA; uniform vec3 clubB; uniform vec3 awayA; uniform vec3 awayB; uniform float seconds;
  uniform bool mapped; uniform bool crowdReady;
  void main(){
    vec3 n=normalize(normalWorld);
    float shade=.58+.27*max(0.,dot(n,normalize(vec3(-.18,.8,.45))))+.15*max(0.,dot(n,normalize(vec3(.44,.7,-.40))));
    vec3 col=tone*(mapped ? mix(vec3(1.),sqrt(max(vec3(0.),texture2D(surface,texCoord).rgb)),.62) : vec3(1.));
    if(kind==1 || kind==2){
      float rad=max(abs(pos.x)-20.,abs(pos.z));
      bool upper=kind==2;
      bool seat=upper ? rad>63.9 && rad<80.8 && pos.y>16.45 : rad>44.6 && rad<62.9 && pos.y>1.3;
      if(seat && crowdReady){
        bool end=abs(pos.x)>abs(pos.z)*1.23;
        float x=end?pos.z:pos.x+39.;
        vec2 tile=vec2(x/31.0+(upper?.34:0.)+.075*sin(rad*.47), (rad-(upper?64.:44.5))/13.4 + .085*sin(x*.23));
        /* Two scales of the same tile: the second, much larger and offset, breaks the
           repeat that made the stands read as one repeating pattern of blocks. */
        vec3 fine=texture2D(crowdTile,tile).rgb;
        vec3 broad=texture2D(crowdTile,tile*0.31+vec2(.217,.413)).rgb;
        vec3 detail=clamp(mix(fine,vec3(broad.r*.92,broad.g*.96,broad.b),.34),0.,1.);
        /* Far away a crowd is a colour, not dots: fade the individual figures out with
           distance so the stands read as a packed terrace instead of noise. */
        float far=smoothstep(34.,150.,length(cameraPosition-pos));
        vec3 a=pos.x<0.?clubA:awayA; vec3 b=pos.x<0.?clubB:awayB;
        vec3 shirt=mix(a,b,smoothstep(.20,.72,detail.b));
        vec3 skin=vec3(.93,.65,.46)*(detail.g*.74);
        float variation=.90+.07*sin(x*.47+pos.y*.4)+.05*sin(x*.17+pos.y*.76);
        vec3 crowd=(vec3(.060,.084,.105)+shirt*detail.r*.94+skin+vec3(.79,.80,.84)*detail.b*.43)*variation;
        /* Far away the individuals stop being readable: the stand becomes one dark mass of
           club colour with the crowd's warmth in it, which is how a packed terrace looks. */
        vec3 mass=mix(vec3(.055,.068,.082),mix(a,b,.5)*.34,.62);
        col=mix(crowd,mass,far*.86);
        shade=.95;
      }
    }else if(kind==3){
      vec3 direction=normalize(vec3(.3,.84,-.45));
      float rip=.88+.10*sin(texCoord.x*59.+texCoord.y*5.)+.065*sin(texCoord.x*111.5-texCoord.y*4.);
      float body=.86+.25*abs(dot(n,direction));
      col=pow(max(vec3(0.),texture2D(surface,texCoord).rgb),vec3(.49))*rip*body;
      shade=1.;
    }else if(kind==5){
      vec3 a=pos.x<0.?clubA:awayA, b=pos.x<0.?clubB:awayB;
      col=mix(a,b,step(.63,texCoord.y)+step(.22,texCoord.y)*step(texCoord.y,.41));shade=.85+.15*sin(texCoord.x*6.+seconds*4.4);
    }else if(kind==6){
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.4) discard;
      col=pow(max(vec3(0.),print.rgb),vec3(.48))*(1.14+.14*max(0.,dot(n,normalize(vec3(.35,.8,.45)))));
      shade=1.;
    }else if(kind==4){
      vec2 p=abs(pos.xz);float l=10.;
      l=min(l,abs(p.x-52.5)+(p.y>34.3?8.:0.));l=min(l,abs(p.y-34.)+(p.x>52.8?8.:0.));
      l=min(l,p.x+(p.y>34.2?8.:0.));l=min(l,abs(length(p)-9.15));
      l=min(l,abs(p.x-36.)+(p.y>20.2?8.:0.));l=min(l,abs(p.y-20.16)+(p.x<36.||p.x>52.5?8.:0.));
      l=min(l,abs(p.x-47.)+(p.y>9.2?8.:0.));l=min(l,abs(p.y-9.16)+(p.x<47.||p.x>52.5?8.:0.));
      l=min(l,length(p-vec2(41.5,0.))-.17);l=min(l,length(p)-.19);
      col=mix(mix(vec3(.10,.27,.20),vec3(.16,.38,.27),step(.5,fract((pos.x+70.)/16.))),vec3(.76,.86,.81),1.-smoothstep(.07,.24,l));
    }
    col*=shade;
    if(kind!=3) col+=vec3(.040,.065,.09)*exp(-pow(length((pos-vec3(0.,27.,-37.))*vec3(.010,.024,.014)),2.));
    gl_FragColor=vec4(col,1.);
  }
`;

/* Fireworks: nothing to download. Each spark knows where it was launched, which way it
   flew and when, and the shader draws it from the clock, so a burst costs no CPU work. */
const fireworkVertex = `
  attribute vec3 origin; attribute vec3 dir;
  attribute float speed; attribute float delay; attribute float life; attribute float pick; attribute float tail;
  uniform float seconds; uniform float scale; uniform vec3 clubA; uniform vec3 clubB; uniform float cycle; uniform float trail;
  varying vec3 colour; varying float fade;
  void main(){
    float lag = tail * 0.026;
    float t = mod(seconds - delay - lag, cycle);
    float k = clamp(t / life, 0.0, 1.0);
    vec3 p = origin + dir * (speed * t) - vec3(0.0, 4.4 * t * t, 0.0);
    float taper = 1.0 - tail / trail;
    fade = step(t, life) * pow(1.0 - k, 0.45) * (0.25 + 0.75 * taper);
    vec3 hot = mix(vec3(1.0, 0.72, 0.28), mix(clubA, clubB, pick), 0.6);
    colour = hot * (1.25 - 0.45 * k);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(scale * 430.0 * (0.45 + 0.55 * taper) * (0.75 + 0.5 * (1.0 - k)) / max(1.0, -mv.z), 1.6, 30.0);
  }
`;
const fireworkFragment = `
  varying vec3 colour; varying float fade;
  void main(){
    vec2 d = gl_PointCoord - vec2(0.5);
    float r = length(d);
    if (r > 0.5 || fade <= 0.001) discard;
    float core = smoothstep(0.5, 0.0, r);
    gl_FragColor = vec4(colour * (0.6 + 1.1 * core), fade * core);
  }
`;

/* The crowd is geometry now: one small card per seat, turned to face the pitch and tinted
   from the club colours, so the stands read as people instead of a repeating texture. */
const crowdCardVertex = `
  attribute float side; attribute float mixAB; attribute float neutral; attribute float shade;
  uniform vec3 clubA; uniform vec3 clubB; uniform vec3 awayA; uniform vec3 awayB;
  varying vec3 vTint; varying vec2 vUv; varying float vDepth;
  void main(){
    vec3 a = side < 0.5 ? clubA : awayA;
    vec3 b = side < 0.5 ? clubB : awayB;
    vTint = mix(mix(a, b, mixAB), vec3(.14, .15, .17), neutral) * shade;
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vDepth = -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const crowdCardFragment = `
  uniform sampler2D person;
  varying vec3 vTint; varying vec2 vUv; varying float vDepth;
  void main(){
    vec4 t = texture2D(person, vUv);
    if (t.a < 0.35) discard;
    float fog = smoothstep(180.0, 320.0, vDepth);
    gl_FragColor = vec4(mix(vTint * t.rgb, vec3(.045, .06, .075), fog), 1.0);
  }
`;
function uiColor(hex: string) {
  const c = new T.Color(hex).convertLinearToSRGB();
  return new T.Vector3(c.r, c.g, c.b);
}

export function mountStadiumDisplay(host: HTMLDivElement, callbacks: { ready: () => void; unavailable: () => void; artError: () => void }, cinematic=false) {
  const renderer = new T.WebGLRenderer({ alpha: false, antialias: false, powerPreference: "low-power" });
  renderer.setClearColor(0x0b1825, 1);
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(63, 1, .45, 600);
  const textures = new T.TextureLoader();
  const baseTextures = new Set<T.Texture>();
  const allMaterials = new Set<T.Material>();
  const geometries = new Set<T.BufferGeometry>();
  const cloths = new Map<ClothKey, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  const cutouts = new Map<StadiumSection, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  const cutoutImages = new Map<StadiumSection, { version: string; texture: T.Texture | null }>();
  const cutoutBacks = new Map<StadiumSection, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  const images = new Map<ClothKey, { version: string; texture: T.Texture | null }>();
  const crowdUniform = { value: false };
  const crowdMap = { value: null as T.Texture | null };
  const shirt = { value: uiColor("#178958") }, trim = { value: uiColor("#ffffff") };
  const visitor={value:uiColor("#6182b5")}, visitorTrim={value:uiColor("#c4d4f0")};
  const timeUniform={value:0};
  let cinemaMs:number|null=null;
  let pyroLive=false; let tick:ReturnType<typeof setTimeout>|null=null;
  let alive=true, modelReady=false, first=true, request=0;
  let angle=Math.atan2(25,47), altitude=31, radius=Math.hypot(47,25);
  let aim = new T.Vector3(-24,5,-4);
  let requestedFocus: StadiumSection | null = null;
  let move: { from: [number,number,number]; to: [number,number,number]; aim: T.Vector3; target: T.Vector3; start: number } | null=null;
  /* Camera presets, eye then aim in world units. This is the landscape set the display has
     always used, written as eye and aim so both orientations share one shape. */
  type Shot = [number, number, number, number, number, number];
  const landscapeShots: Record<"default" | StadiumSection, Shot> = {
    default: [46.7, 31, 24.9, -24, 5, -4],
    goal_end: [47.9, 30, 25, -46, 9, 0],
    left_sideline: [29.6, 35, 31.2, -27, 7, -25],
    right_sideline: [29.6, 35, -31.2, -27, 7, 25],
  };
  /* A tall phone screen cannot hold the bowl from the landscape camera: it leaves a wide band of
     empty sky above the roof and pushes the goal-end cloth off the left edge. Portrait looks at
     the club's stand from the pitch and tilts down, so the stand and its whole cloth sit across
     the top of the frame and the pitch fills the rest. */
  const portraitShots: Record<StadiumSection, Shot> = {
    goal_end: [54, 15, 0, -58, -16, 0],
    left_sideline: [-32, 15, 48, -32, -16, -62],
    right_sideline: [-32, 15, -48, -32, -16, 62],
  };
  let artSections: StadiumSection[] = [];
  let touched = false, framed: boolean | null = null;
  /* On a phone the display opens on the stand that carries the club's cloth, so the artwork is
     what the manager sees first rather than an empty end. */
  const standWithArt = (focus: StadiumSection | null): StadiumSection =>
    focus ?? (artSections.includes("goal_end") ? "goal_end" : artSections[0] ?? "goal_end");
  const shotView = (shot: Shot) => { const [ex, ey, ez] = shot; return { angle: Math.atan2(ez, ex), altitude: ey, radius: Math.hypot(ex, ez), aim: new T.Vector3(shot[3], shot[4], shot[5]) }; };
  function place(shot: Shot) { const view = shotView(shot); angle = view.angle; altitude = view.altitude; radius = view.radius; aim = view.aim; move = null; }
  let drag: { id: number; x: number; y: number } | null=null;
  /* How many screen pixels one CSS pixel of this document covers. The shell draws the game
     in a 576-tall stage inside a frame and scales that frame up to the window, so a pixel here
     is bigger than a pixel on the glass and the frame's rect against its own viewport is the
     factor. Without it the stadium renders at stage size and is stretched to the screen. */
  function shownScale(el: HTMLElement) {
    try {
      const frame = window.frameElement as HTMLElement | null;
      if (frame) {
        const rect = frame.getBoundingClientRect();
        const ratio = rect.width / Math.max(1, window.innerWidth);
        if (Number.isFinite(ratio) && ratio > 0) return Math.max(1, Math.min(4, ratio));
      }
    } catch {}
    const local = el.getBoundingClientRect().width / Math.max(1, el.clientWidth);
    return Number.isFinite(local) && local > 0 ? Math.max(1, Math.min(4, local)) : 1;
  }
  /* A cut-out tifo has no background: the club's print stands in the stand by itself, the way
     a board does. An upload that already carries transparency is used as it is. An opaque one
     has its background taken out from the edges inward, so only what is joined to the border
     goes; if almost the whole print would go, there was no background to remove and the board
     keeps the print as it is. */
  function cutoutTexture(source: CanvasImageSource & { width: number; height: number }): { texture: T.Texture; cutout: boolean } | null {
    const w = source.width, h = source.height;
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context || !w || !h) return null;
    context.drawImage(source, 0, 0, w, h);
    const data = context.getImageData(0, 0, w, h), pixels = data.data;
    const texture = new T.CanvasTexture(canvas);
    const alpha = new Uint8Array(w * h);
    let r = 0, g = 0, b = 0, samples = 0, alreadyClear = 0, spread = 0;
    const read = (x: number, y: number) => {
      const i = (y * w + x) * 4;
      alpha[y * w + x] = pixels[i + 3];
      if (pixels[i + 3] < 250) alreadyClear++;
      r += pixels[i]; g += pixels[i + 1]; b += pixels[i + 2]; samples++;
    };
    const stepX = Math.max(1, Math.floor(w / 64)), stepY = Math.max(1, Math.floor(h / 64));
    for (let x = 0; x < w; x += stepX) { read(x, 0); read(x, h - 1); }
    for (let y = 0; y < h; y += stepY) { read(0, y); read(w - 1, y); }
    if (alreadyClear > samples * .5) return { texture, cutout: true };
    r /= samples; g /= samples; b /= samples;
    // A clean background is one colour. A print that runs to its own edges has no background to
    // take out, so it stays a full board instead of being eaten away from the border inwards.
    for (let x = 0; x < w; x += stepX) { const i = x * 4; spread += (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2; }
    for (let y = 0; y < h; y += stepY) { const i = (y * w + w - 1) * 4; spread += (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2; }
    if (spread / Math.max(1, samples) > 900) return { texture, cutout: false };
    const near = 42;
    const seen = new Uint8Array(w * h), stack: number[] = [];
    const look = (x: number, y: number) => {
      const idx = y * w + x;
      if (seen[idx]) return;
      seen[idx] = 1;
      const i = idx * 4;
      if (pixels[i + 3] < 250 || Math.hypot(pixels[i] - r, pixels[i + 1] - g, pixels[i + 2] - b) < near) stack.push(idx);
    };
    for (let x = 0; x < w; x++) { look(x, 0); look(x, h - 1); }
    for (let y = 0; y < h; y++) { look(0, y); look(w - 1, y); }
    let cleared = 0;
    while (stack.length) {
      const idx = stack.pop()!;
      pixels[idx * 4 + 3] = 0; cleared++;
      const x = idx % w, y = (idx - x) / w;
      if (x > 0) look(x - 1, y);
      if (x < w - 1) look(x + 1, y);
      if (y > 0) look(x, y - 1);
      if (y < h - 1) look(x, y + 1);
    }
    const cutout = cleared <= w * h * .55;
    if (!cutout) for (let idx = 0; idx < w * h; idx++) pixels[idx * 4 + 3] = alpha[idx];
    context.putImageData(data, 0, 0);
    return { texture, cutout };
  }
  const invalidate = () => { if (!request && alive) request = requestAnimationFrame(draw); };
  const resize = new ResizeObserver(invalidate);
  resize.observe(host);
  /* The game draws itself in a 576-tall stage and scales that stage up to the screen, so a
     CSS pixel inside the stage is more than one pixel on the glass. The stadium has to be
     rendered at the size it is actually shown at, or a 1134-wide render is stretched over a
     1600-wide window and reads as a soft, washed-out image next to crisp text. */
  const onWindowResize = () => invalidate();
  window.addEventListener("resize", onWindowResize);
  function draw(now: number) {
    request=0;
    if (!alive || !modelReady || document.hidden) return;
    const w=host.clientWidth,h=host.clientHeight;
    if (!w || !h) return;
    /* Portrait and landscape need different cameras. Place it once per orientation, so a rotation
       re-frames and an ordinary redraw never pulls the camera out from under a drag. */
    if (framed !== (w < h)) { framed = w < h; place(framed ? portraitShots[standWithArt(requestedFocus)] : landscapeShots[requestedFocus ?? "default"]); }
    const mobile = Math.min(w,h) < 480;
    const want = Math.min(3, (window.devicePixelRatio || 1) * shownScale(host));
    const budget = mobile ? 2_200_000 : 4_600_000;
    const scale = Math.max(1, Math.min(want, Math.sqrt(budget / (w * h)), mobile ? 2.2 : 3));
    const bw=Math.max(1,Math.round(w*scale)),bh=Math.max(1,Math.round(h*scale));
    if (renderer.domElement.width!==bw || renderer.domElement.height!==bh) renderer.setSize(bw,bh,false);
    if (move) {
      const x=Math.min(1,(now-move.start)/510),v=1-(1-x)**3;
      [angle,altitude,radius]=move.from.map((p,i)=>T.MathUtils.lerp(p,move!.to[i],v));
      aim.copy(move.aim).lerp(move.target,v);
      if (x>=1) move=null;
      else invalidate();
    }
    camera.aspect=w/h;
    camera.fov=w<h ? 74 : 68;
    camera.position.set(Math.cos(angle)*radius,altitude,Math.sin(angle)*radius);
    camera.lookAt(aim);
    if(cinemaMs!==null){const shot=stadiumShot(cinemaMs,w<h);camera.position.set(...shot.eye);camera.lookAt(...shot.look);camera.fov=shot.fov;}
    camera.updateProjectionMatrix();
    try { renderer.render(scene,camera); } catch { callbacks.unavailable();return; }
    if (first) { first=false; host.dataset.stadiumRendered="true"; callbacks.ready(); }
    /* Pyro and flags move, so the display keeps a slow loop of its own. 20fps is enough for
       sparks and costs a fraction of a full-rate loop. */
    if (pyroLive && cinemaMs === null && !document.hidden && tick === null) {
      timeUniform.value = now / 1000;
      tick = setTimeout(() => { tick = null; invalidate(); }, 50);
    }
  }
  function makeMaterial(kind: number, rgb: [number, number, number], map: T.Texture | null) {
    const mat=new T.ShaderMaterial({ vertexShader, fragmentShader, side:T.DoubleSide, uniforms:{
      tone:{value:new T.Vector3(...rgb)}, kind:{value:kind}, surface:{value:map}, mapped:{value:!!map},
      clubA:shirt,clubB:trim,awayA:visitor,awayB:visitorTrim,crowdReady:crowdUniform,crowdTile:crowdMap,seconds:timeUniform,
    } });
    allMaterials.add(mat);
    return mat;
  }
  for (const side of (cinematic ? ["mine","away"] as const : ["mine"] as const)) for (const section of SECTIONS) {
    const geo=tifoClothGeometry(section,side==="away");
    geometries.add(geo);
    const cloth=new T.Mesh(geo,makeMaterial(3,[1,1,1],null));
    cloth.visible=false;
    cloths.set(`${side}:${section}`,cloth);
    scene.add(cloth);
  }
  for (const section of SECTIONS) {
    const geo=tifoCutoutGeometry(section);
    geometries.add(geo);
    const board=new T.Mesh(geo,makeMaterial(6,[1,1,1],null));
    board.visible=false;
    cutouts.set(section,board);
    scene.add(board);
    // A board has a back: one step behind the print it gives the cut-out its thickness.
    const back=new T.Mesh(geo,makeMaterial(0,[.06,.095,.135],null));
    back.visible=false;
    cutoutBacks.set(section,back);
    scene.add(back);
  }
  if(cinematic) {
    const p:number[]=[],n:number[]=[],uv:number[]=[],idx:number[]=[];
    for(const side of [-1,1]) for(const [j,z] of [-47,-43,-40,40,43,46].entries()) {
      const x=side*(68+(j%3)*3.3), y=6+(j%3)*1.55, width=2.75+(j%3)*.72;
      const a=p.length/3;
      for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]) {p.push(x,y+v*(width*.56),z+u*width);n.push(side,0,0);uv.push(u,v);}
      idx.push(a,a+1,a+2,a+1,a+3,a+2);
    }
    const geo=new T.BufferGeometry();geo.setAttribute("position",new T.Float32BufferAttribute(p,3));geo.setAttribute("normal",new T.Float32BufferAttribute(n,3));geo.setAttribute("uv",new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geometries.add(geo);
    scene.add(new T.Mesh(geo,makeMaterial(5,[1,1,1],null)));
  }
  {
    /* Banners on the front of the lower tier and flags along the top: big, in club colours,
       readable from the far side of the ground. */
    const pos: number[] = [], idx: number[] = [], tint: number[] = [];
    const quad = (cx: number, cy: number, cz: number, w: number, h: number, ax: number, az: number, pick: number) => {
      const base = pos.length / 3;
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        pos.push(cx + ax * sx * w, cy + sy * h, cz + az * sx * w);
        tint.push(pick, pick, pick);
      }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    };
    for (let i = 0; i < 10; i++) {
      const t = (i / 10) * 2 - 1;                     // along the long side
      quad(-20 + t * 46, 3.6, -44.6, 4.2, 1.5, 1, 0, i % 2);
      quad(-20 + t * 46, 3.6, 44.6, 4.2, 1.5, 1, 0, (i + 1) % 2);
    }
    for (let i = 0; i < 6; i++) {
      const t = (i / 6) * 2 - 1;
      quad(-65.5, 3.8, t * 30, 4.6, 1.6, 0, 1, i % 2);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("tint", new T.Float32BufferAttribute(tint, 3));
    geo.setIndex(idx);
    geometries.add(geo);
    const mat = new T.ShaderMaterial({
      vertexShader: `attribute vec3 tint; varying vec3 vTint; void main(){ vTint=tint; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 clubA; uniform vec3 clubB; varying vec3 vTint; void main(){ vec3 c=mix(clubA,clubB,step(.5,vTint.r)); gl_FragColor=vec4(c*.82+vec3(.04),1.); }`,
      side: T.DoubleSide,
      uniforms: { clubA: shirt, clubB: trim },
    });
    allMaterials.add(mat);
    scene.add(new T.Mesh(geo, mat));
  }
  {
    /* Fireworks. From the display camera the roof closes the sky, so these break just over the
       stands, inside the bowl. Each shell is a bright flash, a warm glow, a puff of smoke and
       sparks that leave trails and fall: five of them, slow, so each one reads as a firework. */
    const shells: [number, number, number][] = [[-52, 33, -44], [-24, 35, -45], [2, 31, -43], [-62, 29, -8], [-52, 27, 10], [20, 28, -46]];
    const CYCLE = 7.0, TRAIL = 8;
    const per = 130;
    const sparkCount = shells.length * per * TRAIL;
    const o = new Float32Array(sparkCount * 3), dir = new Float32Array(sparkCount * 3);
    const speed = new Float32Array(sparkCount), delay = new Float32Array(sparkCount), life = new Float32Array(sparkCount);
    const pick = new Float32Array(sparkCount), tail = new Float32Array(sparkCount);
    let n = 0;
    for (let b = 0; b < shells.length; b++) {
      const [ox, oy, oz] = shells[b];
      for (let i = 0; i < per; i++) {
        /* an even shell, slightly flattened, so it opens as a ball of fire */
        const u = (i / per) * 2 - 1, theta = i * 2.399963, r = Math.sqrt(Math.max(0, 1 - u * u));
        const dx = Math.cos(theta) * r, dy = u * 0.82, dz = Math.sin(theta) * r;
        const sp = 12 + ((i * 53) % 17) / 17 * 8;
        const dl = b * 1.45;
        const lf = 2.1 + ((i * 23) % 11) / 11 * 0.9;
        const pk = ((i + b) % 3) === 0 ? 1 : 0;
        for (let ta = 0; ta < TRAIL; ta++) {
          o[n * 3] = ox; o[n * 3 + 1] = oy; o[n * 3 + 2] = oz;
          dir[n * 3] = dx; dir[n * 3 + 1] = dy; dir[n * 3 + 2] = dz;
          speed[n] = sp; delay[n] = dl; life[n] = lf; pick[n] = pk; tail[n] = ta;
          n++;
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(sparkCount * 3), 3));
    geo.setAttribute("origin", new T.Float32BufferAttribute(o, 3));
    geo.setAttribute("dir", new T.Float32BufferAttribute(dir, 3));
    geo.setAttribute("speed", new T.Float32BufferAttribute(speed, 1));
    geo.setAttribute("delay", new T.Float32BufferAttribute(delay, 1));
    geo.setAttribute("life", new T.Float32BufferAttribute(life, 1));
    geo.setAttribute("pick", new T.Float32BufferAttribute(pick, 1));
    geo.setAttribute("tail", new T.Float32BufferAttribute(tail, 1));
    geometries.add(geo);
    const mat = new T.ShaderMaterial({
      vertexShader: fireworkVertex, fragmentShader: fireworkFragment,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { seconds: timeUniform, scale: { value: 1 }, clubA: shirt, clubB: trim, cycle: { value: CYCLE }, trail: { value: TRAIL } },
    });
    allMaterials.add(mat);
    const sparks = new T.Points(geo, mat);
    sparks.frustumCulled = false;
    scene.add(sparks);

    /* the burst itself: a white-hot flash, then a warm glow that sits on the stand behind it */
    const gOrigin = new Float32Array(shells.length * 2 * 3), gDelay = new Float32Array(shells.length * 2);
    const gPick = new Float32Array(shells.length * 2), gKind = new Float32Array(shells.length * 2);
    shells.forEach(([x, y, z], i) => {
      for (let kind = 0; kind < 2; kind++) {
        const j = i * 2 + kind;
        gOrigin[j * 3] = x; gOrigin[j * 3 + 1] = y; gOrigin[j * 3 + 2] = z;
        gDelay[j] = i * 1.45; gPick[j] = i % 2; gKind[j] = kind;
      }
    });
    const gg = new T.BufferGeometry();
    gg.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(shells.length * 2 * 3), 3));
    gg.setAttribute("origin", new T.Float32BufferAttribute(gOrigin, 3));
    gg.setAttribute("gdelay", new T.Float32BufferAttribute(gDelay, 1));
    gg.setAttribute("gpick", new T.Float32BufferAttribute(gPick, 1));
    gg.setAttribute("gkind", new T.Float32BufferAttribute(gKind, 1));
    geometries.add(gg);
    const gm = new T.ShaderMaterial({
      vertexShader: `attribute vec3 origin; attribute float gdelay; attribute float gpick; attribute float gkind;
        uniform float seconds; uniform float scale; uniform vec3 clubA; uniform vec3 clubB; uniform float cycle;
        varying vec3 colour; varying float fade;
        void main(){
          float t = mod(seconds - gdelay, cycle);
          float k; float sz;
          if (gkind < 0.5) {
            k = clamp(t / 0.5, 0.0, 1.0);
            fade = step(t, 0.5) * pow(1.0 - k, 2.2);
            colour = vec3(1.0, 0.96, 0.86);
            sz = 420.0 * (1.0 + k * 1.6);
          } else {
            k = clamp(t / 1.8, 0.0, 1.0);
            fade = step(t, 1.8) * pow(1.0 - k, 1.7) * 0.9;
            colour = mix(vec3(1.0, 0.52, 0.16), mix(clubA, clubB, gpick), 0.3);
            sz = 1500.0 * (1.0 + k * 0.9);
          }
          vec4 mv = modelViewMatrix * vec4(origin, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(scale * sz / max(1.0, -mv.z), 10.0, 520.0);
        }`,
      fragmentShader: `varying vec3 colour; varying float fade;
        void main(){ vec2 d = gl_PointCoord - vec2(0.5); float r = length(d) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, 2.4); gl_FragColor = vec4(colour * a * fade, a * fade); }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { seconds: timeUniform, scale: { value: 1 }, clubA: shirt, clubB: trim, cycle: { value: CYCLE } },
    });
    allMaterials.add(gm);
    const glow = new T.Points(gg, gm);
    glow.frustumCulled = false;
    scene.add(glow);

    /* smoke: a slow grey puff that swells and drifts down out of the burst */
    const smPer = 5;
    const smCount = shells.length * smPer;
    const sO = new Float32Array(smCount * 3), sD = new Float32Array(smCount), sJ = new Float32Array(smCount * 3);
    let m = 0;
    for (let b = 0; b < shells.length; b++) {
      const [ox, oy, oz] = shells[b];
      for (let i = 0; i < smPer; i++) {
        const a = (i / smPer) * Math.PI * 2;
        sO[m * 3] = ox + Math.cos(a) * 3.2; sO[m * 3 + 1] = oy + (i % 2) * 2.4; sO[m * 3 + 2] = oz + Math.sin(a) * 3.2;
        sD[m] = b * 1.45 + i * 0.05;
        sJ[m * 3] = Math.cos(a) * 2.4; sJ[m * 3 + 1] = -1.6; sJ[m * 3 + 2] = Math.sin(a) * 2.4;
        m++;
      }
    }
    const sg = new T.BufferGeometry();
    sg.setAttribute("position", new T.Float32BufferAttribute(sO, 3));
    sg.setAttribute("sdelay", new T.Float32BufferAttribute(sD, 1));
    sg.setAttribute("drift", new T.Float32BufferAttribute(sJ, 3));
    geometries.add(sg);
    const sm = new T.ShaderMaterial({
      vertexShader: `attribute float sdelay; attribute vec3 drift;
        uniform float seconds; uniform float scale; uniform float cycle;
        varying float fade;
        void main(){
          float t = mod(seconds - sdelay, cycle);
          float k = clamp(t / 4.6, 0.0, 1.0);
          fade = step(t, 4.6) * sin(3.14159 * k) * 0.20;
          vec3 p = position + drift * k * 3.4 + vec3(0.0, -k * 4.0, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(scale * (420.0 + k * 900.0) / max(1.0, -mv.z), 8.0, 400.0);
        }`,
      fragmentShader: `varying float fade;
        void main(){ vec2 d = gl_PointCoord - vec2(0.5); float r = length(d) * 2.0; if (r > 1.0) discard; float a = pow(1.0 - r, 1.6) * fade; gl_FragColor = vec4(vec3(0.34, 0.35, 0.38), a); }`,
      transparent: true, depthWrite: false, blending: T.NormalBlending,
      uniforms: { seconds: timeUniform, scale: { value: 1 }, cycle: { value: CYCLE } },
    });
    allMaterials.add(sm);
    const smoke = new T.Points(sg, sm);
    smoke.frustumCulled = false;
    scene.add(smoke);
    pyroLive = true;
  }
  {
    /* Flag masts around the ground, cloth in the club's colours waving off the top of each. */
    const spots: [number, number][] = [
      [-52, -47.6], [-30, -47.6], [-8, -47.6], [14, -47.6],
      [-71, -22], [-71, 2], [-71, 26],
      [-52, 47.6], [-30, 47.6], [-8, 47.6],
    ];
    const mast: number[] = [], mastIdx: number[] = [], flag: number[] = [], flagUv: number[] = [], flagIdx: number[] = [], flagPick: number[] = [], flagNrm: number[] = [];
    const H = 18.5, w = 0.2;
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i];
      const a = mast.length / 3;
      for (const [dx, dy, dz] of [[-w, 0, -w], [w, 0, -w], [w, 0, w], [-w, 0, w], [-w, H, -w], [w, H, -w], [w, H, w], [-w, H, w]]) mast.push(x + dx, dy, z + dz);
      mastIdx.push(a, a + 1, a + 2, a, a + 2, a + 3, a + 4, a + 6, a + 5, a + 4, a + 7, a + 6,
        a, a + 4, a + 5, a, a + 5, a + 1, a + 3, a + 2, a + 6, a + 3, a + 6, a + 7);
      /* the cloth faces the middle of the ground and runs along the touchline, so it shows its
         face to the camera from either end of the stadium instead of turning edge-on */
      const len = Math.max(0.001, Math.hypot(x, z));
      const rx = -x / len, rz = -z / len;      // toward the centre of the pitch
      const tx = -rz, tz = rx;                 // along the stand
      const segs = 6, fw = 7.2, fh = 4.0, top = H - 0.2;
      const base = flag.length / 3;
      for (let sx = 0; sx <= segs; sx++) for (const sy of [0, 1]) {
        const d = (sx / segs) * fw;
        flag.push(x + tx * d, top - sy * fh, z + tz * d);
        flagNrm.push(rx, 0, rz);
        flagUv.push(sx / segs, sy);
        flagPick.push((i + sx) % 2);
      }
      for (let sx = 0; sx < segs; sx++) {
        const c = base + sx * 2;
        flagIdx.push(c, c + 2, c + 1, c + 1, c + 2, c + 3);
      }
    }
    const mg = new T.BufferGeometry();
    mg.setAttribute("position", new T.Float32BufferAttribute(mast, 3));
    mg.setIndex(mastIdx);
    geometries.add(mg);
    scene.add(new T.Mesh(mg, makeMaterial(5, [.72, .74, .78], null)));
    const fg = new T.BufferGeometry();
    fg.setAttribute("position", new T.Float32BufferAttribute(flag, 3));
    fg.setAttribute("uv", new T.Float32BufferAttribute(flagUv, 2));
    fg.setAttribute("pick", new T.Float32BufferAttribute(flagPick, 1));
    fg.setAttribute("wnrm", new T.Float32BufferAttribute(flagNrm, 3));
    fg.setIndex(flagIdx);
    geometries.add(fg);
    const fm = new T.ShaderMaterial({
      vertexShader: `attribute float pick; attribute vec3 wnrm; uniform float seconds; varying vec3 vTint; varying vec2 vUv; varying float vPick;
        void main(){ vPick=pick; vUv=uv; float wave=sin(uv.x*7.0-seconds*4.2)*0.85*uv.x; vec3 p=position+wnrm*wave+vec3(0.0,wave*0.12,0.0); vTint=vec3(pick); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.0); }`,
      fragmentShader: `uniform vec3 clubA; uniform vec3 clubB; varying vec2 vUv; varying float vPick;
        void main(){ vec3 c=mix(clubA,clubB,step(.5,vPick)); float edge=smoothstep(0.0,0.06,vUv.x)*smoothstep(1.0,0.94,vUv.x); gl_FragColor=vec4(c*(0.95+0.3*edge),1.0); }`,
      side: T.DoubleSide,
      uniforms: { seconds: timeUniform, clubA: shirt, clubB: trim },
    });
    allMaterials.add(fm);
    scene.add(new T.Mesh(fg, fm));
    pyroLive = true;
  }
  /* One card per seat on both tiers. A merged buffer keeps it a single draw call, which a
     phone can afford; the tint comes from the club colours so it recolours with the club. */
  {
    const canvas = document.createElement("canvas");
    canvas.width = 48; canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 20, 0, 96);
      grad.addColorStop(0, "#ffffff"); grad.addColorStop(1, "#8d8d8d");
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(24, 24, 11, 0, Math.PI * 2); ctx.fill();          // head
      ctx.beginPath();                                                            // shoulders and back
      ctx.moveTo(8, 96); ctx.lineTo(10, 52); ctx.quadraticCurveTo(12, 36, 24, 34);
      ctx.quadraticCurveTo(36, 36, 38, 52); ctx.lineTo(40, 96); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#6f6f6f";                                                  // arms
      ctx.fillRect(6, 54, 7, 42); ctx.fillRect(35, 54, 7, 42);
    }
    const person = new T.CanvasTexture(canvas);
    person.colorSpace = T.SRGBColorSpace;
    baseTextures.add(person);

    const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
    const sideA: number[] = [], mixA: number[] = [], neuA: number[] = [], shdA: number[] = [];
    const rng = (() => { let seed = 20261219; return () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296); })();
    const up = new T.Vector3(0, 1, 0);
    const tiers: [number, number, number, number][] = [[44.8, 62.6, 1.6, .80], [64.2, 80.4, 16.6, 1.26]];
    for (const [r0, r1, y0, slope] of tiers) {
      for (let r = r0; r <= r1; r += 1.15) {
        const halfW = r + 20, halfD = r, step = .62;
        const seats: [number, number][] = [];
        for (let x = -halfW; x <= halfW; x += step) { seats.push([x, -halfD]); seats.push([x, halfD]); }
        for (let z = -halfD + step; z < halfD; z += step) { seats.push([-halfW, z]); seats.push([halfW, z]); }
        const y = y0 + (r - r0) * slope;
        for (const [x, z] of seats) {
          /* The tifo hangs in front of the stand; leave the people behind it out of that
             plane so the print is not covered by the row nearest the pitch. */
          if (Math.abs(x + 66) < 2.6 && Math.abs(z) < 39) continue;
          if (Math.abs(z + 59) < 2.6 && x > -63 && x < -1) continue;
          if (Math.abs(z - 59) < 2.6 && x > -63 && x < -1) continue;
          const out = new T.Vector3(x, 0, z).normalize();
          const right = new T.Vector3().crossVectors(up, out).normalize();
          const w = .30, h = .55;
          const base = pos.length / 3;
          const corners: [number, number][] = [[-1, 0], [1, 0], [-1, 1], [1, 1]];
          /* Slightly further out than the seat itself, so a tifo hanging in front of the
             stand is not covered by the people sitting behind it. */
          const bx = x + out.x * .5, bz = z + out.z * .5;
          for (const [sx, sy] of corners) {
            pos.push(bx + right.x * sx * w, y + sy * h * 2, bz + right.z * sx * w);
            uvs.push((sx + 1) / 2, sy);
          }
          idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
          const q = rng(), shade = .74 + rng() * .5;
          const neutral = q < .30 ? .55 + rng() * .35 : 0;
          for (let k = 0; k < 4; k++) { sideA.push(x < 0 ? 0 : 1); mixA.push(rng()); neuA.push(neutral); shdA.push(shade); }
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
    geo.setAttribute("side", new T.Float32BufferAttribute(sideA, 1));
    geo.setAttribute("mixAB", new T.Float32BufferAttribute(mixA, 1));
    geo.setAttribute("neutral", new T.Float32BufferAttribute(neuA, 1));
    geo.setAttribute("shade", new T.Float32BufferAttribute(shdA, 1));
    geo.setIndex(idx);
    geometries.add(geo);
    const mat = new T.ShaderMaterial({
      vertexShader: crowdCardVertex, fragmentShader: crowdCardFragment, side: T.DoubleSide,
      uniforms: { person: { value: person }, clubA: shirt, clubB: trim, awayA: visitor, awayB: visitorTrim },
    });
    allMaterials.add(mat);
    scene.add(new T.Mesh(geo, mat));
  }
  textures.load(SOURCE,(map)=>{
    if(!alive){map.dispose();return;}
    map.wrapS=T.RepeatWrapping;map.wrapT=T.RepeatWrapping;
    /* The stands are seen from far away: without mipmaps the tile aliases into a
       checkerboard of blocks, which is what the crowd looked like. */
    map.generateMipmaps=true;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.magFilter=T.LinearFilter;
    map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
    baseTextures.add(map);crowdMap.value=map;crowdUniform.value=true;invalidate();
  },undefined,()=>{});
  const collectModel = (model: T.Object3D) => {
    model.traverse((child) => {
      if (!(child instanceof T.Mesh)) return;
      geometries.add(child.geometry);
      const original=(Array.isArray(child.material)?child.material:[child.material]) as T.MeshStandardMaterial[];
      for(const material of original) {
        allMaterials.add(material);
        for(const value of Object.values(material)) if(value instanceof T.Texture) baseTextures.add(value);
      }
      if(!alive) return;
      const name=child.name;
      if(name.startsWith("Pitch_1")){child.visible=false;return;}
      const kind=name.includes("Lower_tier")?1:name.includes("Upper_tier")?2:name.startsWith("Pitch_2")?4:0;
      const palette: [number,number,number]=name.includes("Roof")?[.32,.39,.52]:name.includes("glass")?[.14,.24,.36]:kind?[.35,.44,.54]:[.40,.50,.59];
      const materials = original.map((m)=>makeMaterial(kind, /lamp/i.test(m.name)?[.91,.94,.97]:palette,m.map));
      child.material=Array.isArray(child.material)?materials:materials[0];
    });
  };
  function disposeModel() {
    const bitmaps=new Set<ImageBitmap>();
    for(const map of baseTextures) { if (typeof ImageBitmap!=="undefined" && map.image instanceof ImageBitmap) bitmaps.add(map.image); map.dispose(); }
    for(const bmp of bitmaps) bmp.close();
    for(const mat of allMaterials) mat.dispose();
    for(const geo of geometries) geo.dispose();
    baseTextures.clear();allMaterials.clear();geometries.clear();
  }
  new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(STADIUM_ASSETS.phone).then(({ scene:model })=>{
    collectModel(model);
    if(!alive){disposeModel();return;}
    scene.add(model);modelReady=true;invalidate();
  }).catch(()=>{if(alive)callbacks.unavailable();});
  function pointerDown(e:PointerEvent) { if(drag || (e.pointerType==="mouse" && e.button!==0))return; move=null; drag={id:e.pointerId,x:e.clientX,y:e.clientY}; host.setPointerCapture(e.pointerId); }
  function pointerMove(e:PointerEvent) {
    if(!drag || drag.id!==e.pointerId)return;
    angle-=.006*(e.clientX-drag.x); altitude=T.MathUtils.clamp(altitude+.19*(e.clientY-drag.y),14,63);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY}; touched=true; invalidate();
  }
  function pointerUp(e:PointerEvent) { if(drag?.id===e.pointerId)drag=null; }
  function key(e:KeyboardEvent) {
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();move=null;touched=true;
    if(e.key==="ArrowLeft")angle+=.18;
    if(e.key==="ArrowRight")angle-=.18;
    if(e.key==="ArrowUp")altitude=Math.min(63,altitude+4);
    if(e.key==="ArrowDown")altitude=Math.max(14,altitude-4);
    invalidate();
  }
  host.addEventListener("pointerdown",pointerDown);host.addEventListener("pointermove",pointerMove);host.addEventListener("pointerup",pointerUp);host.addEventListener("pointercancel",pointerUp);host.addEventListener("keydown",key);
  document.addEventListener("visibilitychange",invalidate);
  const lost=(e:Event)=>{e.preventDefault();callbacks.unavailable();};
  renderer.domElement.addEventListener("webglcontextlost",lost);
  return {
    update(view:View) {
      shirt.value=uiColor(view.colors[0]);trim.value=uiColor(view.colors[1]);
      if(view.awayColors) { visitor.value=uiColor(view.awayColors[0]);visitorTrim.value=uiColor(view.awayColors[1]); }
      if(view.focus!==requestedFocus) {
        requestedFocus=view.focus;
        const shot=shotView(camera.aspect<1 ? portraitShots[standWithArt(requestedFocus)] : landscapeShots[requestedFocus ?? "default"]);
        const next=angle+Math.atan2(Math.sin(shot.angle-angle),Math.cos(shot.angle-angle));
        if(window.matchMedia("(prefers-reduced-motion: reduce)").matches) { angle=next; altitude=shot.altitude; radius=shot.radius; aim.copy(shot.aim); move=null; }
        else move={from:[angle,altitude,radius],to:[next,shot.altitude,shot.radius],aim:aim.clone(),target:shot.aim,start:performance.now()};
      }
      const arts=SECTIONS.filter((stand)=>view.tifos[stand]);
      if(arts.join()!==artSections.join()) { artSections=arts; if(!touched && !requestedFocus) framed=null; }
      for(const [key,obj] of cloths) {
        const [side, section]=key.split(":") as ["mine"|"away", StadiumSection];
        const art=(side==="mine"?view.tifos:view.awayTifos)?.[section];const before=images.get(key);
        // Keep the last complete print visible until the replacement texture actually decodes.
        if(!art) {
          before?.texture?.dispose();images.delete(key);obj.visible=false;obj.material.uniforms.surface.value=null;continue;
        }
        obj.visible=art.style!=="cutout";
        if(!art.imageUrl || art.version===before?.version)continue;
        images.set(key,{version:art.version,texture:before?.texture??null});
        textures.load(art.imageUrl,(map)=>{
          const current=images.get(key);
          if(!alive || current?.version!==art.version){map.dispose();return;}
          map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
          current.texture?.dispose();current.texture=map;
          obj.material.uniforms.surface.value=map;obj.material.uniforms.mapped.value=true;obj.visible=art.style!=="cutout";invalidate();
        },undefined,()=>{
          const failed=images.get(key);
          if(alive && failed?.version===art.version){failed.version="";callbacks.artError();}
        });
      }
      for (const section of SECTIONS) {
        const board = cutouts.get(section);
        if (!board) continue;
        const art = view.tifos[section];
        const back = cutoutBacks.get(section);
        if (art?.style !== "cutout" || !art?.imageUrl) { board.visible = false; if (back) back.visible = false; continue; }
        const known = cutoutImages.get(section);
        if (known?.version === art.version) { board.visible = true; if (back) back.visible = true; continue; }
        cutoutImages.set(section, { version: art.version, texture: known?.texture ?? null });
        textures.load(art.imageUrl, (map) => {
          const current = cutoutImages.get(section);
          if (!alive || current?.version !== art.version) { map.dispose(); return; }
          const image = map.image as (CanvasImageSource & { width: number; height: number }) | undefined;
          let keyed: { texture: T.Texture; cutout: boolean } | null = null;
          if (image) { try { keyed = cutoutTexture(image); } catch { keyed = null; } }
          const texture = keyed?.texture ?? map;
          if (keyed) map.dispose();
          texture.colorSpace = T.SRGBColorSpace;
          texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
          current.texture?.dispose(); current.texture = texture;
          const aspect = image && image.height ? image.width / image.height : 1;
          const span = section === "goal_end" ? 74 : 60;
          const height = Math.min(24, span / Math.max(.2, aspect));
          const width = height * aspect;
          board.material.uniforms.surface.value = texture;
          board.material.uniforms.mapped.value = true;
          // The board stands on the lower tier and leans back with the rake, the way the crowd
          // holds one up, instead of hanging flat in the middle of the stand.
          if (section === "goal_end") { board.position.set(-66, 2.4, 0); board.rotation.set(0, 0, -.26); board.scale.set(1, height, width); }
          else if (section === "left_sideline") { board.position.set(-32, 2.4, -59); board.rotation.set(.26, 0, 0); board.scale.set(width, height, 1); }
          else { board.position.set(-32, 2.4, 59); board.rotation.set(-.26, 0, 0); board.scale.set(width, height, 1); }
          // A board has thickness only when the print fills it; a real cut-out has nothing behind it.
          if (back) {
            const solid = !keyed?.cutout;
            back.position.copy(board.position); back.rotation.copy(board.rotation); back.scale.copy(board.scale);
            back.position.x -= section === "goal_end" ? .38 : 0;
            back.position.z += section === "left_sideline" ? -.38 : section === "right_sideline" ? .38 : 0;
            back.visible = solid;
          }
          board.visible = true;
          invalidate();
        }, undefined, () => {
          const failed = cutoutImages.get(section);
          if (alive && failed?.version === art.version) failed.version = "";
        });
      }
      invalidate();
    },
    cinematicFrame(ms:number | null) { cinemaMs=ms;timeUniform.value=(ms??0)/1000;invalidate(); },
    destroy() {
      alive=false;delete host.dataset.stadiumRendered;cancelAnimationFrame(request);resize.disconnect();window.removeEventListener("resize",onWindowResize);
      host.removeEventListener("pointerdown",pointerDown);host.removeEventListener("pointermove",pointerMove);host.removeEventListener("pointerup",pointerUp);host.removeEventListener("pointercancel",pointerUp);host.removeEventListener("keydown",key);
      document.removeEventListener("visibilitychange",invalidate);
      if (tick) { clearTimeout(tick); tick = null; }
      renderer.domElement.removeEventListener("webglcontextlost",lost);
      for(const item of images.values())item.texture?.dispose();images.clear();disposeModel();
      renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
    },
  };
}
