// Real-time viewers for models.html: createWatch / createRing build a renderer + scene on a canvas and return a handle:
//   draw(now, date)  render one frame (now in ms, date drives the watch hands)
//   set*(...)        change a finish; colours glide to the new value over ~0.7 s
//   orbit(az, el, k) place the camera by angle (degrees) and distance factor (when controls are off)
// A classic script (not a module) on purpose: it, and the model data next to it, also load when the page is opened from disk.
// three.js comes from the page's import map.  Usage: const { createWatch, createRing } = await window.Viewers();
(function () {
const BASE = document.currentScript.src.replace(/[^/]*$/, '');
let built = null;
window.Viewers = () => built || (built = Promise.all([
  import('three'), import('three/addons/loaders/GLTFLoader.js'), import('three/addons/libs/meshopt_decoder.module.js'),
  import('three/addons/controls/OrbitControls.js'), import('three/addons/environments/RoomEnvironment.js'),
]).then(([T, G, MD, OC, RE]) => build(T, G.GLTFLoader, MD.MeshoptDecoder, OC.OrbitControls, RE.RoomEnvironment)));

// model data: a script tag per model (works from file:// too), decoded to a GLB buffer
function modelData(name, onProgress) {
  const have = () => window.MODEL_DATA && window.MODEL_DATA[name];
  if (have()) return Promise.resolve(have());
  return new Promise((res, rej) => {
    let p = 0; const tk = setInterval(() => { p += (0.9 - p) * 0.08; onProgress && onProgress(p); }, 80);   // no byte progress for a script: ease towards 90 %
    const s = document.createElement('script');
    s.src = BASE + name + '-data.js?v=6'; s.async = true;   // bump v when a model changes, so browsers don't keep an old copy
    s.onload = () => { clearInterval(tk); have() ? res(have()) : rej(new Error(name + '-data.js loaded without the model')); };
    s.onerror = () => { clearInterval(tk); rej(new Error('could not load models/' + name + '-data.js')); };
    document.head.appendChild(s);
  });
}

function build(T, GLTFLoader, MeshoptDecoder, OrbitControls, RoomEnvironment) {

async function load(name, onProgress) {
  const b64 = await modelData(name, onProgress);
  const raw = atob(b64), bin = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
  const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  return new Promise((res, rej) => l.parse(bin.buffer, '', res, rej));
}

function makeRenderer(canvas, { pixelRatio, preserve } = {}) {
  const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: !!preserve });
  r.setPixelRatio(pixelRatio || Math.min(Math.max(devicePixelRatio, 1.5), 2));
  r.outputColorSpace = T.SRGBColorSpace;
  r.toneMapping = T.NeutralToneMapping;
  return r;
}

// soft round contact shadow (a radial gradient on a plane)
function contactShadow(w, d, y, strength = 0.55) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  rg.addColorStop(0, `rgba(40,28,18,${strength})`); rg.addColorStop(.5, `rgba(40,28,18,${strength * 0.35})`); rg.addColorStop(1, 'rgba(40,28,18,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; return m;
}

// colour that eases towards a target (finish changes glide instead of snapping)
class Glide {
  constructor() { this.items = []; }
  to(color, hex) { const t = new T.Color(hex); const it = this.items.find(i => i.c === color); if (it) it.t = t; else this.items.push({ c: color, t }); }
  step(dt) {
    const k = 1 - Math.exp(-dt / 0.16);
    this.items = this.items.filter(i => { i.c.lerp(i.t, k); return Math.abs(i.c.r - i.t.r) + Math.abs(i.c.g - i.t.g) + Math.abs(i.c.b - i.t.b) > 0.002 || (i.c.copy(i.t), false); });
    return this.items.length > 0;
  }
}

function sphericalPlace(camera, target, az, el, R) {
  const a = az * Math.PI / 180, e = el * Math.PI / 180;
  camera.position.set(target.x + Math.sin(a) * Math.cos(e) * R, target.y + Math.sin(e) * R, target.z + Math.cos(a) * Math.cos(e) * R);
  camera.lookAt(target);
}

function fitFov(camera, w, h, wide, tall) { camera.aspect = w / h; camera.fov = w < h ? tall : wide; camera.updateProjectionMatrix(); }

// =====================================================================================  the watch
const WATCH_DIALS = {
  blue: { c: '#2f66c8', e: '#081733', cer: '#0b1c44', trk: '#0c1d40' },
  green: { c: '#2f8a5c', e: '#0c2a1c', cer: '#0b3324', trk: '#0f3324' },
  black: { c: '#3c3f45', e: '#060708', cer: '#0d0e10', trk: '#111215' } };
const METALS = { steel: '#c4c7c7', gold: '#ffc356', rose: '#f7c4aa' };
const WATCH_CASES = { two: ['steel', 'rose'], steel: ['steel', 'steel'], rose: ['rose', 'rose'], gold: ['gold', 'gold'] };

async function createWatch(canvas, opts = {}) {
  const renderer = makeRenderer(canvas, opts);
  renderer.toneMappingExposure = 1.1;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(26, 1, 1, 3000);
  const target = new T.Vector3(0, -8, 2);

  // studio reflections: a dim room with hard softboxes and thin strips, prefiltered once
  const env = new RoomEnvironment(); env.scale.setScalar(9); env.updateMatrixWorld(true);
  // the room is brighter than in the dark film: on a light page, polished steel should read silver, not black
  const room = opts.room || 2.0;
  env.traverse(o => { if (o.isMesh) { o.material.color.multiplyScalar(room); if (o.material.emissive) o.material.emissive.multiplyScalar(room); } });
  const panel = (w, h, pos, k, tint = 0xffffff) => {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(k), side: T.DoubleSide }));
    p.position.set(...pos); p.lookAt(0, 0, 0); env.add(p);
  };
  panel(300, 300, [-230, 300, 80], 11); panel(420, 300, [40, 420, 120], 5); panel(240, 180, [260, 200, 260], 5);
  panel(26, 440, [-300, 60, -40], 16); panel(26, 440, [300, 90, -120], 14); panel(400, 22, [20, 300, -280], 16, 0xf2f6ff);
  panel(18, 360, [-120, 80, 300], 12, 0xfff1e6); panel(360, 16, [0, -120, 260], 9); panel(500, 220, [60, -40, -420], 1.0, 0xd5d8de);
  panel(300, 20, [120, -60, 200], 9);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.02, 1, 3000).texture;
  const key = new T.DirectionalLight(0xffffff, 1.4); key.position.set(-120, 200, 80); scene.add(key);
  scene.add(contactShadow(96, 64, -47.4, 0.5));

  const C = h => new T.Color(h), phys = o => new T.MeshPhysicalMaterial(o);
  const M = {
    polished: phys({ metalness: 1, roughness: 0.04, envMapIntensity: 1.2 }),
    brushed: phys({ metalness: 1, roughness: 0.2, envMapIntensity: 1.25 }),
    accent: phys({ metalness: 1, roughness: 0.04, envMapIntensity: 1.2 }),
    accentFill: phys({ metalness: 1, roughness: 0.2, envMapIntensity: 1.25 }),
    ceramic: phys({ roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.02 }),
    track: phys({ roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
    sapphire: phys({ color: 0xffffff, metalness: 0, roughness: 0, transparent: true, opacity: 0.12, depthWrite: false,
      specularIntensity: 1, ior: 1.77, iridescence: 0.5, iridescenceIOR: 1.38, iridescenceThicknessRange: [120, 140], envMapIntensity: 1.4 }),
    lume: phys({ color: C('#eceee2'), roughness: 0.45, emissive: C('#7dffb0'), emissiveIntensity: 0.12 }),
    print: phys({ color: C('#f2f2ee'), roughness: 0.4 }),
    printBlack: phys({ color: C('#0a0a0a'), roughness: 0.4 }),
    white: phys({ color: C('#f4f3ef'), roughness: 0.45 }),
    dark: phys({ color: C('#2e2f31'), roughness: 0.55 }),
    rhodium: phys({ color: C('#d9dadb'), metalness: 1, roughness: 0.22 }),
    mgold: phys({ color: C('#e9bd78'), metalness: 1, roughness: 0.16 }),
    blued: phys({ color: C('#1b3b9c'), metalness: 1, roughness: 0.15 }),
    ruby: phys({ color: C('#c40a24'), roughness: 0.03, ior: 1.77, clearcoat: 1 }),
    holder: phys({ color: C('#1a1b1d'), roughness: 0.5 }),
    engrave: phys({ metalness: 1, roughness: 0.38, envMapIntensity: 2.4 }),
    dial: phys({ metalness: 0.85, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.05 }),
  };
  // fumé dial: a radial gradient from the dial centre (world space: the watch never moves, the camera does)
  const dialU = { cC: { value: C('#2f66c8') }, cE: { value: C('#081733') } };
  M.dial.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, dialU);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform vec3 cC; uniform vec3 cE;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        float r = length(vW.xz); float t = smoothstep(2.0, 15.8, r);
        diffuseColor.rgb = mix(cC, cE, t*t*(3.0-2.0*t));`);
  };
  const BY_NAME = {
    Metal_Polished: 'polished', Metal_Brushed_Vertical: 'brushed', Metal_Brushed_Radial: 'brushed', Metal_Brushed_Bracelet: 'brushed',
    Metal_Brushed_Circular: 'brushed', Metal_Fill_Satin: 'accentFill', Accent_Polished: 'accent', Accent_Fill: 'accentFill',
    Ceramic_Blue: 'ceramic', Lume: 'lume', Sapphire: 'sapphire', Dial_Sunburst_Blue: 'dial', Dial_Track_Blue: 'track',
    Print_White: 'print', Print_Black: 'printBlack', DateWheel_White: 'white', Engraving_Dark: 'dark', Movement_Gold: 'mgold',
    Rotor_Gold_Cotes: 'mgold', Movement_Rhodium_Cotes: 'rhodium', Movement_Perlage: 'rhodium', Movement_Steel_Sunray: 'polished',
    Blued_Steel: 'blued', Ruby_Jewel: 'ruby', Movement_Holder: 'holder' };
  // the dial and clasp carry no name: an unbranded watch
  const HIDE = ['Dial_Print_Brand', 'Dial_Print_Geneve', 'Dial_Print_Swiss', 'Dial_Print_Made', 'Clasp_Brand', 'Movement_RotorText0', 'Movement_RotorText1'];

  const glide = new Glide();
  function setCase(v, instant) {
    const [main, acc] = WATCH_CASES[v];
    for (const k of ['polished', 'brushed']) instant ? M[k].color.set(METALS[main]) : glide.to(M[k].color, METALS[main]);
    for (const k of ['accent', 'accentFill', 'engrave']) instant ? M[k].color.set(METALS[acc]) : glide.to(M[k].color, METALS[acc]);
  }
  function setDial(v, instant) {
    const d = WATCH_DIALS[v];
    const pairs = [[dialU.cC.value, d.c], [dialU.cE.value, d.e], [M.ceramic.color, d.cer], [M.track.color, d.trk]];
    for (const [c, h] of pairs) instant ? c.set(h) : glide.to(c, h);
  }
  setCase('two', true); setDial('blue', true);

  const gltf = await load('watch', opts.onProgress);
  const root = gltf.scene, N = {};
  root.traverse(o => {
    if (o.name) N[o.name] = o;
    if (!o.isMesh) return;
    const src = Array.isArray(o.material) ? o.material : [o.material];
    const mapped = src.map(m => M[BY_NAME[m.name]] || M.polished);
    o.material = mapped.length > 1 ? mapped : mapped[0];
    if (o.name.startsWith('Bezel_Engraving_Fill')) o.material = M.engrave;
    if (o.material === M.sapphire) o.renderOrder = 2;
    if (o.name === 'Crystal_Cyclops') { o.material = Object.assign(M.sapphire.clone(), { opacity: 0.03, envMapIntensity: 0.55, iridescence: 0.3 }); o.renderOrder = 3; }
  });
  for (const n of HIDE) if (N[n]) N[n].visible = false;
  scene.add(root);
  root.updateMatrixWorld(true);
  const bal = new T.Group(); bal.position.set(7.3, 0, 4.2); root.add(bal);
  for (const n of ['Movement_BalanceRim', 'Movement_BalanceArms']) if (N[n]) bal.attach(N[n]);
  const rot = new T.Group(); root.add(rot);
  for (const n of ['Movement_Rotor']) if (N[n]) rot.attach(N[n]);
  const hands = { h: ['Hand_Hour', 'Hand_Hour_Lume'], m: ['Hand_Minute', 'Hand_Minute_Lume'], s: ['Hand_Seconds', 'Hand_Seconds_Lume'] };
  // The compressed model stores each hand with a node offset and scale (mesh quantization), so a hand's own origin is no longer
  // the dial centre. Keep that offset expressed in the hand's unrotated frame and turn it with the hand: the pivot stays on the arbor.
  const Y = new T.Vector3(0, 1, 0);
  for (const k in hands) for (const n of hands[k]) {
    const o = N[n]; if (!o) continue;
    o.userData.off = o.position.clone().applyQuaternion(o.quaternion.clone().invert());
  }
  function turn(o, a) { o.quaternion.setFromAxisAngle(Y, a); o.position.copy(o.userData.off).applyQuaternion(o.quaternion); }

  // hands: the seconds hand clicks once a second with a small spring overshoot
  function setTime(d, now) {
    const ms = d.getMilliseconds(), u = Math.min(1, ms / 90);
    const step = u >= 1 ? 1 + 0.06 * Math.exp(-(ms - 90) / 45) * Math.cos((ms - 90) / 18) : u * u * 1.06;
    const s = d.getSeconds() - 1 + step;
    const m = d.getMinutes() + (d.getSeconds() + ms / 1000) / 60, h = (d.getHours() % 12) + m / 60;
    for (const [k, a] of [['h', h * 30], ['m', m * 6], ['s', s * 6]]) for (const n of hands[k]) if (N[n]) turn(N[n], -a * Math.PI / 180);
    const t = now / 1000;
    bal.rotation.y = Math.sin(t * Math.PI * 8) * 1.5;
    rot.rotation.y = Math.sin(t * 0.35) * 0.9 + Math.sin(t * 0.13) * 0.4;
  }

  let controls = null;
  if (opts.interactive !== false) {
    controls = new OrbitControls(camera, canvas);
    Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, enableZoom: false, enablePan: false, autoRotateSpeed: 0.45 });
    controls.target.copy(target);
    controls.minPolarAngle = 0.15; controls.maxPolarAngle = Math.PI * 0.62;
    canvas.style.touchAction = 'pan-y';
  }
  camera.position.set(48, 150, 118); camera.lookAt(target);
  const R0 = camera.position.distanceTo(target);
  camera.position.sub(target).multiplyScalar(opts.dist || 1).add(target);

  function resize(w = canvas.clientWidth, h = canvas.clientHeight) {
    renderer.setSize(w, h, false); fitFov(camera, w, h, 25, 36);
  }
  let last = 0;
  return {
    renderer, scene, camera, controls, resize, setCase, setDial,
    orbit(az, el, k = 1, ty = 0) { sphericalPlace(camera, new T.Vector3(target.x, target.y + ty, target.z), az, el, R0 * k); },
    draw(now, date = new Date()) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      const moving = glide.step(dt);
      setTime(date, now);
      if (controls) controls.update();
      renderer.render(scene, camera);
      return moving;
    },
  };
}

// =====================================================================================  the ring
const RING_METALS = { yellow: '#f3c578', rose: '#eeb39b', white: '#e4e3df' };

async function createRing(canvas, opts = {}) {
  const renderer = makeRenderer(canvas, opts);
  renderer.toneMappingExposure = 1.05;
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(24, 1, 1, 2000);

  // gold studio: dark room, a ring of bright strips and softboxes
  const env = new T.Scene(); env.background = new T.Color(0x16171a);
  const panel = (w, h, pos, k, tint = 0xffffff) => {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(k), side: T.DoubleSide }));
    p.position.set(...pos); p.lookAt(0, 0, 0); env.add(p);
  };
  panel(60, 60, [0, 90, 0], 6);
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; panel(6, 140, [Math.cos(a) * 80, 10, Math.sin(a) * 80], i % 2 ? 4 : 9, i % 3 ? 0xffffff : 0xfff0dc); }
  panel(140, 8, [0, 40, -80], 8); panel(140, 8, [0, -30, 80], 5);
  panel(50, 40, [70, 40, 50], 5, 0xfff4e6); panel(50, 40, [-70, 30, 60], 4); panel(200, 200, [0, -90, 0], 0.25);
  const pmrem = new T.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(env, 0.015).texture;
  // diamond studio: a bright dome broken by dark bands, so the facets show crisp white and black
  const dEnv = new T.Scene(); dEnv.background = new T.Color(0xe9edf2);
  const band = (w, h, pos, col) => {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: col, side: T.DoubleSide }));
    p.position.set(...pos); p.lookAt(0, 0, 0); dEnv.add(p);
  };
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; band(i % 2 ? 7 : 14, 160, [Math.cos(a) * 60, 0, Math.sin(a) * 60], i % 3 ? 0x050608 : 0x2a2d33); }
  band(30, 30, [0, -70, 0], 0x2a2d33); band(12, 12, [0, 70, 0], 0x2a2d33);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.3; band(10, 10, [Math.cos(a) * 45, 45, Math.sin(a) * 45], 0x15161a); }
  const cube = () => { const rt = new T.WebGLCubeRenderTarget(512); new T.CubeCamera(0.1, 500, rt).update(renderer, dEnv); return rt.texture; };
  const refrTex = cube(); refrTex.mapping = T.CubeRefractionMapping;
  const reflTex = cube();
  // double-sided: the band's inner surface is wound inside-out in the model, so with back-face culling the ring looked hollow
  const gold = new T.MeshPhysicalMaterial({ color: RING_METALS.yellow, metalness: 1, roughness: 0.08, envMapIntensity: 1.25, side: T.DoubleSide });
  const refr = new T.MeshBasicMaterial({ envMap: refrTex, refractionRatio: 1 / 2.417, color: 0xf6f9ff });
  const refl = new T.MeshBasicMaterial({ envMap: reflTex, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false });

  const gltf = await load('ring', opts.onProgress);
  const root = gltf.scene, extra = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    if (o.name.startsWith('Gold')) o.material = gold;
    else { o.material = refr; const top = new T.Mesh(o.geometry, refl); top.renderOrder = 2; extra.push([o, top]); }
  });
  for (const [o, top] of extra) o.add(top);
  const box = new T.Box3().setFromObject(root), c = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  root.position.sub(c);
  scene.add(root);
  scene.add(contactShadow(size.x * 1.4, size.z * 2.4, -size.y / 2 - 0.3, 0.45));

  const target = new T.Vector3(0, -0.6, 0);
  const R0 = Math.max(size.x, size.y, size.z) / Math.tan(12 * Math.PI / 180) * 0.95;
  let controls = null;
  if (opts.interactive !== false) {
    controls = new OrbitControls(camera, canvas);
    Object.assign(controls, { enableDamping: true, dampingFactor: 0.06, enableZoom: false, enablePan: false, autoRotateSpeed: 0.7 });
    controls.target.copy(target);
    controls.minPolarAngle = 0.25; controls.maxPolarAngle = Math.PI * 0.6;
    canvas.style.touchAction = 'pan-y';
  }
  sphericalPlace(camera, target, -40, 16, R0 * (opts.dist || 1));

  const glide = new Glide();
  let last = 0;
  return {
    renderer, scene, camera, controls,
    resize(w = canvas.clientWidth, h = canvas.clientHeight) { renderer.setSize(w, h, false); fitFov(camera, w, h, 24, 32); },
    setMetal(v, instant) { instant ? gold.color.set(RING_METALS[v]) : glide.to(gold.color, RING_METALS[v]); },
    orbit(az, el, k = 1, ty = 0) { sphericalPlace(camera, new T.Vector3(target.x, target.y + ty, target.z), az, el, R0 * k); },
    draw(now) {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016; last = now;
      const moving = glide.step(dt);
      if (controls) controls.update();
      renderer.render(scene, camera);
      return moving;
    },
  };
}

return { createWatch, createRing, WATCH_DIALS, WATCH_CASES, RING_METALS };
}
})();
