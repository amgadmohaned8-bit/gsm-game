export const SEQUENCE_MS=26_000;
/* Six stands then the rise, in the order he asked for: his goal end, his left, his right, the
   opponent's goal end, their left, their right, then up over the whole ground so both ends read
   with their tifos. The rise is the last thing on screen and the match follows straight after. */
export const BEAT_MINE_GOAL=3_600;
export const BEAT_MINE_LEFT=7_200;
export const BEAT_MINE_RIGHT=10_800;
export const BEAT_AWAY_GOAL=14_400;
export const BEAT_AWAY_LEFT=18_000;
export const BEAT_AWAY_RIGHT=21_600;
export const BEAT_RISE=21_600;
export const CREST_CARD_MS=BEAT_RISE;
const ease=(x:number)=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
type XYZ=[number,number,number];
type Key={eye:XYZ;look:XYZ;fov:number};
const between=(a:XYZ,b:XYZ,t:number):XYZ=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];
const mix=(a:Key,b:Key,t:number):Key=>({eye:between(a.eye,b.eye,t),look:between(a.look,b.look,t),fov:a.fov+(b.fov-a.fov)*t});
/* The two clubs own opposite halves of the ground: his goal end is at -x, the opponent's at +x,
   and each long stand is split so the opponent's left and right are his, reflected through the
   centre. So every opponent shot is his own shot with x and z negated, which keeps the two halves
   framed the same way. */
const flip=(k:Key):Key=>({eye:[-k.eye[0],k.eye[1],-k.eye[2]],look:[-k.look[0],k.look[1],-k.look[2]],fov:k.fov});
const shots=(portrait:boolean)=>{
  const mine = !portrait ? {
    GOAL_IN:{eye:[56,40,30] as XYZ,look:[-46,14,-2] as XYZ,fov:52},
    GOAL:{eye:[8,26,6] as XYZ,look:[-76,15,0] as XYZ,fov:55},
    LEFT_IN:{eye:[40,32,-4] as XYZ,look:[-20,12,-24] as XYZ,fov:55},
    LEFT:{eye:[12,24,-8] as XYZ,look:[-32,13,-58] as XYZ,fov:55},
    RIGHT_IN:{eye:[40,32,4] as XYZ,look:[-20,12,24] as XYZ,fov:55},
    RIGHT:{eye:[12,24,8] as XYZ,look:[-32,13,58] as XYZ,fov:55},
    UP:{eye:[52,56,22] as XYZ,look:[-24,-2,14] as XYZ,fov:56},
    RISE:{eye:[6,50,38] as XYZ,look:[-8,-10,-6] as XYZ,fov:58},
  } : {
    /* A phone crops the sides of the same shot, and the cloth is wider than the screen, so the
       portrait beats are anchored on the display's own portrait shots - the framings already
       proven to hold a stand on a 430-wide screen - and pulled back from them. */
    GOAL_IN:{eye:[96,34,26] as XYZ,look:[-48,-14,-2] as XYZ,fov:78},
    GOAL:{eye:[68,17,0] as XYZ,look:[-58,-18,0] as XYZ,fov:80},
    LEFT_IN:{eye:[10,26,80] as XYZ,look:[-30,-12,-40] as XYZ,fov:78},
    LEFT:{eye:[-32,15,48] as XYZ,look:[-32,-16,-62] as XYZ,fov:80},
    RIGHT_IN:{eye:[10,26,-80] as XYZ,look:[-50,-18,38] as XYZ,fov:78},
    RIGHT:{eye:[-46,17,-46] as XYZ,look:[-52,-20,58] as XYZ,fov:80},
    UP:{eye:[52,56,22] as XYZ,look:[-24,-10,14] as XYZ,fov:74},
    RISE:{eye:[6,50,38] as XYZ,look:[-8,-18,-6] as XYZ,fov:74},
  };
  /* A phone has to shoot the opponent's goal end from inside the bowl: the mirrored portrait shot
     stands beyond his own end, which puts his cloth ten units in front of the lens and fills the
     frame with it. From over the pitch the opponent's end is the subject and his is behind us. */
  const awayGoal = portrait ? {
    AGOAL_IN:{eye:[-34,38,16] as XYZ,look:[46,-10,-4] as XYZ,fov:78},
    AGOAL:{eye:[-14,30,2] as XYZ,look:[58,-14,0] as XYZ,fov:80},
  } : { AGOAL_IN:flip(mine.GOAL_IN), AGOAL:flip(mine.GOAL) };
  const all = {
    ...mine,
    ...awayGoal,
    ALEFT_IN:flip(mine.LEFT_IN),
    ALEFT:flip(mine.LEFT),
    ARIGHT_IN:flip(mine.RIGHT_IN),
    ARIGHT:flip(mine.RIGHT),
  };
  /* The stands that carry the prints are the +x goal end and the two long stands either side of
     it, so every beat is turned half a ground: his goal end is the one his tifo hangs on, and the
     opponent's end is the one behind it. */
  return Object.fromEntries(Object.entries(all).map(([k, v]) => [k, flip(v as Key)])) as typeof all;
};
/* Each stand gets a short travel and then holds, so the print is settled before the cut. */
const settle=(from:Key,to:Key,into:number,travel:number)=>({...mix(from,to,ease(Math.min(1,into/travel)))});
export function stadiumShot(ms:number,portrait:boolean):{eye:XYZ;look:XYZ;fov:number;beat:0|1|2|3|4|5|6} {
  const k=shots(portrait);
  if(ms<BEAT_MINE_GOAL) return {...settle(k.GOAL_IN,k.GOAL,ms,900),beat:0 as const};
  if(ms<BEAT_MINE_LEFT) return {...settle(k.LEFT_IN,k.LEFT,ms-BEAT_MINE_GOAL,700),beat:1 as const};
  if(ms<BEAT_MINE_RIGHT) return {...settle(k.RIGHT_IN,k.RIGHT,ms-BEAT_MINE_LEFT,700),beat:2 as const};
  if(ms<BEAT_AWAY_GOAL) return {...settle(k.AGOAL_IN,k.AGOAL,ms-BEAT_MINE_RIGHT,800),beat:3 as const};
  if(ms<BEAT_AWAY_LEFT) return {...settle(k.ALEFT_IN,k.ALEFT,ms-BEAT_AWAY_GOAL,700),beat:4 as const};
  if(ms<BEAT_AWAY_RIGHT) return {...settle(k.ARIGHT_IN,k.ARIGHT,ms-BEAT_AWAY_LEFT,700),beat:5 as const};
  if(ms<13_600){const t=ease((ms-BEAT_RISE)/1_000);return {...mix(k.ARIGHT,k.UP,t),beat:6 as const};}
  const t=ease((ms-13_600)/(SEQUENCE_MS-13_600));
  return {...mix(k.UP,k.RISE,t),beat:6 as const};
}
