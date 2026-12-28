import * as THREE from "three";
import { MOODS, TOWER_POSITIONS, type TimeMood } from "./constants";
import * as TX from "./textures";

/* ------------------------------------------------------------------ */
/*  Blended environment state                                          */
/* ------------------------------------------------------------------ */

export interface EnvState {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  skyTop: THREE.Color;
  skyHorizon: THREE.Color;
  skyBottom: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  exposure: number;
  flood: number;
  night: number;
  windowGlow: number;
  cloudColor: THREE.Color;
  cloudOpacity: number;
  sunDiscColor: THREE.Color;
}

function dirFromAngles(azimuthDeg: number, elevationDeg: number, out: THREE.Vector3): THREE.Vector3 {
  const az = (azimuthDeg * Math.PI) / 180;
  const el = (elevationDeg * Math.PI) / 180;
  const ce = Math.cos(el);
  // 0° azimuth → +Z (south), positive → west (−X)
  return out.set(-Math.sin(az) * ce, Math.sin(el), Math.cos(az) * ce).normalize();
}

export function makeEnvState(): EnvState {
  return {
    sunDir: new THREE.Vector3(0, 1, 0),
    sunColor: new THREE.Color(),
    sunIntensity: 1,
    hemiSky: new THREE.Color(),
    hemiGround: new THREE.Color(),
    hemiIntensity: 1,
    skyTop: new THREE.Color(),
    skyHorizon: new THREE.Color(),
    skyBottom: new THREE.Color(),
    fogColor: new THREE.Color(),
    fogDensity: 0.0004,
    exposure: 1,
    flood: 0,
    night: 0,
    windowGlow: 0,
    cloudColor: new THREE.Color(),
    cloudOpacity: 0.5,
    sunDiscColor: new THREE.Color(),
  };
}

const tmpA = new THREE.Color();

export function writeMood(mood: TimeMood, out: EnvState): void {
  dirFromAngles(mood.sunAzimuth, mood.sunElevation, out.sunDir);
  out.sunColor.set(mood.sunColor);
  out.sunIntensity = mood.sunIntensity;
  out.hemiSky.set(mood.hemiSky);
  out.hemiGround.set(mood.hemiGround);
  out.hemiIntensity = mood.hemiIntensity;
  out.skyTop.set(mood.skyTop);
  out.skyHorizon.set(mood.skyHorizon);
  out.skyBottom.set(mood.skyBottom);
  out.fogColor.set(mood.fogColor);
  out.fogDensity = mood.fogDensity;
  out.exposure = mood.exposure;
  out.flood = mood.flood;
  out.night = mood.night;
  out.windowGlow = mood.windowGlow;
  out.cloudColor.set(mood.cloudColor);
  out.cloudOpacity = mood.cloudOpacity;
  out.sunDiscColor.set(mood.sunDiscColor);
}

export function lerpEnvState(a: EnvState, b: EnvState, t: number, out: EnvState): void {
  out.sunDir.copy(a.sunDir).lerp(b.sunDir, t).normalize();
  out.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
  out.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t;
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, t);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, t);
  out.hemiIntensity = a.hemiIntensity + (b.hemiIntensity - a.hemiIntensity) * t;
  out.skyTop.copy(a.skyTop).lerp(b.skyTop, t);
  out.skyHorizon.copy(a.skyHorizon).lerp(b.skyHorizon, t);
  out.skyBottom.copy(a.skyBottom).lerp(b.skyBottom, t);
  out.fogColor.copy(a.fogColor).lerp(b.fogColor, t);
  out.fogDensity = a.fogDensity + (b.fogDensity - a.fogDensity) * t;
  out.exposure = a.exposure + (b.exposure - a.exposure) * t;
  out.flood = a.flood + (b.flood - a.flood) * t;
  out.night = a.night + (b.night - a.night) * t;
  out.windowGlow = a.windowGlow + (b.windowGlow - a.windowGlow) * t;
  out.cloudColor.copy(a.cloudColor).lerp(b.cloudColor, t);
  out.cloudOpacity = a.cloudOpacity + (b.cloudOpacity - a.cloudOpacity) * t;
  out.sunDiscColor.copy(a.sunDiscColor).lerp(b.sunDiscColor, t);
}

export const MOOD_STATES: EnvState[] = MOODS.map((m) => {
  const s = makeEnvState();
  writeMood(m, s);
  return s;
});

/* ------------------------------------------------------------------ */
/*  Environment rig                                                    */
/* ------------------------------------------------------------------ */

export interface EnvironmentRig {
  skyMat: THREE.MeshBasicMaterial;
  cloudMat: THREE.MeshBasicMaterial;
  cloudMesh: THREE.Mesh;
  stars: THREE.Points;
  starMat: THREE.PointsMaterial;
  sunSprite: THREE.Sprite;
  sunSpriteMat: THREE.SpriteMaterial;
  hemi: THREE.HemisphereLight;
  ambient: THREE.AmbientLight;
  sun: THREE.DirectionalLight;
  spots: { light: THREE.SpotLight; base: number }[];
  setState: (state: EnvState) => void;
  update: (time: number, night: number, cameraPos: THREE.Vector3) => void;
}

export function createEnvironment(scene: THREE.Scene): EnvironmentRig {
  /* ----- sky dome ----- */
  const skyCanvas = TX.skyGradientCanvas("#3a6fc4", "#cfe3f5", "#b9ae9c");
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2800, 40, 24), skyMat);
  sky.renderOrder = -20;
  sky.frustumCulled = false;
  scene.add(sky);

  /* ----- stars ----- */
  const starPositions: number[] = [];
  const starRng = (() => {
    let s = 987654321;
    return () => {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
  })();
  for (let i = 0; i < 1300; i++) {
    const az = starRng() * Math.PI * 2;
    const el = Math.acos(1 - starRng() * 1.02); // mostly the upper hemisphere
    const r = 2650;
    const y = Math.abs(Math.cos(el)) * r;
    starPositions.push(Math.sin(el) * Math.cos(az) * r, y * (0.15 + 0.85 * starRng()) + 60, Math.sin(el) * Math.sin(az) * r);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPositions, 3));
  const starMat = new THREE.PointsMaterial({
    map: TX.starTexture(),
    size: 3.2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    color: new THREE.Color("#dfe8ff"),
  });
  const stars = new THREE.Points(starGeo, starMat);
  stars.renderOrder = -15;
  stars.frustumCulled = false;
  scene.add(stars);

  /* ----- high cloud layer ----- */
  const cloudTex = TX.cloudLayerTexture();
  cloudTex.repeat.set(5, 5);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    fog: false,
    side: THREE.DoubleSide,
    color: new THREE.Color("#ffffff"),
  });
  const cloudMesh = new THREE.Mesh(new THREE.CircleGeometry(2350, 48), cloudMat);
  cloudMesh.rotation.x = Math.PI / 2;
  cloudMesh.position.y = 640;
  cloudMesh.renderOrder = -18;
  cloudMesh.frustumCulled = false;
  scene.add(cloudMesh);

  /* ----- sun / moon billboard ----- */
  const sunSpriteMat = new THREE.SpriteMaterial({
    map: TX.glowTexture(),
    color: new THREE.Color("#fff8e6"),
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    fog: false,
  });
  const sunSprite = new THREE.Sprite(sunSpriteMat);
  sunSprite.scale.set(300, 300, 1);
  sunSprite.renderOrder = -19;
  scene.add(sunSprite);

  /* ----- lights ----- */
  const hemi = new THREE.HemisphereLight("#bcd7ff", "#b09a80", 0.9);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight("#ffffff", 0.06);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight("#fff4e2", 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -235;
  sc.right = 235;
  sc.top = 235;
  sc.bottom = -235;
  sc.near = 20;
  sc.far = 1300;
  sun.shadow.bias = -0.00035;
  sun.shadow.normalBias = 0.55;
  sun.target.position.set(0, 6, 0);
  scene.add(sun.target);
  scene.add(sun);

  /* ----- floodlight spots (two per tower) ----- */
  const spots: { light: THREE.SpotLight; base: number }[] = [];
  let spotIndex = 0;
  for (const [tx, tz] of TOWER_POSITIONS) {
    const sx = Math.sign(tx);
    const sz = Math.sign(tz);
    const targets: [number, number, number, number][] = [
      [sx * 16, 0, sz * 30, 1.0],
      [sx * 4, 0, sz * 46, 0.8],
    ];
    for (const [gx, gy, gz, base] of targets) {
      const light = new THREE.SpotLight("#fff2d8", 0, 0, 0.44, 0.86, 0);
      light.position.set(tx, 50.2, tz);
      light.target.position.set(gx, gy, gz);
      scene.add(light.target);
      scene.add(light);
      if (spotIndex < 2) {
        light.castShadow = true;
        light.shadow.mapSize.set(1024, 1024);
        light.shadow.camera.near = 20;
        light.shadow.camera.far = 360;
        light.shadow.bias = -0.0006;
        light.shadow.normalBias = 0.4;
      }
      spots.push({ light, base });
      spotIndex++;
    }
  }

  /* ----- fog ----- */
  scene.fog = new THREE.FogExp2("#d2dde8", 0.00042);

  const setState = (s: EnvState) => {
    // sky gradient (repaint the tiny gradient canvas in place)
    const canvas = skyTex.image as HTMLCanvasElement;
    const ctx = canvas.getContext("2d")!;
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, `#${s.skyTop.getHexString()}`);
    grad.addColorStop(0.34, `#${s.skyTop.getHexString()}`);
    grad.addColorStop(0.455, `#${s.skyHorizon.getHexString()}`);
    grad.addColorStop(0.5, `#${s.skyHorizon.getHexString()}`);
    grad.addColorStop(0.56, `#${s.skyBottom.getHexString()}`);
    grad.addColorStop(1, `#${s.skyBottom.getHexString()}`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    skyTex.needsUpdate = true;

    hemi.color.copy(s.hemiSky);
    hemi.groundColor.copy(s.hemiGround);
    hemi.intensity = s.hemiIntensity;
    ambient.intensity = 0.05 + s.hemiIntensity * 0.05;

    sun.color.copy(s.sunColor);
    sun.intensity = s.sunIntensity;
    sun.position.copy(s.sunDir).multiplyScalar(620).add(new THREE.Vector3(0, 6, 0));

    for (const { light, base } of spots) {
      light.intensity = s.flood * s.flood * 2.1 * base;
      light.visible = s.flood > 0.004;
    }

    const fog = scene.fog as THREE.FogExp2;
    fog.color.copy(s.fogColor);
    fog.density = s.fogDensity;
    scene.background = null;

    sunSpriteMat.color.copy(s.sunDiscColor);
    sunSpriteMat.opacity = 0.55 + (1 - s.night) * 0.45;
    sunSprite.position.copy(s.sunDir).multiplyScalar(2400);
    const sunScale = 150 + s.sunIntensity * 40 + (1 - s.night) * 140;
    sunSprite.scale.set(sunScale, sunScale, 1);

    cloudMat.color.copy(s.cloudColor);
    cloudMat.opacity = s.cloudOpacity;

    const st = Math.min(1, Math.max(0, (s.night - 0.55) / 0.4));
    starMat.opacity = st * st * 0.95;
    tmpA.copy(s.skyHorizon);
  };

  const update = (time: number, night: number, cameraPos: THREE.Vector3) => {
    // dome follows the camera so the horizon stays put
    sky.position.copy(cameraPos);
    cloudsFollow(cloudMesh, cameraPos);
    cloudTex.offset.set(time * 0.0022, time * 0.0008);
    stars.position.set(cameraPos.x, 0, cameraPos.z);
    stars.rotation.y = time * 0.004;
    starMat.size = 2.9 + Math.sin(time * 0.7) * 0.25 + night * 0.7;
  };

  return { skyMat, cloudMat, cloudMesh, stars, starMat, sunSprite, sunSpriteMat, hemi, ambient, sun, spots, setState, update };
}

function cloudsFollow(cloudMesh: THREE.Mesh, cameraPos: THREE.Vector3) {
  cloudMesh.position.x = cameraPos.x;
  cloudMesh.position.z = cameraPos.z;
}
