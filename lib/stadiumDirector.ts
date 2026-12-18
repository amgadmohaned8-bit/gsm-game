export const SEQUENCE_MS=15_000;
export const CREST_CARD_MS=11_750;
const ease=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
type XYZ=[number,number,number];
const between=(a:XYZ,b:XYZ,t:number):XYZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
/* A phone screen is narrow: the same shot pulled back from its subject so the whole cloth
   and the stands around it stay in frame, and aimed a little lower to trade empty sky for the pitch. */
const portraitFrame=(shot:{eye:XYZ;look:XYZ;fov:number}):{eye:XYZ;look:XYZ;fov:number}=>{
  const look:XYZ=[shot.look[0],shot.look[1]-3,shot.look[2]];
  const eye:XYZ=[look[0]+(shot.eye[0]-look[0])*1.25,look[1]+(shot.eye[1]-look[1])*1.25,look[2]+(shot.eye[2]-look[2])*1.25];
  return {eye,look,fov:shot.fov};
};
export function stadiumShot(ms:number,portrait:boolean):{eye:XYZ;look:XYZ;fov:number;beat:0|1|2|3} {
  const shot=(()=>{
  if(ms<4100){const t=ease(ms/4100);return {eye:between([86,134,92],[40,45,30],t),look:between([0,5,0],[-6,5,0],t),fov:portrait?68:49,beat:0 as const};}
  if(ms<8100){const t=ease((ms-4100)/2450),hold=ease((ms-6550)/1550);const eye=between([12,37,36],[-5,32,19],t);eye[0]-=.5*hold;eye[2]-=.62*hold;return {eye,look:between([-72,13,-1],[-78,16,1],t),fov:portrait?77:56,beat:1 as const};}
  if(ms<CREST_CARD_MS){const t=ease((ms-8100)/2800),hold=ease((ms-10900)/850);const eye=between([-53,37,-27],[-8,32,-19],t);eye[0]+=.5*hold;eye[2]+=.5*hold;return {eye,look:between([58,12,1],[75,15,0],t),fov:portrait?76:56,beat:2 as const};}
  const t=ease((ms-CREST_CARD_MS)/1300);return {eye:between([25,33,27],[42,47,34],t),look:between([-8,8,-1],[0,10,0],t),fov:portrait?69:57,beat:3 as const};
  })();
  return portrait?{...shot,...portraitFrame(shot)}:shot;
}
