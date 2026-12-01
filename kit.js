// The Blender kit (scripts/blender/build_kit.py → models/kit.glb): crafted geometry for every piece the
// site draws, each with two maps baked in Blender: ambient occlusion (soft shadow in grooves and corners)
// and a glow mask (convex edges, tower windows, indicator dots, card lines). Both 3D scripts share one load.
// If the file can't load in time, kit is null and the scripts keep their simple procedural shapes.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const URL_ = new URL("models/kit.glb?v=202612020115", import.meta.url).href;
let pending = null;
export function loadKit(timeout = 3500) {
  if (!pending) {
    const load = new GLTFLoader().loadAsync(URL_).then((gltf) => {
      const geo = {}, ao = {}, glow = {};
      const data = (t) => { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t; };
      gltf.scene.traverse((o) => {
        if (!o.isMesh) return;
        geo[o.name] = o.geometry;
        if (o.material && o.material.map) ao[o.name] = data(o.material.map);
        if (o.material && o.material.emissiveMap) glow[o.name] = data(o.material.emissiveMap);
      });
      return { geo, ao, glow };
    });
    pending = Promise.race([load, new Promise((r) => setTimeout(() => r(null), timeout))]).catch((e) => { console.warn("kit", e); return null; });
  }
  return pending;
}

export const kitGeo = (kit, name, fallback) => (kit && kit.geo[name]) || fallback;

// a material for a kit piece: the given one, cloned, with that piece's baked occlusion
export function kitMat(kit, name, mat, intensity = 1) {
  const t = kit && kit.ao[name];
  if (!t) return mat;
  const m = mat.clone();
  m.aoMap = t;
  m.aoMapIntensity = intensity;
  return m;
}

// frosted violet glass with violet light along its edges (the baked glow mask).
// hq: real transmission (light through the glass); otherwise a translucent acrylic look for slower devices.
// glow: [light-theme, dark-theme] emissive strength; the 3D scripts switch it with the theme.
export function glassMat(kit, name, { hq = true, color = "#ffffff", glowColor = "#9a6bff", glow = [3.2, 2.8], thickness = 0.8, roughness = 0.3, trans = 0.72, dark = false } = {}) {
  const m = new THREE.MeshPhysicalMaterial({
    color, roughness, metalness: 0, ior: 1.45,
    transmission: hq ? trans : 0, thickness,   // part transmission: the piece keeps its own violet
    sheen: 0.6, sheenColor: new THREE.Color("#c4a8ff"), sheenRoughness: 0.55,
    attenuationColor: new THREE.Color("#7b4cf2"), attenuationDistance: 2.4,
    clearcoat: 1, clearcoatRoughness: 0.08, specularIntensity: 1, envMapIntensity: 1.25,
    transparent: !hq, opacity: hq ? 1 : 0.9,
    emissive: new THREE.Color(glowColor),
  });
  const ao = kit && kit.ao[name], gm = kit && kit.glow[name];
  if (ao) { m.aoMap = ao; m.aoMapIntensity = 1; }
  if (gm) m.emissiveMap = gm;
  m.userData.glow = gm ? glow : [0, 0];
  m.emissiveIntensity = m.userData.glow[dark ? 1 : 0];
  return m;
}

// glossy minted coin: metal-ish body, a lit rim from the glow mask
export function coinMat(kit, { glow = [1.4, 1.6], dark = false } = {}) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.22, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.06, emissive: new THREE.Color("#ffffff") });
  if (kit && kit.ao.coin) { m.aoMap = kit.ao.coin; }
  if (kit && kit.glow.coin) m.emissiveMap = kit.glow.coin;
  m.userData.glow = kit && kit.glow.coin ? glow : [0, 0];
  m.emissiveIntensity = m.userData.glow[dark ? 1 : 0];
  return m;
}

// neon light (rings, links, sparks): unlit, brighter than white so the bloom pass picks it up.
// userData.neon keeps the theme recolouring away from it.
export function neonMat(hex, k = 2.6, extra = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), ...extra });
  m.userData.neon = true;
  return m;
}
