// The Cairo International Stadium, built in code: bowl, decks, seats, roof,
// pylons, screens and ground. Ported from the standalone mockup so the game can
// show the stadium the tifo was designed on.
//
// Every seat keeps its address (section, row, column and the point it sits at),
// because the per-sheet tifo paints seats, not a texture.

import * as T from "three";

export type CairoSeat = { x: number; y: number; z: number; yaw: number; tier: number; row: number; col: number; section: number };
export type CairoRow = { d: number; y: number; a: number; b: number; n: number };

export type CairoBowl = {
  group: T.Group;
  stadium: T.Group;
  seats: CairoSeat[];
  lowerRows: CairoRow[];
  upperRows: CairoRow[];
  lowerTotal: number;
  upperTotal: number;
};

export function buildCairoBowl(): CairoBowl {
  const scene = new T.Group();
  const isPhone = typeof window !== "undefined" && Math.min(window.screen.width, window.screen.height) <= 600;
  /* ------------------------------------------------------------------ sky */
  (function sky() {
    const mat = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        top: { value: new T.Color(0x081221) },
        mid: { value: new T.Color(0x1d2b3f) },
        low: { value: new T.Color(0x54544e) },
        bot: { value: new T.Color(0x0d1118) }
      },
      vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform vec3 bot;" +
        "void main(){ float h = normalize(vP).y;" +
        " vec3 c = mix(low, mid, smoothstep(0.0, 0.2, h));" +
        " c = mix(c, top, smoothstep(0.12, 0.62, h));" +
        " c = mix(bot, c, smoothstep(-0.08, 0.0, h));" +
        " gl_FragColor = vec4(c, 1.0); }"
    });
    scene.add(new T.Mesh(new T.SphereGeometry(2400, 32, 20), mat));
  })();

  /* --------------------------------------------------------------- lights */
  /* A low evening sun from the west: it lights the open side of the bowl, the
     covered stand shades itself, and the roof throws a shadow across the seats. */
  scene.add(new T.HemisphereLight(0xa8c4ea, 0x33322a, 0.55));
  const sun = new T.DirectionalLight(0xffe0ad, 2.1);
  sun.position.set(-210, 120, 150);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isPhone ? 1024 : 2048, isPhone ? 1024 : 2048);
  sun.shadow.camera.left = -190;
  sun.shadow.camera.right = 190;
  sun.shadow.camera.top = 190;
  sun.shadow.camera.bottom = -190;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 700;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.6;
  scene.add(sun);
  scene.add(sun.target);
  const rim = new T.DirectionalLight(0x93b8ea, 0.4);
  rim.position.set(170, 80, -180);
  scene.add(rim);

  /* --------------------------------------------------------------- facts */
  const PITCH_L = 105, PITCH_W = 68;
  const TRACK_IN_A = 56, TRACK_IN_B = 38;
  const TRACK_OUT_A = 66, TRACK_OUT_B = 48;
  const BOWL_A = 70, BOWL_B = 52;
  const LOWER_RUN = 22, LOWER_TOP_Y = 10.5;
  const CONCOURSE_Y = 12.6;
  const UPPER_RUN = 20, UPPER_TOP_Y = 28;
  const FACADE_D = LOWER_RUN + 3 + UPPER_RUN + 3;
  const SECTORS = 12;

  /* ------------------------------------------------------------ textures */
  function concreteTexture(tint: string, mode: string) {
    const c = document.createElement("canvas");
    c.width = 128; c.height = 128;
    const g = c.getContext("2d")!;
    g.fillStyle = tint;
    g.fillRect(0, 0, 128, 128);
    if (mode === "ribs") {
      /* the real wall is a run of vertical ribs: strong relief, not a tile grid */
      for (let x = 0; x < 128; x += 32) {
        g.fillStyle = "rgba(0,0,0,0.22)";
        g.fillRect(x, 0, 10, 128);
        g.fillStyle = "rgba(255,255,255,0.10)";
        g.fillRect(x + 14, 0, 5, 128);
      }
    }
    if (mode === "floors") {
      g.fillStyle = "rgba(0,0,0,0.12)";
      for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 3);
    }
    for (let i = 0; i < 320; i++) {
      g.fillStyle = "rgba(0,0,0," + (Math.random() * 0.07).toFixed(3) + ")";
      g.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function pitchTexture() {
    const c = document.createElement("canvas");
    c.width = 1024; c.height = 664;
    const g = c.getContext("2d")!;
    const stripes = 16, w = c.width / stripes;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 ? "#2c7a3a" : "#35893f";
      g.fillRect(i * w, 0, w + 1, c.height);
    }
    const shade = g.createLinearGradient(0, 0, 0, c.height);
    shade.addColorStop(0, "rgba(0,0,0,0.10)");
    shade.addColorStop(0.5, "rgba(255,255,255,0.06)");
    shade.addColorStop(1, "rgba(0,0,0,0.12)");
    g.fillStyle = shade;
    g.fillRect(0, 0, c.width, c.height);

    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 3;
    const pad = 16;
    g.strokeRect(pad, pad, c.width - pad * 2, c.height - pad * 2);
    g.beginPath(); g.moveTo(c.width / 2, pad); g.lineTo(c.width / 2, c.height - pad); g.stroke();
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 64, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(c.width / 2, c.height / 2, 6, 0, Math.PI * 2); g.fillStyle = "rgba(255,255,255,0.92)"; g.fill();
    const boxW = 148, boxH = 288;
    g.strokeRect(pad, (c.height - boxH) / 2, boxW, boxH);
    g.strokeRect(c.width - pad - boxW, (c.height - boxH) / 2, boxW, boxH);
    const smallW = 60, smallH = 138;
    g.strokeRect(pad, (c.height - smallH) / 2, smallW, smallH);
    g.strokeRect(c.width - pad - smallW, (c.height - smallH) / 2, smallW, smallH);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  /* eight painted lanes: the markings run round the ring, so u goes round the
     ellipse and v crosses the track */
  function trackTexture() {
    const c = document.createElement("canvas");
    c.width = 256; c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#1d5aa6";
    g.fillRect(0, 0, 256, 256);
    /* the two colours the track is laid in */
    g.fillStyle = "#2166bb";
    g.fillRect(0, 0, 256, 128);
    g.strokeStyle = "rgba(255,255,255,0.85)";
    g.lineWidth = 2.5;
    for (let i = 0; i <= 8; i++) {
      const y = 4 + (i * 248) / 8;
      g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke();
    }
    const tex = new T.CanvasTexture(c);
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.ClampToEdgeWrapping;
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  /* ----------------------------------------------------------- geometry */
  function sweep(profile: { d: number; y: number }[], baseA: number, baseB: number, segments: number, metresPerTile: number) {
    const pos = [], uv = [], idx = [];
    let perim = 0, prev = null;
    for (let s = 0; s <= 512; s++) {
      const a = (s / 512) * Math.PI * 2;
      const p = [baseA * Math.cos(a), baseB * Math.sin(a)];
      if (prev) perim += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
      prev = p;
    }
    const rows = profile.length;
    const run = [0];
    for (let j = 1; j < rows; j++) {
      run.push(run[j - 1] + Math.hypot(profile[j].d - profile[j - 1].d, profile[j].y - profile[j - 1].y));
    }
    for (let jj = 0; jj < rows; jj++) {
      for (let i = 0; i <= segments; i++) {
        const t = i / segments, ang = t * Math.PI * 2;
        pos.push((baseA + profile[jj].d) * Math.cos(ang), profile[jj].y, (baseB + profile[jj].d) * Math.sin(ang));
        uv.push((t * perim) / metresPerTile, run[jj] / metresPerTile);
      }
    }
    for (let r2 = 0; r2 < rows - 1; r2++) {
      for (let i2 = 0; i2 < segments; i2++) {
        const A = r2 * (segments + 1) + i2, B = A + 1, C = A + segments + 1, D = C + 1;
        idx.push(A, C, B, B, C, D);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function ellipseRing(a0: number, b0: number, a1: number, b1: number, segments: number, vRepeat: number) {
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= segments; i++) {
      const t = i / segments, ang = t * Math.PI * 2;
      pos.push(a0 * Math.cos(ang), 0, b0 * Math.sin(ang));
      uv.push(t, 0);
      pos.push(a1 * Math.cos(ang), 0, b1 * Math.sin(ang));
      uv.push(t, vRepeat);
    }
    for (let i2 = 0; i2 < segments; i2++) {
      const a = i2 * 2, b = a + 1, c = a + 2, d = a + 3;
      idx.push(a, c, b, b, c, d);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  function ellipsePerimeter(a: number, b: number) {
    const h = Math.pow(a - b, 2) / Math.pow(a + b, 2);
    return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
  }

  const stadium = new T.Group();
  scene.add(stadium);

  /* ------------------------------------------------- field, track, apron */
  const grass = new T.Mesh(
    new T.PlaneGeometry(PITCH_L, PITCH_W),
    new T.MeshStandardMaterial({ map: pitchTexture(), roughness: 0.92, metalness: 0 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = 0.06;
  grass.receiveShadow = true;
  stadium.add(grass);

  const apron = new T.Mesh(
    new T.CircleGeometry(1, 96),
    new T.MeshStandardMaterial({ color: 0x1c4f8f, roughness: 0.9 })
  );
  apron.scale.set(TRACK_IN_A, TRACK_IN_B, 1);
  apron.rotation.x = -Math.PI / 2;
  apron.position.y = 0.02;
  apron.receiveShadow = true;
  stadium.add(apron);

  const track = new T.Mesh(
    ellipseRing(TRACK_IN_A, TRACK_IN_B, TRACK_OUT_A, TRACK_OUT_B, 256, 1),
    new T.MeshStandardMaterial({ map: trackTexture(), roughness: 0.72 })
  );
  track.position.y = 0.08;
  track.receiveShadow = true;
  stadium.add(track);

  /* the white kerb at the inside of lane one */
  const kerb = new T.Mesh(
    ellipseRing(TRACK_IN_A - 0.5, TRACK_IN_B - 0.5, TRACK_IN_A + 0.25, TRACK_IN_B + 0.25, 256, 1),
    new T.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.8 })
  );
  kerb.position.y = 0.12;
  stadium.add(kerb);

  const runOff = new T.Mesh(
    ellipseRing(TRACK_OUT_A, TRACK_OUT_B, BOWL_A, BOWL_B, 160, 2),
    new T.MeshStandardMaterial({ color: 0x1a3f6e, roughness: 0.9 })
  );
  runOff.position.y = 0.04;
  runOff.receiveShadow = true;
  stadium.add(runOff);

  stadium.add(new T.Mesh(
    sweep([{ d: -1.4, y: 0 }, { d: -1.4, y: 2.2 }, { d: 0, y: 2.2 }], BOWL_A, BOWL_B, 192, 6),
    new T.MeshStandardMaterial({ color: 0x14243d, roughness: 0.9, side: T.DoubleSide })
  ));

  /* ------------------------------------------------------- the seat field */
  /* Real seats, one instanced element each, on both decks. Every seat keeps a
     stable id and its own place in the bowl, which is what the tifo system
     needs later: section, row, column and the point it sits at. */
  function seatGeometry() {
    const pos = [], norm = [], idx = [];
    /* the pad */
    pos.push(-0.23, 0.42, 0.05, 0.23, 0.42, 0.05, 0.23, 0.42, 0.44, -0.23, 0.42, 0.44);
    norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    idx.push(0, 1, 2, 0, 2, 3);
    /* the back */
    pos.push(-0.23, 0.42, 0.05, 0.23, 0.42, 0.05, 0.23, 0.86, 0.02, -0.23, 0.86, 0.02);
    norm.push(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1);
    idx.push(4, 6, 5, 4, 7, 6);
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("normal", new T.Float32BufferAttribute(norm, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  /* Every seat keeps its address: the tifo stage paints seats by section, row
     and column, and needs the point each one sits at. */
  const SEAT_LOG: CairoSeat[] = [];
  const SEATS = { count: 0 };

  function buildDeck(dFrom: number, yFrom: number, dTo: number, yTo: number, rows: number, tier: number, blue: T.Color, orange: T.Color) {
    const items = [];
    const perRow = [];
    for (let r = 0; r < rows; r++) {
      const t = (r + 0.6) / rows;
      const d = dFrom + (dTo - dFrom) * t;
      const y = yFrom + (yTo - yFrom) * t;
      const a = BOWL_A + d, b = BOWL_B + d;
      const n = Math.max(8, Math.round(ellipsePerimeter(a, b) / 0.52));
      perRow.push({ d: d, y: y, a: a, b: b, n: n });
      items.push(n);
    }
    const total = items.reduce(function (s, v) { return s + v; }, 0);
    const geo = seatGeometry();
    const mat = new T.MeshStandardMaterial({ roughness: 0.72, metalness: 0.05, vertexColors: false });
    const mesh = new T.InstancedMesh(geo, mat, total);
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(total * 3), 3);
    mesh.receiveShadow = true;
    mesh.castShadow = false;

    const dummy = new T.Object3D();
    let i = 0;
    const colors = mesh.instanceColor.array;
    for (let rr = 0; rr < rows; rr++) {
      const row = perRow[rr];
      for (let c = 0; c < row.n; c++) {
        const ang = (c / row.n) * Math.PI * 2;
        const x = row.a * Math.cos(ang), z = row.b * Math.sin(ang);
        const yaw = Math.atan2(-Math.cos(ang), -Math.sin(ang));
        dummy.position.set(x, row.y, z);
        dummy.rotation.set(0, yaw, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        /* colour: mostly the deck's own colour, with blocks of the other one */
        const sector = Math.floor(((ang % (Math.PI * 2)) / (Math.PI * 2)) * SECTORS) % SECTORS;
        const alt = ((sector + rr) % 7 === 0) || (sector % 5 === 2 && rr > rows * 0.4);
        const col = alt ? orange : blue;
        const shade = 0.82 + 0.18 * (rr / rows);
        colors[i * 3] = col.r * shade;
        colors[i * 3 + 1] = col.g * shade;
        colors[i * 3 + 2] = col.b * shade;

        SEAT_LOG.push({ x: x, y: row.y, z: z, yaw: yaw, tier: tier, row: rr, col: c, section: tier * 100 + sector });
        i++;
      }
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    stadium.add(mesh);
    return { mesh: mesh, rows: perRow, total: total };
  }

  /* the two decks, with the colour blocks the stands are actually seated in */
  const lowerDeck = buildDeck(0, 1.1, LOWER_RUN, LOWER_TOP_Y, 24, 0, new T.Color(0x1d4b9e), new T.Color(0x2f6cd0));
  const upperDeck = buildDeck(LOWER_RUN + 3, CONCOURSE_Y, LOWER_RUN + 3 + UPPER_RUN, UPPER_TOP_Y, 21, 1, new T.Color(0xc95f22), new T.Color(0x1d4b9e));
  SEATS.count = SEAT_LOG.length;
  SEATS.count = SEAT_LOG.length;

  /* the concrete under the seats, so no gap shows between rows */
  stadium.add(new T.Mesh(
    sweep([{ d: 0, y: 0.6 }, { d: LOWER_RUN, y: LOWER_TOP_Y }], BOWL_A, BOWL_B, 192, 8),
    new T.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.95, side: T.DoubleSide })
  ));
  stadium.add(new T.Mesh(
    sweep([{ d: LOWER_RUN + 3, y: CONCOURSE_Y }, { d: LOWER_RUN + 3 + UPPER_RUN, y: UPPER_TOP_Y }], BOWL_A, BOWL_B, 192, 8),
    new T.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.95, side: T.DoubleSide })
  ));

  /* the concourse between the decks */
  stadium.add(new T.Mesh(
    sweep(
      [
        { d: LOWER_RUN, y: LOWER_TOP_Y },
        { d: LOWER_RUN + 1.2, y: LOWER_TOP_Y },
        { d: LOWER_RUN + 1.2, y: CONCOURSE_Y },
        { d: LOWER_RUN + 3, y: CONCOURSE_Y }
      ],
      BOWL_A, BOWL_B, 192, 6
    ),
    new T.MeshStandardMaterial({ color: 0x9d978a, roughness: 0.9, side: T.DoubleSide })
  ));

  /* the top edge of the upper deck */
  stadium.add(new T.Mesh(
    sweep(
      [
        { d: LOWER_RUN + 3 + UPPER_RUN, y: UPPER_TOP_Y },
        { d: LOWER_RUN + 3 + UPPER_RUN + 1.2, y: UPPER_TOP_Y + 1.0 }
      ],
      BOWL_A, BOWL_B, 192, 9
    ),
    new T.MeshStandardMaterial({ color: 0xb5ae9f, roughness: 0.92, side: T.DoubleSide })
  ));

  /* ---------------------------------------------- the outside of the bowl */
  const facadeMat = new T.MeshStandardMaterial({ map: concreteTexture("#a9a292", "ribs"), roughness: 0.95, side: T.DoubleSide });
  if (facadeMat.map) facadeMat.map.repeat.set(1, 1);
  const facade = new T.Mesh(
    sweep(
      [
        { d: FACADE_D + 2.4, y: -3.4 },
        { d: FACADE_D, y: UPPER_TOP_Y - 6 },
        { d: FACADE_D - 1.4, y: UPPER_TOP_Y + 0.9 }
      ],
      BOWL_A, BOWL_B, 192, 4.2
    ),
    facadeMat
  );
  facade.castShadow = true;
  facade.receiveShadow = true;
  stadium.add(facade);

  /* the heavy cornice at the top, and a plinth at the foot */
  const cornice = new T.Mesh(
    sweep(
      [
        { d: FACADE_D - 1.4, y: UPPER_TOP_Y + 0.9 },
        { d: FACADE_D - 0.6, y: UPPER_TOP_Y + 1.6 },
        { d: FACADE_D + 1.6, y: UPPER_TOP_Y + 1.6 },
        { d: FACADE_D + 1.6, y: UPPER_TOP_Y + 0.4 }
      ],
      BOWL_A, BOWL_B, 192, 6
    ),
    new T.MeshStandardMaterial({ color: 0xbab3a2, roughness: 0.9, side: T.DoubleSide })
  );
  cornice.castShadow = true;
  stadium.add(cornice);

  stadium.add(new T.Mesh(
    sweep([{ d: FACADE_D + 3.6, y: -3.2 }, { d: FACADE_D + 3.0, y: 1.0 }, { d: FACADE_D + 2.2, y: 1.4 }], BOWL_A, BOWL_B, 192, 6),
    new T.MeshStandardMaterial({ color: 0x8f8878, roughness: 0.95, side: T.DoubleSide })
  ));

  /* ------------------------------------------------------------- the gates */
  (function gates() {
    const wallMat = new T.MeshStandardMaterial({ map: concreteTexture("#b3ac9b", "floors"), roughness: 0.92 });
    const darkMat = new T.MeshStandardMaterial({ color: 0x0d1119, roughness: 0.8 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const cx = (BOWL_A + FACADE_D + 2.6) * Math.cos(a);
      const cz = (BOWL_B + FACADE_D + 2.6) * Math.sin(a);
      const g = new T.Group();
      g.position.set(cx, 0, cz);
      g.lookAt(0, 0, 0);
      const body = new T.Mesh(new T.BoxGeometry(16, 10, 5), wallMat);
      body.position.y = 2.4;
      body.castShadow = true;
      body.receiveShadow = true;
      g.add(body);
      const opening = new T.Mesh(new T.BoxGeometry(11, 7.2, 1.2), darkMat);
      opening.position.set(0, 1.6, 2.2);
      g.add(opening);
      const canopy = new T.Mesh(new T.BoxGeometry(18, 0.9, 7), new T.MeshStandardMaterial({ color: 0xc4bdac, roughness: 0.9 }));
      canopy.position.set(0, 8.2, 1.6);
      canopy.castShadow = true;
      g.add(canopy);
      for (let s = 0; s < 3; s++) {
        const step = new T.Mesh(new T.BoxGeometry(12, 0.45, 1.1), new T.MeshStandardMaterial({ color: 0x9a9382, roughness: 0.95 }));
        step.position.set(0, 0.2 + s * 0.45, 4.4 - s * 1.0);
        step.receiveShadow = true;
        g.add(step);
      }
      stadium.add(g);
    }
  })();

  /* --------------------------------------------------------- the main roof */
  /* The covered stand: a cantilever off a line of columns at the back, its
     trusses under the deck, a deep fascia at the front and a lit soffit. */
  const ROOF_FROM = Math.PI * 0.76, ROOF_TO = Math.PI * 1.24;

  function roofSurface(profile: { d: number; y: number }[], drop: number) {
    const pos = [], uv = [], idx = [];
    const seg = 90, rows = profile.length;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i <= seg; i++) {
        const t = i / seg, ang = ROOF_FROM + (ROOF_TO - ROOF_FROM) * t;
        const p = profile[j];
        pos.push((BOWL_A + p.d) * Math.cos(ang), p.y + drop, (BOWL_B + p.d) * Math.sin(ang));
        uv.push(t * 16, j / (rows - 1));
      }
    }
    for (let r2 = 0; r2 < rows - 1; r2++) {
      for (let i2 = 0; i2 < seg; i2++) {
        const A = r2 * (seg + 1) + i2, B = A + 1, C = A + seg + 1, D = C + 1;
        idx.push(A, C, B, B, C, D);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  }

  const roofProfile = [
    { d: FACADE_D - 0.6, y: UPPER_TOP_Y + 5.4 },
    { d: LOWER_RUN + 12, y: UPPER_TOP_Y + 6.2 },
    { d: LOWER_RUN + 6, y: UPPER_TOP_Y + 5.0 }
  ];
  const roofTop = new T.Mesh(
    roofSurface(roofProfile, 0),
    new T.MeshStandardMaterial({ color: 0xbcb6a7, roughness: 0.9, side: T.DoubleSide })
  );
  roofTop.castShadow = true;
  stadium.add(roofTop);
  const roofUnder = new T.Mesh(
    roofSurface(roofProfile, -1.1),
    new T.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.92, side: T.DoubleSide })
  );
  roofUnder.receiveShadow = true;
  stadium.add(roofUnder);

  /* the fascia beam along the front edge */
  (function fascia() {
    const band = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, ang = ROOF_FROM + (ROOF_TO - ROOF_FROM) * t;
      band.push(new T.Vector3((BOWL_A + LOWER_RUN + 6) * Math.cos(ang), UPPER_TOP_Y + 4.4, (BOWL_B + LOWER_RUN + 6) * Math.sin(ang)));
    }
    const curve = new T.CatmullRomCurve3(band);
    const beam = new T.Mesh(
      new T.TubeGeometry(curve, 60, 1.1, 8, false),
      new T.MeshStandardMaterial({ color: 0x8e8878, roughness: 0.9 })
    );
    beam.castShadow = true;
    stadium.add(beam);
  })();

  /* the trusses under the roof, and the columns that hold the back edge */
  (function roofStructure() {
    const steel = new T.MeshStandardMaterial({ color: 0x6d737b, roughness: 0.55, metalness: 0.6 });
    for (let k = 0; k < 7; k++) {
      const t = k / 6;
      const ang = ROOF_FROM + (ROOF_TO - ROOF_FROM) * (0.06 + 0.88 * t);
      const back = new T.Vector3((BOWL_A + FACADE_D - 1) * Math.cos(ang), UPPER_TOP_Y + 5.4, (BOWL_B + FACADE_D - 1) * Math.sin(ang));
      const front = new T.Vector3((BOWL_A + LOWER_RUN + 6) * Math.cos(ang), UPPER_TOP_Y + 4.6, (BOWL_B + LOWER_RUN + 6) * Math.sin(ang));
      const chord = new T.Mesh(new T.CylinderGeometry(0.32, 0.32, back.distanceTo(front), 6), steel);
      chord.position.copy(back).add(front).multiplyScalar(0.5);
      chord.lookAt(front);
      chord.rotateX(Math.PI / 2);
      chord.castShadow = true;
      stadium.add(chord);
      /* the column at the back of the roof */
      const col = new T.Mesh(new T.CylinderGeometry(0.75, 0.95, UPPER_TOP_Y + 5.4 + 3, 10), steel);
      col.position.set(back.x, (UPPER_TOP_Y + 5.4 - 3) / 2, back.z);
      col.castShadow = true;
      stadium.add(col);
    }
  })();

  /* the light strips under the soffit */
  (function roofLights() {
    for (let k = 0; k < 2; k++) {
      const band = [];
      for (let i = 0; i <= 60; i++) {
        const t = i / 60, ang = ROOF_FROM + (ROOF_TO - ROOF_FROM) * t;
        band.push(new T.Vector3(
          (BOWL_A + LOWER_RUN + 7 + k * 7) * Math.cos(ang),
          UPPER_TOP_Y + 4.5,
          (BOWL_B + LOWER_RUN + 7 + k * 7) * Math.sin(ang)
        ));
      }
      const curve = new T.CatmullRomCurve3(band);
      stadium.add(new T.Mesh(
        new T.TubeGeometry(curve, 60, 0.22, 6, false),
        new T.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xfff1d0, emissiveIntensity: 1.3 })
      ));
    }
  })();

  /* the cabin at the back of the covered stand */
  (function mainStand() {
    const ang = Math.PI;
    const x = (BOWL_A + LOWER_RUN + 13) * Math.cos(ang);
    const z = (BOWL_B + LOWER_RUN + 13) * Math.sin(ang);
    const box = new T.Mesh(
      new T.BoxGeometry(58, 4.6, 10),
      new T.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.6, metalness: 0.2 })
    );
    box.position.set(x, UPPER_TOP_Y + 2.4, z);
    box.rotation.y = Math.PI / 2;
    box.castShadow = true;
    stadium.add(box);
    const glass = new T.Mesh(
      new T.BoxGeometry(56, 2.2, 10.4),
      new T.MeshStandardMaterial({ color: 0x86aed6, roughness: 0.15, metalness: 0.65, emissive: 0x27425e, emissiveIntensity: 0.5 })
    );
    glass.position.set(x, UPPER_TOP_Y + 1.8, z);
    glass.rotation.y = Math.PI / 2;
    stadium.add(glass);
  })();

  /* ---------------------------------------------------------- floodlights */
  (function pylons() {
    const mastMat = new T.MeshStandardMaterial({ color: 0x7d858f, roughness: 0.6, metalness: 0.55 });
    const lampMat = new T.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d6, emissiveIntensity: 1.8 });
    const angles = [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75];
    angles.forEach(function (a) {
      const g = new T.Group();
      const mast = new T.Mesh(new T.CylinderGeometry(0.9, 2.1, 58, 12), mastMat);
      mast.position.y = 29;
      mast.castShadow = true;
      g.add(mast);
      for (let k = 1; k <= 3; k++) {
        const ring = new T.Mesh(new T.TorusGeometry(1.5 - k * 0.22, 0.12, 5, 12), mastMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = 14 + k * 12;
        g.add(ring);
      }
      const head = new T.Group();
      head.add(new T.Mesh(new T.BoxGeometry(13, 7.6, 1.1), mastMat));
      const lamps = new T.Mesh(new T.BoxGeometry(12, 6.6, 0.6), lampMat);
      lamps.position.z = 0.55;
      head.add(lamps);
      head.position.y = 60;
      head.lookAt(new T.Vector3(0, 0, 0));
      g.add(head);
      g.position.set((BOWL_A + FACADE_D + 14) * Math.cos(a), -2, (BOWL_B + FACADE_D + 14) * Math.sin(a));
      stadium.add(g);
    });
  })();

  /* -------------------------------------------------------------- screens */
  /* Hung off the rim at each end, clear of the top of the upper deck. */
  (function screens() {
    const mat = new T.MeshStandardMaterial({ color: 0x0a0f16, roughness: 0.45, metalness: 0.3, emissive: 0x1c4266, emissiveIntensity: 0.9 });
    const frameMat = new T.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.6, metalness: 0.4 });
    [Math.PI / 2, -Math.PI / 2].forEach(function (a) {
      const g = new T.Group();
      g.add(new T.Mesh(new T.BoxGeometry(16, 7.4, 1.1), mat));
      const lip = new T.Mesh(new T.BoxGeometry(17, 0.7, 1.7), frameMat);
      lip.position.y = -4.1;
      g.add(lip);
      const r = BOWL_A + LOWER_RUN + 14;
      const rb = BOWL_B + LOWER_RUN + 14;
      g.position.set(r * Math.cos(a), UPPER_TOP_Y + 13, rb * Math.sin(a));
      g.lookAt(0, UPPER_TOP_Y + 2, 0);
      g.castShadow = true;
      stadium.add(g);
      /* the gantry it hangs from */
      const post = new T.Mesh(new T.BoxGeometry(1.2, 9, 1.2), frameMat);
      post.position.set(r * Math.cos(a), UPPER_TOP_Y + 18, rb * Math.sin(a));
      stadium.add(post);
    });
  })();

  /* --------------------------------------------------------------- ground */
  const ground = new T.Mesh(
    new T.CircleGeometry(5000, 64),
    new T.MeshStandardMaterial({ color: 0x141a24, roughness: 1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3.4;
  ground.receiveShadow = true;
  scene.add(ground);

  const plaza = new T.Mesh(
    new T.RingGeometry(1, 1.13, 96),
    new T.MeshStandardMaterial({ color: 0x1d2430, roughness: 1 })
  );
  plaza.scale.set(BOWL_A + FACADE_D + 6, BOWL_B + FACADE_D + 6, 1);
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = -3.3;
  plaza.receiveShadow = true;
  scene.add(plaza);

  return {
    group: scene,
    stadium: stadium,
    seats: SEAT_LOG as CairoSeat[],
    lowerRows: lowerDeck.rows as CairoRow[],
    upperRows: upperDeck.rows as CairoRow[],
    lowerTotal: lowerDeck.total,
    upperTotal: upperDeck.total,
  };
}
