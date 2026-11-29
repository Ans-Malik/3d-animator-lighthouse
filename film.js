// 15 s film: "A lonely lighthouse at dawn; camera slowly pulls back; sunrise warms the sea; it 'clicks on'."
// Pure function of t: window.total + window.renderAt(t, n). No Date.now, no Math.random (hash()), no carried state.
// Real scale (metres). Kit renderer + sub-frame loop + one grade, as the 3D-Animator skill requires.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { W, H, seg, smooth, easeInOut, backOut, halton, hash, lerp } from './lib.js';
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
scene.background = new THREE.Color(0x0a0a14);
scene.fog = new THREE.Fog(0x6a4a5a, 25, 60);
const mat = (color, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
function add(geo, material, x, y, z, parent = scene) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; }

// ---------- dawn sky dome: one gradient + a sun glow, no flat bands ----------
const skyU = {
  top: { value: new THREE.Color(0x141a3a) },
  mid: { value: new THREE.Color(0x5a2a4a) },
  bot: { value: new THREE.Color(0xd08a5a) },
  sunDir: { value: V(-0.60, 0.07, -0.80).normalize() },
  sunCol: { value: new THREE.Color(1.6, 0.75, 0.4) },
  glow: { value: 0 },
};
const skyDome = new THREE.Mesh(new THREE.SphereGeometry(45, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthTest: false, depthWrite: false, uniforms: skyU,
  vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform vec3 top, mid, bot, sunCol; uniform vec3 sunDir; uniform float glow; varying vec3 vDir;
    void main() {
      float h = clamp(vDir.y, -0.05, 1.0);
      vec3 c = mix(bot, mid, smoothstep(0.0, 0.18, h));
      c = mix(c, top, smoothstep(0.16, 0.70, h));
      float d = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
      c += sunCol * pow(d, 96.0) * (0.15 + 0.55 * glow);
      c += sunCol * pow(d, 12.0) * 0.035 * (0.30 + glow);
      gl_FragColor = vec4(c, 1.0);
    }`,
}));
skyDome.renderOrder = -10; skyDome.frustumCulled = false; scene.add(skyDome);

// ---------- sea + island + rocks ----------
const sea = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x07131c, roughness: 0.34, metalness: 0.28 }));
sea.rotation.x = -Math.PI / 2; sea.position.y = -0.03; sea.receiveShadow = true; scene.add(sea);
// small rock island (the camera stays over the sea, never over a long shore)
const island = add(new THREE.CylinderGeometry(3.0, 3.6, 1.6, 24), mat(0x1e1813, 0.95), 0, -0.30, 3.4); island.castShadow = false;
for (let i = 0; i < 10; i++) {
  const r = 0.14 + 0.34 * hash(i + 1), a = (i / 10) * Math.PI * 2 + 0.3, rad = 2.35 + 0.55 * hash(i + 11);
  add(new THREE.DodecahedronGeometry(r, 0), mat(0x332a22, 0.95), Math.cos(a) * rad, 0.50 + r * 0.42, 3.4 + Math.sin(a) * rad);
}
// soft contact patch so the tower sits on the rock
const contactCanvas = document.createElement('canvas'); contactCanvas.width = contactCanvas.height = 128;
const cc = contactCanvas.getContext('2d');
const cgrad = cc.createRadialGradient(64, 64, 8, 64, 64, 64);
cgrad.addColorStop(0, 'rgba(0,0,0,0.65)'); cgrad.addColorStop(0.6, 'rgba(0,0,0,0.35)'); cgrad.addColorStop(1, 'rgba(0,0,0,0)');
cc.fillStyle = cgrad; cc.fillRect(0, 0, 128, 128);
const contactTex = new THREE.CanvasTexture(contactCanvas);
const contact = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }));
contact.rotation.x = -Math.PI / 2; contact.position.set(0, 0.505, 3.4); scene.add(contact);

// ---------- lighthouse (lathe tower + red band + gallery + glass + roof + railing) ----------
const light = new THREE.Group(); light.name = 'lighthouse'; light.position.set(0, 0.50, 3.4); scene.add(light);
add(new THREE.CylinderGeometry(0.72, 0.8, 0.30, 32), mat(0x2a2622, 0.9), 0, 0.15, 0, light);       // stone plinth
const towerProfile = [];
for (let i = 0; i <= 12; i++) { const t = i / 12; towerProfile.push(new THREE.Vector2(0.55 - 0.18 * t, 4.2 * t)); }
const tower = new THREE.Mesh(new THREE.LatheGeometry(towerProfile, 48), mat(0xd8d0c0, 0.72)); tower.castShadow = tower.receiveShadow = true; light.add(tower);
add(new THREE.CylinderGeometry(0.49, 0.49, 0.22, 32), mat(0x8a2a2a, 0.6), 0, 1.55, 0, light);       // red band (outside the tower)
add(new THREE.CylinderGeometry(0.62, 0.50, 0.12, 32), mat(0x2a2a2e, 0.5, 0.4), 0, 4.15, 0, light); // gallery deck
add(new THREE.CylinderGeometry(0.48, 0.48, 0.62, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0xcfe0e8, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.35, side: THREE.DoubleSide }), 0, 4.5, 0, light);
add(new THREE.CylinderGeometry(0.62, 0.50, 0.12, 32), mat(0x2a2a2e, 0.5, 0.4), 0, 4.82, 0, light);
add(new THREE.ConeGeometry(0.55, 0.45, 32), mat(0x3a2a24, 0.6), 0, 5.18, 0, light);
for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; add(new THREE.CylinderGeometry(0.02, 0.02, 0.18, 8), mat(0x2a2a2e, 0.4, 0.5), Math.cos(a) * 0.55, 4.27, Math.sin(a) * 0.55, light); }
add(new THREE.BoxGeometry(0.16, 0.30, 0.04), mat(0x3a2a22, 0.7), 0, 0.50, 0.53, light);            // door on the plinth
const windowMat = new THREE.MeshBasicMaterial({ color: 0x201008 });
add(new THREE.BoxGeometry(0.10, 0.16, 0.03), windowMat, 0, 2.55, 0.455, light);                    // small window (warms when lit)

// ---------- lantern: bulb + halo + practicals ----------
const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), bulbMat); bulb.position.set(0, 4.5, 0); light.add(bulb);
const FOCUS = V(0, 5.02, 3.42);

const haloCanvas = document.createElement('canvas'); haloCanvas.width = haloCanvas.height = 256;
const hg = haloCanvas.getContext('2d');
const hgrad = hg.createRadialGradient(128, 128, 0, 128, 128, 128);
hgrad.addColorStop(0, 'rgba(255,255,255,1)'); hgrad.addColorStop(0.18, 'rgba(255,232,180,0.85)');
hgrad.addColorStop(0.5, 'rgba(255,180,100,0.28)'); hgrad.addColorStop(1, 'rgba(255,150,80,0)');
hg.fillStyle = hgrad; hg.fillRect(0, 0, 256, 256);
const haloTex = new THREE.CanvasTexture(haloCanvas); haloTex.colorSpace = THREE.SRGBColorSpace;
const haloMat = new THREE.SpriteMaterial({ map: haloTex, color: 0xffd9a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
const halo = new THREE.Sprite(haloMat); halo.scale.set(1.2, 1.2, 1); halo.position.set(0, 4.5, 0); light.add(halo);

const lampLight = new THREE.SpotLight(0xffe6b0, 0, 9, 0.50, 0.9, 1.4);
lampLight.position.copy(FOCUS); lampLight.target.position.set(0, 0.5, 3.4); scene.add(lampLight, lampLight.target);
const lampPoint = new THREE.PointLight(0xffd9a0, 0, 8, 1.6); lampPoint.position.copy(FOCUS); scene.add(lampPoint);

// ---------- dawn light: key + sky fill + rim + sea bounce + ambient ----------
const sun = new THREE.DirectionalLight(0xffb070, 1.0); sun.target.position.set(0, 3.1, 3.4); sun.position.set(-15, 5, -17); scene.add(sun, sun.target);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 5, far: 55 }); sun.shadow.bias = -0.0004;
const sky = new THREE.DirectionalLight(0x9db8ff, 0.50); sky.target.position.set(0, 3.0, 3.4); scene.add(sky, sky.target);
sky.castShadow = true; sky.shadow.mapSize.set(1024, 1024);
Object.assign(sky.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 0.5, far: 40 }); sky.shadow.bias = -0.0006;
const rim = new THREE.DirectionalLight(0xffc890, 0.50); rim.target.position.set(0, 3.0, 3.4); rim.position.set(10, 6, -12); scene.add(rim, rim.target);
const bounce = new THREE.DirectionalLight(0x506a8a, 0.30); bounce.target.position.set(0, 3.0, 3.4); bounce.position.set(0, -3, 14); scene.add(bounce, bounce.target);
scene.add(new THREE.AmbientLight(0x223044, 0.22));

// ---------- warm sun path on the water (additive, soft edges) ----------
const glintCanvas = document.createElement('canvas'); glintCanvas.width = 128; glintCanvas.height = 256;
const gg = glintCanvas.getContext('2d');
const vgrad = gg.createLinearGradient(0, 0, 0, 256);
vgrad.addColorStop(0, 'rgba(255,190,120,0)'); vgrad.addColorStop(0.12, 'rgba(255,190,120,0.50)');
vgrad.addColorStop(0.4, 'rgba(255,150,90,0.20)'); vgrad.addColorStop(1, 'rgba(255,120,60,0)');
gg.fillStyle = vgrad; gg.fillRect(0, 0, 128, 256);
const hgrad2 = gg.createLinearGradient(0, 0, 128, 0);
hgrad2.addColorStop(0, 'rgba(0,0,0,0)'); hgrad2.addColorStop(0.5, 'rgba(0,0,0,1)'); hgrad2.addColorStop(1, 'rgba(0,0,0,0)');
gg.globalCompositeOperation = 'destination-in'; gg.fillStyle = hgrad2; gg.fillRect(0, 0, 128, 256);
const glintTex = new THREE.CanvasTexture(glintCanvas); glintTex.colorSpace = THREE.SRGBColorSpace;
const glintMat = new THREE.MeshBasicMaterial({ map: glintTex, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
const glint = new THREE.Mesh(new THREE.PlaneGeometry(6, 34), glintMat);
glint.rotation.x = -Math.PI / 2; glint.position.set(-6.5, 0.02, -6); scene.add(glint);

// ---------- sea spray / dust in the light ----------
const DUST = 220, dustPos = new Float32Array(DUST * 3), dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: new THREE.Color(1.4, 1.2, 1.0), size: 0.02, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
scene.add(dust);

// ---------- lamp "clicks on" ----------
const lampOn = (t) => (t < 1.2 ? 0 : t < 1.32 ? (Math.floor(t * 60) % 2) * 0.6 : t < 1.4 ? 0.2 : smooth(seg(t, 1.4, 1.55)));
function pose(t) {
  const on = lampOn(t);
  const rise = easeInOut(seg(t, 0, total));

  // lantern practicals
  bulbMat.color.setRGB(0.06 + 6 * on, 0.04 + 4.2 * on, 0.02 + 2.0 * on);
  haloMat.opacity = 0.42 * on;
  lampLight.intensity = 4 * on;
  lampPoint.intensity = 3.5 * on;
  windowMat.color.setRGB(0.02 + 1.4 * on, 0.01 + 0.8 * on, 0.005 + 0.3 * on);

  // sun rises: warmer + stronger; sky lifts
  sun.intensity = 1.0 + 1.2 * rise;
  sun.color.setHSL(0.065 + 0.012 * rise, 0.75, 0.55 + 0.12 * rise);
  sky.intensity = 0.50 + 0.10 * rise;
  rim.intensity = 0.50 + 0.12 * rise;
  skyU.top.value.setHSL(0.72, 0.55, 0.05 + 0.07 * rise);
  skyU.mid.value.setHSL(0.93, 0.50, 0.10 + 0.10 * rise);
  skyU.bot.value.setHSL(0.065, 0.68, 0.24 + 0.20 * rise);
  skyU.glow.value = rise;
  scene.fog.color.copy(skyU.bot.value);
  glintMat.opacity = 0.20 + 0.30 * rise;

  // dust drifts slowly (pure function of t)
  for (let i = 0; i < DUST; i++) {
    const a = hash(i) * 6.283, s = 0.12 + 0.18 * hash(i + 99);
    dustPos[i * 3] = -6 + 12 * hash(i + 1) + 0.05 * Math.sin(t * s + a);
    dustPos[i * 3 + 1] = 0.3 + 5.5 * hash(i + 2) + 0.06 * Math.sin(t * s * 0.8 + a * 1.3);
    dustPos[i * 3 + 2] = 6 + 12 * hash(i + 4) + 0.05 * Math.cos(t * s * 0.7 + a * 0.7);
  }
  dustGeo.attributes.position.needsUpdate = true;
}

// ---------- camera: one lens, one Bezier rail, one eased value; close on the lantern -> wide reveal ----------
const camera = new THREE.PerspectiveCamera(38, W / H, 0.02, 80);
const RAIL = new THREE.CubicBezierCurve3(V(1.8, 3.4, 8.0), V(2.2, 3.3, 10.5), V(3.2, 3.1, 13.5), V(4.2, 3.0, 17.0));
const LOOK_A = V(0, 4.85, 3.4), LOOK_B = V(0, 3.10, 3.4);
const eye = V(0, 0, 0), look = V(0, 0, 0), right = V(0, 0, 0), up = V(0, 0, 0);
function shoot(t, k, n) {
  const p = easeInOut(seg(t, 0.3, total - 0.8));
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
  const base = V(-15, 5, -17);
  sun.position.set(base.x + (halton(k + 1, 11) - 0.5) * s, base.y + (halton(k + 1, 13) - 0.5) * s, base.z + (halton(k + 1, 17) - 0.5) * s);
  const h1 = n > 1 ? halton(k + 1, 19) : 0.5, h2 = n > 1 ? halton(k + 1, 23) : 0.3, phi = h2 * Math.PI * 2, c = Math.sqrt(h1), r = Math.sqrt(1 - h1);
  sky.position.set(Math.cos(phi) * r * 4, c * 4 + 0.3, Math.sin(phi) * r * 4 + 3.0);
}

// ---------- captions: each line fades in word-by-word, holds, then fades out ----------
const CAPTIONS = [
  { text: 'A light in the dark.', start: 1.0, end: 4.3, stagger: 0.11 },
  { text: 'Still here.', start: 9.6, end: 12.7, stagger: 0.13 },
];
const capCanvas = Object.assign(document.createElement('canvas'), { width: W, height: H }), cg = capCanvas.getContext('2d');
const capTex = new THREE.CanvasTexture(capCanvas); capTex.colorSpace = THREE.SRGBColorSpace;
function drawCaption(t) {
  cg.clearRect(0, 0, W, H); cg.font = '800 64px -apple-system, "Segoe UI", Helvetica, Arial, sans-serif'; cg.textBaseline = 'middle';
  for (const line of CAPTIONS) {
    if (t < line.start - 0.06 || t > line.end + 0.06) continue;
    const words = line.text.split(' ');
    const totalW = cg.measureText(line.text).width;
    const fade = smooth(seg(t, line.start, line.start + 0.18)) * (1 - smooth(seg(t, line.end - 0.45, line.end)));
    let x = W / 2 - totalW / 2;
    for (let i = 0; i < words.length; i++) {
      const at = line.start + i * line.stagger;
      const k = smooth(seg(t, at - 0.02, at + 0.10));
      if (k > 0) {
        cg.globalAlpha = fade * k; cg.shadowColor = 'rgba(0,0,0,.85)'; cg.shadowBlur = 16; cg.fillStyle = '#fff';
        cg.fillText(words[i], x, 940 + 14 * (1 - backOut(k)));
      }
      x += cg.measureText(words[i] + ' ').width;
    }
  }
  cg.globalAlpha = 1; cg.shadowBlur = 0; capTex.needsUpdate = true;
}

// ---------- post ----------
const vert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const addPass = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, w: { value: 1 } }, vertexShader: vert,
  fragmentShader: 'uniform sampler2D tex; uniform float w; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tex, vUv).rgb * w, 1.0); }',
  blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, depthTest: false, depthWrite: false, transparent: true }));
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.25, 0.4, 1.2);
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
  grade.material.uniforms.exposure.value = 0.72 * smooth(seg(t, 0, 0.35)) * (1 - smooth(seg(t, total - 0.25, total)));
  renderer.setRenderTarget(null); grade.render(renderer);
}
window.renderAt = renderAt; window.total = total;
