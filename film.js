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
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { loadKit, kitGeo, glassMat, coinMat, neonMat } from "./kit.js?v=202612020115";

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
  const BG_PAGE = new THREE.Color("#f6f1e8"), BG_FIELD = new THREE.Color("#ede4f2");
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
  // depth of field in the corridor (desktop): the gates further back blur more and more
  const bokeh = new BokehPass(scene, camera, { focus: 12, aperture: 0.0004, maxblur: 0.014 });
  bokeh.enabled = false;
  composer.addPass(bokeh);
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

  // sky: a dome that rides with the camera. Horizon → zenith gradient, a faint two-colour nebula (teal and rose
  // against the violet), stars at night. The fog uses the horizon colour, so the ground melts into it.
  const skyU = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() },
    uNebA: { value: new THREE.Color() }, uNebB: { value: new THREE.Color() },
    uAmt: { value: new THREE.Vector2() }, uStars: { value: 0 }, uTime: { value: 0 }, uStarCol: { value: new THREE.Color() },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 48, 24), new THREE.ShaderMaterial({
    uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uNebA, uNebB, uStarCol; uniform vec2 uAmt; uniform float uStars, uTime;
      varying vec3 vDir;
      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; } return s; }
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uZenith, smoothstep(-0.02, 0.6, h));
        float band = smoothstep(-0.04, 0.14, h) * (1.0 - smoothstep(0.6, 0.98, h));
        vec3 q = d * 2.4 + vec3(uTime * 0.004, 0.0, uTime * 0.002);
        float a = smoothstep(0.5, 0.8, fbm(q + fbm(q * 1.7) * 0.9)) * band;
        float b = smoothstep(0.52, 0.82, fbm(q * 1.3 + 7.1)) * band;
        col = mix(col, uNebA, a * uAmt.x);
        col = mix(col, uNebB, b * uAmt.y);
        if (uStars > 0.0) {
          vec3 c = floor(d * 180.0);
          float st = step(0.9965, hash(c)) * smoothstep(0.03, 0.3, h);
          col = mix(col, uStarCol, clamp(st * uStars * (0.55 + 0.45 * sin(uTime * 1.7 + hash(c + 3.0) * 40.0)), 0.0, 1.0));
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  }));
  sky.renderOrder = -1000;
  sky.frustumCulled = false;
  scene.add(sky);

  // ground: its own colour (deeper than the sky) with a fine grid, unlit so it stays exactly that colour
  const gridCanvas = document.createElement("canvas");
  gridCanvas.width = gridCanvas.height = 256;
  const gridTex = new THREE.CanvasTexture(gridCanvas);
  gridTex.wrapS = gridTex.wrapT = THREE.RepeatWrapping;
  gridTex.repeat.set(400 / 3, 700 / 3);
  gridTex.anisotropy = 8;
  gridTex.colorSpace = THREE.SRGBColorSpace;
  const drawGround = (dark) => {
    const g = gridCanvas.getContext("2d");
    g.fillStyle = dark ? "#0c0820" : "#d9cee6"; g.fillRect(0, 0, 256, 256);
    g.fillStyle = dark ? "#33266a" : "#bdaad8"; g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 3, 256);
    gridTex.needsUpdate = true;
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 700), new THREE.MeshBasicMaterial({ map: gridTex }));
  ground.material.userData.noTheme = true;
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.02, -190);
  ground.renderOrder = -999;
  scene.add(ground);
  const SKY = {
    light: { zen: "#f6f1e8", hor: "#ebe2ee", field: "#e2d7ee", a: "#74d3cb", b: "#efaedd", amt: [0.5, 0.42], stars: 0.55, star: "#8f78d6" },
    dark: { zen: "#08051a", hor: "#241a4c", field: "#2e2163", a: "#0f7a7c", b: "#7d2f98", amt: [0.55, 0.5], stars: 0.95, star: "#efe8ff" },
  };
  const HOR = new THREE.Color(), HOR_FIELD = new THREE.Color();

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
  // the hero's story, without words: the blocks start as a tumbling cloud (mess), then snap one by one into a
  // tidy grid around the stack, sorted by colour from the centre out (order). Every few seconds a handful get
  // knocked loose and snap straight back. (Own random stream, so the other sets keep their layout.)
  {
    let hs = 5; const hr = () => ((hs = (hs * 16807) % 2147483647) / 2147483647);
    const GAPX = 0.74, cells = [];
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) {
      if (Math.abs(i * GAPX) < 1.9 && Math.abs(j * GAPX) < 1.4) continue;   // the stack's footprint
      if (Math.abs(i) === 6 && Math.abs(j) === 6) continue;                // trimmed corners: 150 cells
      cells.push([i, j]);
    }
    const RING_C = ["#351366", "#351366", "#3f149a", "#4914af", "#5b2bc4", "#9a78f0", "#d4c2ff"];
    ringItems.forEach((it, k) => {
      const [i, j] = cells[k % cells.length], d = Math.max(Math.abs(i), Math.abs(j));
      it.d = d;
      it.p = [i * GAPX, 0.27, j * GAPX];
      it.r = [0, 0, 0]; it.s = [0.5, 0.5, 0.5];
      it.c = RING_C[Math.min(6, d)];
      it.baseLight = new THREE.Color(it.c); it.base = it.baseLight.clone();
      it.ms = 0.35 + hr() * 0.55;
      it.cp = [-4 + hr() * 13, 0.8 + hr() * 6, -8 + hr() * 11];   // the cloud stays right of the headline, off the camera
      it.cr = [hr() * 6, hr() * 6, hr() * 6];
      it.ts = 1.1 + (d - 2) * 0.26 + hr() * 0.22;   // snap time: centre first, then outwards
    });
  }
  const panelBlock = kitGeo(KIT, "block", block);
  const panelMat = glass("block");
  const ring = instanced(panelBlock, panelMat, ringItems);
  scene.remove(ring);
  const ringG = new THREE.Group(); ringG.add(ring); scene.add(ringG);

  /* ---------- 2 · career corridor: frames every 6 units, three violet gates ---------- */
  const GATES = [{ z: -44, year: "2024 · IT Officer" }, { z: -74, year: "2025 · Project Manager" }, { z: -104, year: "2026 · HR Manager & PM" }];
  // gates as sprites: Blender-rendered glass frames (scripts/blender/render_gates.py) drawn on three quads each
  // (two posts and the lintel), so the opening stays empty for the depth blur. Far lighter than 3D beams.
  const SPR_M = 0.15;
  const texLoader = new THREE.TextureLoader();
  const sprite = (n) => { const t = texLoader.load(new URL("models/" + n + ".webp?v=202612020115", import.meta.url).href); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const SPR = { frame: [sprite("frame-light"), sprite("frame-dark")], gate: [sprite("gate-light"), sprite("gate-dark")] };
  const frameShape = (w, h, t) => {
    const m = SPR_M, X0 = -(w + t) / 2 - m, X1 = -X0, Y0 = -m, Y1 = h + t + m;
    const rects = [[X0, -w / 2 + t / 2 + m, Y0, h - m], [w / 2 - t / 2 - m, X1, Y0, h - m], [X0, X1, h - m, Y1]];
    const pos = [], uv = [], nrm = [], idx = [];
    rects.forEach(([a, b, c, d], i) => {
      pos.push(a, c, 0, b, c, 0, b, d, 0, a, d, 0);
      [[a, c], [b, c], [b, d], [a, d]].forEach(([x, y]) => { uv.push((x - X0) / (X1 - X0), (y - Y0) / (Y1 - Y0)); nrm.push(0, 0, 1); });
      const o = i * 4; idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  };
  const spriteMesh = (geo, tex, items, order) => {
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    mat.userData.noTheme = true;
    const m = new THREE.InstancedMesh(geo, mat, items.length);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.castShadow = true;
    m.renderOrder = order;
    items.forEach((it, k) => {
      dummy.position.set(...it.p); dummy.rotation.set(0, 0, 0); dummy.scale.set(...it.s); dummy.updateMatrix();
      m.setMatrixAt(k, dummy.matrix); m.setColorAt(k, col.setRGB(1, 1, 1));
    });
    scene.add(m);
    return m;
  };
  // far first, so the see-through glass blends correctly as the camera walks in
  const frameItems = [], gateItems = [];
  for (let z = -122; z <= -16; z += 6) if (!GATES.some((g) => Math.abs(g.z - z) < 3)) frameItems.push({ p: [0, 0, z], s: [1, 1, 1] });
  [...GATES].reverse().forEach((g) => { const i = GATES.indexOf(g); gateItems.push({ p: [0, 0, g.z], s: [(11.3 + i * 0.8) / 11.3, (8.4 + i * 0.8) / 8.4, 1] }); });
  [...frameItems, ...gateItems].forEach((it) => { it.co = [(rnd() - 0.5) * 5, (rnd() - 0.5) * 3, (rnd() - 0.5) * 5]; it.cr = [(rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.8]; });
  const frames = spriteMesh(frameShape(9, 6, 0.55), SPR.frame[0], frameItems, 1);
  const gateMesh = spriteMesh(frameShape(10.5, 7.6, 0.8), SPR.gate[0], gateItems, 2);

  // stepping stones: concrete pavers (matte, speckled) with a real gap between each
  const concrete = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d"), img = g.createImageData(256, 256);
    let cs = 3; const cr = () => ((cs = (cs * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < img.data.length; i += 4) { const v = 222 + (cr() - 0.5) * 34; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 140; k++) { g.fillStyle = "rgba(" + (cr() < 0.5 ? "90,86,100" : "255,255,255") + "," + (0.05 + cr() * 0.08) + ")"; g.beginPath(); g.arc(cr() * 256, cr() * 256, 1 + cr() * 9, 0, 6.3); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    return t;
  })();
  const stoneMat = new THREE.MeshStandardMaterial({ map: concrete, roughness: 0.94, metalness: 0, aoMap: (KIT && KIT.ao.tile) || null, aoMapIntensity: 1.1 });
  const tileItems = [];
  for (let z = -12; z >= -124; z -= 3.5) tileItems.push({ p: [0, 0.09, z], s: KIT ? [1, 1, 1] : [3.4, 0.18, 2.2], c: Math.round(-z / 3.5) % 2 ? "#e6e2ec" : "#dcd7e4" });
  const tiles = instanced(kitGeo(KIT, "tile", block), stoneMat, tileItems);
  tiles.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  /* ---------- 3 · MEPPS: a big stack, points streaming through Attendance ---------- */
  const MZ = -164, MS = 1.8, ATT = 2, GAP = 0.9;
  const mepps = makeStack(MS, [0, 0, MZ]);
  mepps.slabs.forEach((sl) => { sl.cx = (rnd() - 0.5) * 5; sl.cz = (rnd() - 0.5) * 4; sl.cr = [(rnd() - 0.5) * 1.4, (rnd() - 0.5) * 2, (rnd() - 0.5) * 1.4]; });
  const FIELD = new THREE.Color("#efe7ff");
  // four things that happen at work, each a chip with its own icon; points travel from each into Attendance
  // and out to Reward or Deduction. (Replaces the circling swarm and orbit rings.)
  const TOPICS = [
    { name: "Late to a meeting · −4", icon: "clock", plus: false }, { name: "Deadline slipped · −5", icon: "calendar", plus: false },
    { name: "Covered a shift · +5", icon: "heart", plus: true }, { name: "Delivered early · +3", icon: "check", plus: true },
  ].map((t) => ({ ...t, pos: new THREE.Vector3(), cp: new THREE.Vector3() }));
  const OUTS = [{ name: "Reward", icon: "plus", plus: true }, { name: "Deduction", icon: "minus", plus: false }].map((t) => ({ ...t, pos: new THREE.Vector3(), cp: new THREE.Vector3() }));
  const TOKENS = 32;
  const tokenGeo = kitGeo(KIT, "coin", new THREE.CylinderGeometry(0.2, 0.2, 0.09, 20));
  const tokenMat = coinM;
  const tokens = new THREE.InstancedMesh(tokenGeo, tokenMat, TOKENS);
  tokens.castShadow = true;
  tokens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const tokenData = Array.from({ length: TOKENS }, (_, k) => ({ off: k / TOKENS, topic: k % 4, plus: TOPICS[k % 4].plus, j: (rnd() - 0.5) * 0.8, w: rnd() * 6, cx: (rnd() - 0.5) * 18, cy: 1 + rnd() * 9, cz: (rnd() - 0.5) * 14 }));
  [...TOPICS, ...OUTS].forEach((t) => t.cp.set((rnd() - 0.5) * 16, 2 + rnd() * 8, MZ + (rnd() - 0.5) * 10));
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
  const peopleBaseLight = Array.from({ length: 30 }, (_, k) => new THREE.Color(HIRES.has(k) ? "#4914af" : "#d9c8ff"));
  const peopleBase = peopleBaseLight.map((c) => c.clone());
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
  minis.forEach((m) => { m.g.visible = false; });   // retired: the hero tells one story now

  // career: a ring spinning inside each gate
  const gateRings = GATES.map((g, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(2.6 + i * 0.3, 0.11, 12, 96), neonMat("#1fe0d0", 1.7));   // teal: the guide to follow
    m.position.set(0, 4.2 + i * 0.4, g.z);
    m.castShadow = true;
    scene.add(m);
    return m;
  });
  const PULSE = new THREE.Color("#7a4fd6");

  // MEPPS: two tilted orbit rings and a pulse ring out of Attendance
  const orbitRings = [1.15, 1.95].map((tilt, i) => {   // retired with the swarm (kept hidden)
    const m = new THREE.Mesh(new THREE.TorusGeometry(7.2 + i * 1.4, 0.07, 12, 160), lit(i ? "#b595ff" : "#7a4fd6"));
    m.position.set(0, 6, MZ);
    m.rotation.x = tilt;
    m.visible = false;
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
  const perFrame = new Set([tokens, trail, packets, ring, people]);
  const themeTargets = [];
  scene.traverse((o) => {
    if (!o.isMesh || perFrame.has(o) || !o.material || o.material.isShadowMaterial || (o.material.userData.neon && !o.instanceColor) || o.material.userData.noTheme) return;
    if (o.isInstancedMesh && o.instanceColor) themeTargets.push({ o, inst: o.instanceColor.array.slice() });
    else if (o.material.color) themeTargets.push({ o, mat: o.material.color.clone() });
  });
  const allStacks = [hero, mepps, launch, ...minis];
  allStacks.forEach((st) => st.slabs.forEach((s) => { s.baseLight = s.base.clone(); }));
  const LIGHT = { page: "#f6f1e8", field: "#ede4f2", plus: "#0fa8a5", minus: "#4914af", neutral: "#cdb8ff" };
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
    frames.material.map = SPR.frame[dark ? 1 : 0];
    gateMesh.material.map = SPR.gate[dark ? 1 : 0];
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
    const K2 = dark ? SKY.dark : SKY.light;
    skyU.uZenith.value.set(K2.zen); HOR.set(K2.hor); HOR_FIELD.set(K2.field);
    skyU.uNebA.value.set(K2.a); skyU.uNebB.value.set(K2.b); skyU.uAmt.value.set(...K2.amt); skyU.uStars.value = K2.stars; skyU.uStarCol.value.set(K2.star);
    drawGround(dark);
    ringItems.forEach((it) => it.base.copy(dark ? toDark(it.baseLight, tmpC) : it.baseLight));
    peopleBase.forEach((c, k) => c.copy(dark ? toDark(peopleBaseLight[k], tmpC) : peopleBaseLight[k]));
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
  const ICONS = {"clock":"<circle cx=\"8\" cy=\"8\" r=\"6.3\"/><path d=\"M8 4.6V8l2.4 1.5\"/>","calendar":"<rect x=\"2.2\" y=\"3\" width=\"11.6\" height=\"11\" rx=\"2\"/><path d=\"M2.2 6.6h11.6M5.4 1.6v2.8M10.6 1.6v2.8M6.4 9l3.2 3.2M9.6 9l-3.2 3.2\"/>","heart":"<path d=\"M8 13.4S2.4 10.2 2.4 6.3A2.9 2.9 0 0 1 8 4.9a2.9 2.9 0 0 1 5.6 1.4c0 3.9-5.6 7.1-5.6 7.1z\"/>","check":"<circle cx=\"8\" cy=\"8\" r=\"6.3\"/><path d=\"M5.2 8.2l2 2 3.8-4\"/>","plus":"<circle cx=\"8\" cy=\"8\" r=\"6.3\"/><path d=\"M8 5v6M5 8h6\"/>","minus":"<circle cx=\"8\" cy=\"8\" r=\"6.3\"/><path d=\"M5 8h6\"/>"};
  const addChip = (t, cls, vis) => {
    addLabel(t.name, "topic " + cls, () => t.pos, vis);
    const el = labels[labels.length - 1].el;
    el.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true">' + ICONS[t.icon] + "</svg><span>" + t.name + "</span>";
  };
  const chipVis = (p) => smooth(0.47, 0.5, p) * (1 - smooth(0.6, 0.63, p));
  TOPICS.forEach((t) => addChip(t, "end " + (t.plus ? "is-plus" : "is-minus"), chipVis));   // "end": the chip ends at its point
  OUTS.forEach((t) => addChip(t, "out " + (t.plus ? "plus" : "minus"), chipVis));
  const LAYERS = ["Hiring", "Onboarding", "Attendance", "Performance", "Growth"];
  const layerPos = LAYERS.map(() => new THREE.Vector3());
  // only the step the points pass through keeps its name here; the topic chips carry the story
  LAYERS.forEach((n, i) => addLabel(n, i === ATT ? "att" : "", () => layerPos[i], (p) => (i === ATT && !portrait() ? 1 : 1 - smooth(0.465, 0.48, p)) * smooth(0.45 + i * 0.008, 0.47 + i * 0.008, p) * (1 - smooth(0.6, 0.63, p))));
  TOWERS.forEach((t, i) => addLabel(t.name, "", new THREE.Vector3(t.x, 0.3 + t.n * 0.66 + 0.9, TZ), (p) => smooth(0.73 + i * 0.01, 0.76 + i * 0.01, p) * (1 - smooth(0.81, 0.83, p))));
  addLabel("Day 1 · seven picked", "hot year", new THREE.Vector3(0, 3.4, PZ), (p) => smooth(0.865, 0.875, p) * (1 - smooth(0.887, 0.892, p)));
  addLabel("Next day · the team, onboarding", "hot year day2", new THREE.Vector3(0, 3.1, PZ + 4.3), (p) => smooth(0.895, 0.902, p) * (1 - smooth(0.915, 0.925, p)));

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
    [0.905, [0, 9.5, -289], [0, 0.6, PZ]],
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

  const WHITE = new THREE.Color("#ffffff");
  const camR = new THREE.Vector3(), camU = new THREE.Vector3(), attC = new THREE.Vector3(), tokP = new THREE.Vector3();
  const backOut = (t) => { const c1 = 1.70158, c3 = c1 + 1, u = t - 1; return 1 + c3 * u * u * u + c1 * u * u; };

  /* ---------- the frame ---------- */
  let last = performance.now(), time = 0, slowT = 0, lastRx = "", lastRy = "";
  const frame = () => {
    const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    slowT = PIN !== null ? 0 : dt > 0.024 ? slowT + dt : Math.max(0, slowT - dt * 0.5);   // ?film= (testing) keeps full quality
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
    skyU.uHorizon.value.copy(HOR).lerp(HOR_FIELD, clamp(fieldMix));
    skyU.uTime.value = time;
    scene.background.copy(skyU.uHorizon.value);
    scene.fog.color.copy(skyU.uHorizon.value);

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
    const heroSpin = -0.5 + time * 0.07;   // stack and its grid turn together, slowly
    ringG.rotation.y = heroSpin;
    hero.g.rotation.y = heroSpin;
    const heroO = Math.max(smooth(0.4, 1.6, time), smooth(0.005, 0.05, p));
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
    // layout follows the camera: topics in a column left of the stack, results right of it
    if (vis > 0.001) {
      camera.updateMatrixWorld();
      camR.setFromMatrixColumn(camera.matrixWorld, 0); camU.setFromMatrixColumn(camera.matrixWorld, 1);
      attC.set(0, attY, MZ);
      TOPICS.forEach((t, i) => t.pos.copy(attC).addScaledVector(camR, portrait() ? -1.9 : -2.7).addScaledVector(camU, portrait() ? 2.4 - i * 1.3 : 2.7 - i * 1.8).lerp(t.cp, 1 - mo));
      OUTS.forEach((t, i) => t.pos.copy(attC).addScaledVector(camR, portrait() ? 2.3 : 3.6).addScaledVector(camU, i ? -1.4 : 1.4).lerp(t.cp, 1 - mo));
    }
    tokenData.forEach((t, k) => {
      const s = (time * 0.13 + t.off) % 1, from = TOPICS[t.topic].pos, to = OUTS[t.plus ? 0 : 1].pos;
      let c = NEUTRAL;
      if (s < 0.5) { const u = smooth(0, 1, s / 0.5); tokP.lerpVectors(from, attC, u); tokP.y += Math.sin(u * Math.PI) * 0.6; }
      else { const u = smooth(0, 1, (s - 0.5) / 0.5); tokP.lerpVectors(attC, to, u); tokP.y += Math.sin(u * Math.PI) * 0.6; c = t.plus ? PLUS : MINUS; }
      tokP.addScaledVector(camU, t.j * 0.3);
      // before order: points drift loose around the crooked stack
      dummy.position.set(lerp(t.cx, tokP.x, mo), lerp(t.cy + Math.sin(time + k) * 0.5, tokP.y, mo), lerp(MZ + t.cz, tokP.z, mo));
      dummy.quaternion.copy(camera.quaternion);
      dummy.rotateX(Math.PI / 2 - (1 - mo) * time);
      dummy.scale.setScalar(vis * 1.5 * (0.75 + 0.25 * Math.sin(s * Math.PI)) + 1e-4);
      dummy.updateMatrix();
      tokens.setMatrixAt(k, dummy.matrix);
      tokens.setColorAt(k, mo < 0.6 ? NEUTRAL : c);
    });
    dummy.quaternion.identity();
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

    // 5 · people: seven hires step forward and lift; the next day they stand with the team by the HR desk
    const step = smooth(0.87, 0.885, p);
    const po = smooth(0.85, 0.874, p);
    const nd = smooth(0.889, 0.902, p);
    for (let k = 0; k < 30; k++) {
      const cx = (k % 6) - 2.5, cz = Math.floor(k / 6) - 2;
      const hire = HIRES.has(k);
      const ripple = Math.sin(time * 3.2 - Math.hypot(cx, cz) * 1.3) * 0.12 * smooth(0.8, 0.85, p);
      const o = smooth(0, 1, po * 1.6 - (k / 30) * 0.6), c = 1 - o, ch = peopleChaos[k];
      const gy = 0.82 + ripple + (hire ? step * 0.7 + Math.sin(time * 2 + k) * 0.06 * step : 0), gz = PZ + cz * 1.9 + (hire ? step * 0.5 : 0);
      let x = lerp(ch.x, cx * 1.9, o), y = lerp(0.4, gy, o), z = lerp(ch.z, gz, o);
      if (nd > 0) {
        if (hire) {
          const j = hireIdx.indexOf(k), wx = (j - 3) * 1.2, wz = PZ + 4.3, walk = smooth(0, 1, clamp(nd * 1.25 - j * 0.035));
          x = lerp(x, wx, walk); z = lerp(z, wz, walk);
          y = lerp(y, 0.82, walk) + Math.abs(Math.sin(walk * Math.PI * 4)) * 0.12 * (1 - walk);   // a few steps
        } else { z -= nd * 2.4; y -= nd * 0.25; }
      }
      dummy.position.set(x, y, z);
      dummy.rotation.set(ch.rx * c, 0, ch.rz * c);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      people.setMatrixAt(k, dummy.matrix);
      people.setColorAt(k, col.copy(peopleBase[k]).lerp(hire ? PLUS : FIELD, nd * (hire ? 0.55 : 0.5)));
    }
    people.instanceColor.needsUpdate = true;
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
      // knock-loose events: from 6 s on, every 5.5 s about five blocks pop out and snap back
      const evT = time - 6, ev = Math.floor(evT / 5.5), et = evT - ev * 5.5;
      ringItems.forEach((it, k) => {
        const snapT = clamp((time - it.ts) / 0.5);
        const scrollO = smooth(0.004 + (it.d - 2) * 0.004, 0.024 + (it.d - 2) * 0.004, p);
        const o = Math.max(backOut(snapT), scrollO), oc = Math.min(1, o), c = 1 - oc;
        let fl = snapT >= 1 ? Math.exp(-(time - it.ts - 0.5) * 4) : 0;   // a quick light-up as it lands
        let kick = 0;
        if (evT > 0 && (k * 7 + ev * 13) % 29 === 0) {
          if (et < 0.3) kick = backOut(et / 0.3);
          else if (et < 1.4) kick = 1;
          else if (et < 1.9) kick = 1 - smooth(0, 1, (et - 1.4) / 0.5);
          else if (et < 2.6) fl = Math.max(fl, Math.exp(-(et - 1.9) * 5));
        }
        const mx = it.cp[0] + Math.sin(time * 0.5 + k) * 0.5, my = it.cp[1] + Math.sin(time * 0.7 + k * 1.3) * 0.4, mz = it.cp[2] + Math.cos(time * 0.4 + k) * 0.5;
        const breathe = Math.sin(time * 1.5 - it.d * 0.8) * 0.03 * oc;
        dummy.position.set(lerp(mx, it.p[0], o) + Math.sin(k) * 0.5 * kick, lerp(my, it.p[1], o) + breathe + kick * 1.5, lerp(mz, it.p[2], o) + Math.cos(k) * 0.5 * kick);
        dummy.rotation.set((it.cr[0] + time * 0.6) * c + kick * 1.1, (it.cr[1] + time * 0.4) * c + kick * 0.7, (it.cr[2] + time * 0.5) * c + kick * 0.5);
        dummy.scale.setScalar(lerp(it.ms, 0.5, oc) * (1 + fl * 0.12));
        dummy.updateMatrix();
        ring.setMatrixAt(k, dummy.matrix);
        ring.setColorAt(k, col.copy(it.base).lerp(WHITE, fl * 0.7));
      });
      ring.instanceColor.needsUpdate = true;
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
      const updGates = (mesh, items) => {
        items.forEach((it, k) => {
          const o = smooth(48, 20, camPos.z - it.p[2]), c = 1 - o;
          dummy.position.set(it.p[0] + it.co[0] * c, it.p[1] + it.co[1] * c, it.p[2] + it.co[2] * c);
          dummy.rotation.set(it.cr[0] * c, it.cr[1] * c, it.cr[2] * c);
          dummy.scale.set(...it.s);
          dummy.updateMatrix();
          mesh.setMatrixAt(k, dummy.matrix);
          const w = Math.max(0, 1 - Math.abs(it.p[2] - pulseZ) / 5);
          mesh.setColorAt(k, col.setRGB(1 + w * 0.5, 1 + w * 0.35, 1 + w * 0.9));   // brighter than white: the bloom picks it up
        });
        mesh.instanceColor.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
      };
      updGates(frames, frameItems);
      updGates(gateMesh, gateItems);
      gateRings.forEach((m, i) => { m.rotation.z = time * (i % 2 ? -0.9 : 0.9); m.rotation.y = Math.sin(time * 0.6 + i) * 0.35; });
    }

    if (p > 0.38 && p < 0.7) {
      // MEPPS: rings orbit the big stack; a pulse ripples out of Attendance while points flow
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
        dummy.scale.set(1 - nd + 1e-4, Math.max(1e-4, len), 1 - nd + 1e-4);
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
      x = clamp(x - (l.el.classList.contains("year") ? w / 2 : l.el.classList.contains("end") ? w : 0), 8, W - w - 8);
      l.el.style.opacity = v.toFixed(3);
      l.el.style.transform = `translate(${x}px, ${y - h / 2}px)`;
      if (l.el.classList.contains("att")) l.el.classList.toggle("hot", focus > 0.5);
    });

    // MEPPS captions and meter
    const mp = clamp((p - 0.44) / 0.21);
    const idx = mp < 0.2 ? 0 : mp < 0.4 ? 1 : mp < 0.62 ? 2 : mp < 0.8 ? 3 : 4;
    captions.forEach((c, i) => c.classList.toggle("on", i === idx));
    if (meter) meter.style.transform = `scaleX(${mp})`;

    const dof = HQ && bloomOn ? smooth(0.075, 0.1, p) * (1 - smooth(0.41, 0.44, p)) : 0;
    bokeh.enabled = dof > 0.01;
    // no depth blur (phones, or a device that dropped it): a denser corridor haze fades the back gates instead
    const haze = bokeh.enabled ? 0 : smooth(0.075, 0.1, p) * (1 - smooth(0.41, 0.44, p));
    scene.fog.near = lerp(26, 12, haze); scene.fog.far = lerp(96, 54, haze);
    if (bokeh.enabled) bokeh.uniforms.maxblur.value = 0.014 * dof;
    sky.position.copy(camera.position);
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
