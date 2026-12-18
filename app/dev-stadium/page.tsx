"use client";
import { STADIUM_ASSETS } from "@/lib/stadiumAssets";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

function logoTexture(text: string, bg: string, fg: string) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = fg; g.font = "800 68px system-ui, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(text, c.width / 2, c.height / 2 + 4);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const BZ = 38.06, HALF = 57.56 / 2, PANEL = 7;
const BOARDS = [
  { t: "e&", bg: "#0b1526", fg: "#38bdf8", x: -HALF / 2, z: BZ, cam: [0, 3.2, 18] },
  { t: "VODAFONE", bg: "#c8102e", fg: "#ffffff", x: HALF / 2, z: BZ, cam: [0, 3.2, 18] },
  { t: "PALM HILLS", bg: "#0b1526", fg: "#c9d4e3", x: -HALF / 2, z: -BZ, cam: [0, 3.2, -18] },
  { t: "PEPSI", bg: "#1f6fd0", fg: "#ffffff", x: HALF / 2, z: -BZ, cam: [0, 3.2, -18] },
];
export default function Page() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    const W = 390, H = 844;
    const i = Number(new URLSearchParams(window.location.search).get("b") ?? "1") - 1;
    const board = BOARDS[Math.max(0, Math.min(3, i))];
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + "px";
    renderer.domElement.style.height = H + "px";
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1526");
    scene.add(new THREE.HemisphereLight(0xcfe4ff, 0x1b2740, 2.0));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(40, 120, 90); scene.add(sun);
    new GLTFLoader().load(STADIUM_ASSETS.phone, (g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const old = m.material as THREE.MeshStandardMaterial;
        const n = (old?.name ?? "").toLowerCase();
        const col = n.includes("grass") ? "#2f6b3a" : n.includes("seat") ? "#1f4f8f" : n.includes("glass") ? "#9fc6e8" : n.includes("lamp") ? "#f4efe3" : "#6f7a86";
        m.material = new THREE.MeshLambertMaterial({ color: col });
        old?.map?.dispose();
      });
      scene.add(g.scene);
      for (const b of BOARDS) {
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL, 1.1), new THREE.MeshBasicMaterial({ map: logoTexture(b.t, b.bg, b.fg) }));
        mesh.position.set(b.x, 0.62, b.z + Math.sign(b.z) * 0.12);
        if (b.z < 0) mesh.rotation.y = Math.PI;
        scene.add(mesh);
      }
      const cam = new THREE.PerspectiveCamera(50, W / H, 0.2, 900);
      cam.position.set(board.cam[0], board.cam[1], board.cam[2]);
      cam.lookAt(board.x, 0.8, board.z);
      renderer.render(scene, cam);
    });
    return () => { host.innerHTML = ""; };
  }, []);
  return <div ref={ref} style={{ width: 390, height: 844 }} />;
}
