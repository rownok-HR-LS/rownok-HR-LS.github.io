// Hands-on 3D: three small real-time scenes beside the tables (MEPPS network, five-layer stack, ARC towers).
// Each lives in its own [data-view] box with its own canvas, can be turned by dragging and clicked, builds
// itself when scrolled into view, and recolours with the theme. It talks to details.js through events:
//   in:  h3d:mepps {on}, h3d:play {kind, pts}, h3d:layer {i|null}, h3d:tower {i|null}
//   out: h3d:pick-node {id}, h3d:pick-layer {i}, h3d:pick-tower {i}
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { loadKit, kitGeo, glassMat, coinMat } from "./kit.js?v=202612020115";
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

/* ---------- 1 · MEPPS, cause and effect: four everyday moments (the action), then the reaction ---------- */
// The moments play in turn: a late check-in, a missed deadline, helping a teammate, a month on time.
// Breaches send a violet point and end in a closed dispute; good work sends a teal point and ends in a paid reward.
// Floating pieces, no boxes: a glass clock ticks to 9:05 while a figure walks in late (the action); then one
// point coin travels to the MEPPS sheet, the month-end calendar and finance, and a check closes the dispute
// (the reaction). It loops on its own; the step list beside it lights in sync and jumps the loop when picked.
function storyView(el) {
  const v = makeView(el, { pos: [0.6, 1.3, 14.2], look: [1.1, 0.1, 0], fov: 34, fitWidth: 2.6 });
  const g = v.group;
  const LOOP = 13;
  const PH = { tick: [0, 2.6], late: [2.6, 3.4], log: [3.4, 5.3], review: [5.3, 7.2], finance: [7.2, 9.1], closed: [9.1, 11], hold: [11, LOOP] };
  const ORDER = ["tick", "late", "log", "review", "finance", "closed", "hold"];
  const STEPS = ["log", "review", "finance", "closed"];
  const FLOOR = -1.75;

  const VIOLET = tcolor("#4914af", "#8a63f0"), LAV = tcolor("#e4d8ff", "#3a2d6e"), TEAL = tcolor("#0fa8a5", "#2cc9c4");
  const LATE = tcolor("#d9406f", "#ff6f98"), INK = tcolor("#351366", "#e4d9ff");
  const tinted = [];   // [material, colour] pairs re-applied every frame, so the theme switch is instant
  const glassList = [];
  const glass = (name, col, o = {}) => { const m = glassMat(KIT, name, { hq: false, glow: o.glow || [1.6, 2.4], dark: isDark(), ...o }); tinted.push([m, col]); glassList.push(m); return m; };
  const flat = (col, o = {}) => { const m = new THREE.MeshStandardMaterial({ roughness: 0.35, ...o }); tinted.push([m, col]); return m; };
  const paperGeo = () => kitGeo(KIT, "card", new RoundedBoxGeometry(1.1, 0.07, 0.75, 2, 0.03));
  const piece = (x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); p.userData.base = new THREE.Vector3(x, y, z); g.add(p); return p; };

  // the action: a glass clock and a figure walking in
  const clock = piece(-6.1, 0.55, 0);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(1.55, 1.55, 0.24, 64), flat(LAV, { roughness: 0.28, metalness: 0.05 }));
  face.rotation.x = Math.PI / 2;
  const rimMat = new THREE.MeshBasicMaterial();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.1, 16, 96), rimMat);
  clock.add(face, rim);
  for (let i = 0; i < 12; i++) {
    const t = new THREE.Mesh(new THREE.BoxGeometry(i % 3 ? 0.05 : 0.09, i % 3 ? 0.16 : 0.26, 0.04), flat(INK));
    const a = (i / 12) * Math.PI * 2;
    t.position.set(Math.sin(a) * 1.3, Math.cos(a) * 1.3, 0.14); t.rotation.z = -a;
    clock.add(t);
  }
  const hand = (len, w, z) => { const p = new THREE.Group(); const m = new THREE.Mesh(new THREE.BoxGeometry(w, len, 0.05), flat(INK)); m.position.y = len / 2 - 0.08; p.add(m); p.position.z = z; clock.add(p); return p; };
  const hourHand = hand(0.82, 0.1, 0.16), minHand = hand(1.18, 0.065, 0.2);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), flat(VIOLET)); cap.position.z = 0.24; clock.add(cap);
  clock.add(contactShadow(1.6, FLOOR - 0.55));

  const person = piece(-3.6, FLOOR + 0.9, 0.4);
  const fig = new THREE.Mesh(kitGeo(KIT, "person", new THREE.CapsuleGeometry(0.36, 0.9, 6, 14)), glass("person", VIOLET, { glowColor: "#b595ff" }));
  fig.scale.setScalar(1.1);
  person.add(fig, contactShadow(0.7, -0.98));

  // helped a teammate: a second figure and a heart that passes between them
  const mate = piece(-2.0, FLOOR + 0.9, 0.7);
  const mateFig = new THREE.Mesh(fig.geometry, glass("person", LAV, { glowColor: "#b595ff" }));
  mateFig.scale.setScalar(1.05);
  mate.add(mateFig, contactShadow(0.7, -0.98));
  const heartShape = new THREE.Shape();
  heartShape.moveTo(0, -0.42); heartShape.bezierCurveTo(-0.5, -0.05, -0.5, 0.32, -0.25, 0.36); heartShape.bezierCurveTo(-0.1, 0.38, 0, 0.27, 0, 0.18);
  heartShape.bezierCurveTo(0, 0.27, 0.1, 0.38, 0.25, 0.36); heartShape.bezierCurveTo(0.5, 0.32, 0.5, -0.05, 0, -0.42);
  const heartGeo = new THREE.ExtrudeGeometry(heartShape, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 4, curveSegments: 24 });
  heartGeo.center();
  const heartMat = new THREE.MeshStandardMaterial({ roughness: 0.3 });
  const heart = new THREE.Mesh(heartGeo, heartMat);
  g.add(heart);

  // missed deadline: a task card whose progress bar stalls and turns red
  const task = piece(-3.5, 0.15, 0.3);
  const taskCard = new THREE.Mesh(paperGeo(), glass("card", LAV, { glow: [1, 1.6] }));
  taskCard.scale.set(1.7, 1.7, 1.7); taskCard.rotation.x = Math.PI / 2;
  const barBg = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.05), flat(INK, { transparent: true, opacity: 0.18 }));
  barBg.position.set(0, -0.32, 0.12);
  const barMat = new THREE.MeshStandardMaterial({ roughness: 0.4 });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.07), barMat);
  bar.geometry.translate(0.75, 0, 0); bar.position.set(-0.75, -0.32, 0.13);
  task.add(taskCard, barBg, bar, contactShadow(1.1, FLOOR - 0.15));

  // a month on time: four weekly checks above the figure light one by one
  const weeks = [0, 1, 2, 3].map((i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 10, 32), new THREE.MeshBasicMaterial());
    m.position.set((i - 1.5) * 0.46, 1.55, 0.1);
    person.add(m);
    return m;
  });

  // the reaction: sheet, calendar, finance, check
  const sheet = piece(0.1, 0.3, 0);
  const paper = new THREE.Mesh(kitGeo(KIT, "card", new RoundedBoxGeometry(1.1, 0.07, 0.75, 2, 0.03)), glass("card", LAV, { glow: [1.2, 1.8] }));
  paper.scale.set(2.1, 2.1, 2.1); paper.rotation.x = Math.PI / 2;
  sheet.add(paper, contactShadow(1.3, FLOOR - 0.3));
  const stuck = new THREE.Mesh(kitGeo(KIT, "coin", new THREE.CylinderGeometry(0.2, 0.2, 0.09, 24)), coinMat(KIT, { dark: isDark() }));
  stuck.rotation.x = Math.PI / 2; stuck.position.set(0.72, -0.42, 0.12); stuck.scale.setScalar(1.9);
  sheet.add(stuck);

  const cal = piece(3.15, 0.75, -0.2);
  const calBody = new THREE.Mesh(new RoundedBoxGeometry(1.6, 1.6, 0.22, 4, 0.08), glass("block", LAV, { glow: [0.8, 1.2] }));
  const calTop = new THREE.Mesh(new RoundedBoxGeometry(1.6, 0.42, 0.26, 4, 0.08), flat(VIOLET));
  calTop.position.y = 0.6;
  const page = new THREE.Group(); page.position.set(0, 0.38, 0.13);
  const pageM = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.02), new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }));
  tinted.push([pageM.material, LAV]);
  pageM.position.y = -0.52; page.add(pageM);
  const rings = [-0.45, 0.45].map((x) => { const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 8, 24), flat(INK)); r.position.set(x, 0.82, 0); r.rotation.y = Math.PI / 2; return r; });
  cal.add(calBody, calTop, page, ...rings, contactShadow(1.2, FLOOR - 0.75));

  const fin = piece(5.95, -0.55, 0.1);
  const finCoins = [0, 1, 2].map((i) => { const c = new THREE.Mesh(kitGeo(KIT, "coin", new THREE.CylinderGeometry(0.2, 0.2, 0.09, 24)), coinMat(KIT, { dark: isDark() })); c.scale.setScalar(2.6); c.position.y = i * 0.25; tinted.push([c.material, i % 2 ? TEAL : VIOLET]); fin.add(c); return c; });
  fin.add(contactShadow(0.9, FLOOR + 0.55 - 0.02));

  const done = piece(8.55, 0.7, 0);
  const ringMat = new THREE.MeshBasicMaterial();
  const okRing = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.09, 16, 72), ringMat);
  const tick1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.14), ringMat), tick2 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.92, 0.14), ringMat);
  tick1.position.set(-0.22, -0.08, 0); tick1.rotation.z = 0.8; tick2.position.set(0.14, 0.06, 0); tick2.rotation.z = -0.65;
  done.add(okRing, tick1, tick2, contactShadow(0.9, FLOOR - 0.7));

  // the point that travels
  const token = new THREE.Mesh(kitGeo(KIT, "coin", new THREE.CylinderGeometry(0.2, 0.2, 0.09, 24)), coinMat(KIT, { dark: isDark() }));
  token.scale.setScalar(2.2);
  g.add(token);

  // labels
  const lab = (text, p, dy) => addLabel(v, text, "", () => tmpV.set(0, dy, 0).applyMatrix4(p.matrixWorld));
  const L = { clock: lab("10:08 · joined late", clock, 2.05), log: lab("MEPPS sheet", sheet, 1.55), review: lab("Month end", cal, 1.3), finance: lab("Finance", fin, 1.35), closed: lab("Closed", done, 1.25) };

  // the points ride on the travelling coin
  const ptsL = addLabel(v, "−4 points", "pts", () => tmpV.set(0, 0.7, 0).add(token.position).applyMatrix4(g.matrixWorld));
  // the four moments, from the live MEPPS rulebook in LofiHub (points public, rule codes kept internal)
  const CASES = {
    late: { bad: true, pts: "−4", from: [9, 58], to: [10, 8], label: "10:08 · joined late", t: "A meeting has started. <em>Someone joins late, without notice.</em>", s: "Joining a scheduled meeting or call late without notice: −4 points." },
    deadline: { bad: true, pts: "−5", from: [17, 30], to: [18, 0], label: "Deadline passed", t: "A deadline slips, <em>and nobody was told.</em>", s: "Missing a deadline without warning the team or the client first: −5 points." },
    helped: { bad: false, pts: "+5", from: [14, 5], to: [14, 20], label: "Covering a shift", t: "A colleague is out. <em>Someone covers their shift.</em>", s: "Covering a colleague's shift or workload at short notice: +5 points." },
    early: { bad: false, pts: "+3", from: [15, 0], to: [15, 40], label: "Delivered early", t: "Work delivered early, <em>approved with no revisions.</em>", s: "Delivering before the due date and being accepted first time: +3 points." },
  };
  const CASE_ORDER = Object.keys(CASES);
  const END = { bad: ["Dispute closed", "With one written set of rules, conflicts are settled fairly and consistently.", "Closed"], good: ["Reward paid", "Rewards paid out to the people who earned them.", "Paid"] };
  const caseBtns = [...document.querySelectorAll("[data-case]")];
  const actT = document.querySelector("[data-act-t]"), actS = document.querySelector("[data-act-s]");
  const endB = document.querySelector("[data-end-b]"), endS = document.querySelector("[data-end-s]");
  let cs = "late";
  const vis = { person: 1, mate: 0, task: 0, weeks: 0, heart: 0 };
  const setCase = (k) => {
    cs = k;
    const c = CASES[k], e = c.bad ? END.bad : END.good;
    caseBtns.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.case === k)));
    if (actT) actT.innerHTML = c.t;
    if (actS) actS.textContent = c.s;
    if (endB) endB.textContent = e[0];
    if (endS) endS.textContent = e[1];
    if (L.clock) L.clock.el.textContent = c.label;
    if (L.closed) L.closed.el.textContent = e[2];
    if (ptsL) { ptsL.el.textContent = c.pts + " points"; ptsL.el.classList.toggle("plus", !c.bad); }
  };
  caseBtns.forEach((b) => b.addEventListener("click", () => { setCase(b.dataset.case); lt = 0.01; lastPh = ""; }));

  // DOM sync: the action panel and the step list
  const actEl = document.querySelector("[data-act]");
  const stepEls = new Map([...document.querySelectorAll("[data-step]")].map((li) => [li.dataset.step, li]));
  let lt = BUILT || reduced ? 10.4 : 0, lastPh = "";
  const jump = (k) => { if (PH[k]) { lt = PH[k][0] + 0.01; v.idle = 0; } };
  stepEls.forEach((li, k) => {
    li.addEventListener("click", () => jump(k));
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); jump(k); } });
  });
  const sync = (ph) => {
    if (ph === lastPh) return;
    lastPh = ph;
    const at = ORDER.indexOf(ph);
    if (actEl) { actEl.classList.toggle("on", ph === "tick" || ph === "late"); actEl.classList.toggle("good", !CASES[cs].bad); }
    stepEls.forEach((li, k) => {
      const i = ORDER.indexOf(k);
      li.classList.toggle("on", i === at);
      li.classList.toggle("done", i < at);
    });
  };

  const A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), off = new THREE.Vector3();
  const at = (p, dy, dz, out) => out.copy(p.userData.base).add(off.set(0, dy, dz));
  const fly = (u, h) => { P.lerpVectors(A, B, u); P.y += Math.sin(u * Math.PI) * h; token.position.copy(P); };
  const pieces = [clock, person, sheet, cal, fin, done, mate, task];
  // two layouts: one long row on wide screens, a zig-zag down on narrow ones (phones)
  const LAYOUT = {
    wide: [[-6.1, 0.55, 0], [-3.6, FLOOR + 0.9, 0.4], [0.1, 0.3, 0], [3.15, 0.75, -0.2], [5.95, -0.55, 0.1], [8.55, 0.7, 0], [-2.1, FLOOR + 0.9, 0.8], [-3.4, 0.15, 0.3]],
    tall: [[-1.7, 3.5, 0], [1.9, 2.5, 0.4], [-1.9, 0.0, 0], [2.0, 0.3, -0.2], [-1.6, -3.3, 0.1], [2.0, -3.0, 0], [3.3, 2.4, 0.7], [1.9, 3.0, 0.3]],
  };
  let layout = "";
  const setLayout = (k) => { if (k === layout) return; layout = k; pieces.forEach((p, i) => p.userData.base.set(...LAYOUT[k][i])); };

  v.update = (dt, t, enter) => {
    const tall = v.w && v.w / v.h < 1.2;
    setLayout(tall ? "tall" : "wide");
    if (tall) { v.camera.position.set(0.1, 0.5, 19); v.camera.lookAt(0.1, 0.2, 0); }
    if (!reduced && !BUILT) { lt += dt; if (lt >= LOOP) { lt -= LOOP; setCase(CASE_ORDER[(CASE_ORDER.indexOf(cs) + 1) % CASE_ORDER.length]); } }
    const C = CASES[cs], bad = C.bad;
    // which action pieces this moment uses (eased, so switching moments morphs instead of popping)
    const want = { person: cs === "late" || cs === "helped" ? 1 : 0, mate: cs === "helped" ? 1 : 0, task: cs === "deadline" || cs === "early" ? 1 : 0, weeks: 0, heart: cs === "helped" ? 1 : 0 };
    Object.keys(vis).forEach((k) => { vis[k] += (want[k] - vis[k]) * Math.min(1, dt * 6); });
    const ph = ORDER.find((k) => lt >= PH[k][0] && lt < PH[k][1]) || "hold";
    const pr = (k) => clamp((lt - PH[k][0]) / (PH[k][1] - PH[k][0]));
    sync(ph);
    tinted.forEach(([m, c]) => m.color.copy(c));
    const dk = isDark() ? 1 : 0;
    glassList.forEach((m) => { m.emissiveIntensity = m.userData.glow[dk]; });

    // the whole set drifts a little; drag still turns it
    if (!v.drag) { v.ry += v.vel; v.vel *= 0.92; v.ry *= 0.985; }
    g.rotation.y = v.ry + Math.sin(t * 0.21) * 0.07;
    g.rotation.x = v.rx * 0.5;
    pieces.forEach((p, k) => {
      const e = ease(enter * 1.7 - k * 0.09);
      const b = p.userData.base;
      p.position.set(b.x, b.y + Math.sin(t * 0.8 + k * 1.3) * 0.12 - (1 - e) * 2, b.z);
      if (p !== person && p !== mate) p.rotation.y = Math.sin(t * 0.45 + k) * 0.16;
      p.scale.setScalar((0.6 + 0.4 * e) * Math.max(1e-4, p === person ? vis.person : p === mate ? vis.mate : p === task ? vis.task : 1));
    });

    // the action: the clock runs up to the moment
    const m0 = C.from[0] * 60 + C.from[1], m1 = C.to[0] * 60 + C.to[1];
    const now = lerp(m0, m1, smooth(0, 1, Math.min(1, lt / PH.tick[1])));
    minHand.rotation.z = -((now % 60) / 60) * Math.PI * 2;
    hourHand.rotation.z = -(((now / 60) % 12) / 12) * Math.PI * 2;
    const walk = Math.min(1, lt / (PH.late[1]));
    const pb = person.userData.base;
    person.position.x = lerp(pb.x - 6, pb.x, smooth(0, 1, walk));
    person.position.y = pb.y + Math.abs(Math.sin(walk * Math.PI * 6)) * 0.1 * (1 - walk);
    const lateOn = lt >= PH.late[0] ? Math.max(0, 1 - (lt - PH.late[0]) / 1.4) : 0;
    rimMat.color.copy(lt >= PH.late[0] && lt < PH.log[1] ? (bad ? LATE : TEAL) : VIOLET).multiplyScalar(1 + lateOn * 0.6);
    clock.scale.multiplyScalar(1 + lateOn * 0.08 * Math.sin(lateOn * Math.PI));
    L.clock.hot = ph === "tick" || ph === "late";

    // helped: the heart passes from the figure to the teammate
    const hp = smooth(1.4, 3.1, lt);
    A.copy(person.position); A.y += 1.3; B.copy(mate.position); B.y += 1.3;
    heart.position.lerpVectors(A, B, hp); heart.position.y += Math.sin(hp * Math.PI) * 0.7;
    heart.rotation.set(0, t * 1.4, 0);
    heart.scale.setScalar(Math.max(1e-4, vis.heart * (lt < PH.log[0] ? 1 : 1 - smooth(PH.log[0], PH.log[0] + 0.4, lt))));
    heartMat.color.copy(TEAL); heartMat.emissive.copy(TEAL).multiplyScalar(0.35);
    // deadline: the bar fills, stalls short of the end, turns red when time is up
    const early = cs === "early";
    bar.scale.x = Math.max(0.02, (early ? 1 : 0.72) * smooth(0, early ? 0.7 : 0.85, Math.min(1, lt / PH.tick[1])));
    barMat.color.copy(lt >= PH.late[0] ? (early ? TEAL : LATE) : VIOLET);
    // on time: a check for each week of the month
    weeks.forEach((w, i) => { const on = lt > 0.45 + i * 0.5 ? 1 : 0; w.material.color.copy(on ? TEAL : LAV).multiplyScalar(on ? 1.3 : 1); w.scale.setScalar(Math.max(1e-4, vis.weeks * (1 + on * 0.15))); });

    // the reaction: one point coin travels the chain (violet for a breach, teal for a reward)
    const src = () => (cs === "deadline" || cs === "early" ? P.copy(task.position).setY(task.position.y + 1.1) : P.copy(person.position).setY(person.position.y + 1.4));
    token.material.color.copy(bad ? VIOLET : TEAL); stuck.material.color.copy(bad ? VIOLET : TEAL);
    let show = 1;
    if (ph === "tick") show = 0;
    else if (ph === "late") { token.position.copy(src()); token.position.y += pr("late") * 0.4; }
    else if (ph === "log") { A.copy(src()); A.y += 0.4; at(sheet, 0.2, 0.35, B); fly(smooth(0, 1, pr("log") * 1.3), 1.4); }
    else if (ph === "review") { at(sheet, 0.2, 0.35, A); at(cal, 0.1, 0.35, B); fly(smooth(0, 1, pr("review") * 1.3), 1.1); }
    else if (ph === "finance") { at(cal, 0.1, 0.35, A); at(fin, 1.05, 0.1, B); fly(smooth(0, 1, pr("finance") * 1.3), 1.2); }
    else { at(fin, 0.8 + Math.sin(t * 0.8 + 4 * 1.3) * 0.12, 0.1, B); token.position.copy(B); }
    token.rotation.set(Math.PI / 2, 0, t * 2);
    if (ph === "finance" || ph === "closed" || ph === "hold") token.rotation.set(0, t * 0.6, 0);
    token.scale.setScalar(show ? 2.2 : 0.0001);

    // each stop answers when the point arrives
    const near = (k) => ph === k ? smooth(0.5, 0.75, pr(k)) : ORDER.indexOf(ph) > ORDER.indexOf(k) ? 1 : 0;
    stuck.visible = near("log") > 0.5 && ph !== "tick" && ph !== "late";
    paper.material.emissiveIntensity = paper.material.userData.glow[dk] * (0.6 + 1.6 * (ph === "log" ? near("log") : 0.3));
    page.rotation.x = ph === "review" ? -Math.PI * smooth(0.55, 0.9, pr("review")) : 0;
    finCoins.forEach((c, i) => { c.position.y = i * 0.25 + (ph === "finance" ? Math.sin(pr("finance") * Math.PI * 2 + i) * 0.05 : 0); });
    const ok = near("closed");
    ringMat.color.copy(TEAL).multiplyScalar(0.4 + 1.2 * ok);
    done.scale.multiplyScalar(0.55 + 0.45 * (ph === "closed" ? backOut(Math.min(1, pr("closed") * 2.2)) : ok));
    L.log.hot = ph === "log"; L.review.hot = ph === "review"; L.finance.hot = ph === "finance"; L.closed.hot = ph === "closed" || ph === "hold";
    Object.values(L).forEach((l) => { l.show = ease(enter * 1.5 - 0.3); });
    ptsL.show = show && ph !== "hold" ? ease(enter * 1.5 - 0.3) : 0;
  };
  return v;
}
const backOut = (t) => { const c1 = 1.70158, c3 = c1 + 1, u = t - 1; return 1 + c3 * u * u * u + c1 * u * u; };
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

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
  const make = { mepps: storyView, layers: layersView, arc: arcView };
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
