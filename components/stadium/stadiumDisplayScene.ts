import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";
import { SECTIONS, type StadiumSection, type StadiumTifos } from "@/lib/stadiumTifo";
import { stadiumShot } from "@/lib/stadiumDirector";
import { tifoClothGeometry } from "@/lib/stadiumTifoGeometry";

const SOURCE = "/stadium-display/crowd-v1.webp";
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
        vec3 detail=texture2D(crowdTile,tile).rgb;
        vec3 a=pos.x<0.?clubA:awayA; vec3 b=pos.x<0.?clubB:awayB;
        vec3 shirt=mix(a,b,smoothstep(.20,.72,detail.b));
        vec3 skin=vec3(.93,.65,.46)*(detail.g*.74);
        float variation=.87+.13*sin(x*.47+pos.y*.4)+.10*sin(x*.17+pos.y*.76);
        col=(vec3(.060,.084,.105)+shirt*detail.r*.94+skin+vec3(.79,.80,.84)*detail.b*.43)*variation;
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
  const images = new Map<ClothKey, { version: string; texture: T.Texture | null }>();
  const crowdUniform = { value: false };
  const crowdMap = { value: null as T.Texture | null };
  const shirt = { value: uiColor("#178958") }, trim = { value: uiColor("#ffffff") };
  const visitor={value:uiColor("#6182b5")}, visitorTrim={value:uiColor("#c4d4f0")};
  const timeUniform={value:0};
  let cinemaMs:number|null=null;
  let alive=true, modelReady=false, first=true, request=0;
  let angle=Math.atan2(25,47), altitude=31, radius=Math.hypot(47,25);
  let aim = new T.Vector3(-24,5,-4);
  let requestedFocus: StadiumSection | null = null;
  let move: { from: [number,number,number]; to: [number,number,number]; aim: T.Vector3; target: T.Vector3; start: number } | null=null;
  let drag: { id: number; x: number; y: number } | null=null;
  const invalidate = () => { if (!request && alive) request = requestAnimationFrame(draw); };
  const resize = new ResizeObserver(invalidate);
  resize.observe(host);
  function draw(now: number) {
    request=0;
    if (!alive || !modelReady || document.hidden) return;
    const w=host.clientWidth,h=host.clientHeight;
    if (!w || !h) return;
    const mobile = Math.min(w,h) < 480;
    const scale = Math.min((window.devicePixelRatio || 1),mobile?1.20:1.55,Math.sqrt((mobile?580_000:1_080_000)/(w*h)));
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
  textures.load(SOURCE,(map)=>{
    if(!alive){map.dispose();return;}
    map.wrapS=T.RepeatWrapping;map.wrapT=T.RepeatWrapping;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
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
    drag={id:e.pointerId,x:e.clientX,y:e.clientY}; invalidate();
  }
  function pointerUp(e:PointerEvent) { if(drag?.id===e.pointerId)drag=null; }
  function key(e:KeyboardEvent) {
    if(!["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key))return;
    e.preventDefault();move=null;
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
        const shot=requestedFocus==="goal_end"?[.48,30,54,-46,9,0]:requestedFocus==="left_sideline"?[.81,35,43,-27,7,-25]:requestedFocus==="right_sideline"?[-.81,35,43,-27,7,25]:[.49,31,53,-24,5,-4];
        // A phone screen is narrow: stand further back for the same preset so the whole cloth stays in frame.
        // A narrow screen cannot hold a whole long side from the pitch: aim at the cloth itself and stand further back.
        if(camera.aspect<1 && requestedFocus?.includes("sideline")){ shot[3]=-32; shot[4]=12; shot[5]=requestedFocus==="left_sideline"?-62:62; }
        const reach=shot[2]*(camera.aspect<1?(requestedFocus?.includes("sideline")?1.5:1.32):1);
        const next=angle+Math.atan2(Math.sin(shot[0]-angle),Math.cos(shot[0]-angle));
        if(window.matchMedia("(prefers-reduced-motion: reduce)").matches) { angle=next; altitude=shot[1]; radius=reach; aim.set(shot[3],shot[4],shot[5]); move=null; }
        else move={from:[angle,altitude,radius],to:[next,shot[1],reach],aim:aim.clone(),target:new T.Vector3(shot[3],shot[4],shot[5]),start:performance.now()};
      }
      for(const [key,obj] of cloths) {
        const [side, section]=key.split(":") as ["mine"|"away", StadiumSection];
        const art=(side==="mine"?view.tifos:view.awayTifos)?.[section];const before=images.get(key);
        // Keep the last complete print visible until the replacement texture actually decodes.
        if(!art) {
          before?.texture?.dispose();images.delete(key);obj.visible=false;obj.material.uniforms.surface.value=null;continue;
        }
        if(!art.imageUrl || art.version===before?.version)continue;
        images.set(key,{version:art.version,texture:before?.texture??null});
        textures.load(art.imageUrl,(map)=>{
          const current=images.get(key);
          if(!alive || current?.version!==art.version){map.dispose();return;}
          map.colorSpace=T.SRGBColorSpace;map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
          current.texture?.dispose();current.texture=map;
          obj.material.uniforms.surface.value=map;obj.material.uniforms.mapped.value=true;obj.visible=true;invalidate();
        },undefined,()=>{
          const failed=images.get(key);
          if(alive && failed?.version===art.version){failed.version="";callbacks.artError();}
        });
      }
      invalidate();
    },
    cinematicFrame(ms:number | null) { cinemaMs=ms;timeUniform.value=(ms??0)/1000;invalidate(); },
    destroy() {
      alive=false;delete host.dataset.stadiumRendered;cancelAnimationFrame(request);resize.disconnect();
      host.removeEventListener("pointerdown",pointerDown);host.removeEventListener("pointermove",pointerMove);host.removeEventListener("pointerup",pointerUp);host.removeEventListener("pointercancel",pointerUp);host.removeEventListener("keydown",key);
      document.removeEventListener("visibilitychange",invalidate);
      renderer.domElement.removeEventListener("webglcontextlost",lost);
      for(const item of images.values())item.texture?.dispose();images.clear();disposeModel();
      renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();
    },
  };
}
