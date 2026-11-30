// The signature object: one five-slab stack on one fixed canvas.
// It rides three anchors (hero, the MEPPS stage, contact). In the MEPPS scene, scroll opens it,
// names each layer, drops +/− point tokens onto Attendance, then closes it again.
// No bloom, no glow: a key light, a fill and a contact shadow do the work (design/COMMIT-SHEET.md).
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const canvas = document.querySelector(".stack-canvas");
const labelLayer = document.querySelector(".stack-labels");
const peakSec = document.querySelector("[data-peak]");
const captions = [...document.querySelectorAll(".captions li")];
const progressBar = document.querySelector(".peak-progress i");
const anchors = [...document.querySelectorAll("[data-anchor]")].map((el) => ({ el, name: el.dataset.anchor }));

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const small = () => innerWidth < 900;

const waitFor = (test, ms = 4000) => new Promise((res) => {
  const t0 = performance.now();
  (function poll() { if (test()) return res(true); if (performance.now() - t0 > ms) return res(false); setTimeout(poll, 50); })();
});

async function main() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  } catch (e) {
    return; // no WebGL: the CSS stack and the static MEPPS sequence stay
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, small() ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7; // keep the violet deep; the key light does the modelling

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 200);
  camera.position.set(9.6, 7.2, 11.4);
  camera.lookAt(0, 1, 0);
  camera.updateMatrixWorld();
  const DEPTH = 16; // distance along the view ray where the stack is placed

  /* ---------- the stack ---------- */
  const group = new THREE.Group();      // origin = centre of the floor under the stack
  const tilt = new THREE.Group();       // pointer tilt lives here, so the floor tilts with it
  group.add(tilt);
  scene.add(group);

  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-5, 9, 4);
  key.castShadow = true;
  key.shadow.mapSize.set(small() ? 1024 : 2048, small() ? 1024 : 2048);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0004;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 8, bottom: -6, near: 1, far: 40 });
  key.target = group;
  group.add(key);
  scene.add(new THREE.HemisphereLight(0xf3edff, 0xd9cdf5, 0.6));

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ color: 0x351366, opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  tilt.add(floor);

  const LAYERS = ["Hiring", "Onboarding", "Attendance", "Performance", "Growth"];
  const TONES = ["#351366", "#3f149a", "#4914af", "#5b2bc4", "#b595ff"];
  const FIELD = new THREE.Color("#efe7ff");
  const ATT = 2;
  const slabGeo = new RoundedBoxGeometry(3.2, 0.42, 2.2, 6, 0.12);
  const slabs = TONES.map((c, i) => {
    const base = new THREE.Color(c);
    const mat = new THREE.MeshPhysicalMaterial({ color: base.clone(), roughness: 0.42, metalness: 0, clearcoat: 0.8, clearcoatRoughness: 0.25 });
    const m = new THREE.Mesh(slabGeo, mat);
    m.castShadow = m.receiveShadow = true;
    m.rotation.y = (i - 2) * 0.045;
    tilt.add(m);
    return { m, base, y0: 0.21 + i * 0.5 };
  });

  // point tokens: children of the Attendance slab, so they ride it
  const TOKENS = 24;
  const tokenGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.07, 24);
  const tokenMat = new THREE.MeshPhysicalMaterial({ roughness: 0.35, clearcoat: 0.6 });
  const tokens = new THREE.InstancedMesh(tokenGeo, tokenMat, TOKENS);
  tokens.castShadow = true;
  tokens.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const PLUS = new THREE.Color("#0fa8a5"), MINUS = new THREE.Color("#4914af");
  const tokenData = Array.from({ length: TOKENS }, (_, k) => {
    const plus = k % 5 !== 1 && k % 5 !== 3; // 14 rewards, 10 deductions
    return { plus, x0: (rnd() - 0.5) * 1.6, z0: (rnd() - 0.5) * 1.2, delay: (k / TOKENS) * 0.62, spin: rnd() * 6 };
  });
  let pc = 0, mc = 0;
  tokenData.forEach((t, k) => { t.pile = t.plus ? pc++ : mc++; tokens.setColorAt(k, t.plus ? PLUS : MINUS); });
  slabs[ATT].m.add(tokens);
  const dummy = new THREE.Object3D();

  /* ---------- DOM labels for the layers ---------- */
  const labels = LAYERS.map((name, i) => {
    const el = document.createElement("span");
    el.className = "st-label" + (i === ATT ? " att" : "");
    el.textContent = name;
    labelLayer.appendChild(el);
    return el;
  });
  const labelPoint = new THREE.Vector3();

  /* ---------- state ---------- */
  const peak = { p: reduced ? 0.36 : 0 };
  let cine = false;
  let idle = -0.5, rotY = -0.5;
  let px = 0, py = 0, tx = 0, ty = 0;
  const ray = new THREE.Vector3(), place = new THREE.Vector3();
  let W = innerWidth, H = innerHeight;
  let rendered = true;

  const resize = () => {
    W = innerWidth; H = innerHeight;
    renderer.setSize(W, H, true);
    camera.aspect = W / H;
    camera.fov = W < H ? 38 : 30;
    camera.updateProjectionMatrix();
  };
  addEventListener("resize", resize);
  resize();

  if (!reduced) {
    // auteur-allow: POINTER_NO_RAF -- the handler only stores two numbers; the GSAP ticker frame loop reads them once per frame
    addEventListener("pointermove", (e) => { tx = (e.clientX / W) * 2 - 1; ty = (e.clientY / H) * 2 - 1; }, { passive: true });
  }

  // pick the anchor that owns the most of the viewport right now
  const activeAnchor = () => {
    let best = null, bestV = 0;
    for (const a of anchors) {
      const r = a.el.getBoundingClientRect();
      const vis = Math.max(0, Math.min(r.bottom, H) - Math.max(r.top, 0));
      const v = r.height ? vis / Math.min(r.height, H) : 0;
      if (v > bestV) { bestV = v; best = { ...a, r }; }
    }
    return best;
  };

  function frame(dt) {
    const a = activeAnchor();
    if (!a) {
      if (rendered) { renderer.clear(); rendered = false; labels.forEach((l) => (l.style.opacity = 0)); }
      return;
    }
    rendered = true;
    const p = a.name === "peak" ? peak.p : 0;

    // open / focus / token phases of the peak
    const open = LAYERS.map((_, i) => smooth(0.05 + i * 0.03, 0.24 + i * 0.03, p) * (1 - smooth(0.84, 0.96, p)));
    const focus = smooth(0.3, 0.4, p) * (1 - smooth(0.8, 0.88, p));
    const tokT = clamp((p - 0.42) / 0.36);
    const tokGone = smooth(0.84, 0.92, p);
    const GAP = 0.9;
    let lift = 0;
    slabs.forEach((s, i) => {
      if (i > 0) lift += open[i] * GAP;
      s.m.position.y = s.y0 + lift;
      const dim = i === ATT ? 0 : focus * 0.6;
      s.m.material.color.copy(s.base).lerp(FIELD, dim);
    });
    const height = 2.4 + lift;

    // place the stack on the anchor: centre of the anchor box, sized to fit it
    const r = a.r;
    const fill = a.name === "peak" ? 0.78 : a.name === "door" ? 0.62 : 0.74;
    const cx = r.left + r.width / 2, cy = r.top + r.height * (a.name === "hero" ? 0.42 : 0.5);
    ray.set((cx / W) * 2 - 1, -(cy / H) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
    place.copy(camera.position).addScaledVector(ray, DEPTH);
    const viewH = 2 * DEPTH * Math.tan((camera.fov * Math.PI) / 360);   // world height of the view at DEPTH
    const box = Math.min(r.height, r.width * 1.1, H) * fill;
    const s = ((box / H) * viewH) / Math.max(height + 1.2, 3.8);
    group.scale.setScalar(s);
    group.position.copy(place).y -= (height / 2) * s;

    // rotation: slow turn when closed, a measured orbit while open
    if (!reduced) idle += dt * 0.157;
    const target = a.name === "peak" && cine ? -0.62 + (p - 0.5) * 0.6 : a.name === "peak" ? -0.62 : idle;
    rotY += (target - rotY) * Math.min(1, dt * 3);
    group.rotation.y = rotY;
    px += (tx - px) * Math.min(1, dt * 3); py += (ty - py) * Math.min(1, dt * 3);
    tilt.rotation.x = py * 0.07; tilt.rotation.z = -px * 0.05;

    // tokens fall onto Attendance and sort: rewards to one end, deductions to the other
    tokenData.forEach((t, k) => {
      const u = clamp((tokT - t.delay) / 0.38);
      const fall = smooth(0, 0.55, u), slide = smooth(0.55, 1, u);
      const endX = (t.plus ? 1 : -1) * (1.12 + (t.pile % 3) * 0.12);
      const endZ = -0.55 + Math.floor(t.pile / 3) * 0.24;
      dummy.position.set(lerp(t.x0, endX, slide), lerp(0.8, 0.245, fall * fall), lerp(t.z0, endZ, slide));
      dummy.rotation.set(0, t.spin + u * 2, 0);
      dummy.scale.setScalar(u > 0 ? (0.5 + 0.5 * smooth(0, 0.25, u)) * (1 - tokGone) : 0.0001);
      dummy.updateMatrix();
      tokens.setMatrixAt(k, dummy.matrix);
    });
    tokens.instanceMatrix.needsUpdate = true;

    group.updateMatrixWorld(true);

    // labels follow the right end of each slab
    labels.forEach((l, i) => {
      const show = a.name === "peak" ? smooth(0.55, 0.9, open[i]) : 0;
      l.style.opacity = show;
      if (!show) return;
      labelPoint.set(1.75, 0, 0);
      slabs[i].m.localToWorld(labelPoint);
      labelPoint.project(camera);
      let x = (labelPoint.x * 0.5 + 0.5) * W + 8, y = (-labelPoint.y * 0.5 + 0.5) * H;
      x = Math.min(x, W - l.offsetWidth - 12);
      l.style.transform = `translate(${x}px, ${y - l.offsetHeight / 2}px)`;
      l.classList.toggle("hot", i === ATT && focus > 0.5);
    });

    // captions + progress
    if (cine) {
      const idx = p < 0.12 ? 0 : p < 0.3 ? 1 : p < 0.45 ? 2 : p < 0.68 ? 3 : p < 0.84 ? 4 : 5;
      captions.forEach((c, i) => { c.classList.toggle("on", i === idx); c.classList.toggle("off", i < idx); });
      if (progressBar) progressBar.style.transform = `scaleX(${p})`;
    }

    renderer.render(scene, camera);
  }

  root.classList.add("webgl");

  // one frame-loop owner: GSAP's ticker when it is there, otherwise the renderer's loop
  const hasGsap = await waitFor(() => window.gsap && window.ScrollTrigger);
  let last = performance.now();
  const tick = () => { const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now; frame(dt); };
  if (hasGsap && !reduced && peakSec) {
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);
    peakSec.classList.add("cine");
    cine = true;
    // captions stack in one box; size it to the tallest so nothing runs into the legend
    const capBox = captions[0] && captions[0].parentElement;
    const fitCaps = () => { if (capBox) capBox.style.minHeight = Math.max(...captions.map((c) => c.offsetHeight)) + "px"; };
    fitCaps();
    addEventListener("resize", fitCaps);
    if (document.fonts) document.fonts.ready.then(() => { fitCaps(); ScrollTrigger.refresh(); });
    gsap.to(peak, {
      p: 1, ease: "none",
      scrollTrigger: {
        trigger: peakSec, start: "top top", pin: ".peak-stage", scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true,
        end: () => "+=" + Math.round(innerHeight * (small() ? 2.1 : 3.5)),
      },
    });
    gsap.ticker.add(tick);
  } else {
    renderer.setAnimationLoop(tick);
  }
}

main();
