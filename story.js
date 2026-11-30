// Scroll-driven 3D story: the camera flies through one continuous world as you scroll.
// Chapters: intro cube cluster → career tunnel with three gates → MEPPS core →
// five team towers → rocket launch. Teal + violet on the site's deep violet-black.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

const sec = document.querySelector("[data-story]");
const canvas = sec.querySelector(".story-canvas");
const panels = [...sec.querySelectorAll(".story-panel")];
const railItems = [...sec.querySelectorAll(".story-rail li")];
const rail = sec.querySelector(".story-rail");
const hint = sec.querySelector(".story-hint");
const labelBox = sec.querySelector(".story-labels");
const steps = [...sec.querySelectorAll(".sp-steps li")];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const small = innerWidth < 768;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (t) => t * t * (3 - 2 * t);
const easeIn = (t) => t * t * t;
const rand = (a, b) => a + Math.random() * (b - a);

function staticMode() {
  sec.classList.add("static");
  sec.classList.remove("live");
}

if (reduce) staticMode();
else {
  try { init(); } catch (e) { console.error(e); staticMode(); }
}

function init() {
  const TEAL = new THREE.Color("#5fe3cf"), TEAL2 = new THREE.Color("#49c9b8");
  const LILAC = new THREE.Color("#b49cff"), VIOLET = new THREE.Color("#7b5cf0");
  const DEEP = new THREE.Color("#241a4a"), BG = new THREE.Color("#0e0a1c");

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.25 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new THREE.Scene();
  scene.background = BG;
  scene.fog = new THREE.FogExp2(BG, 0.026);
  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 420);

  scene.add(new THREE.AmbientLight("#6b5ca8", 0.7));
  const key = new THREE.DirectionalLight("#cfc6ff", 1.2); key.position.set(5, 8, 6); scene.add(key);

  const glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const darkMat = new THREE.MeshStandardMaterial({ color: DEEP, roughness: 0.45, metalness: 0.35 });
  const dummy = new THREE.Object3D();
  const tmpC = new THREE.Color();

  /* ---------- 1. Intro: cube cluster (a ring of cubes, camera flies through the hole) ---------- */
  const cluster = new THREE.Group(); scene.add(cluster);
  const CN = small ? 120 : 200;
  const cGlowMat = glowMat.clone();
  const cGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), cGlowMat, CN);
  const cDark = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.34, 0.34), darkMat, CN);
  let gi = 0, di = 0;
  const clusterSeeds = [];
  for (let i = 0; i < CN * 1.6; i++) {
    const u = Math.random() * Math.PI * 2, v = Math.random() * Math.PI * 2;
    const r = 1.05 * Math.sqrt(Math.random()), R = 2.8;
    const p = new THREE.Vector3((R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v) * 1.3);
    const s = rand(0.5, 1.35);
    const glow = Math.random() < 0.24;
    if (glow && gi >= CN) continue; if (!glow && di >= CN) continue;
    dummy.position.copy(p); dummy.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3)); dummy.scale.setScalar(s); dummy.updateMatrix();
    if (glow) { cGlow.setMatrixAt(gi, dummy.matrix); cGlow.setColorAt(gi, tmpC.copy(Math.random() < 0.7 ? TEAL : LILAC).multiplyScalar(rand(0.6, 1.4))); gi++; }
    else { cDark.setMatrixAt(di, dummy.matrix); di++; }
    clusterSeeds.push(p);
  }
  cGlow.count = gi; cDark.count = di;
  cluster.add(cGlow, cDark);
  const clusterLight = new THREE.PointLight(TEAL, 30, 18); cluster.add(clusterLight);

  /* ---------- 2. Career tunnel with three gates ---------- */
  const T0 = -14, T1 = -138, RING_STEP = 1.25, PER_RING = small ? 14 : 22;
  const rings = Math.floor((T0 - T1) / RING_STEP);
  const tGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glowMat, rings * PER_RING);
  const tDark = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), darkMat, rings * PER_RING);
  let tg = 0, td = 0;
  for (let k = 0; k < rings; k++) {
    const z = T0 - k * RING_STEP;
    for (let j = 0; j < PER_RING; j++) {
      const a = (j / PER_RING) * Math.PI * 2 + (k % 2) * (Math.PI / PER_RING);
      const r = 6 + rand(-0.4, 0.9);
      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, z + rand(-0.3, 0.3));
      dummy.rotation.set(0, 0, a);
      const glow = Math.random() < 0.07;
      dummy.scale.set(glow ? rand(0.12, 0.2) : rand(0.5, 1.4), glow ? rand(0.6, 1.6) : rand(0.5, 1.6), glow ? rand(0.8, 2.4) : rand(0.6, 1.2));
      dummy.updateMatrix();
      if (glow) { tGlow.setMatrixAt(tg, dummy.matrix); tGlow.setColorAt(tg, tmpC.copy(Math.random() < 0.6 ? TEAL2 : VIOLET).multiplyScalar(rand(0.7, 1.3))); tg++; }
      else { tDark.setMatrixAt(td++, dummy.matrix); }
    }
  }
  tGlow.count = tg; tDark.count = td;
  scene.add(tGlow, tDark);
  const GATES = [-42, -76, -110];
  const gates = GATES.map((z, i) => {
    const g = new THREE.Group(); g.position.z = z;
    const outer = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.05, 12, 160), new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false }));
    const inner = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.025, 8, 160), new THREE.MeshBasicMaterial({ color: LILAC, toneMapped: false, transparent: true, opacity: 0.8 }));
    // tick marks around the gate, like a dial
    const ticks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.35, 0.05), new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false }), 48);
    for (let t = 0; t < 48; t++) { const a = (t / 48) * Math.PI * 2; dummy.position.set(Math.cos(a) * 4.1, Math.sin(a) * 4.1, 0); dummy.rotation.set(0, 0, a + Math.PI / 2); dummy.scale.set(1, t % 4 ? 0.6 : 1.4, 1); dummy.updateMatrix(); ticks.setMatrixAt(t, dummy.matrix); }
    g.add(outer, inner, ticks);
    const l = new THREE.PointLight(i === 1 ? LILAC : TEAL, 18, 14); g.add(l);
    scene.add(g);
    return { g, outer, inner, ticks };
  });

  /* ---------- 3. MEPPS core: events stream in, split into rewards and deductions ---------- */
  const MZ = -166;
  const mepps = new THREE.Group(); mepps.position.set(0, 0, MZ); scene.add(mepps);
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 1), new THREE.MeshStandardMaterial({ color: "#1b3b3a", emissive: TEAL2, emissiveIntensity: 1.6, roughness: 0.3, metalness: 0.4, flatShading: true }));
  const coreWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), new THREE.MeshBasicMaterial({ color: LILAC, wireframe: true, toneMapped: false, transparent: true, opacity: 0.55 }));
  mepps.add(core, coreWire);
  const mRings = [2.4, 3.1, 3.8].map((r, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, i === 1 ? 0.045 : 0.025, 10, 180), new THREE.MeshBasicMaterial({ color: i === 1 ? TEAL : LILAC, toneMapped: false }));
    m.rotation.set(rand(0, 3), rand(0, 3), 0); mepps.add(m); return m;
  });
  mepps.add(new THREE.PointLight(TEAL, 40, 22));
  const PN = small ? 260 : 520;
  const pGeo = new THREE.BufferGeometry();
  const pPos = new Float32Array(PN * 3), pCol = new Float32Array(PN * 3);
  const parts = [];
  for (let i = 0; i < PN; i++) {
    const reward = Math.random() < 0.55;
    parts.push({ t: Math.random(), speed: rand(0.12, 0.22), sy: rand(-4, 4), sz: rand(-3, 3), ey: (reward ? 3.4 : -3.4) + rand(-0.9, 0.9), ez: rand(-1.5, 1.5) });
    tmpC.copy(reward ? TEAL : LILAC); pCol.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
  }
  pGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
  pGeo.setAttribute("color", new THREE.BufferAttribute(pCol, 3));
  const pts = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.13, vertexColors: true, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  mepps.add(pts);

  /* ---------- 4. Team towers ---------- */
  const TZ = -232;
  const floor = new THREE.GridHelper(80, 64, VIOLET, DEEP); floor.position.set(0, -3, TZ); floor.material.transparent = true; floor.material.opacity = 0.6; scene.add(floor);
  const TOWER_X = [-8, -4, 0, 4, 8], TOWER_N = [10, 13, 16, 19, 22], SLAB = 0.42;
  const towers = TOWER_X.map((x, i) => {
    const n = TOWER_N[i];
    const slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(2.2, SLAB * 0.82, 2.2), darkMat, n);
    const lines = new THREE.InstancedMesh(new THREE.BoxGeometry(2.26, 0.04, 2.26), glowMat, n);
    for (let s = 0; s < n; s++) {
      dummy.position.set(x, -3 + SLAB * (s + 0.5), TZ); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix();
      slabs.setMatrixAt(s, dummy.matrix);
      dummy.position.y = -3 + SLAB * (s + 1); dummy.updateMatrix(); lines.setMatrixAt(s, dummy.matrix);
      lines.setColorAt(s, tmpC.copy(i % 2 ? LILAC : TEAL).multiplyScalar(s % 3 === 0 ? 1.2 : 0.45));
    }
    slabs.count = 0; lines.count = 0;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.12, 2.3), new THREE.MeshBasicMaterial({ color: i % 2 ? LILAC : TEAL, toneMapped: false }));
    cap.position.set(x, -3, TZ);
    scene.add(slabs, lines, cap);
    return { slabs, lines, cap, n, x };
  });
  const towerLight = new THREE.PointLight(TEAL, 30, 30); towerLight.position.set(0, 6, TZ + 4); scene.add(towerLight);
  const towerLabels = ["Hiring", "Onboarding", "Attendance", "Performance", "Growth"].map((t) => {
    const el = document.createElement("span"); el.className = "st-label"; el.textContent = t; labelBox.appendChild(el); return el;
  });

  /* ---------- 5. Rocket launch ---------- */
  const RZ = -300;
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.8, 0.4, 48), darkMat); pad.position.set(0, -3.2, RZ); scene.add(pad);
  const padRing = new THREE.Mesh(new THREE.TorusGeometry(3.6, 0.04, 8, 120), new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false })); padRing.rotation.x = Math.PI / 2; padRing.position.set(0, -2.98, RZ); scene.add(padRing);
  const rocket = new THREE.Group(); scene.add(rocket);
  const hull = new THREE.MeshStandardMaterial({ color: "#e9e6f2", roughness: 0.35, metalness: 0.45 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 4.2, 40), hull); body.position.y = 2.1;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.5, 40), hull); nose.position.y = 4.95;
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.565, 0.565, 0.16, 40), new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false })); band.position.y = 3.3;
  const window_ = new THREE.Mesh(new THREE.CircleGeometry(0.16, 24), new THREE.MeshBasicMaterial({ color: LILAC, toneMapped: false })); window_.position.set(0, 3.8, 0.56);
  rocket.add(body, nose, band, window_);
  for (let f = 0; f < 3; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.1, 0.75), new THREE.MeshStandardMaterial({ color: "#7b5cf0", roughness: 0.4, metalness: 0.3 }));
    const a = (f / 3) * Math.PI * 2; fin.position.set(Math.sin(a) * 0.68, 0.45, Math.cos(a) * 0.68); fin.rotation.y = a; rocket.add(fin);
  }
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.42, 2.4, 24, 1, true), new THREE.MeshBasicMaterial({ color: TEAL, toneMapped: false, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
  flame.rotation.x = Math.PI; flame.position.y = -1.2; rocket.add(flame);
  const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.4, 16, 1, true), new THREE.MeshBasicMaterial({ color: "#ffffff", toneMapped: false, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  flameCore.rotation.x = Math.PI; flameCore.position.y = -0.7; rocket.add(flameCore);
  const rocketLight = new THREE.PointLight(TEAL, 0, 20); rocketLight.position.y = -1.5; rocket.add(rocketLight);
  const EN = small ? 160 : 320;
  const eGeo = new THREE.BufferGeometry(), ePos = new Float32Array(EN * 3);
  eGeo.setAttribute("position", new THREE.BufferAttribute(ePos, 3));
  const exhaust = new THREE.Points(eGeo, new THREE.PointsMaterial({ color: TEAL, size: 0.22, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  scene.add(exhaust);
  const ex = Array.from({ length: EN }, () => ({ life: Math.random(), vx: 0, vy: 0, vz: 0, x: 0, y: -100, z: RZ }));

  /* ---------- star dust along the whole path ---------- */
  const SN = small ? 900 : 1800, sPos = new Float32Array(SN * 3);
  for (let i = 0; i < SN; i++) sPos.set([rand(-45, 45), rand(-28, 34), rand(25, -340)], i * 3);
  const sGeo = new THREE.BufferGeometry(); sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  scene.add(new THREE.Points(sGeo, new THREE.PointsMaterial({ color: LILAC, size: 0.08, transparent: true, opacity: 0.7, depthWrite: false })));

  /* ---------- camera path (keyframes on scroll progress) ---------- */
  const K = [
    [0.0, [0, 0.4, 11], [0, 0, 0]],
    [0.09, [0, 0.2, 5.5], [0, 0, -10]],
    [0.17, [0, 0, -12], [0, 0, -40]],
    [0.27, [0.6, 0.3, -35], [0, 0, -60]],
    [0.36, [-0.6, -0.2, -69], [0, 0, -95]],
    [0.45, [0.4, 0.3, -103], [0, 0, -140]],
    [0.53, [0, 0.4, -151], [0, 0, MZ]],
    [0.63, [3.4, 1.3, -157], [0, 0, MZ]],
    [0.7, [12, 9, -203], [-6, 2.5, TZ]],
    [0.84, [-4, 6, -208], [-6.5, 4, TZ]],
    [0.9, [0, 0.4, -284], [0, 1.2, RZ]],
    [1.0, [0, -0.8, -287], [0, 14, RZ]],
  ];
  const posCurve = new THREE.CatmullRomCurve3(K.map((k) => new THREE.Vector3(...k[1])), false, "centripetal");
  const lookCurve = new THREE.CatmullRomCurve3(K.map((k) => new THREE.Vector3(...k[2])), false, "centripetal");
  const camAt = (p, outPos, outLook) => {
    let i = 0; while (i < K.length - 2 && p > K[i + 1][0]) i++;
    const t = clamp((p - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1);
    const u = (i + smooth(t)) / (K.length - 1);
    posCurve.getPoint(u, outPos); lookCurve.getPoint(u, outLook);
    // on tall phone screens the chapter card sits at the bottom: centre the towers and lift them above it
    if (innerWidth < innerHeight) { const tw = clamp(1 - Math.abs(p - 0.77) / 0.1, 0, 1); outLook.x += 6.5 * tw; outLook.y -= 9 * tw; }
  };

  /* ---------- post: bloom gives the glow ---------- */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), small ? 0.9 : 1.15, 0.6, 0.18);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const resize = () => {
    const w = sec.clientWidth || innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h; camera.fov = w < h ? 68 : 55; camera.updateProjectionMatrix();
  };
  resize(); addEventListener("resize", resize);

  /* ---------- scroll + pointer ---------- */
  let target = 0, prog = 0, mx = 0, my = 0, pmx = 0, pmy = 0, visible = true;
  const readScroll = () => {
    const r = sec.getBoundingClientRect();
    target = clamp(-r.top / Math.max(1, r.height - innerHeight), 0, 1);
  };
  // scroll position is read once per rendered frame (see frame), no scroll listener
  readScroll(); prog = target;
  // ?story=0.5 freezes the story at a point (for checking a chapter without scrolling)
  const pinQ = new URLSearchParams(location.search).get("story");
  const pin = pinQ === null ? null : clamp(parseFloat(pinQ) || 0, 0, 1);
  addEventListener("pointermove", (e) => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  new IntersectionObserver((es) => (visible = es[0].isIntersecting)).observe(sec);

  const win = (p, a, b, f = 0.025) => (p < a || p > b ? 0 : Math.min(smooth(clamp((p - a) / f, 0, 1)), smooth(clamp((b - p) / f, 0, 1))));
  const CH = [0, 0.17, 0.49, 0.66, 0.86];

  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), proj = new THREE.Vector3();
  const clock = new THREE.Clock();
  let elapsed = 0;

  function frame() {
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible || document.hidden) return;
    elapsed += dt;
    readScroll();
    prog += (target - prog) * Math.min(1, dt * 4.5);
    if (pin !== null) prog = pin;
    const p = prog;

    // camera
    camAt(p, camPos, camLook);
    pmx += (mx - pmx) * 0.05; pmy += (my - pmy) * 0.05;
    camera.position.copy(camPos).add(proj.set(pmx * 0.9, -pmy * 0.6, 0));
    camera.lookAt(camLook);

    // 1. cluster spins and breathes
    cluster.rotation.z = elapsed * 0.12 + p * 2;
    cluster.rotation.y = Math.sin(elapsed * 0.3) * 0.25;
    cluster.scale.setScalar(1 + Math.sin(elapsed * 1.2) * 0.02);
    // keep the cluster soft behind the headline, then let it blaze once the story starts
    const wake = clamp(p / 0.06, 0, 1);
    cGlowMat.color.setScalar(0.32 + 0.68 * wake);
    clusterLight.intensity = 10 + 20 * wake;

    // 2. gates turn, light up as the camera approaches
    gates.forEach((g, i) => {
      g.outer.rotation.z = elapsed * (i % 2 ? -0.4 : 0.4);
      g.ticks.rotation.z = -elapsed * 0.15;
      const near = clamp(1 - Math.abs(camera.position.z - GATES[i]) / 22, 0, 1);
      g.outer.scale.setScalar(1 + near * 0.08);
      g.inner.material.opacity = 0.3 + near * 0.7;
    });

    // 3. MEPPS: rings orbit, particles stream in and split
    core.rotation.y = elapsed * 0.4; core.rotation.x = elapsed * 0.2;
    coreWire.rotation.y = -elapsed * 0.3;
    mRings.forEach((m, i) => { m.rotation.x += dt * (0.2 + i * 0.12); m.rotation.y += dt * (0.15 - i * 0.05); });
    const pa = pGeo.attributes.position.array;
    for (let i = 0; i < PN; i++) {
      const q = parts[i];
      q.t = (q.t + dt * q.speed) % 1;
      if (q.t < 0.5) {
        const k = smooth(q.t / 0.5);
        pa[i * 3] = -17 + 17 * k; pa[i * 3 + 1] = q.sy * (1 - k); pa[i * 3 + 2] = q.sz * (1 - k);
      } else {
        const k = smooth((q.t - 0.5) / 0.5);
        pa[i * 3] = 17 * k; pa[i * 3 + 1] = q.ey * k; pa[i * 3 + 2] = q.ez * k;
      }
    }
    pGeo.attributes.position.needsUpdate = true;

    // 4. towers grow one after another
    towers.forEach((t, i) => {
      const g = clamp((p - (0.69 + i * 0.026)) / 0.1, 0, 1);
      const n = Math.round(smooth(g) * t.n);
      t.slabs.count = n; t.lines.count = n;
      t.cap.position.y = -3 + SLAB * n + 0.06;
      t.cap.visible = n > 0;
      // label follows the top of the tower
      const show = win(p, 0.69 + i * 0.026, 0.86, 0.02) * (n > 0 ? 1 : 0);
      proj.set(t.x, t.cap.position.y + 0.9, TZ).project(camera);
      const lab = towerLabels[i];
      lab.style.opacity = proj.z < 1 ? show : 0;
      lab.style.transform = `translate(${(proj.x * 0.5 + 0.5) * innerWidth}px, ${(-proj.y * 0.5 + 0.5) * innerHeight}px) translate(-50%, -100%)`;
    });

    // 5. rocket: idle on the pad, then lift-off
    const lp = clamp((p - 0.9) / 0.1, 0, 1);
    const lift = easeIn(lp) * 26;
    rocket.position.set(Math.sin(elapsed * 30) * 0.015 * lp, -3 + lift + 0.25, RZ);
    const ignite = clamp((p - 0.86) / 0.04, 0, 1);
    flame.scale.set(1, (0.4 + ignite * 0.8 + lp * 0.8) * (0.9 + Math.random() * 0.2), 1);
    flameCore.scale.set(1, (0.4 + ignite * 0.6 + lp * 0.6) * (0.9 + Math.random() * 0.2), 1);
    flame.material.opacity = 0.2 + ignite * 0.7;
    rocketLight.intensity = ignite * 30;
    const ea = eGeo.attributes.position.array;
    for (let i = 0; i < EN; i++) {
      const e = ex[i];
      e.life += dt * (0.8 + ignite);
      if (e.life >= 1) {
        e.life = 0; e.x = rocket.position.x + rand(-0.2, 0.2); e.y = rocket.position.y - 1.6; e.z = RZ + rand(-0.2, 0.2);
        const spread = lift < 1 ? 3.2 : 1.2;
        e.vx = rand(-spread, spread); e.vy = lift < 1 ? rand(-0.5, 0.6) : rand(-7, -4); e.vz = rand(-spread, spread);
      }
      e.x += e.vx * dt; e.y = Math.max(-2.9, e.y + e.vy * dt); e.z += e.vz * dt;
      ea[i * 3] = ignite > 0.02 ? e.x : 0; ea[i * 3 + 1] = ignite > 0.02 ? e.y : -200; ea[i * 3 + 2] = e.z;
    }
    eGeo.attributes.position.needsUpdate = true;

    // DOM: panels fade in/out by progress window
    panels.forEach((el) => {
      const a = Number(el.dataset.in), b = Number(el.dataset.out);
      const o = a < 0 ? (p > b ? 0 : smooth(clamp((b - p) / 0.04, 0, 1))) : win(p, a, b, 0.03);
      el.style.opacity = o;
      el.style.transform = `translateY(${(1 - o) * 24}px)`;
      el.style.pointerEvents = o > 0.5 ? "auto" : "none";
      el.style.visibility = o > 0.01 ? "visible" : "hidden";
    });
    const mp = clamp((p - 0.5) / 0.14, 0, 1);
    steps.forEach((s, i) => s.classList.toggle("on", mp > i / steps.length + 0.05));
    let ch = 0; CH.forEach((c, i) => { if (p >= c) ch = i; });
    railItems.forEach((li, i) => li.classList.toggle("on", i === ch));
    rail.style.opacity = clamp((p - 0.02) / 0.03, 0, 1);
    hint.style.opacity = 1 - clamp(p / 0.02, 0, 1);

    composer.render();
  }
  sec.classList.add("live");
  requestAnimationFrame(frame);
}
