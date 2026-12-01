// The scroll film: one Three.js world the camera flies through, in the LofiStack company style.
// Theme: organising disorder. Every set starts as a mess and eases into order: the hero's blocks and slabs
// tumble, then settle on load; the corridor's frames straighten as you approach; MEPPS points swarm, then
// line up into streams; scattered slabs assemble into five towers; fallen figures stand in a grid while loose
// requests stack on the HR desk; the stack lifts off. Look: frosted violet glass (Blender-made pieces with baked
// occlusion and an edge-glow mask), neon rings, soft bloom on what glows. Phones get acrylic instead of glass.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { loadKit, kitGeo, glassMat, coinMat, neonMat } from "./kit.js?v=202612012124";

const root = document.documentElement;
const film = document.querySelector("[data-film]");
const canvas = film.querySelector(".film-canvas");
const stage = film.querySelector(".film-stage");
const labelLayer = film.querySelector(".film-labels");
const panels = [...film.querySelectorAll(".panel")].map((el) => ({
  el, a: Number(el.dataset.in), b: Number(el.dataset.out),
  side: el.classList.contains("left") ? 1 : el.classList.contains("right") ? -1 : 0,
  hero: el.classList.contains("hero-panel"),
}));
const captions = [...film.querySelectorAll(".captions li")];
const meter = film.querySelector(".meter i");
const navLinks = [...document.querySelectorAll('.links a[href^="#"]')];

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const small = () => innerWidth < 900;
let portraitFlag = false;
const portrait = () => portraitFlag;
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const goStatic = () => { film.classList.remove("live"); film.classList.add("static"); };

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// ?film=0.5 freezes the film at a point (for checking one set without scrolling)
const PIN = (() => { const q = new URLSearchParams(location.search).get("film"); return q === null ? null : clamp(parseFloat(q) || 0); })();
if (reduced) goStatic(); else main().catch((e) => { console.error(e); goStatic(); });

async function main() {
  const KIT = await loadKit();   // Blender-made pieces (null → simple shapes)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const DPR_MAX = Math.min(devicePixelRatio, small() ? 1.5 : 1.75);
  let dpr = DPR_MAX;
  renderer.setPixelRatio(dpr);
  // no global tone curve: colours up to near-white pass through exactly (page background, fog, brand violets);
  // only light above that (the glow) is softly compressed, in the final pass below
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const BG_PAGE = new THREE.Color("#fbfafe"), BG_FIELD = new THREE.Color("#efe7ff");
  scene.background = BG_PAGE.clone();
  scene.fog = new THREE.Fog(scene.background, 26, 96);

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 260);

  // post: HDR render (MSAA on desktop) → bloom on what glows → tone mapping
  const HQ = !small();
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: HQ ? 4 : 0 }));
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.5, 0.55, 1.0);
  composer.addPass(bloom);
  // final pass: identity below the knee, a soft roll-off above it (hot glow leans towards white), then sRGB
  composer.addPass(new ShaderPass({
    uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D tDiffuse; varying vec2 vUv;
      const float K = 0.97;
      void main() {
        vec4 c = texture2D(tDiffuse, vUv);
        float m = max(c.r, max(c.g, c.b));
        if (m > K) {
          float n = K + (1.0 - K) * (1.0 - exp(-(m - K) / (1.0 - K)));
          c.rgb = mix(c.rgb * (n / m), vec3(n), clamp((m - n) / m, 0.0, 1.0) * 0.6);
        }
        c.rgb = clamp(c.rgb, 0.0, 1.0);
        c.rgb = mix(c.rgb * 12.92, 1.055 * pow(c.rgb, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c.rgb));
        gl_FragColor = c;
      }`,
  }));
  let bloomOn = true;

  // materials: frosted glass (themes switch its glow), neon for rings
  const isDarkNow = () => root.dataset.theme === "dark";
  const glassMats = [];
  const glass = (name, o = {}) => { const m = glassMat(KIT, name, { hq: HQ, dark: isDarkNow(), ...o }); glassMats.push(m); return m; };
  const coinM = coinMat(KIT, { dark: isDarkNow() });
  glassMats.push(coinM);

  // light: a key that travels with the camera's target, a soft sky fill, contact shadows on one floor
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9cdf5, 0.9);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.castShadow = true;
  key.shadow.mapSize.set(small() ? 1024 : 2048, small() ? 1024 : 2048);
  key.shadow.radius = 4;
  key.shadow.bias = -0.0005;
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 80 });
  scene.add(key, key.target);
  const KEY_OFFSET = new THREE.Vector3(-10, 18, 8);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 520), new THREE.ShadowMaterial({ color: 0x351366, opacity: 0.12 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -190;
  floor.receiveShadow = true;
  scene.add(floor);

  /* ---------- shared pieces ---------- */
  const TONES = ["#351366", "#3f149a", "#4914af", "#5b2bc4", "#b595ff"];
  const PALE = ["#e4d8ff", "#d9c8ff", "#eadaff", "#cdb8ff", "#f3edff"];
  const block = new RoundedBoxGeometry(1, 1, 1, 3, 0.1);
  const blockMat = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  const instanced = (geo, mat, items) => {
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => {
      dummy.position.set(...it.p); dummy.rotation.set(...(it.r || [0, 0, 0])); dummy.scale.set(...(it.s || [1, 1, 1]));
      dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix); m.setColorAt(i, col.set(it.c));
    });
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  // the five-slab stack (Hiring, Onboarding, Attendance, Performance, Growth from the bottom)
  const slabGeo = kitGeo(KIT, "slab", new RoundedBoxGeometry(3.2, 0.42, 2.2, 6, 0.12));

  const makeStack = (scale, pos) => {
    const g = new THREE.Group();
    const slabs = TONES.map((c, i) => {
      const base = new THREE.Color(c);
      const m = new THREE.Mesh(slabGeo, glass("slab", { color: base.clone(), thickness: 1.2 }));
      m.castShadow = m.receiveShadow = true;
      m.rotation.y = (i - 2) * 0.045;
      m.position.y = 0.21 + i * 0.5;
      g.add(m);
      return { m, base, y0: 0.21 + i * 0.5 };
    });
    g.scale.setScalar(scale);
    g.position.set(...pos);
    scene.add(g);
    return { g, slabs };
  };

  /* ---------- 1 · hero: the stack inside a turning ring of blocks ---------- */
  const hero = makeStack(1, [0, 0, 0]);
  hero.slabs.forEach((sl) => { sl.cx = (rnd() - 0.5) * 7; sl.cy = rnd() * 4; sl.cz = (rnd() - 0.5) * 6; sl.cr = [(rnd() - 0.5) * 2.4, (rnd() - 0.5) * 3, (rnd() - 0.5) * 2.4]; });
  const ringItems = [];
  for (let i = 0; i < 150; i++) {
    const u = rnd() * Math.PI * 2, v = rnd() * Math.PI * 2, r = 0.95 * Math.sqrt(rnd()), R = 4.8;
    const s = 0.22 + rnd() * 0.38;
    ringItems.push({
      p: [(R + r * Math.cos(v)) * Math.cos(u), 1.4 + r * Math.sin(v) * 0.9, (R + r * Math.cos(v)) * Math.sin(u)],
      r: [rnd() * 3, rnd() * 3, rnd() * 3], s: [s, s, s],
      c: rnd() < 0.55 ? TONES[Math.floor(rnd() * 5)] : PALE[Math.floor(rnd() * 5)],
    });
  }
  ringItems.forEach((it) => { it.cp = [(rnd() - 0.5) * 22, 0.4 + rnd() * 9, (rnd() - 0.5) * 16]; it.cr = [rnd() * 6, rnd() * 6, rnd() * 6]; });
  const panelBlock = kitGeo(KIT, "block", block);
  const panelMat = glass("block");
  const ring = instanced(panelBlock, panelMat, ringItems);
  scene.remove(ring);
  const ringG = new THREE.Group(); ringG.add(ring); scene.add(ringG);

  /* ---------- 2 · career corridor: frames every 6 units, three violet gates ---------- */
  const GATES = [{ z: -44, year: "2024 · IT Officer" }, { z: -74, year: "2025 · Project Manager" }, { z: -104, year: "2026 · HR Manager & PM" }];
  const frameItems = [];
  const addFrame = (z, w, h, c, t = 0.55) => {
    frameItems.push({ p: [-w / 2, h / 2, z], s: [t, h, t], c });
    frameItems.push({ p: [w / 2, h / 2, z], s: [t, h, t], c });
    frameItems.push(KIT ? { p: [0, h + t / 2, z], s: [t, w + t, t], r: [0, 0, Math.PI / 2], rz: Math.PI / 2, c } : { p: [0, h + t / 2, z], s: [w + t, t, t], c });
  };
  for (let z = -16; z >= -122; z -= 6) {
    if (GATES.some((g) => Math.abs(g.z - z) < 3)) continue;
    addFrame(z, 9, 6, PALE[Math.floor(rnd() * 5)]);
  }
  GATES.forEach((g, i) => addFrame(g.z, 10.5 + i * 0.8, 7.6 + i * 0.8, TONES[2 + (i % 2)], 0.8));
  const frames = instanced(kitGeo(KIT, "beam", block), glass("beam", { thickness: 0.6 }), frameItems);
  frames.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  frameItems.forEach((it) => { it.co = [(rnd() - 0.5) * 5, (rnd() - 0.5) * 3, (rnd() - 0.5) * 5]; it.cr = [(rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 1.6]; });
  const frameBase = frameItems.map((f) => new THREE.Color(f.c));
  const tileItems = [];
  for (let z = -12; z >= -124; z -= 2.6) tileItems.push({ p: [0, 0.09, z], s: KIT ? [1, 1, 1] : [3.4, 0.18, 2.2], c: Math.round(-z / 2.6) % 2 ? "#e4d8ff" : "#d4c2ff" });
  const tiles = instanced(kitGeo(KIT, "tile", block), glass("tile", { thickness: 0.4, glow: [2.2, 2.2] }), tileItems);
  tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  /* ---------- 3 · MEPPS: a big stack, points streaming through Attendance ---------- */
  const MZ = -164, MS = 1.8, ATT = 2, GAP = 0.9;
  const mepps = makeStack(MS, [0, 0, MZ]);
  mepps.slabs.forEach((sl) => { sl.cx = (rnd() - 0.5) * 5; sl.cz = (rnd() - 0.5) * 4; sl.cr = [(rnd() - 0.5) * 1.4, (rnd() - 0.5) * 2, (rnd() - 0.5) * 1.4]; });
  const FIELD = new THREE.Color("#efe7ff");
  const TOKENS = 96;
  const tokenGeo = kitGeo(KIT, "coin", new THREE.CylinderGeometry(0.2, 0.2, 0.09, 20));
  const tokenMat = coinM;
  const tokens = new THREE.InstancedMesh(tokenGeo, tokenMat, TOKENS);
  tokens.castShadow = true;
  tokens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const tokenData = Array.from({ length: TOKENS }, (_, k) => ({ off: k / TOKENS, plus: k % 7 !== 2 && k % 7 !== 5, j: (rnd() - 0.5) * 1.6, w: rnd() * 6 }));
  const PLUS = new THREE.Color("#0fa8a5"), MINUS = new THREE.Color("#4914af"), NEUTRAL = new THREE.Color("#cdb8ff");
  tokenData.forEach((t, k) => tokens.setColorAt(k, NEUTRAL));
  scene.add(tokens);

  /* ---------- 4 · work: five towers (ARC Affiliates' industries), twenty client blocks ---------- */
  const TZ = -238;
  const TOWERS = [
    { x: -9, n: 7, name: "Life insurance" }, { x: -4.5, n: 10, name: "Credit" }, { x: 0, n: 13, name: "Event management" },
    { x: 4.5, n: 9, name: "Spa & medical" }, { x: 9, n: 11, name: "Life & health" },
  ];
  const towerSlabs = [];
  TOWERS.forEach((t, ti) => { for (let i = 0; i < t.n; i++) towerSlabs.push({ ti, i, x: t.x, y: 0.3 + i * 0.66, c: TONES[Math.min(4, Math.floor((i / t.n) * 5))] }); });
  towerSlabs.forEach((sl) => { sl.cx = (rnd() - 0.5) * 26; sl.cz = TZ + (rnd() - 0.5) * 16; sl.cr = rnd() * 6; sl.ct = (rnd() - 0.5) * 0.5; });
  const towers = new THREE.InstancedMesh(kitGeo(KIT, "tslab", block), glass("tslab", { glowColor: "#c9b2ff", glow: [2.8, 2.2] }), towerSlabs.length);
  const TSCALE = KIT ? [1, 1, 1] : [2.6, 0.5, 2.6];
  towers.castShadow = towers.receiveShadow = true;
  towerSlabs.forEach((s, k) => towers.setColorAt(k, col.set(s.c)));
  scene.add(towers);
  const accounts = new THREE.InstancedMesh(panelBlock, panelMat, 20);
  accounts.castShadow = true;
  for (let k = 0; k < 20; k++) accounts.setColorAt(k, col.set(k % 5 === 0 ? "#0fa8a5" : PALE[k % 5]));
  scene.add(accounts);

  /* ---------- 5 · people: thirty figures, seven hires lifted ---------- */
  const PZ = -306;
  const HIRES = new Set([3, 8, 11, 14, 19, 22, 27]);
  const person = new THREE.CapsuleGeometry(0.36, 0.9, 6, 14);
  const people = new THREE.InstancedMesh(kitGeo(KIT, "person", person), glass("person", { thickness: 0.7, trans: 0.3, glowColor: "#b595ff" }), 30);
  people.castShadow = people.receiveShadow = true;
  people.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < 30; k++) people.setColorAt(k, col.set(HIRES.has(k) ? "#4914af" : "#d9c8ff"));
  scene.add(people);
  const peopleChaos = Array.from({ length: 30 }, () => ({ x: (rnd() - 0.5) * 16, z: PZ + (rnd() - 0.5) * 14, rx: (rnd() - 0.5) * 3, rz: (rnd() - 0.5) * 3 }));

  /* ---------- 6 · launch: the stack on its pad lifts off ---------- */
  const LZ = -380;
  const pad = new THREE.Mesh(kitGeo(KIT, "pad", new THREE.CylinderGeometry(3.4, 3.6, 0.24, 64)), glass("pad", { color: "#f3edff", thickness: 0.5 }));
  pad.position.set(0, 0.12, LZ); pad.receiveShadow = true; scene.add(pad);
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.07, 12, 96), neonMat("#8a5cff", 2.4));
  padRing.rotation.x = Math.PI / 2; padRing.position.set(0, 0.26, LZ); scene.add(padRing);
  const launch = makeStack(1.4, [0, 0.24, LZ]);
  const TRAIL = 48;
  const trail = new THREE.InstancedMesh(tokenGeo, tokenMat, TRAIL);
  trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < TRAIL; k++) trail.setColorAt(k, k % 3 ? PLUS : MINUS);
  scene.add(trail);

  /* ---------- extra motion layers: one or two per set ---------- */
  const EXTRA = small() ? 0.5 : 1;   // phones get half the extras
  const lit = (c, extra = {}) => neonMat(c, 2.4, extra);

  // everywhere: small violet crystals along the whole flight path (static, the group drifts)
  const crystalGeo = new THREE.OctahedronGeometry(0.11, 0);
  const crystalItems = [];
  for (let i = 0; i < Math.round(520 * EXTRA); i++) {
    const s = 0.6 + rnd() * 1.2;
    crystalItems.push({ p: [(rnd() - 0.5) * 64, 0.6 + rnd() * 20, 24 - rnd() * 430], r: [rnd() * 3, rnd() * 3, 0], s: [s, s, s], c: rnd() < 0.5 ? TONES[Math.floor(rnd() * 5)] : PALE[Math.floor(rnd() * 5)] });
  }
  const crystals = instanced(crystalGeo, neonMat("#ffffff", 1.6), crystalItems);
  crystals.castShadow = false;
  scene.remove(crystals);
  const crystalG = new THREE.Group(); crystalG.add(crystals); scene.add(crystalG);

  // hero: three mini stacks orbit the big one
  ring.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const minis = [0, 1, 2].map(() => makeStack(0.3, [0, 0, 0]));

  // career: a ring spinning inside each gate
  const gateRings = GATES.map((g, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 0.3, 0.09, 12, 96), lit("#7a4fd6"));
    m.position.set(0, 4.2 + i * 0.4, g.z);
    m.castShadow = true;
    scene.add(m);
    return m;
  });
  const PULSE = new THREE.Color("#7a4fd6");

  // MEPPS: two tilted orbit rings and a pulse ring out of Attendance
  const orbitRings = [1.15, 1.95].map((tilt, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(7.2 + i * 1.4, 0.07, 12, 160), lit(i ? "#b595ff" : "#7a4fd6"));
    m.position.set(0, 6, MZ);
    m.rotation.x = tilt;
    scene.add(m);
    return m;
  });
  const pulseRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.06, 8, 120), lit("#4914af", { transparent: true, opacity: 0 }));
  pulseRing.rotation.x = Math.PI / 2;
  pulseRing.position.set(0, 0, MZ);
  scene.add(pulseRing);

  // work: data packets drop onto each tower top
  const PACKETS = 25;
  const packets = new THREE.InstancedMesh(tokenGeo, tokenMat, PACKETS);
  packets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < PACKETS; k++) packets.setColorAt(k, k % 2 ? PLUS : MINUS);
  scene.add(packets);
  const packetJ = Array.from({ length: PACKETS }, () => [(rnd() - 0.5) * 1.4, (rnd() - 0.5) * 1.4]);

  // people: an HR desk with links drawing out to the seven hires
  const desk = new THREE.Mesh(slabGeo, glass("slab", { color: "#351366", thickness: 1.2 }));
  desk.position.set(0, 0.21, PZ + 7);
  desk.castShadow = desk.receiveShadow = true;
  scene.add(desk);
  const REQ = 16;
  const reqs = new THREE.InstancedMesh(kitGeo(KIT, "card", new RoundedBoxGeometry(1.1, 0.07, 0.75, 2, 0.03)), glass("card", { thickness: 0.15, glow: [2.6, 2.6] }), REQ);
  reqs.castShadow = true;
  reqs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  for (let k = 0; k < REQ; k++) reqs.setColorAt(k, col.set(k % 4 === 0 ? "#b595ff" : PALE[k % 5]));
  scene.add(reqs);
  const reqData = Array.from({ length: REQ }, () => ({ x: (rnd() - 0.5) * 12, y: 1.5 + rnd() * 5, z: PZ + 2 + (rnd() - 0.5) * 10, w: rnd() * 6 }));
  const linkGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 8);
  const links = new THREE.InstancedMesh(linkGeo, lit("#7a4fd6"), HIRES.size);
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(links);
  const hireIdx = [...HIRES];
  const linkA = new THREE.Vector3(), linkB = new THREE.Vector3(), Y_AXIS = new THREE.Vector3(0, 1, 0), linkDir = new THREE.Vector3();

  // launch: shock rings burst from the pad
  const shocks = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.08, 8, 120), lit("#b595ff", { transparent: true, opacity: 0 }));
    m.rotation.x = Math.PI / 2; m.position.set(0, 0.3, LZ);
    scene.add(m);
    return m;
  });

  /* ---------- theme: light (company standard) or dark (violet night), recoloured live ---------- */
  const SURF_D = new THREE.Color("#2a1f50"), LIFT_D = new THREE.Color("#b595ff"), hsl = {}, tmpC = new THREE.Color();
  const toDark = (light, out) => {
    out.copy(light).getHSL(hsl);                       // working (linear) space
    if (hsl.l > 0.68) return out.lerpColors(SURF_D, light, 0.16);          // pale surfaces → dark violet greys
    if (hsl.h > 0.42 && hsl.h < 0.58) return out.offsetHSL(0, 0, 0.06);    // teal: a touch brighter
    return out.lerp(LIFT_D, 0.2);                                          // violets lift off the dark ground
  };
  const perFrame = new Set([tokens, trail, packets]);
  const themeTargets = [];
  scene.traverse((o) => {
    if (!o.isMesh || perFrame.has(o) || !o.material || o.material.isShadowMaterial || (o.material.userData.neon && !o.instanceColor)) return;
    if (o.isInstancedMesh && o.instanceColor) themeTargets.push({ o, inst: o.instanceColor.array.slice() });
    else if (o.material.color) themeTargets.push({ o, mat: o.material.color.clone() });
  });
  const allStacks = [hero, mepps, launch, ...minis];
  allStacks.forEach((st) => st.slabs.forEach((s) => { s.baseLight = s.base.clone(); }));
  const frameBaseLight = frameBase.map((c) => c.clone());
  const LIGHT = { page: "#fbfafe", field: "#efe7ff", plus: "#0fa8a5", minus: "#4914af", neutral: "#cdb8ff" };
  const NIGHT = { page: "#120c24", field: "#1b1338", plus: "#2cc9c4", minus: "#8a63f0", neutral: "#5a468f" };
  const applyTheme = (dark) => {
    const T = dark ? NIGHT : LIGHT;
    BG_PAGE.set(T.page); BG_FIELD.set(T.field);
    FIELD.set(dark ? "#2a1f50" : "#efe7ff");
    PLUS.set(T.plus); MINUS.set(T.minus); NEUTRAL.set(T.neutral);
    themeTargets.forEach((t) => {
      if (t.inst) {
        for (let i = 0; i < t.o.count; i++) {
          col.fromArray(t.inst, i * 3);
          t.o.setColorAt(i, dark ? toDark(col, tmpC) : col);
        }
        t.o.instanceColor.needsUpdate = true;
      } else {
        t.o.material.color.copy(dark ? toDark(t.mat, tmpC) : t.mat);
      }
    });
    allStacks.forEach((st) => st.slabs.forEach((s) => { s.base.copy(dark ? toDark(s.baseLight, tmpC) : s.baseLight); s.m.material.color.copy(s.base); }));
    frameBase.forEach((c, k) => c.copy(dark ? toDark(frameBaseLight[k], tmpC) : frameBaseLight[k]));
    for (let k = 0; k < TRAIL; k++) trail.setColorAt(k, k % 3 ? PLUS : MINUS);
    trail.instanceColor.needsUpdate = true;
    for (let k = 0; k < PACKETS; k++) packets.setColorAt(k, k % 2 ? PLUS : MINUS);
    packets.instanceColor.needsUpdate = true;
    floor.material.color.set(dark ? 0x000000 : 0x351366);
    floor.material.opacity = dark ? 0.4 : 0.12;
    hemi.color.set(dark ? 0xa58cff : 0xffffff);
    hemi.groundColor.set(dark ? 0x140d2a : 0xd9cdf5);
    hemi.intensity = dark ? 0.75 : 0.9;
    key.intensity = dark ? 2.6 : 2.2;
    scene.environmentIntensity = dark ? 0.55 : 0.6;
    glassMats.forEach((m) => { m.emissiveIntensity = m.userData.glow[dark ? 1 : 0]; });
    // light page: only true highlights bloom (the near-white background must not); dark: a softer, wider glow
    bloom.threshold = dark ? 0.75 : 1.0;
    bloom.strength = dark ? 0.55 : 0.45;
    bloom.radius = dark ? 0.6 : 0.5;
  };
  applyTheme(root.dataset.theme === "dark");
  document.addEventListener("rr-theme", (e) => applyTheme(e.detail === "dark"));

  /* ---------- labels that follow objects ---------- */
  const labels = [];
  const addLabel = (text, cls, pos, vis) => {
    const el = document.createElement("span");
    el.className = "st-label " + cls;
    el.textContent = text;
    labelLayer.appendChild(el);
    labels.push({ el, pos: typeof pos === "function" ? pos : () => pos, vis, v3: new THREE.Vector3() });
  };
  GATES.forEach((g, i) => addLabel(g.year, "year", new THREE.Vector3(0, 9.6 + i * 0.8, g.z), (p) => smooth(0.12 + i * 0.08, 0.16 + i * 0.08, p) * (1 - smooth(0.21 + i * 0.08, 0.25 + i * 0.08, p))));
  const LAYERS = ["Hiring", "Onboarding", "Attendance", "Performance", "Growth"];
  const layerPos = LAYERS.map(() => new THREE.Vector3());
  LAYERS.forEach((n, i) => addLabel(n, i === ATT ? "att" : "", () => layerPos[i], (p) => smooth(0.47 + i * 0.008, 0.5 + i * 0.008, p) * (1 - smooth(0.6, 0.63, p))));
  TOWERS.forEach((t, i) => addLabel(t.name, "", new THREE.Vector3(t.x, 0.3 + t.n * 0.66 + 0.9, TZ), (p) => smooth(0.73 + i * 0.01, 0.76 + i * 0.01, p) * (1 - smooth(0.81, 0.83, p))));
  addLabel("7 hires, end to end", "hot", new THREE.Vector3(0, 3.2, PZ), (p) => smooth(0.86, 0.88, p) * (1 - smooth(0.905, 0.92, p)));

  /* ---------- the camera path (progress → position, look target) ---------- */
  const K = [
    [0.0, [9.6, 6.6, 13], [0, 1.6, 0]],
    [0.06, [5.2, 4.2, 5.2], [0, 1.6, -6]],
    [0.11, [0, 3, -8], [0, 3, -30]],
    [0.2, [1.4, 3.2, -36], [0, 3.6, -60]],
    [0.29, [-1.4, 3.4, -66], [0, 3.8, -90]],
    [0.38, [1.2, 3.6, -96], [0, 4, -126]],
    [0.44, [0, 5.2, -132], [0, 5, MZ]],
    [0.52, [19, 10, -144], [0, 5.6, MZ]],
    [0.6, [17, 11, -186], [0, 6, MZ]],
    [0.67, [0, 12, -196], [0, 4, TZ]],
    [0.75, [15, 10, -220], [0, 5, TZ]],
    [0.82, [-13, 8, -226], [0, 5, TZ]],
    [0.85, [0, 10.5, -284], [0, 0.6, PZ]],
    [0.89, [0, 9.5, -289], [0, 0.6, PZ]],
    [0.94, [0, 4, -362], [0, 3, LZ]],
    [1.0, [0, 3, -366], [0, 15, LZ]],
  ];
  const posCurve = new THREE.CatmullRomCurve3(K.map((k) => new THREE.Vector3(...k[1])), false, "centripetal");
  const lookCurve = new THREE.CatmullRomCurve3(K.map((k) => new THREE.Vector3(...k[2])), false, "centripetal");
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  const camAt = (p) => {
    let i = 0; while (i < K.length - 2 && p > K[i + 1][0]) i++;
    const t = clamp((p - K[i][0]) / (K[i + 1][0] - K[i][0]));
    const u = (i + t) / (K.length - 1);
    posCurve.getPoint(u, camPos); lookCurve.getPoint(u, camLook);
  };
  const right = new THREE.Vector3(), up = new THREE.Vector3();

  /* ---------- size, progress, input ---------- */
  let W = 1, H = 1, STICK = 0, STAGE_H = 1, FILM_H = 1, isPortrait = false;
  const resize = () => {
    W = stage.clientWidth; H = stage.clientHeight;
    STICK = parseFloat(getComputedStyle(stage).top) || 0; STAGE_H = stage.offsetHeight; FILM_H = film.offsetHeight;
    isPortrait = portraitFlag = W < H;
    renderer.setPixelRatio(dpr);
    composer.setPixelRatio(dpr);
    composer.setSize(W, H);
    labels.forEach((l) => { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; });
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.fov = portrait() ? 58 : 42;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();

  let target = 0, prog = 0, px = 0, py = 0, tx = 0, ty = 0, visible = true;
  // auteur-allow: POINTER_NO_RAF -- the handler only stores two numbers; the frame loop reads them once per frame
  addEventListener("pointermove", (e) => { tx = (e.clientX / W) * 2 - 1; ty = (e.clientY / H) * 2 - 1; }, { passive: true });
  new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
    if (!visible) navLinks.forEach((a) => a.getAttribute("href") !== "#hands-on" && a.setAttribute("aria-current", "false"));
  }).observe(film);

  const filmProgress = () => {
    return clamp((STICK - film.getBoundingClientRect().top) / Math.max(1, FILM_H - STAGE_H));
  };
  // nav: jump to a chapter's window instead of the (pinned) element's position
  const jumpTo = (p) => {
    const top = film.getBoundingClientRect().top + scrollY;
    scrollTo({ top: top - STICK + p * (FILM_H - STAGE_H), behavior: "smooth" });
  };
  const navTargets = navLinks.map((a) => {
    const el = document.querySelector(a.getAttribute("href"));
    const pnl = panels.find((x) => x.el === el);
    if (pnl) a.addEventListener("click", (e) => { if (!film.classList.contains("live")) return; e.preventDefault(); jumpTo(pnl.a + 0.02); });
    return { a, pnl };
  });
  document.querySelector(".wordmark").addEventListener("click", (e) => { if (film.classList.contains("live")) { e.preventDefault(); scrollTo({ top: 0, behavior: "smooth" }); } });

  /* ---------- the frame ---------- */
  let last = performance.now(), time = 0, slowT = 0, lastRx = "", lastRy = "";
  const frame = () => {
    const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    slowT = dt > 0.024 ? slowT + dt : Math.max(0, slowT - dt * 0.5);
    if (slowT > 1 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); renderer.setSize(W, H, false); composer.setPixelRatio(dpr); composer.setSize(W, H); slowT = 0; }
    else if (slowT > 1 && bloomOn) { bloomOn = false; bloom.enabled = false; slowT = 0; }   // still slow at 1×: drop the bloom
    if (!visible) return;
    target = PIN === null ? filmProgress() : PIN;
    if (PIN !== null) prog = PIN;
    prog += (target - prog) * (1 - Math.exp(-dt * 7));
    const p = prog;

    // panels: fade in and out on their windows; remember which side holds text
    let side = 0, heroOn = 0, centerOn = 0;
    panels.forEach((x) => {
      const o = x.a < 0 ? 1 - smooth(x.b - 0.02, x.b, p) : smooth(x.a, x.a + 0.014, p) * (1 - smooth(x.b - 0.014, x.b, p));
      const oq = Math.round(o * 100) / 100;
      if (oq !== x.o) {
        x.o = oq;
        x.el.style.opacity = oq;
        x.el.style.setProperty("--dy", ((1 - oq) * 18).toFixed(1) + "px");
        x.el.style.setProperty("--e", (1 - oq).toFixed(2));
        x.el.classList.toggle("on", oq > 0.01);
      }
      side += o * x.side;
      if (x.hero) heroOn = o; else if (!x.side) centerOn = Math.max(centerOn, o);
    });
    navTargets.forEach(({ a, pnl }) => { if (pnl) a.setAttribute("aria-current", p >= pnl.a && p < pnl.b ? "true" : "false"); });

    // background and fog: page white, field violet around MEPPS
    const fieldMix = smooth(0.1, 0.2, p) * 0.45 + smooth(0.42, 0.48, p) * 0.55 - smooth(0.64, 0.7, p) * 0.55 - smooth(0.9, 0.96, p) * 0.45;
    scene.background.copy(BG_PAGE).lerp(BG_FIELD, clamp(fieldMix));
    scene.fog.color.copy(scene.background);

    // camera on the path, then shifted so the set sits beside the text, plus a little pointer drift
    camAt(p);
    if (portrait()) camPos.sub(camLook).multiplyScalar(1.6).add(camLook); // narrow screens: step back so the set fits
    px += (tx - px) * Math.min(1, dt * 2.5); py += (ty - py) * Math.min(1, dt * 2.5);
    camera.position.copy(camPos);
    camera.position.x += px * 0.6; camera.position.y -= py * 0.35;
    if (!portrait()) {
      const rx = (-py * 3).toFixed(1), ry = (px * 4).toFixed(1);
      if (rx !== lastRx || ry !== lastRy) { lastRx = rx; lastRy = ry; stage.style.setProperty("--rx", rx + "deg"); stage.style.setProperty("--ry", ry + "deg"); stage.style.setProperty("--mx", px.toFixed(3)); stage.style.setProperty("--my", py.toFixed(3)); }
    }
    camera.lookAt(camLook);
    camera.updateMatrixWorld();
    right.setFromMatrixColumn(camera.matrixWorld, 0);
    up.setFromMatrixColumn(camera.matrixWorld, 1);
    const dist = camPos.distanceTo(camLook);
    if (portrait()) {
      const cards = Math.min(1, Math.abs(side) + centerOn);
      camLook.addScaledVector(up, -(cards * 0.24 - heroOn * 0.34) * dist);
    } else {
      camLook.addScaledVector(right, -(heroOn * 0.5 + side * 0.3) * dist * 0.62);
    }
    camera.lookAt(camLook);
    camera.updateMatrixWorld(); // labels below project with the final camera

    // key light rides with the target so shadows stay sharp where we look
    key.target.position.copy(camLook);
    key.position.copy(camLook).add(KEY_OFFSET);

    // 1 · hero
    ringG.rotation.y = time * 0.22;
    ringG.rotation.z = Math.sin(time * 0.3) * 0.05;
    hero.g.rotation.y = -0.5 + time * 0.18;
    const heroO = Math.max(smooth(0.5, 2.6, time), smooth(0.005, 0.05, p));
    hero.slabs.forEach((s, i) => {
      const o = smooth(0, 1, heroO * 1.4 - i * 0.08), c = 1 - o;
      s.m.position.set(s.cx * c, s.y0 + s.cy * c + (Math.sin(time * 1.8 - i * 0.7) * 0.5 + 0.5) * 0.07 * i, s.cz * c);
      s.m.rotation.set(s.cr[0] * c, (i - 2) * 0.045 + s.cr[1] * c, s.cr[2] * c);
    });

    // 3 · MEPPS: open, focus Attendance, stream points through it
    const open = (i) => smooth(0.45 + i * 0.012, 0.5 + i * 0.012, p) * (1 - smooth(0.6, 0.64, p));
    const focus = smooth(0.5, 0.53, p) * (1 - smooth(0.6, 0.63, p));
    const mo = smooth(0.445, 0.505, p);
    let lift = 0;
    mepps.slabs.forEach((s, i) => {
      if (i > 0) lift += open(i) * GAP;
      const c = 1 - mo;
      s.m.position.set(s.cx * c, s.y0 + lift + c * i * 0.6, s.cz * c);
      s.m.rotation.set(s.cr[0] * c, (i - 2) * 0.045 + s.cr[1] * c, s.cr[2] * c);
      s.m.material.color.copy(s.base).lerp(FIELD, i === ATT ? 0 : focus * 0.6);
    });
    mepps.g.rotation.y = -0.55 + (p - 0.52) * 0.8;
    mepps.g.updateMatrixWorld(true);
    mepps.slabs.forEach((s, i) => s.m.localToWorld(layerPos[i].set(1.75, 0, 0)));
    const attY = (mepps.slabs[ATT].m.position.y + 0.32) * MS;
    const vis = smooth(0.415, 0.45, p) * (1 - smooth(0.6, 0.64, p));
    tokenData.forEach((t, k) => {
      const s = (time * 0.16 + t.off) % 1;
      let x, y, z, c = NEUTRAL;
      if (s < 0.5) { const u = s / 0.5; x = lerp(-18, 0, u); y = attY + Math.sin(u * Math.PI) * 0.6; z = MZ + t.j * (1 - u); }
      else {
        const u = (s - 0.5) / 0.5;
        x = lerp(0, 18, u);
        y = attY + (t.plus ? 1 : -1) * Math.pow(u, 1.4) * (t.plus ? 7 : Math.min(4.2, attY - 0.6));
        z = MZ + t.j * u;
        c = t.plus ? PLUS : MINUS;
      }
      // before order: a swarm circling the crooked stack; after: the two streams
      const a = t.w + time * (k % 2 ? 0.7 : -0.6), r = 5 + (k % 6) * 1.1;
      const sx = Math.cos(a) * r, sy = 1.5 + (k % 9) * 1.1 + Math.sin(time * 1.3 + k) * 0.6, sz = MZ + Math.sin(a) * r;
      dummy.position.set(lerp(sx, x, mo), lerp(sy, y, mo), lerp(sz, z, mo));
      dummy.rotation.set(Math.PI / 2 + (1 - mo) * time * 2, 0, time * 1.5 + t.w);
      dummy.scale.setScalar(vis * (0.7 + 0.3 * Math.sin(s * Math.PI)) + 1e-4);
      dummy.updateMatrix();
      tokens.setMatrixAt(k, dummy.matrix);
      tokens.setColorAt(k, mo < 0.6 ? NEUTRAL : c);
    });
    tokens.instanceMatrix.needsUpdate = true;
    tokens.instanceColor.needsUpdate = true;

    // 4 · towers grow, client blocks orbit
    towerSlabs.forEach((s, k) => {
      const grow = smooth(0.68 + s.ti * 0.012, 0.78 + s.ti * 0.012, p);
      const o = smooth(0, 1, clamp(grow * TOWERS[s.ti].n - s.i)), c = 1 - o;   // each slab flies up from the floor into its slot
      dummy.position.set(lerp(s.cx, s.x, o), lerp(0.25, s.y, o) + Math.sin(o * Math.PI) * 2.2, lerp(s.cz, TZ, o));
      dummy.rotation.set(s.ct * c, lerp(s.cr, s.i % 2 ? 0.04 : -0.04, o) + Math.sin(time * 0.9 + s.ti + s.i * 0.35) * 0.07 * o, s.ct * c);
      dummy.scale.set(...TSCALE);
      dummy.updateMatrix();
      towers.setMatrixAt(k, dummy.matrix);
    });
    towers.instanceMatrix.needsUpdate = true;
    const acc = smooth(0.7, 0.76, p);
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2 + time * 0.3;
      dummy.position.set(Math.cos(a) * 14, 10 + Math.sin(a * 3 + time) * 0.6, TZ + Math.sin(a) * 9);
      dummy.rotation.set(time * 0.4 + k, time * 0.3, 0);
      dummy.scale.setScalar(0.9 * acc + 1e-4);
      dummy.updateMatrix();
      accounts.setMatrixAt(k, dummy.matrix);
    }
    accounts.instanceMatrix.needsUpdate = true;

    // 5 · people: seven hires step forward and lift
    const step = smooth(0.87, 0.885, p);
    const po = smooth(0.85, 0.874, p);
    for (let k = 0; k < 30; k++) {
      const cx = (k % 6) - 2.5, cz = Math.floor(k / 6) - 2;
      const hire = HIRES.has(k);
      const ripple = Math.sin(time * 3.2 - Math.hypot(cx, cz) * 1.3) * 0.12 * smooth(0.8, 0.85, p);
      const o = smooth(0, 1, po * 1.6 - (k / 30) * 0.6), c = 1 - o, ch = peopleChaos[k];
      const gy = 0.82 + ripple + (hire ? step * 0.7 + Math.sin(time * 2 + k) * 0.06 * step : 0), gz = PZ + cz * 1.9 + (hire ? step * 0.5 : 0);
      dummy.position.set(lerp(ch.x, cx * 1.9, o), lerp(0.4, gy, o), lerp(ch.z, gz, o));
      dummy.rotation.set(ch.rx * c, 0, ch.rz * c);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      people.setMatrixAt(k, dummy.matrix);
    }
    people.instanceMatrix.needsUpdate = true;

    // 6 · lift-off
    const L = smooth(0.955, 1, p);
    launch.g.position.y = 0.24 + L * L * 12;
    launch.g.rotation.y = time * 0.35;
    for (let k = 0; k < TRAIL; k++) {
      const s = (time * 0.9 + k / TRAIL) % 1;
      const a = k * 2.4;
      dummy.position.set(Math.cos(a) * s * 2.2, launch.g.position.y - 0.3 - s * 4, LZ + Math.sin(a) * s * 2.2);
      dummy.rotation.set(time + k, 0, 0);
      dummy.scale.setScalar(L * (1 - s) + 1e-4);
      dummy.updateMatrix();
      trail.setMatrixAt(k, dummy.matrix);
    }
    trail.instanceMatrix.needsUpdate = true;

    // ---------- extra motion layers ----------
    crystalG.position.y = Math.sin(time * 0.35) * 0.5;
    crystalG.position.x = Math.sin(time * 0.12) * 0.8;

    if (p < 0.16) {
      // hero: ring blocks bob and spin on their own; mini stacks orbit
      ringItems.forEach((it, k) => {
        const o = smooth(0, 1, heroO * 1.3 - (k % 10) * 0.03), c = 1 - o;
        dummy.position.set(lerp(it.cp[0], it.p[0], o), lerp(it.cp[1], it.p[1] + Math.sin(time * 1.4 + k * 0.7) * 0.22, o), lerp(it.cp[2], it.p[2], o));
        dummy.rotation.set(it.r[0] + time * 0.5 + it.cr[0] * c, it.r[1] + time * 0.35 + it.cr[1] * c, it.r[2] + it.cr[2] * c);
        dummy.scale.set(...it.s);
        dummy.updateMatrix();
        ring.setMatrixAt(k, dummy.matrix);
      });
      ring.instanceMatrix.needsUpdate = true;
      minis.forEach((m, k) => {
        const a = time * 0.45 + k * 2.094;
        m.g.position.set(Math.cos(a) * 7.6, 3.4 + Math.sin(time * 0.9 + k * 1.7) * 0.9, Math.sin(a) * 7.6);
        m.g.rotation.set(Math.sin(time * 0.7 + k) * 0.25, time * 0.8 + k, 0);
      });
    }

    if (p < 0.47) {
      // career: the path builds itself ahead of the camera, a light pulse runs down the frames
      tileItems.forEach((it, k) => {
        const ahead = camPos.z - it.p[2];
        const rise = smooth(36, 12, ahead);
        dummy.position.set(it.p[0], it.p[1] - (1 - rise) * 1.4, it.p[2]);
        dummy.rotation.set((1 - rise) * 0.7, (1 - rise) * (k % 2 ? 0.5 : -0.5), 0);
        dummy.scale.set(it.s[0] * (0.5 + 0.5 * rise), it.s[1], it.s[2]);
        dummy.updateMatrix();
        tiles.setMatrixAt(k, dummy.matrix);
      });
      tiles.instanceMatrix.needsUpdate = true;
      const pulseZ = camPos.z - 8 - ((time * 32) % 72);
      frameItems.forEach((it, k) => {
        const o = smooth(48, 20, camPos.z - it.p[2]), c = 1 - o;
        dummy.position.set(it.p[0] + it.co[0] * c, it.p[1] + it.co[1] * c, it.p[2] + it.co[2] * c);
        dummy.rotation.set(it.cr[0] * c, it.cr[1] * c, it.cr[2] * c + (it.rz || 0));
        dummy.scale.set(...it.s);
        dummy.updateMatrix();
        frames.setMatrixAt(k, dummy.matrix);
        const w = Math.max(0, 1 - Math.abs(it.p[2] - pulseZ) / 5);
        frames.setColorAt(k, col.copy(frameBase[k]).lerp(PULSE, w * 0.85));
      });
      frames.instanceColor.needsUpdate = true;
      frames.instanceMatrix.needsUpdate = true;
      gateRings.forEach((m, i) => { m.rotation.z = time * (i % 2 ? -0.9 : 0.9); m.rotation.y = Math.sin(time * 0.6 + i) * 0.35; });
    }

    if (p > 0.38 && p < 0.7) {
      // MEPPS: rings orbit the big stack; a pulse ripples out of Attendance while points flow
      orbitRings.forEach((m, i) => { m.rotation.z = time * (i ? -0.35 : 0.45); m.position.y = 6 + Math.sin(time * 0.8 + i) * 0.4; });
      const ph = (time * 0.7) % 1;
      pulseRing.position.y = attY;
      pulseRing.scale.setScalar(1 + ph * 1.8);
      pulseRing.material.opacity = (1 - ph) * focus * 0.9;
    }

    if (p > 0.62 && p < 0.86) {
      // work: packets drop onto each tower's current top
      for (let k = 0; k < PACKETS; k++) {
        const ti = k % 5, t = TOWERS[ti];
        const grow = smooth(0.68 + ti * 0.012, 0.78 + ti * 0.012, p);
        const topY = 0.3 + Math.floor(grow * t.n) * 0.66 + 0.2;
        const ph = (time * 0.55 + k * 0.137) % 1;
        dummy.position.set(t.x + packetJ[k][0], lerp(15, topY, ph * ph), TZ + packetJ[k][1]);
        dummy.rotation.set(time * 2 + k, 0, time + k);
        dummy.scale.setScalar(acc * (ph < 0.97 ? 1 : 0) + 1e-4);
        dummy.updateMatrix();
        packets.setMatrixAt(k, dummy.matrix);
      }
      packets.instanceMatrix.needsUpdate = true;
    }

    if (p > 0.8 && p < 0.95) {
      // people: links draw out from the HR desk to each hire
      linkA.set(0, 0.5, PZ + 7);
      const draw = smooth(0.874, 0.89, p);
      hireIdx.forEach((k, j) => {
        people.getMatrixAt(k, dummy.matrix);
        linkB.setFromMatrixPosition(dummy.matrix);
        linkB.lerpVectors(linkA, linkB, draw);
        const len = linkA.distanceTo(linkB);
        dummy.position.copy(linkA).add(linkB).multiplyScalar(0.5);
        dummy.quaternion.setFromUnitVectors(Y_AXIS, linkDir.subVectors(linkB, linkA).normalize());
        dummy.scale.set(1, Math.max(1e-4, len), 1);
        dummy.updateMatrix();
        links.setMatrixAt(j, dummy.matrix);
      });
      links.instanceMatrix.needsUpdate = true;
      dummy.quaternion.identity();
    }

    if (p > 0.74) {
      const ro = smooth(0.858, 0.884, p);
      reqData.forEach((d, k) => {
        const o = smooth(0, 1, ro * 1.6 - (k / REQ) * 0.6), c = 1 - o;
        const fx = d.x + Math.sin(time * 0.9 + d.w) * 0.6, fy = d.y + Math.sin(time * 1.3 + d.w) * 0.4, fz = d.z + Math.cos(time * 0.7 + d.w) * 0.6;
        dummy.position.set(lerp(fx, 0, o), lerp(fy, 0.48 + k * (KIT ? 0.088 : 0.075), o), lerp(fz, PZ + 7, o));
        dummy.rotation.set((time + d.w) * c, (time * 0.6 + d.w) * c + o * (k % 2 ? 0.04 : -0.04), time * 0.8 * c);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        reqs.setMatrixAt(k, dummy.matrix);
      });
      reqs.instanceMatrix.needsUpdate = true;
    }

    if (p > 0.9) {
      // launch: shock rings at lift-off
      shocks.forEach((m, i) => {
        const ph = clamp(L * 1.6 - i * 0.3);
        m.scale.setScalar(1 + ph * 5);
        m.material.opacity = ph > 0 ? (1 - ph) * 0.9 : 0;
      });
    }

    // labels
    labels.forEach((l) => {
      const v = l.vis(p);
      if (v < 0.01) { if (l.shown) { l.el.style.opacity = 0; l.shown = false; } return; }
      l.v3.copy(l.pos()).project(camera);
      if (l.v3.z > 1) { if (l.shown) { l.el.style.opacity = 0; l.shown = false; } return; }
      let x = (l.v3.x * 0.5 + 0.5) * W, y = (-l.v3.y * 0.5 + 0.5) * H;
      l.shown = true;
      const w = l.w || 120, h = l.h || 28;
      x = clamp(x - (l.el.classList.contains("year") ? w / 2 : 0), 8, W - w - 8);
      l.el.style.opacity = v.toFixed(3);
      l.el.style.transform = `translate(${x}px, ${y - h / 2}px)`;
      if (l.el.classList.contains("att")) l.el.classList.toggle("hot", focus > 0.5);
    });

    // MEPPS captions and meter
    const mp = clamp((p - 0.44) / 0.21);
    const idx = mp < 0.2 ? 0 : mp < 0.4 ? 1 : mp < 0.62 ? 2 : mp < 0.8 ? 3 : 4;
    captions.forEach((c, i) => c.classList.toggle("on", i === idx));
    if (meter) meter.style.transform = `scaleX(${mp})`;

    composer.render();
  };

  // captions share one box: size it to the tallest
  const capBox = captions[0] && captions[0].parentElement;
  const fitCaps = () => { if (capBox && film.classList.contains("live")) capBox.style.minHeight = Math.max(...captions.map((c) => c.offsetHeight)) + "px"; };

  film.classList.add("live");
  resize(); // the stage only has its film size once "live" is on
  new ResizeObserver(resize).observe(stage);
  fitCaps();
  addEventListener("resize", fitCaps);
  if (document.fonts) document.fonts.ready.then(() => { fitCaps(); resize(); });

  // one frame-loop owner: the renderer's own loop (starts at once, no ticker library to wait for)
  renderer.setAnimationLoop(frame);
}
