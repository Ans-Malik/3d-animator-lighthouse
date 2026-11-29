// NEW 15 s film: "A lonely lighthouse at dawn; camera slowly pulls back; sunrise warming the sea; it 'clicks on'."
// Same 3D-Animator contract: window.total + window.renderAt(t,n); EVERYTHING a pure function of t.
// No Date.now, no Math.random (hash()), no carried-over state. Real scale (metres). Beveled primitives.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { W, H, clamp, lerp, seg, smooth, easeOut, easeInOut, backOut, spring, halton, hash } from './lib.js';
import { setStyle } from './styles.js';

export const total = 15;
const SHUTTER = 0.5 / 30;          // 180-degree shutter
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------- renderer: linear HDR, grade once ----------
const stage = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas: stage, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const accum = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false });

// ---------- set (metres) ----------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a0e1a);            // pre-dawn sky
scene.fog = new THREE.Fog(0x2a1428, 8, 40);
const mat = (color, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function add(geo, material, x, y, z, parent = scene) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }
const boxG = (w, h, d) => new THREE.BoxGeometry(w, h, d);

// sea + rock shore
const sea = add(new THREE.PlaneGeometry(60, 60), mat(0x0b1a26, 0.35, 0.2), 0, -0.02, 0); sea.rotation.x = -Math.PI / 2; sea.castShadow = false;
const shore = add(new THREE.BoxGeometry(60, 1.2, 8), mat(0x1a1612, 0.95), 0, -0.4, 5.5); shore.castShadow = false; shore.receiveShadow = true;
// a few rocks (beveled boxes + spheres, deterministic via hash)
for (let i = 0; i < 14; i++) {
  const r = 0.15 + 0.5 * hash(i + 1);
  const x = -3 + 6 * hash(i + 11), z = 4.2 + 1.2 * hash(i + 21);
  add(new THREE.DodecahedronGeometry(r, 0), mat(0x201a16, 0.95), x, r * 0.4, z);
}

// lighthouse (lathe tower + red band + lamp room + gallery + railing), pivot at shore
const light = new THREE.Group(); light.name = 'lighthouse'; light.position.set(0, 0, 3.4); scene.add(light);
const towerProfile = [];
for (let i = 0; i <= 10; i++) { const t = i / 10; towerProfile.push(new THREE.Vector2(0.55 - 0.18 * t, 4.2 * t)); }
const tower = new THREE.Mesh(new THREE.LatheGeometry(towerProfile, 48), mat(0xf3efe6, 0.6)); tower.castShadow = tower.receiveShadow = true; light.add(tower);
add(new THREE.CylinderGeometry(0.42, 0.42, 0.22, 32), mat(0xa83232, 0.55), 0, 1.55, 0, light);       // red band
add(new THREE.CylinderGeometry(0.62, 0.5, 0.12, 32), mat(0x2a2a2e, 0.5, 0.4), 0, 4.15, 0, light);   // gallery deck
add(new THREE.CylinderGeometry(0.48, 0.48, 0.62, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xcfe0e8, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), 0, 4.5, 0, light); // glass lamp room
add(new THREE.CylinderGeometry(0.62, 0.5, 0.12, 32), mat(0x2a2a2e, 0.5, 0.4), 0, 4.82, 0, light);   // top cap base
add(new THREE.ConeGeometry(0.55, 0.45, 32), mat(0x3a2a24, 0.6), 0, 5.18, 0, light);                 // roof
// railing posts
for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; add(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), mat(0x2a2a2e, 0.4, 0.5), Math.cos(a) * 0.55, 4.27, Math.sin(a) * 0.55, light); }
// small door + base
add(boxG(0.18, 0.34, 0.05), mat(0x3a2a22, 0.7), 0, 0.17, 0.5, light);

// lantern (visible practical): bulb above 1 + a small spot
const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), bulbMat); bulb.position.set(0, 4.5, 0); light.add(bulb);
const FOCUS = V(0, 4.5, 3.4);                                                                       // lantern world point (focus)
const lampLight = new THREE.SpotLight(0xffe6b0, 0, 12, 0.6, 0.7, 1.5); lampLight.position.copy(FOCUS); lampLight.target.position.set(0, 0, 6); scene.add(lampLight, lampLight.target);
lampLight.castShadow = true; lampLight.shadow.mapSize.set(1024, 1024); lampLight.shadow.bias = -0.0005;

// dawn sky + sunrise (key light) + soft cool sky fill
const SUN_AT = V(0, 1.0, 3.4);
const sun = new THREE.DirectionalLight(0xffc285, 1.0); sun.target.position.copy(SUN_AT); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 0.5, far: 30 }); sun.shadow.bias = -0.0004;
const sky = new THREE.DirectionalLight(0x9db8ff, 0.35); sky.target.position.set(0, 1, 3); scene.add(sky, sky.target);
sky.castShadow = true; sky.shadow.mapSize.set(1024, 1024); Object.assign(sky.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 30 }); sky.shadow.bias = -0.0006;
scene.add(new THREE.AmbientLight(0x30303a, 0.12));
// sunrise horizon glow
const horizon = add(new THREE.PlaneGeometry(60, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 0.55, 0.5) }), 0, 2.0, -18); horizon.rotation.x = 0; horizon.castShadow = false; horizon.receiveShadow = false;

// sea spray dust in the light
const DUST = 240, dustPos = new Float32Array(DUST * 3), dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: new THREE.Color(1.4, 1.2, 1.0), size: 0.006, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(dust);

// ---------- lamp "clicks on" ----------
const lampOn = (t) => (t < 1.2 ? 0 : t < 1.32 ? (Math.floor(t * 60) % 2) * 0.6 : t < 1.4 ? 0.2 : smooth(seg(t, 1.4, 1.55)));   // flicker, then on (1.2s + click sound)
function pose(t) {
  const on = lampOn(t);
  lampLight.intensity = 14 * on; bulbMat.color.setScalar(0.1 + 6 * on);
  // sunrise: warm key rises slowly + sky lifts; horizon brightens
  const rise = easeInOut(seg(t, 0, total));
  sun.intensity = 1.0 + 3.0 * rise; sun.color.setHSL(0.07 + 0.01 * rise, 0.7, 0.6 + 0.1 * rise);
  sky.intensity = 0.35 + 0.15 * rise;
  scene.background.setHSL(0.78, 0.45 - 0.2 * rise, 0.10 + 0.06 * rise);
  scene.fog.color.setHSL(0.8, 0.4, 0.16 + 0.05 * rise);
  // tiny secondary motion
  for (let i = 0; i < DUST; i++) {
    const a = hash(i) * 6.28, s = 0.1 + 0.15 * hash(i + 99), dir = hash(i + 5) < 0.33 ? -1 : 1;
    dustPos[i * 3] = -4 + 8 * hash(i + 1) + 0.02 * Math.sin(t * s + a);
    dustPos[i * 3 + 1] = 0.1 + 3 * hash(i + 2) + ((dir * t * 0.02 * (0.5 + hash(i + 3))) % 0.3);
    dustPos[i * 3 + 2] = 2 + 4 * hash(i + 4) + 0.02 * Math.cos(t * s * 0.8 + a);
  }
  dustGeo.attributes.position.needsUpdate = true;
}

// ---------- camera: ONE lens, ONE Bezier rail, ONE eased value; slow PULL-BACK ending on the lantern ----------
const camera = new THREE.PerspectiveCamera(38, W / H, 0.02, 60);
const RAIL = new THREE.CubicBezierCurve3(V(1.4, 1.1, 7.8), V(0.9, 0.9, 6.2), V(0.4, 0.7, 5.2), V(1.2, 1.4, 9.5));   // start close on lantern, pull back
const LOOK_A = V(0, 2.2, 3.4), LOOK_B = V(0, 1.6, 3.4);
const eye = V(0, 0, 0), look = V(0, 0, 0), right = V(0, 0, 0), up = V(0, 0, 0);
function shoot(t, k, n) {
  const p = easeInOut(seg(t, 0.4, total - 0.5));
  RAIL.getPoint(p, eye); look.copy(LOOK_A).lerp(LOOK_B, p);
  camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(look); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
  if (n === 1) return;
  const F = eye.distanceTo(FOCUS), lens = lerp(0.009, 0.004, p);
  const a = Math.sqrt(halton(k + 1, 2)) * lens, b = halton(k + 1, 3) * Math.PI * 2, lx = Math.cos(b) * a, ly = Math.sin(b) * a;
  right.setFromMatrixColumn(camera.matrixWorld, 0); up.setFromMatrixColumn(camera.matrixWorld, 1);
  camera.position.addScaledVector(right, lx).addScaledVector(up, ly); camera.updateMatrixWorld();
  const e = camera.projectionMatrix.elements, jx = halton(k + 1, 5) - 0.5, jy = halton(k + 1, 7) - 0.5;
  e[8] += -e[0] * lx / F + 2 * jx / W; e[9] += -e[5] * ly / F + 2 * jy / H;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
function jitterLights(k, n) {
  const s = n > 1 ? 0.18 : 0;
  const base = V(-3, 2.0, 1.4);   // sunrise key from the sea side
  sun.position.set(base.x + (halton(k + 1, 11) - 0.5) * s, base.y + (halton(k + 1, 13) - 0.5) * s, base.z + (halton(k + 1, 17) - 0.5) * s);
  const h1 = n > 1 ? halton(k + 1, 19) : 0.5, h2 = n > 1 ? halton(k + 1, 23) : 0.3, phi = h2 * Math.PI * 2, c = Math.sqrt(h1), r = Math.sqrt(1 - h1);
  sky.position.set(Math.cos(phi) * r * 4, c * 4 + 0.3, Math.sin(phi) * r * 4 + 3.0);
  lampLight.position.copy(FOCUS); const j = n > 1 ? 0.02 : 0; lampLight.position.x += (halton(k + 1, 29) - 0.5) * j; lampLight.position.z += (halton(k + 1, 31) - 0.5) * j;
}

// ---------- captions (word-by-word, pure function of t) ----------
const CAPTIONS = [['A', 1.0], ['light', 1.18], ['in', 1.36], ['the', 1.52], ['dark.', 1.7], ['Still', 9.6], ['here.', 9.85]];
const capCanvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), cg = capCanvas.getContext('2d');
const capTex = new THREE.CanvasTexture(capCanvas); capTex.colorSpace = THREE.SRGBColorSpace;
function drawCaption(t) {
  cg.clearRect(0, 0, W, H); cg.font = '800 64px -apple-system, "Segoe UI", Helvetica, Arial, sans-serif'; cg.textBaseline = 'middle';
  const line = CAPTIONS.map((w) => w[0]).join(' '); let x = W / 2 - cg.measureText(line).width / 2;
  for (const [w, at] of CAPTIONS) {
    const k = seg(t, at - 0.03, at + 0.09);
    if (k > 0) { cg.globalAlpha = k; cg.shadowColor = 'rgba(0,0,0,.85)'; cg.shadowBlur = 16; cg.fillStyle = '#fff'; cg.fillText(w, x, 940 + 14 * (1 - backOut(k))); }
    x += cg.measureText(w + ' ').width;
  }
  cg.globalAlpha = 1; cg.shadowBlur = 0; capTex.needsUpdate = true;
}

// ---------- post ----------
const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const addPass = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, w: { value: 1 } }, vertexShader: vert,
  fragmentShader: 'uniform sampler2D tex; uniform float w; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tex, vUv).rgb * w, 1.0); }',
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true }));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.2, 0.4, 0.9);
const grade = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tex: { value: accum.texture }, cap: { value: capTex }, seed: { value: 0 }, exposure: { value: 1 }, graphic: { value: 0 } }, vertexShader: vert,
  fragmentShader: `uniform sampler2D tex, cap; uniform float seed, exposure, graphic; varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + seed) * 43758.5453); }
    vec3 aces(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
    void main() {
      vec2 d = vUv - 0.5; float ca = dot(d, d) * 0.008;
      vec3 c = vec3(texture2D(tex, vUv + d * ca).r, texture2D(tex, vUv).g, texture2D(tex, vUv - d * ca).b) * exposure;
      c = mix(aces(c), c / max(1.0, max(c.r, max(c.g, c.b))), graphic);
      c *= mix(1.0, 0.6, smoothstep(0.35, 0.95, length(d * vec2(1.0, 0.8)) * 1.45));
      c = srgb(c);
      c += (h(vUv * 1000.0) - 0.5) * 0.03 * (1.0 - 0.55 * dot(c, vec3(0.33)));
      vec4 k = texture2D(cap, vUv); c = c * (1.0 - k.a) + k.rgb;
      gl_FragColor = vec4(c, 1.0); }`, depthTest: false, depthWrite: false }));

setStyle('lit', { scene, key: sun, fill: sky, bloom, renderer, grade: grade.material.uniforms, neonAt: V(0.52, 2.0, -0.88), mix: { lighthouse: 'lit' } });

export function renderAt(t, n = 1) {
  drawCaption(t);
  renderer.setRenderTarget(accum); renderer.setClearColor(0x000000, 1); renderer.clear();
  for (let k = 0; k < n; k++) {
    const ts = n === 1 ? t : t + ((k + 0.5) / n - 0.5) * SHUTTER;
    pose(ts); shoot(ts, k, n); jitterLights(k, n);
    renderer.setRenderTarget(rt); renderer.render(scene, camera);
    addPass.material.uniforms.tex.value = rt.texture; addPass.material.uniforms.w.value = 1 / n;
    renderer.setRenderTarget(accum); renderer.autoClear = false; addPass.render(renderer); renderer.autoClear = true;
  }
  bloom.render(renderer, accum, accum, 0, false);
  grade.material.uniforms.seed.value = (t * 30) % 97;
  grade.material.uniforms.exposure.value = 0.9 * smooth(seg(t, 0, 0.35)) * (1 - smooth(seg(t, total - 0.25, total)));
  renderer.setRenderTarget(null); grade.render(renderer);
}
window.renderAt = renderAt; window.total = total;
