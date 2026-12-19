export const SEQUENCE_MS=15_000;
/* Each stand gets a beat of its own, then the camera rises to the whole ground, which is the
   payoff the sequence ends on. The away end no longer gets a beat: three stands plus the rise
   is what fits in fifteen seconds. */
export const BEAT_GOAL_END=4_200;
export const BEAT_LEFT=7_700;
export const BEAT_RIGHT=11_200;
export const CREST_CARD_MS=BEAT_RIGHT;
const ease=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
type XYZ=[number,number,number];
type Key={eye:XYZ;look:XYZ;fov:number};
const between=(a:XYZ,b:XYZ,t:number):XYZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const mix=(a:Key,b:Key,t:number):Key=>({eye:between(a.eye,b.eye,t),look:between(a.look,b.look,t),fov:a.fov+(b.fov-a.fov)*t});
/* The left stand is the one on the club's left looking out from its own goal, which is the stand
   the display draws left_sideline's cloth on; the right stand is its mirror. The two beats were
   aimed the wrong way round, so the left beat was filming the right stand's artwork. */
const shots=(portrait:boolean)=>{
  if(!portrait) return {
    GOAL_IN:{eye:[56,40,30] as XYZ,look:[-46,14,-2] as XYZ,fov:52},
    GOAL:{eye:[8,26,6] as XYZ,look:[-76,15,0] as XYZ,fov:55},
    LEFT_IN:{eye:[40,32,-4] as XYZ,look:[-20,12,-24] as XYZ,fov:55},
    LEFT:{eye:[12,24,-8] as XYZ,look:[-32,13,-58] as XYZ,fov:55},
    RIGHT_IN:{eye:[40,32,4] as XYZ,look:[-20,12,24] as XYZ,fov:55},
    RIGHT:{eye:[12,24,8] as XYZ,look:[-32,13,58] as XYZ,fov:55},
    UP:{eye:[26,66,2] as XYZ,look:[-24,10,0] as XYZ,fov:56},
    RISE:{eye:[60,74,52] as XYZ,look:[-10,8,0] as XYZ,fov:52},
  };
  /* A phone crops the sides of the same shot, and the cloth is wider than the screen. Pulling the
     camera back to fit it pushed it into the stand and the roof, so the portrait beats stand
     further out over the pitch with a wider lens instead: the cloth fills the frame and the
     camera stays inside the bowl. */
  /* Anchored on the display's own portrait shots (goal_end eye [68,17,0] aim [-58,-14,0],
     sideline eye [-32,15,48] aim [-32,-16,-62]), which are the framings already proven to hold a
     stand on a phone. The entrance pulls back from them and lands on them. */
  return {
    GOAL_IN:{eye:[96,34,26] as XYZ,look:[-48,-14,-2] as XYZ,fov:78},
    GOAL:{eye:[68,17,0] as XYZ,look:[-58,-18,0] as XYZ,fov:80},
    LEFT_IN:{eye:[10,26,80] as XYZ,look:[-30,-12,-40] as XYZ,fov:78},
    LEFT:{eye:[-32,15,48] as XYZ,look:[-32,-16,-62] as XYZ,fov:80},
    RIGHT_IN:{eye:[10,26,-80] as XYZ,look:[-50,-18,38] as XYZ,fov:78},
    RIGHT:{eye:[-46,17,-46] as XYZ,look:[-52,-20,58] as XYZ,fov:80},
    UP:{eye:[26,66,2] as XYZ,look:[-24,-10,0] as XYZ,fov:76},
    RISE:{eye:[60,74,52] as XYZ,look:[-10,-16,0] as XYZ,fov:70},
  };
};
export function stadiumShot(ms:number,portrait:boolean):{eye:XYZ;look:XYZ;fov:number;beat:0|1|2|3} {
  const k=shots(portrait);
  if(ms<BEAT_GOAL_END){const t=ease(Math.min(1,ms/1600));return {...mix(k.GOAL_IN,k.GOAL,t),beat:0 as const};}
  if(ms<BEAT_LEFT){const t=ease(Math.min(1,(ms-BEAT_GOAL_END)/1300));const hold=ease((ms-(BEAT_LEFT-1200))/1200);const s=mix(k.LEFT_IN,k.LEFT,t);s.eye[0]-=.4*hold;s.eye[2]-=.5*hold;return {...s,beat:1 as const};}
  if(ms<BEAT_RIGHT){const t=ease(Math.min(1,(ms-BEAT_LEFT)/1300));const hold=ease((ms-(BEAT_RIGHT-1200))/1200);const s=mix(k.RIGHT_IN,k.RIGHT,t);s.eye[0]-=.4*hold;s.eye[2]+=.5*hold;return {...s,beat:2 as const};}
  if(ms<13_000){const t=ease((ms-BEAT_RIGHT)/(13_000-BEAT_RIGHT));return {...mix(k.RIGHT,k.UP,t),beat:3 as const};}
  const t=ease((ms-13_000)/(SEQUENCE_MS-13_000));
  return {...mix(k.UP,k.RISE,t),beat:3 as const};
}
