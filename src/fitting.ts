/** 3D-примерка: ребёнок в выбранном свитере. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { KnitUniforms, knitMaterial, type KnitPart } from './fitting-knit';
import type { Design, StyleId } from './types';

export interface Fitting {
  setDesign(d: Design): void;
  start(): void;
  stop(): void;
  dispose(): void;
  snapshot(): string;
}

const PULL = ['pull_body', 'pull_sleeveL', 'pull_sleeveR', 'pull_hem', 'pull_cuffL', 'pull_cuffR'];
const PARTS: Record<StyleId, string[]> = {
  classic: [...PULL, 'collar_classic'],
  neck: [...PULL, 'collar_neck'],
  hood: [...PULL, 'collar_hood', 'hood_cord'],
  vest: ['vest_body', 'vest_arms', 'pull_hem', 'collar_classic', 'shirt', 'shirt_cuffs'],
};
const HEAD = ['head', 'hair', 'haircap', 'eyeL', 'eyeR', 'lashes', 'brows'];
const partKind = (n: string): KnitPart =>
  n === 'pull_body' || n === 'vest_body' ? 'body' : n.startsWith('pull_sleeve') ? 'sleeve' : n === 'collar_hood' ? 'hood' : 'rib';

/** Материал с затенением из альфы вершинного цвета. */
function withAO<T extends THREE.MeshStandardMaterial>(m: T, tint: string, extra?: { common?: string; color?: string; normal?: string; emissive?: string; key?: string }): T {
  m.vertexColors = true;
  m.customProgramCacheKey = () => `ao-${tint}-${extra?.key ?? ''}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef HAS_UV_Q\nvQ=uv;\n#else\nvQ=position.xy*100.;\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vQ;
        float qh(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
        float qn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(qh(i),qh(i+vec2(1,0)),f.x),mix(qh(i+vec2(0,1)),qh(i+vec2(1,1)),f.x),f.y);}
        ${extra?.common ?? ''}`)
      .replace('#include <color_fragment>', `diffuseColor.rgb*=vColor.rgb; float qAo=vColor.a; diffuseColor.rgb*=mix(${tint},vec3(1.),smoothstep(0.,.95,qAo));\n${extra?.color ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra?.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra?.emissive ?? ''}`)
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=mix(.5,1.,qAo); reflectedLight.indirectSpecular*=qAo;');
  };
  m.defines = { ...m.defines, ...(m.userData.uv ? { HAS_UV_Q: '' } : {}) };
  return m;
}

const BUMP = (h: string, k: string) => `{ float h0=${h}; vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition); vec3 R1=cross(py,normal),R2=cross(normal,px); float dt=dot(px,R1);
  vec3 g=sign(dt)*(dFdx(h0)*R1+dFdy(h0)*R2); normal=normalize(abs(dt)*normal-${k}*g); }`;

function buildMaterials(): Record<string, THREE.Material> {
  const P = THREE.MeshPhysicalMaterial;
  const uv = { uv: true };
  const skin = withAO(new P({ roughness: 0.56, sheen: 0.35, sheenRoughness: 0.45, sheenColor: new THREE.Color('#ffb9a0'), specularIntensity: 0.55 }), 'vec3(.74,.44,.34)', {
    key: 'skin',
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.42,.30)*(.05+.30*pow(1.-saturate(dot(normalize(vViewPosition),normal)),3.))*mix(.4,1.,qAo);',
  });
  const strands = 'float lid=floor(vQ.x+.0001), lu=vQ.x-lid; float st=qn(vec2(lu*46.+lid*7.,vQ.y*.35))*.6+qn(vec2(lu*110.+lid*3.,vQ.y*.5))*.4;';
  const hair = withAO(new P({ color: '#8a5a35', roughness: 0.58, specularIntensity: 0.6, sheen: 0.35, sheenRoughness: 0.4, sheenColor: new THREE.Color('#c98d55'), side: THREE.DoubleSide, userData: uv }), 'vec3(.30,.24,.22)', {
    key: 'hair', color: `${strands} float fw=smoothstep(.02,.004,fwidth(lu)); st=mix(.5,st,fw); diffuseColor.rgb*=(.55+.80*st)*(.86+.30*qh(vec2(lid,3.)));`,
    normal: BUMP('st*fw', '.0005'),
  });
  const cap = withAO(new P({ color: '#5a3820', roughness: 0.8 }), 'vec3(.4)', { key: 'cap' });
  const dark = new P({ color: '#2a1710', roughness: 0.6 });
  const brow = new P({ color: '#5d3a22', roughness: 0.75 });
  const eye = new P({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 });
  const pants = withAO(new P({ color: '#b98d57', roughness: 0.9, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color('#d9b88a'), side: THREE.DoubleSide, userData: uv }), 'vec3(.34,.27,.24)', {
    key: 'cord', color: 'float cw=1.-smoothstep(.25,.7,fwidth(vQ.x*3.2)); float rb=mix(.6,.5+.5*sin(vQ.x*3.2*6.2832),cw); diffuseColor.rgb*=.78+.34*rb+(qn(vQ*3.)-.5)*.05;',
    normal: BUMP('rb*cw', '.0005'),
  });
  const boot = withAO(new P({ color: '#7d3b22', roughness: 0.48, clearcoat: 0.15, clearcoatRoughness: 0.5 }), 'vec3(.3)', { key: 'boot', color: 'diffuseColor.rgb*=.92+.16*qn(vQ*1.3);' });
  const sole = withAO(new P({ color: '#efe6d6', roughness: 0.75 }), 'vec3(.45)', { key: 'sole' });
  const lace = withAO(new P({ color: '#f3ead9', roughness: 0.85 }), 'vec3(.45)', { key: 'lace' });
  const shirt = withAO(new P({ color: '#f7f6f2', roughness: 0.85, sheen: 0.3, side: THREE.DoubleSide, userData: uv }), 'vec3(.52,.55,.66)', { key: 'shirt' });
  return { head: skin, handL: skin, handR: skin, hair, haircap: cap, lashes: dark, brows: brow, eyeL: eye, eyeR: eye, pants, pants_cuffs: pants,
    bootL: boot, bootR: boot, soleL: sole, soleR: sole, laceL: lace, laceR: lace, shirt, shirt_cuffs: shirt };
}

/** Мягкая фотостудия: большой софтбокс сверху-слева, заполняющий справа, контровой сзади. */
function studioEnv(r: THREE.WebGLRenderer): THREE.Texture {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.62, 0.65), side: THREE.BackSide })));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(19, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.52, 0.49) }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -5; s.add(floor);
  const box = (w: number, h: number, x: number, y: number, z: number, i: number, c = '#fff') => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  box(7, 7, -8, 8, 9, 7, '#fff4e6'); box(5, 9, 12, 2, 5, 1.6, '#eaf1ff'); box(10, 4, 2, 9, -11, 5); box(3, 8, -13, 2, -6, 2.5, '#fff0e0');
  const g = new THREE.PMREMGenerator(r); const t = g.fromScene(s, 0.035).texture; g.dispose();
  s.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
  return t;
}

function shadowTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d')!;
  const blob = (cx: number, cy: number, rx: number, ry: number, a: number) => {
    x.save(); x.translate(cx, cy); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1);
    for (let i = 0; i <= 8; i++) { const t = i / 8; g.addColorStop(t, `rgba(18,16,34,${a * Math.pow(1 - t * t, 2)})`); }
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore();
  };
  blob(128, 126, 122, 86, 0.3);
  for (const s of [-1, 1]) { blob(128 + s * 26, 138, 25, 44, 0.62); blob(128 + s * 26, 138, 17, 36, 0.5); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export async function createFitting(host: HTMLElement): Promise<Fitting> {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const el = renderer.domElement;
  Object.assign(el.style, { display: 'block', width: '100%', height: '100%', touchAction: 'pan-y', cursor: 'grab' });
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', 'Объёмная примерка: ребёнок в выбранном свитере. Поверните мышью, пальцем или стрелками.');
  el.tabIndex = 0;
  host.appendChild(el);

  const scene = new THREE.Scene();
  const env = studioEnv(renderer); scene.environment = env; scene.environmentIntensity = 0.62;
  const key = new THREE.DirectionalLight('#fff1e0', 2.1); key.position.set(-1.5, 2.7, 2.5); key.target.position.set(0, 0.65, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.006;
  Object.assign(key.shadow.camera, { left: -0.7, right: 0.7, top: 0.8, bottom: -0.8, near: 1, far: 7 });
  const back = new THREE.DirectionalLight('#dfe9ff', 1.3); back.position.set(1.6, 2.2, -2.4);
  scene.add(key, key.target, back);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 30);
  const turn = new THREE.Group(); scene.add(turn);
  const head = new THREE.Group(); head.position.set(0, 0.885, -0.01); turn.add(head);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), url = `${import.meta.env.BASE_URL}models/child`;
  // Некоторые хостинги не отдают .glb посетителям; рядом можно положить тот же файл текстом (npm run model-text).
  const gltf = await loader.loadAsync(url + '.glb').catch(async () => {
    const { data } = await (await fetch(url + '.json')).json() as { data: string };
    return loader.parseAsync(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer, '');
  });
  gltf.scene.updateMatrixWorld(true);
  const mats = buildMaterials(), knit = new KnitUniforms();
  const parts = new Map<string, THREE.Mesh>(), shells = new Map<string, THREE.Mesh[]>(), eyes: THREE.Object3D[] = [];
  const junk: THREE.Material[] = [...new Set(Object.values(mats))];
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = o.name || o.parent?.name || '';
    // распаковать сжатые атрибуты и перенести в сантиметровую систему сцены
    const g = new THREE.BufferGeometry(); g.setIndex(o.geometry.index);
    for (const [k, a] of Object.entries(o.geometry.attributes as Record<string, THREE.BufferAttribute>)) {
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c);
      g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(o.matrixWorld);
    o.geometry.dispose();
    const mesh = new THREE.Mesh(g); mesh.name = name;
    if (name.startsWith('eye')) { g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new THREE.Vector3()); g.translate(-c.x, -c.y, -c.z); mesh.position.copy(c); eyes.push(mesh); }
    if (mats[name]) mesh.material = mats[name];
    else {
      const kind = partKind(name), uv = g.attributes.uv; let lo = 1e9, hi = -1e9;
      for (let i = 0; i < uv.count; i++) { lo = Math.min(lo, uv.getX(i)); hi = Math.max(hi, uv.getX(i)); }
      const per = (hi - lo) / Math.round((hi - lo) / 0.92);
      const m = knitMaterial(knit, kind, per); mesh.material = m; junk.push(m);
      const list: THREE.Mesh[] = [];
      if (name !== 'hood_cord') for (let i = 1; i <= 7; i++) {
        const sm = knitMaterial(knit, kind, per, i / 7), sh = new THREE.Mesh(g, sm); junk.push(sm);
        sh.renderOrder = i; sh.visible = false; list.push(sh); turn.add(sh);
      }
      shells.set(name, list);
    }
    mesh.castShadow = !['lashes', 'brows', 'eyeL', 'eyeR'].includes(name); mesh.receiveShadow = true;
    parts.set(name, mesh);
    if (HEAD.includes(name)) { mesh.position.sub(head.position); head.add(mesh); } else turn.add(mesh);
  });

  const shTex = shadowTexture();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.62), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false, toneMapped: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.001, 0.0); floor.renderOrder = -1; turn.add(floor);

  // ── камера ──
  let w = 1, h = 1, zoom = 0, wide = false;
  const size = () => {
    w = Math.max(1, host.clientWidth); h = Math.max(1, host.clientHeight); renderer.setSize(w, h, false);
    camera.aspect = w / h; wide = true; frame(); draw();
  };
  const V3 = (y: number, d: number) => ({ y, d });
  function shot(hgt: number, wid: number, mid: number) {
    const t = Math.tan((camera.fov * Math.PI) / 360); return V3(mid, Math.max(hgt / 2 / t, wid / 2 / (t * camera.aspect)) + 0.15);
  }
  function frame() {
    const a = shot(1.27, 0.66, 0.575), b = shot(0.80, 0.60, 0.80), k = zoom * zoom * (3 - 2 * zoom);
    const y = a.y + (b.y - a.y) * k, d = a.d + (b.d - a.d) * k;
    camera.position.set(0, y + d * 0.035, d); camera.lookAt(0, y, 0); camera.updateProjectionMatrix();
  }

  // ── вращение ──
  let ang = -0.32, vel = 0, drag = false, lastX = 0, lastT = 0, touched = false;
  const down = (e: PointerEvent) => { drag = true; touched = true; lastX = e.clientX; lastT = e.timeStamp; vel = 0; el.setPointerCapture(e.pointerId); el.style.cursor = 'grabbing'; };
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  const move = (e: PointerEvent) => {
    if (drag) {
      const k = 5.2 / Math.max(320, w), dx = (e.clientX - lastX) * k, dt = Math.max(1, e.timeStamp - lastT);
      ang += dx; vel = vel * 0.6 + (dx / dt) * 1000 * 0.4; lastX = e.clientX; lastT = e.timeStamp; if (!running) draw();
    }
  };
  const up = () => { drag = false; el.style.cursor = 'grab'; if (reduce.matches) vel = 0; };
  const hover = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return; const r = el.getBoundingClientRect();
    look.tx = THREE.MathUtils.clamp((e.clientX - r.left - r.width / 2) / (r.width * 0.7), -1, 1);
    look.ty = THREE.MathUtils.clamp((e.clientY - r.top - r.height * 0.3) / (r.height * 0.9), -1, 1);
  };
  const keyd = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { touched = true; vel += e.key === 'ArrowLeft' ? -1.6 : 1.6; if (reduce.matches) { ang += Math.sign(vel) * 0.3; vel = 0; draw(); } e.preventDefault(); } };
  el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('keydown', keyd);
  addEventListener('pointermove', hover, { passive: true });

  // ── кадр ──
  let running = false, raf = 0, prev = 0, time = 0, blink = 2.4;
  function pose() {
    turn.rotation.y = ang;
    const face = Math.cos(ang) > 0.2 ? 1 : 0;
    head.rotation.set(0.015 + look.y * 0.06 * face, look.x * 0.16 * face - Math.sin(ang) * 0.12 * face, -0.02 + look.x * 0.02);
    head.position.y = 0.885 + Math.sin(time * 1.55) * 0.0012;
    knit.u.kBreath.value = (0.5 + 0.5 * Math.sin(time * 1.55)) * 0.0026;
    const b = blink < 0.17 ? Math.abs(blink / 0.085 - 1) : 1;
    for (const e of eyes) e.scale.y = Math.max(0.01, b);
    // веко: ресницы опускаются вместе с верхним краем глаза
    const lash = parts.get('lashes'); if (lash) lash.position.set(0, -0.885 - 0.0125 * (1 - b), 0.01 + 0.006 * Math.sqrt(1 - b));
  }
  function draw() { pose(); renderer.render(scene, camera); }
  const tick = (t: number) => {
    if (!running) return; raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (t - prev) / 1000 || 0.016); prev = t;
    if (!reduce.matches) {
      time += dt; blink -= dt; if (blink < 0) blink = 2.2 + Math.random() * 3.4;
      look.x += (look.tx - look.x) * dt * 3; look.y += (look.ty - look.y) * dt * 3;
      if (!drag) { ang += vel * dt; vel *= Math.exp(-dt * 2.6); if (!touched) { ang += (Math.sin(time * 0.45) * 0.3 - 0.06 - ang) * dt * 1.2; } }
      if (zoom < 1) { zoom = Math.min(1, zoom + dt / 2.6 * (time > 0.7 ? 1 : 0)); frame(); }
    } else if (zoom < 1) { zoom = 1; frame(); }
    draw();
  };
  const ro = new ResizeObserver(size); ro.observe(host);
  void wide;

  let current: Design | null = null;
  const api: Fitting = {
    setDesign(d) {
      current = d; knit.set(d);
      const on = new Set(PARTS[d.style]);
      const layers = d.yarn === 'cloud' ? 7 : d.yarn === 'soft' ? 3 : 0;
      parts.forEach((m, n) => { if (/^(pull|collar|vest|shirt|hood)/.test(n)) m.visible = on.has(n); });
      shells.forEach((l, n) => l.forEach((m, i) => { m.visible = on.has(n) && i < layers; }));
      if (!running) draw();
    },
    start() { if (running) return; running = true; zoom = 0; time = 0; touched = false; ang = -0.32; vel = 0; prev = performance.now(); size(); raf = requestAnimationFrame(tick); },
    stop() { running = false; cancelAnimationFrame(raf); },
    snapshot() { draw(); return el.toDataURL('image/png'); },
    dispose() {
      api.stop(); ro.disconnect(); removeEventListener('pointermove', hover);
      parts.forEach((m) => m.geometry.dispose()); junk.forEach((m) => m.dispose()); knit.dispose(); env.dispose(); shTex.dispose();
      floor.geometry.dispose(); (floor.material as THREE.Material).dispose(); renderer.dispose(); el.remove();
    },
  };
  // отладочный доступ только в режиме разработки
  if (import.meta.env.DEV) (host as unknown as { __fit: unknown }).__fit = {
    view(a: number, z: number, y?: number, d?: number) { api.stop(); ang = a; zoom = z; time = 0; blink = (host as unknown as { __blink?: number }).__blink ?? 9; frame(); if (y !== undefined && d !== undefined) { camera.position.set(0, y, d); camera.lookAt(0, y, 0); } draw(); }, renderer, scene, camera, parts, current: () => current,
  };
  size();
  return api;
}
