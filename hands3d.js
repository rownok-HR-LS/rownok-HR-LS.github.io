// Hands-on 3D: three small real-time scenes beside the tables (MEPPS network, five-layer stack, ARC towers).
// Each lives in its own [data-view] box with its own canvas, can be turned by dragging and clicked, builds
// itself when scrolled into view, and recolours with the theme. It talks to details.js through events:
//   in:  h3d:mepps {on}, h3d:play {kind, pts}, h3d:layer {i|null}, h3d:tower {i|null}
//   out: h3d:pick-node {id}, h3d:pick-layer {i}, h3d:pick-tower {i}
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadKit, kitGeo, glassMat } from "./kit.js?v=202612012124";
const KIT = await loadKit();

const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
// ?h3d shows every scene fully built (for checking end states)
const BUILT = new URLSearchParams(location.search).has("h3d");
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - Math.pow(1 - clamp(t), 3);
const isDark = () => root.dataset.theme === "dark";
const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

const TONES = ["#351366", "#3f149a", "#4914af", "#5b2bc4", "#b595ff"];
const LIFT = new THREE.Color("#b595ff");
const liftDark = (hex) => new THREE.Color(hex).lerp(LIFT, 0.2);

// theme-aware colours: each entry re-applies itself when the theme changes
const themed = [];
const tcolor = (light, dark) => { const c = new THREE.Color(); const f = (d) => c.set(d ? dark : light); f(isDark()); themed.push(f); return c; };
document.addEventListener("rr-theme", (e) => themed.forEach((f) => f(e.detail === "dark")));

/* ---------- a view: one box, one canvas, one scene, drag to turn, click to pick ---------- */
const views = [];
function makeView(el, { pos, look, fov = 36, baseY = 0, spin = 0, fitWidth = 1.1 }) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  el.prepend(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd9cdf5, 0.9);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-6, 10, 7);
  scene.add(hemi, key);
  themed.push((d) => { hemi.color.set(d ? 0xa58cff : 0xffffff); hemi.groundColor.set(d ? 0x140d2a : 0xd9cdf5); scene.environmentIntensity = d ? 0.35 : 0.6; key.intensity = d ? 2.5 : 2.1; });
  themed[themed.length - 1](isDark());

  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 200);
  const base = new THREE.Vector3(...pos), lookAt = new THREE.Vector3(...look);
  const group = new THREE.Group();
  scene.add(group);

  const v = { el, renderer, scene, camera, group, base, lookAt, baseY, spin, fitWidth, ry: 0, rx: 0, vel: 0, drag: null, pick: [], labels: [], visible: false, seen: false, t0: 0, enter: 0, update: () => {}, onPick: null, idle: 0 };

  const resize = () => {
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // narrow boxes: step the camera back so the object still fits
    const k = Math.max(1, v.fitWidth / camera.aspect);
    camera.position.copy(base).sub(lookAt).multiplyScalar(k).add(lookAt);
    camera.lookAt(lookAt);
    v.w = w; v.h = h;
  };
  new ResizeObserver(resize).observe(el);
  resize();

  // drag to turn (horizontal turns, vertical tilts a little); a press without a drag picks
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    v.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener("pointermove", (e) => {
    const d = v.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 5) return;
    d.moved = true;
    el.classList.add("grabbing");
    const dx = e.clientX - d.lx, dy = e.clientY - d.ly;
    d.lx = e.clientX; d.ly = e.clientY;
    v.ry += dx * 0.008;
    v.rx = clamp(v.rx + dy * 0.004, -0.35, 0.35);
    v.vel = dx * 0.008;
    v.idle = 0;
  });
  const up = (e) => {
    const d = v.drag;
    if (!d || e.pointerId !== d.id) return;
    v.drag = null;
    el.classList.remove("grabbing");
    if (!d.moved) pickAt(v, e.clientX, e.clientY);
  };
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", (e) => { if (v.drag && e.pointerId === v.drag.id) { v.drag = null; el.classList.remove("grabbing"); } });

  views.push(v);
  return v;
}

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickAt(v, x, y) {
  if (!v.onPick || !v.pick.length) return;
  const r = v.el.getBoundingClientRect();
  ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, v.camera);
  const hit = ray.intersectObjects(v.pick, true)[0];
  if (!hit) return;
  let o = hit.object;
  while (o && o.userData.pick === undefined) o = o.parent;
  if (o) v.onPick(o.userData.pick);
}

// DOM labels that follow a 3D point
const tmpV = new THREE.Vector3();
function addLabel(v, text, cls, getPos) {
  const el = document.createElement("span");
  el.className = "v3-label " + (cls || "");
  el.textContent = text;
  el.setAttribute("aria-hidden", "true");
  v.el.appendChild(el);
  const l = { el, getPos, show: 1, hot: false };
  v.labels.push(l);
  return l;
}
function placeLabels(v) {
  v.labels.forEach((l) => {
    tmpV.copy(l.getPos()).project(v.camera);
    const x = (tmpV.x * 0.5 + 0.5) * v.w, y = (-tmpV.y * 0.5 + 0.5) * v.h;
    l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    l.el.style.opacity = (tmpV.z < 1 ? l.show : 0).toFixed(2);
    l.el.classList.toggle("hot", l.hot);
  });
}

// soft contact shadow under an object
let shadowTex = null;
function contactShadow(radius, y = 0.01) {
  if (!shadowTex) {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, "rgba(0,0,0,1)"); grd.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    shadowTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, color: 0x351366, opacity: 0.22 }));
  themed.push((d) => { m.material.color.set(d ? 0x000000 : 0x351366); m.material.opacity = d ? 0.5 : 0.22; });
  themed[themed.length - 1](isDark());
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

const slabGeo = new RoundedBoxGeometry(3.2, 0.42, 2.2, 5, 0.12);
const slabMat = (hex) => {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.25 });
  m.userData.base = new THREE.Color();
  themed.push((d) => m.userData.base.copy(d ? liftDark(hex) : new THREE.Color(hex)));
  themed[themed.length - 1](isDark());
  m.color.copy(m.userData.base);
  return m;
};

/* ---------- 1 · MEPPS network ---------- */
function meppsView(el) {
  const v = makeView(el, { pos: [2.4, 3, 14.2], look: [0.7, -0.3, 0], fov: 38, baseY: -0.18, fitWidth: 2.1 });
  const g = v.group;
  const DEF = [
    ["late", "Late check-in", -7.2, 2.7, 0.5, "in"], ["deadline", "Missed deadline", -7.2, 0.9, -0.5, "in"],
    ["helped", "Helped a teammate", -7.2, -0.9, 0.5, "in"], ["ontime", "On time all month", -7.2, -2.7, -0.5, "in"],
    ["log", "Logged as points", -2.6, 0, 0.9, "step"], ["review", "Monthly review", 1, 0, -0.7, "step"], ["finance", "Sent to finance", 4.6, 0, 0.7, "step"],
    ["reward", "Reward", 8.4, 2.1, 0, "reward"], ["deduction", "Deduction", 8.4, 0, -0.7, "deduction"], ["closed", "Dispute closed", 8.4, -2.1, 0.5, "closed"],
  ];
  const OFF = tcolor("#e4d8ff", "#2f2558");
  const ON = {
    in: tcolor("#5b2bc4", "#8a63f0"), step: tcolor("#4914af", "#7c52e8"),
    reward: tcolor("#0fa8a5", "#2cc9c4"), deduction: tcolor("#3f149a", "#9b78ff"), closed: tcolor("#351366", "#b595ff"),
  };
  const nodeGeo = kitGeo(KIT, "node", new RoundedBoxGeometry(2.7, 0.95, 0.95, 4, 0.2));
  // frosted acrylic (this canvas is see-through, so no real transmission) with violet edge light that brightens when a step is on
  const nodeMat = glassMat(KIT, "node", { hq: false, glow: [1.8, 2.8] });
  const nodes = {};
  DEF.forEach(([id, name, x, y, z, kind], i) => {
    const m = new THREE.Mesh(nodeGeo, nodeMat.clone());
    m.position.set(x, y, z);
    m.userData = { pick: id, base: new THREE.Vector3(x, y, z), kind, i, pulse: 0 };
    g.add(m);
    v.pick.push(m);
    nodes[id] = m;
    m.userData.label = addLabel(v, name, "node", () => tmpV.set(0, 0.78, 0).applyMatrix4(m.matrixWorld));
  });

  // tubes between nodes
  const EDGES = [["late", "log"], ["deadline", "log"], ["helped", "log"], ["ontime", "log"], ["log", "review"], ["review", "finance"], ["finance", "reward"], ["finance", "deduction"], ["finance", "closed"]];
  const TUBE_OFF = tcolor("#cdb8ff", "#4a3a7a"), TUBE_ON = tcolor("#7a4fd6", "#b595ff");
  const tubeMat = new THREE.MeshStandardMaterial({ roughness: 0.5, transparent: true });
  const curves = EDGES.map(([a, b]) => {
    const A = nodes[a].userData.base, B = nodes[b].userData.base;
    const p0 = new THREE.Vector3(A.x + 1.35, A.y, A.z), p3 = new THREE.Vector3(B.x - 1.35, B.y, B.z), dx = (p3.x - p0.x) * 0.5;
    const curve = new THREE.CubicBezierCurve3(p0, new THREE.Vector3(p0.x + dx, p0.y, p0.z), new THREE.Vector3(p3.x - dx, p3.y, p3.z), p3);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 8, false), tubeMat));
    return curve;
  });
  g.add(contactShadow(11, -3.6));

  // ambient flow tokens (when MEPPS is on) and event tokens (when a month is scored)
  const tokGeo = new THREE.SphereGeometry(0.14, 16, 12);
  const FLOW = 36;
  const flow = new THREE.InstancedMesh(tokGeo, new THREE.MeshStandardMaterial({ roughness: 0.3 }), FLOW);
  g.add(flow);
  const PLUS = tcolor("#0fa8a5", "#2cc9c4"), MINUS = tcolor("#4914af", "#9b78ff"), NEUTRAL = tcolor("#b595ff", "#d9c8ff");
  const PLAYS = 8;
  const plays = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 20, 14), new THREE.MeshStandardMaterial({ roughness: 0.25 }), PLAYS);
  g.add(plays);
  const active = [];
  const dummy = new THREE.Object3D(), col = new THREE.Color();

  const wasOn = document.querySelector("[data-map]")?.classList.contains("on") ? 1 : 0;
  let on = wasOn, onTarget = wasOn, picked = null, flowT = 0, demoT = 2, lastUser = -99;
  // one event token: input → logged → review → finance → reward / deduction; each node pulses as it passes
  const spawn = (kind, pts) => {
    const chain = [EDGES.findIndex(([a]) => a === kind), 4, 5, pts >= 0 ? 6 : 7];
    if (chain[0] < 0) return;
    const stops = [kind, "log", "review", "finance", pts >= 0 ? "reward" : "deduction"];
    active.push({ chain, stops, seg: -1, t: 0, plus: pts >= 0, end: stops[4] });
    if (active.length > PLAYS) active.shift();
  };
  const DEMO = [["late", -2], ["helped", 3], ["deadline", -3], ["ontime", 5]];
  let demoK = 0;
  document.addEventListener("h3d:mepps", (e) => { onTarget = e.detail.on ? 1 : 0; });
  document.addEventListener("h3d:play", (e) => { spawn(e.detail.kind, e.detail.pts); onTarget = 1; lastUser = performance.now() / 1000; });
  v.onPick = (id) => { picked = id; nodes[id].userData.pulse = 1; emit("h3d:pick-node", { id }); };

  v.update = (dt, t, enter) => {
    on += (onTarget - on) * Math.min(1, dt * 3);
    if (!v.drag) { v.ry += v.vel; v.vel *= 0.92; }
    // auto motion: a slow side-to-side turn and a gentle float, so the depth shows without dragging
    const auto = reduced ? 0 : 1;
    g.rotation.y = v.baseY + v.ry + auto * Math.sin(t * 0.22) * 0.42;
    g.rotation.x = v.rx + auto * Math.sin(t * 0.17) * 0.07;
    g.position.y = auto * Math.sin(t * 0.6) * 0.18;
    // a sample event every few seconds while nobody is scoring
    if (!reduced && enter >= 1) {
      demoT -= dt;
      if (demoT <= 0 && performance.now() / 1000 - lastUser > 5) { const [k, p] = DEMO[demoK++ % DEMO.length]; spawn(k, p); demoT = 3.2; }
    }
    DEF.forEach(([id], i) => {
      const m = nodes[id], u = m.userData;
      const e = ease(enter * 1.7 - i * 0.07);
      m.position.set(u.base.x, u.base.y - (1 - e) * 4, u.base.z);
      const lit = clamp(on * 1.6 - (u.kind === "in" ? 0 : u.kind === "step" ? 0.25 : 0.5));
      m.material.color.copy(OFF).lerp(ON[u.kind], Math.max(lit, u.pulse * 0.9));
      m.material.emissiveIntensity = m.material.userData.glow[isDark() ? 1 : 0] * (0.35 + 0.65 * Math.max(lit, u.pulse));
      u.pulse = Math.max(0, u.pulse - dt * 1.6);
      m.scale.setScalar((0.7 + 0.3 * e) * (1 + u.pulse * 0.18));
      u.label.show = e;
      u.label.hot = picked === id;
    });
    tubeMat.color.copy(TUBE_OFF).lerp(TUBE_ON, on);
    tubeMat.opacity = ease(enter * 1.4 - 0.3);
    // points always trickle through the tubes; switching MEPPS on makes them bigger and faster
    flowT += dt * (0.16 + 0.3 * on);
    for (let k = 0; k < FLOW; k++) {
      const ei = k % EDGES.length;
      const s = ((reduced ? 0.5 : flowT) + k * 0.137) % 1;
      curves[ei].getPointAt(s, dummy.position);
      dummy.scale.setScalar((0.4 + 0.6 * on) * (0.6 + 0.4 * Math.sin(s * Math.PI)) * ease(enter * 1.4 - 0.4) + 1e-4);
      dummy.updateMatrix();
      flow.setMatrixAt(k, dummy.matrix);
      flow.setColorAt(k, ei === 6 ? PLUS : ei === 7 ? MINUS : NEUTRAL);
    }
    flow.instanceMatrix.needsUpdate = true;
    flow.instanceColor.needsUpdate = true;
    for (let k = 0; k < PLAYS; k++) {
      const a = active[k];
      if (!a) { dummy.scale.setScalar(1e-4); dummy.updateMatrix(); plays.setMatrixAt(k, dummy.matrix); continue; }
      a.t = Math.max(0, a.t + dt / 2.4);
      const seg = Math.max(0, Math.min(3, Math.floor(a.t * 4))), local = a.t * 4 - seg;
      const curve = curves[a.chain[seg]];
      if (!curve) continue;
      if (seg !== a.seg) { a.seg = seg; nodes[a.stops[seg]].userData.pulse = 1; }
      curve.getPointAt(clamp(local), dummy.position);
      dummy.scale.setScalar(a.t < 1 ? 1 : 1e-4);
      dummy.updateMatrix();
      plays.setMatrixAt(k, dummy.matrix);
      plays.setColorAt(k, a.plus ? PLUS : MINUS);
      if (a.t >= 1 && !a.done) { a.done = true; nodes[a.end].userData.pulse = 1; }
    }
    for (let k = active.length - 1; k >= 0; k--) if (active[k].t > 1.05) active.splice(k, 1);
    plays.instanceMatrix.needsUpdate = true;
    if (plays.instanceColor) plays.instanceColor.needsUpdate = true;
  };
  return v;
}

/* ---------- 2 · five-layer stack ---------- */
function layersView(el) {
  const v = makeView(el, { pos: [7.8, 6.4, 10], look: [0.6, 1.2, 0], fov: 34, baseY: -0.5, spin: 0.12, fitWidth: 1.15 });
  const g = v.group;
  const NAMES = ["Hiring & onboarding", "Attendance & records", "Performance & MEPPS", "Training & policy", "Communication & relations"];
  const DIM = tcolor("#efe7ff", "#2a1f50");
  const slabs = TONES.map((hex, i) => {
    const m = new THREE.Mesh(slabGeo, slabMat(hex));
    const y0 = 0.21 + i * 0.5;
    m.position.y = y0;
    m.rotation.y = (i - 2) * 0.045;
    m.userData = { pick: i, y0, pull: 0 };
    g.add(m);
    v.pick.push(m);
    m.userData.label = addLabel(v, NAMES[i], "layer", () => tmpV.set(1.9, 0.5, 0).applyMatrix4(m.matrixWorld));
    return m;
  });
  g.add(contactShadow(3.4));
  let sel = null;
  document.addEventListener("h3d:layer", (e) => { sel = e.detail.i; });
  v.onPick = (i) => { sel = sel === i ? null : i; emit("h3d:pick-layer", { i: sel }); };
  v.update = (dt, t, enter) => {
    if (!v.drag) { v.ry += v.vel; v.vel *= 0.92; if (!reduced && sel === null) v.ry += dt * v.spin; }
    g.rotation.y = v.baseY + v.ry;
    g.rotation.x = v.rx;
    slabs.forEach((m, i) => {
      const u = m.userData;
      u.pull += ((sel === i ? 1 : 0) - u.pull) * Math.min(1, dt * 9);
      const e = ease(enter * 1.8 - i * 0.14);
      m.position.set(u.pull * 2.4, u.y0 + u.pull * 0.18 + (1 - e) * 6, 0);
      m.material.color.copy(m.material.userData.base).lerp(DIM, sel !== null && sel !== i ? 0.55 : 0);
      u.label.show = sel === i ? 1 : 0;
      u.label.hot = true;
    });
  };
  return v;
}

/* ---------- 3 · ARC Affiliates towers ---------- */
function arcView(el) {
  const v = makeView(el, { pos: [0, 8.2, 15.5], look: [0, 2.2, 0], fov: 36, spin: 0.1, fitWidth: 1.3 });
  const g = v.group;
  const NAMES = ["Life insurance", "Credit", "Event management", "Spa & medical", "Life & health"];
  const COUNTS = [6, 7, 9, 7, 8];
  const PLATFORM = tcolor("#f3edff", "#231a42"), DIM = tcolor("#efe7ff", "#2a1f50");
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 7, 0.4, 72), new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  platform.position.y = -0.2;
  g.add(platform, contactShadow(8, -0.39));
  const blockGeo = new RoundedBoxGeometry(1.5, 0.34, 1.5, 3, 0.08);
  const towers = NAMES.map((name, i) => {
    const a = (i / NAMES.length) * Math.PI * 2;
    const tg = new THREE.Group();
    tg.position.set(Math.sin(a) * 4.1, 0, Math.cos(a) * 4.1);
    tg.userData = { pick: i, rise: 0 };
    const blocks = [];
    for (let k = 0; k < COUNTS[i]; k++) {
      const m = new THREE.Mesh(blockGeo, slabMat(TONES[Math.min(4, Math.floor((k / COUNTS[i]) * 5))]));
      m.userData.pick = i;
      m.position.y = 0.17 + k * 0.4;
      tg.add(m);
      blocks.push(m);
    }
    tg.userData.blocks = blocks;
    g.add(tg);
    v.pick.push(tg);
    tg.userData.label = addLabel(v, name, "tower", () => tmpV.set(tg.position.x, tg.position.y + 0.7 + COUNTS[i] * 0.4 * tg.scale.y, tg.position.z).applyMatrix4(g.matrixWorld));
    return tg;
  });
  // twenty client blocks orbit above; a lead pipeline climbs the chosen tower
  const clients = new THREE.InstancedMesh(new RoundedBoxGeometry(0.42, 0.42, 0.42, 2, 0.06), new THREE.MeshStandardMaterial({ roughness: 0.45 }), 20);
  const CLIENT = tcolor("#cdb8ff", "#5a468f"), TEAL = tcolor("#0fa8a5", "#2cc9c4");
  g.add(clients);
  const leads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.3 }), 10);
  g.add(leads);
  const dummy = new THREE.Object3D();
  let sel = null;
  document.addEventListener("h3d:tower", (e) => { sel = e.detail.i; });
  v.onPick = (i) => { sel = sel === i ? null : i; emit("h3d:pick-tower", { i: sel }); };
  v.update = (dt, t, enter) => {
    if (!v.drag) {
      v.ry += v.vel; v.vel *= 0.92;
      if (sel === null) { if (!reduced) v.ry += dt * v.spin; }
      else if (Math.abs(v.vel) < 0.002) {
        // turn the platform so the chosen tower comes to the front (shortest way round)
        const want = -(sel / NAMES.length) * Math.PI * 2;
        let diff = (want - v.ry) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        v.ry += diff * Math.min(1, dt * 4);
      }
    }
    g.rotation.y = v.ry;
    g.rotation.x = v.rx;
    platform.material.color.copy(PLATFORM);
    towers.forEach((tg, i) => {
      const u = tg.userData;
      u.rise += ((sel === i ? 1 : 0) - u.rise) * Math.min(1, dt * 6);
      const grow = ease(enter * 1.6 - i * 0.12);
      tg.position.y = u.rise * 0.8;
      tg.scale.set(1, Math.max(0.001, grow) * (1 + u.rise * 0.25), 1);
      u.blocks.forEach((m) => m.material.color.copy(m.material.userData.base).lerp(DIM, sel !== null && sel !== i ? 0.55 : 0));
      u.label.show = grow;
      u.label.hot = sel === i;
    });
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2 + (reduced ? 0 : t * 0.25);
      dummy.position.set(Math.cos(a) * 7.8, 6.4 + Math.sin(a * 3 + t) * 0.35, Math.sin(a) * 7.8);
      dummy.rotation.set(t * 0.5 + k, t * 0.4, 0);
      dummy.scale.setScalar(ease(enter * 1.4 - 0.4) + 1e-4);
      dummy.updateMatrix();
      clients.setMatrixAt(k, dummy.matrix);
      clients.setColorAt(k, k % 5 === 0 ? TEAL : CLIENT);
    }
    clients.instanceMatrix.needsUpdate = true;
    clients.instanceColor.needsUpdate = true;
    const tg = sel !== null ? towers[sel] : null;
    for (let k = 0; k < 10; k++) {
      if (!tg) { dummy.scale.setScalar(1e-4); dummy.updateMatrix(); leads.setMatrixAt(k, dummy.matrix); continue; }
      const s = ((reduced ? 0.5 : t * 0.35) + k / 10) % 1;
      const h = COUNTS[sel] * 0.4 * tg.scale.y;
      const a = s * Math.PI * 4 + k;
      dummy.position.set(tg.position.x + Math.cos(a) * 1.25, tg.position.y + s * h + 0.2, tg.position.z + Math.sin(a) * 1.25);
      dummy.scale.setScalar(Math.sin(s * Math.PI) * 1.1 + 1e-4);
      dummy.updateMatrix();
      leads.setMatrixAt(k, dummy.matrix);
      leads.setColorAt(k, s > 0.8 ? TEAL : CLIENT);
    }
    leads.instanceMatrix.needsUpdate = true;
    if (leads.instanceColor) leads.instanceColor.needsUpdate = true;
  };
  return v;
}

/* ---------- start: build the views that exist, run one loop while any is on screen ---------- */
try {
  const make = { mepps: meppsView, layers: layersView, arc: arcView };
  document.querySelectorAll("[data-view]").forEach((el) => {
    const f = make[el.dataset.view];
    if (!f) return;
    f(el);
    el.classList.add("ready");
  });
} catch (e) {
  console.error(e);
}
if (views.length) {
  root.classList.add("h3d-live");
  const byEl = new Map(views.map((v) => [v.el, v]));
  let running = false, last = performance.now(), time = 0;
  const loop = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05); // the first frame can be stamped just before "last"
    last = now;
    time += dt;
    let any = false;
    views.forEach((v) => {
      if (!v.visible) return;
      any = true;
      v.enter = BUILT ? 1 : v.seen ? (reduced ? 1 : clamp((now - v.t0) / 1700)) : 0;
      v.update(dt, time, v.enter);
      v.renderer.render(v.scene, v.camera);
      v.group.updateMatrixWorld();
      placeLabels(v);
    });
    if (any) requestAnimationFrame(loop); else running = false;
  };
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const v = byEl.get(en.target);
      v.visible = en.isIntersecting;
      if (en.isIntersecting && en.intersectionRatio >= 0.3 && !v.seen) { v.seen = true; v.t0 = performance.now(); }
    });
    if (!running && views.some((v) => v.visible)) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  }, { threshold: [0, 0.3] });
  views.forEach((v) => io.observe(v.el));
}
