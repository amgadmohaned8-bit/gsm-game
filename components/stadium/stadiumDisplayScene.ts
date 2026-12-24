import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";
import { clampTifoSize, SECTIONS, type StadiumSection, type StadiumTifos } from "@/lib/stadiumTifo";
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
  uniform vec3 hot[8];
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
      /* The print is shown as one flat, crisp image: no fold shading, no wrinkle stripes and no
         gamma wash, so the artwork reads as the artwork from the stands. */
      col=texture2D(surface,texCoord).rgb;
      shade=1.;
    }else if(kind==5){
      vec3 a=pos.x<0.?clubA:awayA, b=pos.x<0.?clubB:awayB;
      col=mix(a,b,step(.63,texCoord.y)+step(.22,texCoord.y)*step(texCoord.y,.41));shade=.85+.15*sin(texCoord.x*6.+seconds*4.4);
    }else if(kind==6){
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.4) discard;
      col=pow(max(vec3(0.),print.rgb),vec3(.42))*(1.42+.20*max(0.,dot(n,normalize(vec3(.35,.8,.45)))));
      shade=1.;
    }else if(kind==7){
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.5) discard;
      col=vec3(.045,.055,.07);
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
    /* Firelight on everything the flares can see: the concrete, the ad boards, the cloth. */
    float fire=0.0;
    for(int i=0;i<8;i++){ vec3 d=(pos-hot[i])*vec3(1.0,0.85,1.0); fire+=exp(-dot(d,d)/240.0); }
    /* The print is the one thing the fire never touches: cloth and cut-out take no flare light at
       all, so the artwork reads in its own colours while everything around it still burns. */
    col+=vec3(1.0,0.13,0.05)*min(fire,2.0)*0.50*((kind==3||kind==6)?0.0:1.0);
    gl_FragColor=vec4(col,1.);
  }
`;

/* The crowd is geometry now: one small card per seat, turned to face the pitch and tinted
   from the club colours, so the stands read as people instead of a repeating texture. */
const crowdCardVertex = `
  attribute float side; attribute float mixAB; attribute float neutral; attribute float shade;
  uniform vec3 clubA; uniform vec3 clubB; uniform vec3 awayA; uniform vec3 awayB;
  varying vec3 vTint; varying vec2 vUv; varying float vDepth; varying vec3 vW;
  void main(){
    vW = position;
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
  uniform sampler2D person; uniform vec4 pyro; uniform vec3 hot[8];
  varying vec3 vTint; varying vec2 vUv; varying float vDepth; varying vec3 vW;
  void main(){
    vec4 t = texture2D(person, vUv);
    if (t.a < 0.35) discard;
    float fog = smoothstep(180.0, 320.0, vDepth);
    vec3 col = mix(vTint * t.rgb, vec3(.045, .06, .075), fog);
    float pd = length((vW - pyro.xyz) * vec3(1.0, 1.35, 1.0));
    col += vec3(1.0, 0.16, 0.06) * pyro.w * exp(-pd * pd / 2600.0) * 0.09;
    /* Pools of light where the flares actually are: near ones blow out to red-white, the
       crowd between them stays dark, which is what a real flare stand looks like. */
    float fire = 0.0;
    for (int i = 0; i < 8; i++) { vec3 d = (vW - hot[i]) * vec3(1.0, 0.70, 1.0); fire += exp(-dot(d, d) / 62.0); }
    col += vec3(1.0, 0.15, 0.06) * min(fire, 1.5) * 0.62;
    gl_FragColor = vec4(col, 1.0);
  }
`;
function uiColor(hex: string) {
  const c = new T.Color(hex).convertLinearToSRGB();
  return new T.Vector3(c.r, c.g, c.b);
}

export function mountStadiumDisplay(host: HTMLDivElement, callbacks: { ready: () => void; unavailable: () => void; artError: () => void }, cinematic=false) {
  const renderer = new T.WebGLRenderer({ alpha: false, antialias: false, powerPreference: "low-power" });
  /* A phone-class device gets the same picture for less work: a smaller backing store, no bloom
     blur chain, and a cheaper smoke shader. On a 720p screen the resolution cut is invisible. */
  const nav = navigator as Navigator & { deviceMemory?: number };
  const lite = (matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) <= 900)
    || (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
  renderer.setClearColor(0x0b1825, 1);
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);
  /* A light post pass: the bright parts of the frame bleed, the edges fall away and a little
     grain sits over it. Without this the pyro looks like flat colour rather than light. */
  const postScene = new T.Scene();
  /* A cut-out board is printed artwork held up in the stand: it is lit like a picture, not like a
     surface in the firelight, so it is drawn after the post pass. That keeps the bloom of the
     flares and the vignette off its face entirely. */
  const boardsScene = new T.Scene();
  const postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const postQuad: T.Mesh<T.BufferGeometry, T.Material> = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial());
  postQuad.frustumCulled = false;
  postScene.add(postQuad);
  const postRT = new T.WebGLRenderTarget(1, 1, { depthBuffer: true, stencilBuffer: false });
  const halfA = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  const halfB = new T.WebGLRenderTarget(1, 1, { depthBuffer: false, stencilBuffer: false });
  for (const rt of [postRT, halfA, halfB]) { rt.texture.minFilter = T.LinearFilter; rt.texture.magFilter = T.LinearFilter; }
  const UV_VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const brightMat = new T.ShaderMaterial({
    uniforms: { src: { value: null }, threshold: { value: 0.80 }, gain: { value: 1.15 } },
    vertexShader: UV_VERT,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D src; uniform float threshold; uniform float gain;
      void main(){
        vec3 c = texture2D(src, vUv).rgb;
        float l = max(max(c.r, c.g), c.b);
        float k = max(0.0, l - threshold);
        gl_FragColor = vec4(c * (k * gain / max(l, 0.0001)), 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const blurMat = new T.ShaderMaterial({
    uniforms: { src: { value: null }, dir: { value: new T.Vector2(1, 0) } },
    vertexShader: UV_VERT,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D src; uniform vec2 dir;
      void main(){
        vec2 o = dir;
        vec3 s = texture2D(src, vUv).rgb * 0.2270;
        s += (texture2D(src, vUv + o * 1.3846).rgb + texture2D(src, vUv - o * 1.3846).rgb) * 0.3162;
        s += (texture2D(src, vUv + o * 3.2308).rgb + texture2D(src, vUv - o * 3.2308).rgb) * 0.0702;
        gl_FragColor = vec4(s, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  const compositeMat = new T.ShaderMaterial({
    uniforms: { scene: { value: null }, blur: { value: null }, grain: { value: 0 }, bloom: { value: 0.34 } },
    vertexShader: UV_VERT,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D scene; uniform sampler2D blur; uniform float grain; uniform float bloom;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(scene, vUv).rgb + texture2D(blur, vUv).rgb * bloom;
        vec2 d = vUv - 0.5;
        c *= 1.0 - dot(d, d) * 0.42;
        c += (hash(vUv * 1400.0 + grain) - 0.5) * 0.026;
        gl_FragColor = vec4(c, 1.0);
      }`,
    depthTest: false, depthWrite: false,
  });
  function renderFrame(now: number) {
    renderer.setRenderTarget(postRT);
    renderer.clear();
    renderer.render(scene, camera);
    if (!lite) {
    brightMat.uniforms.src.value = postRT.texture;
    postQuad.material = brightMat;
    renderer.setRenderTarget(halfA);
    renderer.render(postScene, postCam);
    const tw = 1 / Math.max(1, halfA.width), th = 1 / Math.max(1, halfA.height);
    blurMat.uniforms.src.value = halfA.texture;
    blurMat.uniforms.dir.value.set(tw * 1.15, 0);
    postQuad.material = blurMat;
    renderer.setRenderTarget(halfB);
    renderer.render(postScene, postCam);
    blurMat.uniforms.src.value = halfB.texture;
    blurMat.uniforms.dir.value.set(0, th * 1.15);
    renderer.setRenderTarget(halfA);
    renderer.render(postScene, postCam);
    }
    compositeMat.uniforms.bloom.value = lite ? 0 : 0.34;
    compositeMat.uniforms.scene.value = postRT.texture;
    compositeMat.uniforms.blur.value = halfA.texture;
    compositeMat.uniforms.grain.value = (now * 0.001) % 97;
    postQuad.material = compositeMat;
    renderer.setRenderTarget(null);
    renderer.render(postScene, postCam);
    renderer.autoClear = false;
    renderer.render(boardsScene, camera);
    renderer.autoClear = true;
  }

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(63, 1, .45, 600);
  const textures = new T.TextureLoader();
  const baseTextures = new Set<T.Texture>();
  const allMaterials = new Set<T.Material>();
  const geometries = new Set<T.BufferGeometry>();
  const cloths = new Map<ClothKey, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  /* The bottom centre of each cloth: a smaller print has to stay sitting on the lower tier, so it
     shrinks towards the base instead of towards its middle and floating up the rake. */
  const clothPivots = new Map<ClothKey, T.Vector3>();
  const cutouts = new Map<StadiumSection, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  const cutoutImages = new Map<StadiumSection, { version: string; texture: T.Texture | null; height?: number; width?: number }>();
  const cutoutBacks = new Map<StadiumSection, T.Mesh<T.BufferGeometry,T.ShaderMaterial>>();
  const images = new Map<ClothKey, { version: string; texture: T.Texture | null }>();
  const crowdUniform = { value: false };
  const crowdMap = { value: null as T.Texture | null };
  const shirt = { value: uiColor("#178958") }, trim = { value: uiColor("#ffffff") };
  const visitor={value:uiColor("#6182b5")}, visitorTrim={value:uiColor("#c4d4f0")};
  const timeUniform={value:0};
  const pyroGlow={value:new T.Vector4(-28,6,-34,0)};
  /* A handful of flare positions spread along the band: the fire lights the crowd and the
     concrete in local pools instead of one glow at the middle of the stand. */
  const hotSpots={value:Array.from({length:8},()=>new T.Vector3(0,-999,0))};
  /* zmin, zmax, ymax, active: the band the goal-end cloth hangs in, kept clear of smoke */
  const pyroClear={value:new T.Vector4(-38,38,30,0)};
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
    goal_end: [68, 17, 0, -58, -14, 0],
    left_sideline: [-32, 15, 48, -32, -16, -62],
    right_sideline: [-32, 15, -48, -32, -16, 62],
  };
  /* A capture holds the whole print. The display's side shot is framed for a tour of the bowl
     and cuts a long side cloth at the edge, so a side stand is shot from further back on the
     same axis, where the print and the tier it hangs on both fit. The goal end is already
     whole in its own shot, so it keeps it. */
  const captureShots: Record<StadiumSection, Shot> = {
    goal_end: landscapeShots.goal_end,
    left_sideline: [-32, 25, 52, -32, 9, -58],
    right_sideline: [-32, 25, -52, -32, 9, 58],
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
    /* The restore has to come from the whole alpha channel: only the border is sampled below, and
       restoring from that left every interior pixel transparent, which made an opaque print that
       was too full to key vanish from the stand completely. */
    const original = new Uint8Array(w * h);
    for (let idx = 0; idx < w * h; idx++) original[idx] = pixels[idx * 4 + 3];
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
    /* A subject on a big flat background is still a cut-out; the border-spread test above is what
       tells a print that runs to its edges apart from one with a background to take out. */
    const cutout = cleared <= w * h * .9;
    if (!cutout) for (let idx = 0; idx < w * h; idx++) pixels[idx * 4 + 3] = original[idx];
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
    const budget = lite ? 1_000_000 : mobile ? 2_200_000 : 4_600_000;
    const scale = Math.max(1, Math.min(want, Math.sqrt(budget / (w * h)), lite ? 1.5 : mobile ? 2.2 : 3));
    const bw=Math.max(1,Math.round(w*scale)),bh=Math.max(1,Math.round(h*scale));
    if (renderer.domElement.width!==bw || renderer.domElement.height!==bh) {
      renderer.setSize(bw,bh,false);
      postRT.setSize(bw,bh);
      halfA.setSize(Math.max(1,Math.round(bw/2)),Math.max(1,Math.round(bh/2)));
      halfB.setSize(Math.max(1,Math.round(bw/2)),Math.max(1,Math.round(bh/2)));
    }
    if (move) {
      const x=Math.min(1,(now-move.start)/510),v=1-(1-x)**3;
      [angle,altitude,radius]=move.from.map((p,i)=>T.MathUtils.lerp(p,move!.to[i],v));
      aim.copy(move.aim).lerp(move.target,v);
      if (x>=1) move=null;
      else invalidate();
    }
    camera.aspect=w/h;
    camera.fov=w<h ? 80 : 68;
    camera.position.set(Math.cos(angle)*radius,altitude,Math.sin(angle)*radius);
    camera.lookAt(aim);
    if(cinemaMs!==null){const shot=stadiumShot(cinemaMs,w<h);camera.position.set(...shot.eye);camera.lookAt(...shot.look);camera.fov=shot.fov;}
    camera.updateProjectionMatrix();
    try { renderFrame(now); } catch { callbacks.unavailable();return; }
    if (first) { first=false; host.dataset.stadiumRendered="true"; callbacks.ready(); }
    /* Pyro and flags move, so the display keeps a slow loop of its own. 20fps is enough for
       sparks and costs a fraction of a full-rate loop. */
    if (pyroLive && cinemaMs === null && !document.hidden && tick === null) {
      timeUniform.value = now / 1000;
      tick = setTimeout(() => { tick = null; invalidate(); }, 50);
    }
  }
  function makeMaterial(kind: number, rgb: [number, number, number], map: T.Texture | null) {
    /* The tifo hangs in front of the fire and the crowd, not inside them: the print is the
       thing the stand is holding up, so smoke never crosses it. Cloth and board ignore depth
       and draw after everything else; the firelight still falls on them through hotSpots. */
    const onTop = kind === 3 || kind === 6 || kind === 7;
    const mat=new T.ShaderMaterial({ vertexShader, fragmentShader, side:T.DoubleSide, depthTest:!onTop, depthWrite:!onTop, uniforms:{
      tone:{value:new T.Vector3(...rgb)}, kind:{value:kind}, surface:{value:map}, mapped:{value:!!map},
      clubA:shirt,clubB:trim,awayA:visitor,awayB:visitorTrim,crowdReady:crowdUniform,crowdTile:crowdMap,seconds:timeUniform,hot:hotSpots,
    } });
    allMaterials.add(mat);
    return mat;
  }
  for (const side of (cinematic ? ["mine","away"] as const : ["mine"] as const)) for (const section of SECTIONS) {
    const geo=tifoClothGeometry(section,side==="away");
    geometries.add(geo);
    geo.computeBoundingBox();
    const box=geo.boundingBox;
    if(box) clothPivots.set(`${side}:${section}`,new T.Vector3((box.min.x+box.max.x)/2,box.min.y,(box.min.z+box.max.z)/2));
    const cloth=new T.Mesh(geo,makeMaterial(3,[1,1,1],null));
    cloth.renderOrder=900;
    cloth.visible=false;
    cloths.set(`${side}:${section}`,cloth);
    /* Cloth draws after the post pass with the boards, so no bloom, vignette or flare wash lands
       on the print. Smoke still sits behind it because the print is drawn last. */
    boardsScene.add(cloth);
  }
  for (const section of SECTIONS) {
    const geo=tifoCutoutGeometry(section);
    geometries.add(geo);
    const board=new T.Mesh(geo,makeMaterial(6,[1,1,1],null));
    board.renderOrder=901;
    board.visible=false;
    cutouts.set(section,board);
    boardsScene.add(board);
    // A board has a back: one step behind the print it gives the cut-out its thickness.
    const back=new T.Mesh(geo,makeMaterial(7,[.045,.055,.07],null));
    back.renderOrder=899;
    back.visible=false;
    cutoutBacks.set(section,back);
    boardsScene.add(back);
  }
  /* A board stands on the lower tier and leans back with the rake, the way the crowd holds one up.
     Its base is at the foot of the stand whatever its size, so shrinking it never lifts it. */
  function placeCutout(section: StadiumSection, height: number, width: number) {
    const board = cutouts.get(section), back = cutoutBacks.get(section);
    if (!board) return;
    if (section === "goal_end") { board.position.set(-58, 3.0, 0); board.rotation.set(0, 0, -.20); board.scale.set(1, height, width); }
    else if (section === "left_sideline") { board.position.set(-32, 2.4, -59); board.rotation.set(.26, 0, 0); board.scale.set(width, height, 1); }
    else { board.position.set(-32, 2.4, 59); board.rotation.set(-.26, 0, 0); board.scale.set(width, height, 1); }
    // A board has thickness only when the print fills it; a real cut-out has nothing behind it.
    if (back) {
      back.position.copy(board.position); back.rotation.copy(board.rotation); back.scale.copy(board.scale);
      back.position.x -= section === "goal_end" ? .45 : 0;
      back.position.z += section === "left_sideline" ? -.45 : section === "right_sideline" ? .45 : 0;
      back.visible = true;
    }
    board.visible = true;
    const flat = cloths.get(`mine:${section}`);
    if (flat) flat.visible = false;
    // The smoke clears only what the print covers, so a smaller board leaves the pyro its room.
    if (section === "goal_end") pyroClear.value.set(-width * 0.47, width * 0.47, 30, 1);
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
    /* Ultras pyro, not sky fireworks. The reference he sent is a stand full of flares: the
       smoke comes out of the crowd at the foot of the far end, boils up across the terrace,
       glows from inside and thins to pale pink at the top, with the banners and flags showing
       through it. Every puff is drawn from the clock in the shader, so this is one draw call
       per layer and no per-frame CPU work. */
    /* The pyro sits on the end the club's tifo hangs on, in front of the lower tier, so the
       smoke rises in front of the crowd and drifts out over the pitch instead of hiding
       behind the seats. */
    const sources: [number, number, number][] = [];
    /* A handful of flare clusters with dark stretches between them. Real pyro is a few
       groups lighting up, not the whole terrace on fire, and the gaps are what let the
       flags and the tifo read. The cloth band stays clear of smoke in the shader. */
    const clusterZ = [-36, -12, 12, 36];
    const clusterHead: [number, number, number][] = [];
    clusterZ.forEach((cz, ci) => {
      const n = ci % 2 === 0 ? 2 : 3;
      for (let k = 0; k < n; k++) {
        const off = (k - (n - 1) / 2) * 1.9;
        /* Inside the terrace, behind the front line of the seating and up the rake with the
           crowd, so the fire never spills out in front of the stand or over the print. */
        const rr = 48 + k * 3.2;
        const src: [number, number, number] = [-(rr + 20), (rr <= 63.4 ? 1.6 + (rr - 44.8) * .80 : 16.6 + (rr - 64.2) * 1.26) + 1.4, cz + off];
        sources.push(src);
        if (k === 0) clusterHead.push(src);
      }
    });
    [0, 1, 2, 3, 1, 2, 0, 3].forEach((ci, i) => {
      const [hx, hy, hz] = clusterHead[ci];
      hotSpots.value[i].set(hx - 1.5, hy + 7, hz);
    });
    const QUAD = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
    const PUFFS = 42;
    const puffCount = sources.length * PUFFS;
    const pPos = new Float32Array(puffCount * 6 * 3);
    const pSeed = new Float32Array(puffCount * 6 * 4);
    const pCorner = new Float32Array(puffCount * 6 * 2);
    let pn = 0;
    for (const [sx, sy, sz] of sources) {
      for (let i = 0; i < PUFFS; i++) {
        const bx = sx + (Math.random() - .5) * 2.6;
        const by = sy + Math.random() * 1.8;
        const bz = sz + (Math.random() - .5) * 2.8;
        const sd = [Math.random(), .35 + Math.random() * 1.1, Math.random(), 26 + Math.random() * 20];
        for (let k = 0; k < 6; k++) {
          pPos[pn * 3] = bx; pPos[pn * 3 + 1] = by; pPos[pn * 3 + 2] = bz;
          pSeed[pn * 4] = sd[0]; pSeed[pn * 4 + 1] = sd[1]; pSeed[pn * 4 + 2] = sd[2]; pSeed[pn * 4 + 3] = sd[3];
          pCorner[pn * 2] = QUAD[k * 2]; pCorner[pn * 2 + 1] = QUAD[k * 2 + 1];
          pn++;
        }
      }
    }
    const pg = new T.BufferGeometry();
    pg.setAttribute("position", new T.Float32BufferAttribute(pPos, 3));
    pg.setAttribute("seed", new T.Float32BufferAttribute(pSeed, 4));
    pg.setAttribute("corner", new T.Float32BufferAttribute(pCorner, 2));
    geometries.add(pg);
    const pm = new T.ShaderMaterial({
      vertexShader: `
        attribute vec4 seed; attribute vec2 corner;
        uniform float seconds; uniform float scale;
        varying float fade; varying vec2 vCorner; varying float dens; varying float phase; varying vec3 vWorld;
        void main(){
          dens = seed.z;
          vCorner = corner;
          float life = 4.6 + seed.y * 5.4;
          float p = fract(seed.x + seconds / life); phase = p;
          vec3 q = position;
          q.y += p * seed.w * 1.35 + p * p * 9.0;
          vec3 inward = normalize(vec3(-position.x, 0.0, -position.z));
          q += inward * (0.5 + 4.0 * p * p) + vec3(sin(seed.z * 31.0 + p * 4.2), 0.0, cos(seed.z * 27.0 + p * 3.1)) * (0.8 + 4.6 * p * p);
          q.z += p * 3.6 * sin(seconds * 0.19 + seed.z * 11.0);
          vWorld = (modelMatrix * vec4(q, 1.0)).xyz;
          vec4 mv = modelViewMatrix * vec4(q, 1.0);
          float size = scale * (0.92 + 1.85 * p) * (0.38 + 1.05 * seed.y) * (0.35 + 1.20 * seed.z);
          mv.xy += corner * size;
          gl_Position = projectionMatrix * mv;
          fade = smoothstep(0.0, 0.05, p) * (1.0 - smoothstep(0.56 + 0.38 * seed.x, 1.0, p));
        }`,
      fragmentShader: `
        const bool LITE = ${lite};
        const int HOT = ${lite ? 4 : 8};
        varying float fade; varying vec2 vCorner; varying float dens; varying float phase; varying vec3 vWorld;
        uniform vec4 clearZone; uniform vec3 hot[8];
        float hash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float vnoise(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main(){
          if (clearZone.w > 0.5 && vWorld.z > clearZone.x && vWorld.z < clearZone.y && vWorld.y < clearZone.z) discard;
          float r = length(vCorner);
          if (r > 1.0) discard;
          vec2 q = (vCorner * 0.5 + 0.5) * 5.5 + vec2(dens * 37.0, dens * 53.0);
          float fine = vnoise(q) * 0.62 + vnoise(q * 2.3) * 0.27 + (LITE ? 0.0 : vnoise(q * 5.1) * 0.11);
          float billow = vnoise(vWorld.xz * 0.075 + vec2(vWorld.y * 0.05, 0.0));
          float n = mix(fine, billow, 0.40);
          float puff = smoothstep(0.30, 0.64, n);
          float a = pow(1.0 - r, 0.70) * (0.13 + 1.05 * puff) * (0.55 + 0.55 * dens) * fade * (1.0 - 0.45 * smoothstep(0.35, 1.0, phase));
          if (a < 0.004) discard;
          float lit = 0.0;
          for (int i = 0; i < HOT; i++) { vec3 d = (vWorld - hot[i]) * vec3(1.0, 0.40, 1.0); lit += exp(-dot(d, d) / 620.0); }
          lit = min(lit, 1.4);
          vec3 dark = mix(vec3(0.40, 0.028, 0.012), vec3(0.86, 0.09, 0.035), smoothstep(0.0, 0.85, phase));
          vec3 glow = vec3(1.0, 0.24, 0.09);
          vec3 colour = mix(dark, glow, clamp(lit, 0.0, 1.0) * 0.72);
          gl_FragColor = vec4(colour * (0.80 + 0.45 * a), clamp(a, 0.0, 0.92));
        }`,
      transparent: true, depthWrite: false, blending: T.NormalBlending,
      uniforms: { seconds: timeUniform, scale: { value: 1 }, clearZone: pyroClear, hot: hotSpots },
    });
    allMaterials.add(pm);
    const smoke = new T.Mesh(pg, pm);
    smoke.frustumCulled = false;
    scene.add(smoke);

    /* the flares themselves and the warm light they throw on the stand behind them */
    const PER = 3;
    const fCount = sources.length * PER * 3;
    const fPos = new Float32Array(fCount * 6 * 3);
    const fSeed = new Float32Array(fCount * 6 * 2);
    const fCorner = new Float32Array(fCount * 6 * 2);
    let fn = 0;
    sources.forEach(([x, y, z]) => {
      for (let k = 0; k < PER; k++) {
        const bx = x + (Math.random() - .5) * 3.4;
        const by = y + 1.5 + Math.random() * 2.0;
        const bz = z + (Math.random() - .5) * 3.4;
        const sd = [Math.random(), 0];
        for (let layer = 0; layer < 3; layer++) {
          sd[1] = layer;
          for (let v = 0; v < 6; v++) {
            fPos[fn * 3] = bx; fPos[fn * 3 + 1] = by; fPos[fn * 3 + 2] = bz;
            fSeed[fn * 2] = sd[0]; fSeed[fn * 2 + 1] = sd[1];
            fCorner[fn * 2] = QUAD[v * 2]; fCorner[fn * 2 + 1] = QUAD[v * 2 + 1];
            fn++;
          }
        }
      }
    });
    const fg = new T.BufferGeometry();
    fg.setAttribute("position", new T.Float32BufferAttribute(fPos, 3));
    fg.setAttribute("fseed", new T.Float32BufferAttribute(fSeed, 2));
    fg.setAttribute("corner", new T.Float32BufferAttribute(fCorner, 2));
    geometries.add(fg);
    const fm = new T.ShaderMaterial({
      vertexShader: `
        attribute vec2 fseed; attribute vec2 corner;
        uniform float seconds; uniform float scale;
        varying vec3 colour; varying float fade; varying vec2 vCorner; varying vec3 vWorld;
        void main(){
          vCorner = corner;
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          float flick = 0.72 + 0.28 * sin(seconds * (5.0 + fseed.x * 7.0) + fseed.x * 40.0);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          if (fseed.y > 1.5) {
            float a = fseed.x * 6.2832;
            vec2 rc = vec2(corner.x * cos(a) - corner.y * sin(a), corner.x * sin(a) + corner.y * cos(a));
            mv.xy += vec2(rc.x * scale * 30.0, rc.y * scale * 0.42);
            colour = vec3(1.0, 0.40, 0.24);
            fade = 0.080 * flick;
          } else if (fseed.y > 0.5) {
            mv.xy += corner * scale * 13.0;
            colour = vec3(1.0, 0.20, 0.075);
            fade = 0.26 * flick;
          } else {
            mv.xy += corner * scale * (0.95 + 0.45 * fseed.x);
            colour = vec3(1.0, 0.95, 0.88);
            fade = flick;
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec3 colour; varying float fade; varying vec2 vCorner; varying vec3 vWorld;
        uniform vec4 clearZone;
        void main(){
          if (clearZone.w > 0.5 && vWorld.z > clearZone.x && vWorld.z < clearZone.y && vWorld.y < clearZone.z) discard;
          float r = length(vCorner);
          if (r > 1.0) discard;
          float a = pow(1.0 - r, 2.0) * fade;
          gl_FragColor = vec4(colour * a, a);
        }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { seconds: timeUniform, scale: { value: 1 }, clearZone: pyroClear },
    });
    allMaterials.add(fm);
    const flare = new T.Mesh(fg, fm);
    flare.frustumCulled = false;
    scene.add(flare);
    {
      let cx = 0, cy = 0, cz = 0;
      for (const [x, y, z] of sources) { cx += x / sources.length; cy += y / sources.length; cz += z / sources.length; }
      pyroGlow.value.set(cx, cy + 4, cz, 1);
    }
    pyroLive = true;
  }
  {
    /* Flag masts around the ground, cloth in the club's colours waving off the top of each. */
    /* No flags on the side stands: they all sit behind the goal, planted in the body of the
       terrace among the crowd rather than on poles along the front edge. The pole starts on
       the terrace floor at that row, so each flag rides at the height of the people around
       it, and they are spread over the depth of the tier and across its width. */
    const rakeAt = (r: number) => r <= 63.4 ? 1.6 + (r - 44.8) * .80 : 16.6 + (r - 64.2) * 1.26;
    const spots: [number, number, number][] = [];
    for (const r of [74, 78]) {
      for (const z of [-30, -14, 2, 18, 32]) {
        if ((r + z) % 3 === 0) continue;
        spots.push([-(r + 20) + 2.2, z, rakeAt(r)]);
      }
    }
    const mast: number[] = [], mastIdx: number[] = [], flag: number[] = [], flagUv: number[] = [], flagIdx: number[] = [], flagPick: number[] = [], flagNrm: number[] = [];
    const H = 6.4, w = 0.16;
    for (let i = 0; i < spots.length; i++) {
      const [x, z, y0] = spots[i];
      const a = mast.length / 3;
      for (const [dx, dy, dz] of [[-w, 0, -w], [w, 0, -w], [w, 0, w], [-w, 0, w], [-w, H, -w], [w, H, -w], [w, H, w], [-w, H, w]]) mast.push(x + dx, y0 + dy, z + dz);
      mastIdx.push(a, a + 1, a + 2, a, a + 2, a + 3, a + 4, a + 6, a + 5, a + 4, a + 7, a + 6,
        a, a + 4, a + 5, a, a + 5, a + 1, a + 3, a + 2, a + 6, a + 3, a + 6, a + 7);
      /* the cloth faces the middle of the ground and runs along the touchline, so it shows its
         face to the camera from either end of the stadium instead of turning edge-on */
      const len = Math.max(0.001, Math.hypot(x, z));
      const rx = -x / len, rz = -z / len;      // toward the centre of the pitch
      const tx = -rz, tz = rx;                 // along the stand
      const segs = 6, fw = 4.6, fh = 2.6, top = y0 + H - 0.2;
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
    /* Two figures side by side: arms down, and arms up. Part of the stand has its arms up,
       which is what a terrace under fire looks like, and it breaks the even top edge. */
    const canvas = document.createElement("canvas");
    canvas.width = 96; canvas.height = 96;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 20, 0, 96);
      grad.addColorStop(0, "#ffffff"); grad.addColorStop(1, "#8d8d8d");
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(24, 24, 11, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(8, 96); ctx.lineTo(10, 52); ctx.quadraticCurveTo(12, 36, 24, 34);
      ctx.quadraticCurveTo(36, 36, 38, 52); ctx.lineTo(40, 96); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#6f6f6f";
      ctx.fillRect(6, 54, 7, 42); ctx.fillRect(35, 54, 7, 42);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(72, 26, 10, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(58, 96); ctx.lineTo(60, 54); ctx.quadraticCurveTo(62, 40, 72, 38);
      ctx.quadraticCurveTo(82, 40, 84, 54); ctx.lineTo(86, 96); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#6f6f6f"; ctx.lineWidth = 7; ctx.lineCap = "round";
      ctx.beginPath(); ctx.moveTo(61, 58); ctx.lineTo(52, 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(83, 58); ctx.lineTo(92, 12); ctx.stroke();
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
      for (let r = r0; r <= r1; r += .96) {
        const halfW = r + 20, halfD = r, step = .52;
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
          /* People are not a grid: each card gets its own height, width, small lean and
             whether its arms are up, so the rows read as a crowd instead of a pattern. */
          const arms = rng() < .30 ? .5 : 0;
          const hs = .86 + rng() * .40, ws = .92 + rng() * .20, lean = (rng() - .5) * .10;
          const jy = (rng() - .5) * .06;
          const w = .36 * ws, h = .62 * hs;
          const base = pos.length / 3;
          const corners: [number, number][] = [[-1, 0], [1, 0], [-1, 1], [1, 1]];
          /* Slightly further out than the seat itself, so a tifo hanging in front of the
             stand is not covered by the people sitting behind it. */
          const bx = x + out.x * .5, bz = z + out.z * .5;
          for (const [sx, sy] of corners) {
            const lx = lean * sy;
            pos.push(bx + right.x * (sx * w + lx), y + sy * h * 2 + jy, bz + right.z * (sx * w + lx));
            uvs.push(arms + (sx + 1) / 4, sy);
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
      uniforms: { person: { value: person }, clubA: shirt, clubB: trim, awayA: visitor, awayB: visitorTrim, pyro: pyroGlow, hot: hotSpots },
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
          before?.texture?.dispose();images.delete(key);obj.visible=false;obj.material.uniforms.surface.value=null;
          if(side==="mine"&&section==="goal_end") pyroClear.value.w=0;
          continue;
        }
        const clothSize=clampTifoSize("cloth",art.size);
        const pivot=clothPivots.get(key);
        if(pivot) { obj.scale.setScalar(clothSize); obj.position.set(pivot.x*(1-clothSize),pivot.y*(1-clothSize),pivot.z*(1-clothSize)); }
        obj.visible=art.style!=="cutout" && !cutouts.get(section)?.visible;
        if(side==="mine"&&section==="goal_end") pyroClear.value.set(-38*clothSize,38*clothSize,30,obj.visible?1:0);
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
        /* The size is applied on every pass, outside the texture guard: changing it must show at
           once, not on the next time he replaces the picture. */
        const size = clampTifoSize("cutout", art.size);
        if (known?.version === art.version && known.height && known.width) { placeCutout(section, known.height * size, known.width * size); continue; }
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
          const height = Math.min(26, span / Math.max(.2, aspect));
          const width = height * aspect;
          current.height = height; current.width = width;
          board.material.uniforms.surface.value = texture;
          board.material.uniforms.mapped.value = true;
          if (back) { back.material.uniforms.surface.value = texture; back.material.uniforms.mapped.value = true; }
          placeCutout(section, height * size, width * size);
          invalidate();
        }, undefined, () => {
          const failed = cutoutImages.get(section);
          if (alive && failed?.version === art.version) failed.version = "";
        });
      }
      invalidate();
    },
    /* One frame at a fixed size, for the round's stand capture.
       The feed shows every club's stand, so the picture has to be the same whichever device
       made it: the size, the camera and the moment are fixed here instead of being taken from
       the screen it happened to be rendered on, and a phone with a small backing store still
       produces the 1440x960 file the room sees. */
    async grab(section?: StadiumSection, width = 1440, height = 960): Promise<Blob | null> {
      if (!alive || !modelReady || !host.clientWidth || !host.clientHeight) return null;
      const canvas = renderer.domElement;
      try {
        // The stand the picture is of, framed the way a capture needs it rather than the way
        // the display's own tour frames it.
        if (section) { const shot = captureShots[section]; angle = Math.atan2(shot[2], shot[0]); altitude = shot[1]; radius = Math.hypot(shot[0], shot[2]); aim.set(shot[3], shot[4], shot[5]); move = null; }
        renderer.setSize(width, height, false);
        postRT.setSize(width, height);
        halfA.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
        halfB.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
        camera.aspect = width / height;
        camera.fov = 68;
        camera.position.set(Math.cos(angle) * radius, altitude, Math.sin(angle) * radius);
        camera.lookAt(aim);
        camera.updateProjectionMatrix();
        // A fixed moment of the pyro, so two captures of the same stand match.
        timeUniform.value = 6.5;
        renderFrame(6500);
        return await new Promise<Blob | null>((resolve) => {
          if (typeof canvas.toBlob !== "function") return resolve(null);
          canvas.toBlob((blob) => resolve(blob), "image/webp", 0.82);
        });
      } catch {
        return null;
      } finally {
        // Put the live size and camera back; the next draw does the rest.
        renderer.setSize(1, 1, false);
        framed = null;
        invalidate();
      }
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
