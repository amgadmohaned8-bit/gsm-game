"use client";

/**
 * The auditorium, drawn for real.
 *
 * One stage for every league and every season: everything that changes between one
 * ceremony and the next arrives in `view` (what the giant screen shows) and `phase`
 * (where the camera is in the sequence). Nothing in here knows which award is on
 * screen, so the same room serves the Premier League and the Egyptian Premier League.
 */

import { useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, MeshReflectorMaterial, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import gsap from "gsap";
import { makeLedTexture, type LedView } from "./led";
import { POSES, type Phase } from "./director";

export type Quality = "full" | "lite";

type StageProps = {
  view: LedView;
  phase: Phase;
  quality: Quality;
  reduced: boolean;
  /** the player took the camera: the director lets go until they hand it back */
  free?: boolean;
  onReady?: () => void;
};

const STAGE_Y = 1.2;
const SCREEN = { w: 17, h: 8.4, y: 6.6, z: -8.2 };

/* ---------------------------------------------------------------- the room */

function Auditorium({ quality }: { quality: Quality }) {
  const seats = useMemo(() => {
    const out: { x: number; y: number; z: number }[] = [];
    for (let row = 0; row < 15; row++) {
      const z = 8 + row * 1.65;
      const y = 0.35 + row * 0.3;
      for (let i = -11; i <= 11; i++) out.push({ x: i * 1.15, y, z });
    }
    return out;
  }, []);

  const seatRef = useRef<THREE.InstancedMesh | null>(null);
  useEffect(() => {
    const mesh = seatRef.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    seats.forEach((s, i) => {
      m.makeTranslation(s.x, s.y, s.z);
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [seats]);

  return (
    <group>
      {/* the floor: polished, so the stage and the screen live in it */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 12]} receiveShadow>
        <planeGeometry args={[46, 58]} />
        {quality === "full" ? (
          <MeshReflectorMaterial
            resolution={1024}
            blur={[280, 90]}
            mixBlur={1.1}
            mixStrength={26}
            mirror={0.45}
            depthScale={1.1}
            minDepthThreshold={0.35}
            maxDepthThreshold={1.35}
            color="#08070b"
            metalness={0.65}
            roughness={0.55}
          />
        ) : (
          <meshStandardMaterial color="#0a0910" metalness={0.5} roughness={0.6} />
        )}
      </mesh>

      {/* the room's walls, very dark, with a gold line at the height of the stage */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 17, 8, 12]}>
            <boxGeometry args={[0.6, 16, 58]} />
            <meshStandardMaterial color="#0b0a10" roughness={0.9} metalness={0.1} />
          </mesh>
          <mesh position={[side * 16.6, 2.4, 12]}>
            <boxGeometry args={[0.12, 0.09, 56]} />
            <meshStandardMaterial color="#E9C77A" emissive="#E9C77A" emissiveIntensity={1.4} toneMapped={false} />
          </mesh>
          {[6, 12, 18, 24].map((z) => (
            <mesh key={z} position={[side * 16.4, 7, z]}>
              <boxGeometry args={[0.18, 12, 0.18]} />
              <meshStandardMaterial color="#E9C77A" emissive="#A47A2C" emissiveIntensity={0.5} metalness={0.9} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}

      {/* the ceiling and its rig */}
      <mesh position={[0, 15.6, 12]}>
        <boxGeometry args={[34.6, 0.5, 58]} />
        <meshStandardMaterial color="#07060a" roughness={1} />
      </mesh>
      {[-6, 0, 6].map((x) => (
        <mesh key={x} position={[x, 13.8, 8]}>
          <boxGeometry args={[0.35, 0.35, 26]} />
          <meshStandardMaterial color="#151319" metalness={0.9} roughness={0.35} />
        </mesh>
      ))}
      {[-9, -3, 3, 9].map((x) =>
        [2, 9].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, 13.2, z]} rotation={[0.5, 0, 0]}>
            <cylinderGeometry args={[0.3, 0.42, 0.7, 12]} />
            <meshStandardMaterial color="#191721" metalness={0.9} roughness={0.4} />
          </mesh>
        ))
      )}

      {/* the audience: empty seats in the dark, with the aisle lights on */}
      <instancedMesh ref={seatRef} args={[undefined, undefined, seats.length]} castShadow={false}>
        <boxGeometry args={[0.9, 0.75, 0.95]} />
        <meshStandardMaterial color="#0d0b12" roughness={0.85} metalness={0.15} />
      </instancedMesh>
      {[8, 16, 24, 31].map((z) => (
        <mesh key={z} position={[-12.6, 0.9 + (z - 8) * 0.18, z]}>
          <sphereGeometry args={[0.08, 8, 8]} />
          <meshStandardMaterial color="#F7E3B0" emissive="#E9C77A" emissiveIntensity={2} toneMapped={false} />
        </mesh>
      ))}

      {/* the stage */}
      <mesh position={[0, STAGE_Y / 2, -3]} receiveShadow castShadow>
        <boxGeometry args={[26, STAGE_Y, 13]} />
        <meshStandardMaterial color="#100e15" metalness={0.4} roughness={0.5} />
      </mesh>
      <mesh position={[0, STAGE_Y + 0.02, -3]}>
        <boxGeometry args={[25.4, 0.06, 12.4]} />
        <meshStandardMaterial color="#1a1620" metalness={0.7} roughness={0.35} />
      </mesh>
      {/* the gold edge of the stage */}
      <mesh position={[0, STAGE_Y - 0.06, 3.48]}>
        <boxGeometry args={[26, 0.1, 0.12]} />
        <meshStandardMaterial color="#E9C77A" emissive="#A47A2C" emissiveIntensity={0.9} metalness={0.95} roughness={0.25} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 13.02, STAGE_Y - 0.06, -3]}>
          <boxGeometry args={[0.12, 0.1, 13]} />
          <meshStandardMaterial color="#E9C77A" emissive="#A47A2C" emissiveIntensity={0.9} metalness={0.95} roughness={0.25} />
        </mesh>
      ))}
      {/* the steps up to the stage */}
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[0, 0.2 + i * 0.4, 4.6 + (2 - i) * 0.55]}>
          <boxGeometry args={[7, 0.4, 0.55]} />
          <meshStandardMaterial color="#100e15" metalness={0.4} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

/* -------------------------------------------------------------- the screen */

function GiantScreen({ view, quality }: { view: LedView; quality: Quality }) {
  const led = useMemo(() => makeLedTexture(quality === "full" ? 1024 : 640, quality === "full" ? 512 : 320), [quality]);
  useEffect(() => {
    led.paint(view);
  }, [led, view]);

  return (
    <group position={[0, SCREEN.y, SCREEN.z]}>
      {/* the wall behind it */}
      <mesh position={[0, 0, -0.5]}>
        <boxGeometry args={[SCREEN.w + 2.6, SCREEN.h + 2.2, 0.6]} />
        <meshStandardMaterial color="#08070b" roughness={0.95} />
      </mesh>
      <mesh>
        <planeGeometry args={[SCREEN.w, SCREEN.h]} />
        <meshBasicMaterial map={led.texture} toneMapped={false} />
      </mesh>
      {/* the gold frame */}
      {[
        { p: [0, SCREEN.h / 2 + 0.18, 0.02] as const, s: [SCREEN.w + 0.9, 0.16, 0.16] as const },
        { p: [0, -SCREEN.h / 2 - 0.18, 0.02] as const, s: [SCREEN.w + 0.9, 0.16, 0.16] as const },
        { p: [SCREEN.w / 2 + 0.36, 0, 0.02] as const, s: [0.16, SCREEN.h + 0.9, 0.16] as const },
        { p: [-SCREEN.w / 2 - 0.36, 0, 0.02] as const, s: [0.16, SCREEN.h + 0.9, 0.16] as const },
      ].map((bar, i) => (
        <mesh key={i} position={bar.p as unknown as THREE.Vector3Tuple}>
          <boxGeometry args={bar.s as unknown as THREE.Vector3Tuple} />
          <meshStandardMaterial color="#E9C77A" emissive="#A47A2C" emissiveIntensity={0.6} metalness={0.95} roughness={0.22} />
        </mesh>
      ))}
      {/* the light the screen throws into the room */}
      <pointLight position={[0, 0, 1.6]} intensity={22} distance={26} decay={1.6} color="#ffd79a" />
    </group>
  );
}

/* ------------------------------------------------------------- the trophy */

function Trophy({ quality }: { quality: Quality }) {
  const ball = useRef<THREE.Mesh | null>(null);
  useFrame((_, delta) => {
    if (ball.current) ball.current.rotation.y += delta * 0.22;
  });

  return (
    <group position={[0, STAGE_Y, -1.4]}>
      {/* the plinth */}
      <mesh position={[0, 0.75, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.7, 1.5, 1.7]} />
        <meshStandardMaterial color="#0b0910" metalness={0.35} roughness={0.35} />
      </mesh>
      <mesh position={[0, 1.52, 0]}>
        <boxGeometry args={[1.85, 0.1, 1.85]} />
        <meshStandardMaterial color="#E9C77A" metalness={0.95} roughness={0.22} emissive="#A47A2C" emissiveIntensity={0.35} />
      </mesh>
      <mesh position={[0, 1.62, 0]}>
        <cylinderGeometry args={[0.42, 0.52, 0.24, 24]} />
        <meshStandardMaterial color="#E9C77A" metalness={1} roughness={0.18} />
      </mesh>
      {/* the golden ball */}
      <mesh ref={ball} position={[0, 2.5, 0]} castShadow>
        <icosahedronGeometry args={[0.82, quality === "full" ? 2 : 1]} />
        <meshStandardMaterial color="#F3D28C" metalness={1} roughness={0.16} envMapIntensity={1.6} flatShading />
      </mesh>
      <pointLight position={[0, 2.6, 1.1]} intensity={9} distance={7} decay={1.8} color="#ffd9a0" />
    </group>
  );
}

function Podium() {
  const steps = [
    { x: 6.4, h: 0.7, w: 2.4 },
    { x: 4.6, h: 1.05, w: 1.5 },
    { x: 8.2, h: 0.45, w: 1.5 },
  ];
  return (
    <group position={[0, STAGE_Y, -1.2]}>
      {steps.map((s, i) => (
        <mesh key={i} position={[s.x, s.h / 2, 0]} castShadow>
          <boxGeometry args={[s.w, s.h, 2]} />
          <meshStandardMaterial color="#0c0a11" metalness={0.4} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[6.4, 0.73, 0]}>
        <boxGeometry args={[2.45, 0.06, 2.05]} />
        <meshStandardMaterial color="#E9C77A" metalness={0.95} roughness={0.25} emissive="#A47A2C" emissiveIntensity={0.25} />
      </mesh>
    </group>
  );
}

/* ---------------------------------------------------------------- lights */

type Mood = { key: number; fill: number; screen: number; trophy: number; fog: number };

const MOODS: Record<Phase, Mood> = {
  idle: { key: 0.25, fill: 0.2, screen: 0.35, trophy: 0.3, fog: 1 },
  logo: { key: 0.08, fill: 0.1, screen: 1.1, trophy: 0.12, fog: 1.1 },
  enter: { key: 0.55, fill: 0.4, screen: 0.7, trophy: 0.5, fog: 1 },
  stage: { key: 1, fill: 0.65, screen: 0.55, trophy: 0.8, fog: 0.9 },
  screen: { key: 0.7, fill: 0.45, screen: 0.85, trophy: 0.55, fog: 0.9 },
  nominees: { key: 0.7, fill: 0.45, screen: 0.9, trophy: 0.55, fog: 0.9 },
  trophy: { key: 0.45, fill: 0.3, screen: 0.4, trophy: 1.5, fog: 0.8 },
  winner: { key: 1.25, fill: 0.8, screen: 1, trophy: 1.2, fog: 0.85 },
  celebrate: { key: 1.1, fill: 0.7, screen: 0.8, trophy: 1, fog: 0.9 },
};

function Lights({ phase, quality }: { phase: Phase; quality: Quality }) {
  const key = useRef<THREE.SpotLight | null>(null);
  const fillA = useRef<THREE.SpotLight | null>(null);
  const fillB = useRef<THREE.SpotLight | null>(null);
  const mood = useRef<Mood>({ ...MOODS.idle });

  useEffect(() => {
    const target = MOODS[phase] ?? MOODS.idle;
    gsap.to(mood.current, { ...target, duration: 1.6, ease: "power2.inOut", overwrite: true });
  }, [phase]);

  useFrame(() => {
    const m = mood.current;
    if (key.current) key.current.intensity = 900 * m.key;
    if (fillA.current) fillA.current.intensity = 420 * m.fill;
    if (fillB.current) fillB.current.intensity = 420 * m.fill;
  });

  return (
    <>
      {/* the room has to read as a room: a warm base light, and a sky/ground pair that fills the
          auditorium, the seating and the truss instead of leaving them as a black void around a lit
          screen. The mood stays black and gold; it is only lifted out of the dark. */}
      <ambientLight intensity={0.72} color="#4a3c2a" />
      <hemisphereLight args={["#6f5c3c", "#141009", 0.6]} />
      <spotLight
        ref={key}
        position={[0, 13, 6]}
        target-position={[0, 2, -2]}
        angle={0.6}
        penumbra={0.85}
        distance={48}
        decay={1.5}
        intensity={900}
        color="#fff0cf"
        castShadow={quality === "full"}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
      />
      <spotLight ref={fillA} position={[-11, 12, -1]} angle={0.5} penumbra={0.9} distance={40} decay={1.6} intensity={620} color="#e9c77a" />
      <spotLight ref={fillB} position={[11, 12, -1]} angle={0.5} penumbra={0.9} distance={40} decay={1.6} intensity={620} color="#e9c77a" />
      <spotLight position={[6.5, 10, 2]} angle={0.35} penumbra={0.9} distance={30} decay={1.6} intensity={260} color="#fff6e0" />
      {/* light in the air: a thin cone under each of the two main fixtures */}
      {quality === "full" &&
        [
          { x: -5.5, y: 9.4, z: 3.4, h: 9, r: 3.6 },
          { x: 5.5, y: 9.4, z: 3.4, h: 9, r: 3.6 },
        ].map((c, i) => (
          <mesh key={i} position={[c.x, c.y, c.z]}>
            <coneGeometry args={[c.r, c.h, 24, 1, true]} />
            <meshBasicMaterial
              color="#ffe6b0"
              transparent
              opacity={0.045}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}
    </>
  );
}

/* ------------------------------------------------------------- particles */

function GoldDust({ count }: { count: number }) {
  const points = useRef<THREE.Points | null>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 30;
      pos[i * 3 + 1] = Math.random() * 13;
      pos[i * 3 + 2] = -9 + Math.random() * 34;
      speed[i] = 0.08 + Math.random() * 0.22;
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speed, 1));
    return g;
  }, [count]);

  useFrame((_, delta) => {
    const p = points.current;
    if (!p) return;
    const attr = p.geometry.getAttribute("position") as THREE.BufferAttribute;
    const speed = p.geometry.getAttribute("aSpeed") as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    for (let i = 0; i < attr.count; i++) {
      arr[i * 3 + 1] += speed.array[i] * delta;
      arr[i * 3] += Math.sin((arr[i * 3 + 1] + i) * 0.6) * delta * 0.06;
      if (arr[i * 3 + 1] > 13.5) arr[i * 3 + 1] = 0;
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial
        size={0.055}
        color="#F3D28C"
        transparent
        opacity={0.85}
        sizeAttenuation
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

function Confetti({ active, count }: { active: boolean; count: number }) {
  const mesh = useRef<THREE.InstancedMesh | null>(null);
  const state = useMemo(() => {
    const items = Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * 22,
      y: 4 + Math.random() * 12,
      z: -7 + Math.random() * 12,
      vy: 1.6 + Math.random() * 2.4,
      spin: (Math.random() - 0.5) * 6,
      tilt: Math.random() * Math.PI,
      phase: Math.random() * Math.PI * 2,
    }));
    return { items, dummy: new THREE.Object3D() };
  }, [count]);

  useFrame((_, delta) => {
    const m = mesh.current;
    if (!m) return;
    m.visible = active;
    if (!active) return;
    const { items, dummy } = state;
    items.forEach((it, i) => {
      it.y -= it.vy * delta;
      it.tilt += it.spin * delta;
      if (it.y < 0.2) it.y = 12 + Math.random() * 3;
      dummy.position.set(it.x + Math.sin(it.tilt + it.phase) * 0.6, it.y, it.z);
      dummy.rotation.set(it.tilt, it.tilt * 0.7, it.spin);
      dummy.scale.set(0.12, 0.05, 0.02);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, count]} visible={false} frustumCulled={false}>
      <planeGeometry args={[1, 1]} />
      <meshStandardMaterial color="#E9C77A" metalness={0.9} roughness={0.3} emissive="#A47A2C" emissiveIntensity={0.5} side={THREE.DoubleSide} />
    </instancedMesh>
  );
}

/* ----------------------------------------------------------------- camera */

function CameraRig({ phase, reduced }: { phase: Phase; reduced: boolean }) {
  const { camera } = useThree();
  const pose = useRef({ ...POSES.idle });
  const look = useRef(new THREE.Vector3(POSES.idle.tx, POSES.idle.ty, POSES.idle.tz));
  const first = useRef(true);

  useEffect(() => {
    const next = POSES[phase] ?? POSES.idle;
    /* the room opens on the pose it was asked for: a ceremony that starts at the stage
       does not fly in from somewhere else first */
    if (first.current) {
      first.current = false;
      Object.assign(pose.current, next);
      look.current.set(next.tx, next.ty, next.tz);
      camera.position.set(next.px, next.py, next.pz);
      camera.lookAt(look.current);
      return;
    }
    const duration = reduced ? 0.35 : 2.6;
    gsap.to(pose.current, {
      px: next.px,
      py: next.py,
      pz: next.pz,
      tx: next.tx,
      ty: next.ty,
      tz: next.tz,
      duration,
      ease: reduced ? "none" : "power2.inOut",
      overwrite: true,
    });
  }, [phase, reduced]);

  useFrame((state, delta) => {
    const p = pose.current;
    const t = state.clock.elapsedTime;
    /* the last phase never sits still: a slow drift around the stage */
    const orbit = phase === "celebrate" && !reduced ? Math.sin(t * 0.12) * 3.4 : 0;
    const bob = phase === "celebrate" && !reduced ? Math.sin(t * 0.3) * 0.25 : 0;
    const k = Math.min(1, delta * 4.5);
    camera.position.lerp(new THREE.Vector3(p.px + orbit, p.py + bob, p.pz), k);
    look.current.lerp(new THREE.Vector3(p.tx, p.ty, p.tz), k);
    camera.lookAt(look.current);
  });

  return null;
}

/* --------------------------------------------------------------- the canvas */

export default function CeremonyStage({ view, phase, quality, reduced, free = false, onReady }: StageProps) {
  return (
    <Canvas
      dpr={quality === "full" ? [1, 1.75] : [1, 1.2]}
      shadows={quality === "full"}
      gl={{ antialias: quality === "full", powerPreference: "high-performance", alpha: false }}
      camera={{ position: [POSES.idle.px, POSES.idle.py, POSES.idle.pz], fov: 42, near: 0.1, far: 200 }}
      onCreated={({ gl, scene }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
        scene.background = new THREE.Color("#040409");
        scene.fog = new THREE.Fog("#050409", 34, 96);
        onReady?.();
      }}
    >
      {free ? (
        <OrbitControls enablePan={false} minDistance={4} maxDistance={44} maxPolarAngle={Math.PI / 2.05} target={[0, 5, -4]} enableDamping dampingFactor={0.08} />
      ) : (
        <CameraRig phase={phase} reduced={reduced} />
      )}
      <Lights phase={phase} quality={quality} />
      <Auditorium quality={quality} />
      <GiantScreen view={view} quality={quality} />
      <Trophy quality={quality} />
      <Podium />
      <GoldDust count={quality === "full" ? 520 : 180} />
      <Confetti active={phase === "winner" || phase === "celebrate"} count={quality === "full" ? 220 : 90} />
      <Environment resolution={128} frames={1}>
        <Lightformer intensity={3.2} position={[0, 9, 2]} scale={[18, 5, 1]} color="#fff1cf" />
        <Lightformer intensity={1.4} position={[-12, 5, 4]} scale={[10, 10, 1]} color="#c9a227" />
        <Lightformer intensity={1.4} position={[12, 5, 4]} scale={[10, 10, 1]} color="#c9a227" />
        <Lightformer intensity={0.5} position={[0, 2, 14]} scale={[20, 8, 1]} color="#2a2118" />
      </Environment>
    </Canvas>
  );
}
