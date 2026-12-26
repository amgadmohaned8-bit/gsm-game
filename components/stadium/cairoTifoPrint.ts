// The print materials, taken from the game's Stadium Display (`stadiumDisplayScene.ts`,
// kinds 3 / 6 / 7) rather than the standalone mockup's plain textured materials.
//
// What is kept from the game:
//  - the same vertex shader (world position + normal passed to the fragment stage);
//  - the cloth's own shading: the print is lifted with sqrt and multiplied by the two-light
//    shade term, so it reads as cloth lit by the ground, not as a flat decal;
//  - the cut-out's print curve: pow(print, .42) with the 1.42 front-face lift and the
//    (.35,.8,.45) key direction, alpha discarded below .4;
//  - the board back: a dark plate discarding below .5 alpha, drawn one step behind the print;
//  - the depth/render-order contract: print ignores depth and draws after everything else,
//    so nothing in the stand pokes through the artwork.
//
// What is not ported: the post-processing pass (bloom, vignette, grain) the game draws the
// print after, the flare hotspots, and the smoke mask that clears the print's band. Those
// live in the game's own scene and are not rebuilt here.

import * as T from "three";

const vertexShader = `
  varying vec3 pos; varying vec3 normalWorld; varying vec2 texCoord;
  uniform float seconds; uniform int kind;
  void main(){ vec3 p=position; pos=(modelMatrix*vec4(p,1.)).xyz; normalWorld=mat3(modelMatrix)*normal; texCoord=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }
`;

const fragmentShader = `
  varying vec3 pos; varying vec3 normalWorld; varying vec2 texCoord;
  uniform sampler2D surface; uniform int kind; uniform vec3 tone; uniform float seconds;
  void main(){
    vec3 n=normalize(normalWorld);
    float shade=.58+.27*max(0.,dot(n,normalize(vec3(-.18,.8,.45))))+.15*max(0.,dot(n,normalize(vec3(.44,.7,-.40))));
    vec3 col=tone;
    if(kind==3){
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.4) discard;
      col=mix(vec3(1.),sqrt(max(vec3(0.),print.rgb)),.62)*shade;
    }else if(kind==6){
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.4) discard;
      col=pow(max(vec3(0.),print.rgb),vec3(.42))*(1.42+.20*max(0.,dot(n,normalize(vec3(.35,.8,.45)))));
    }else{
      vec4 print=texture2D(surface,texCoord);
      if(print.a<.5) discard;
      col=vec3(.045,.055,.07);
    }
    gl_FragColor=vec4(col,1.);
  }
`;

export function printMaterial(kind: 3 | 6 | 7, map: T.Texture | null) {
  return new T.ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    uniforms: { surface: { value: map }, kind: { value: kind }, tone: { value: new T.Vector3(1, 1, 1) }, seconds: { value: 0 } },
  });
}

/* The game's background removal, copied from `stadiumDisplayScene.ts` with its behaviour
   unchanged: an upload that already carries transparency is used as it is; an opaque one has
   its background taken out from the edges inward, so only what is joined to the border goes;
   if almost the whole print would go, there was no background to remove and the board keeps
   the print as it is. */
export function cutoutTexture(source: CanvasImageSource & { width: number; height: number }): { texture: T.Texture; cutout: boolean } | null {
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
  for (let x = 0; x < w; x += stepX) { const i = x * 4; spread += (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2; }
  for (let y = 0; y < h; y += stepY) { const i = (y * w + w - 1) * 4; spread += (pixels[i] - r) ** 2 + (pixels[i + 1] - g) ** 2 + (pixels[i + 2] - b) ** 2; }
  if (spread / Math.max(1, samples) > 900) return { texture, cutout: false };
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
  const cutout = cleared <= w * h * .9;
  if (!cutout) for (let idx = 0; idx < w * h; idx++) pixels[idx * 4 + 3] = original[idx];
  context.putImageData(data, 0, 0);
  return { texture, cutout };
}
