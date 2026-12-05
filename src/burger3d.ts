import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { gsap } from 'gsap';

export interface BurgerApi {
  setProgress(p: number): void;
  destroy(): void;
}

const LAYER_NAMES = ['Pão', 'Carne', 'Queijo', 'Tomate', 'Alface', 'Pão'];

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function vcolor(geo: THREE.BufferGeometry, fn: (x: number, y: number, z: number) => THREE.Color) {
  const pos = geo.attributes.position;
  const arr = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const c = fn(pos.getX(i), pos.getY(i), pos.getZ(i));
    arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
}

function topBun(): THREE.Group {
  const g = new THREE.Group();
  const R = 1.62, H = 1.0;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.0, 0.0), new THREE.Vector2(R * 0.92, 0.0), new THREE.Vector2(R * 0.99, 0.06)];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * (Math.PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.001, R * Math.cos(a) * (1 + 0.02 * Math.sin(a * 3))), 0.1 + (H - 0.1) * Math.pow(Math.sin(a), 0.85)));
  }
  const geo = new THREE.LatheGeometry(pts, 72);
  vcolor(geo, (x, y, z) => {
    const t = Math.min(1, y / H);
    const r = Math.hypot(x, z) / R;
    // dourado no topo, mais claro perto da borda de baixo
    const c = new THREE.Color().setHSL(0.07 - 0.012 * t, 0.85, 0.3 + 0.2 * (1 - Math.abs(t - 0.45)) - 0.05 * r);
    return c;
  });
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.0, side: THREE.DoubleSide });
  g.add(new THREE.Mesh(geo, mat));
  // gergelim
  const seedGeo = new THREE.SphereGeometry(0.06, 8, 6);
  const seeds = new THREE.InstancedMesh(seedGeo, new THREE.MeshStandardMaterial({ color: '#F6E6BE', roughness: 0.5 }), 70);
  const rnd = rand(7);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1.5, 0.55, 0.8);
  for (let i = 0; i < 70; i++) {
    const a = rnd() * Math.PI * 2;
    const el = Math.acos(1 - rnd() * 0.82);
    const x = Math.sin(el) * Math.cos(a), z = Math.sin(el) * Math.sin(a), y = Math.cos(el);
    const px = x * R * 0.97 * 0.995, pz = z * R * 0.97 * 0.995;
    const py = 0.1 + (H - 0.1) * Math.pow(y, 0.85) + 0.02;
    const n = new THREE.Vector3(x / R * 1.0, y / H * 0.9 + 0.2, z / R).normalize();
    q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6));
    m.compose(new THREE.Vector3(px, py, pz), q, s);
    seeds.setMatrixAt(i, m);
  }
  g.add(seeds);
  return g;
}

function bottomBun(): THREE.Group {
  const g = new THREE.Group();
  const R = 1.6;
  const pts = [[0, 0], [R * 0.8, 0], [R * 0.95, 0.07], [R, 0.25], [R * 0.985, 0.45], [R * 0.9, 0.52], [0, 0.52]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(pts, 64);
  vcolor(geo, (_x, y) => new THREE.Color().setHSL(0.085, 0.75, 0.3 + 0.2 * Math.min(1, y / 0.5)));
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })));
  return g;
}

function patty(): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.CylinderGeometry(1.5, 1.5, 0.42, 72, 4, false);
  const rnd = rand(11);
  const pos = geo.attributes.position;
  const jitter = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const a = Math.atan2(z, x), r = Math.hypot(x, z);
    const edge = r > 1.45 ? 1 : 0;
    const wob = 1 + 0.035 * Math.sin(a * 7 + 1) + 0.025 * Math.sin(a * 13) + edge * (rnd() - 0.5) * 0.03;
    pos.setX(i, x * wob);
    pos.setZ(i, z * wob);
    pos.setY(i, y + (y > 0 ? (Math.sin(x * 5) * Math.cos(z * 4)) * 0.025 + (rnd() - 0.5) * 0.015 : 0));
    jitter[i] = rnd();
  }
  geo.computeVertexNormals();
  vcolor(geo, (x, y, z) => {
    const r = Math.hypot(x, z);
    const grill = y > 0.2 ? 0.55 + 0.45 * Math.abs(Math.sin(x * 4.2 + z * 4.2)) : 1; // marcas de grelha
    const l = (0.15 + 0.06 * Math.sin(x * 9) * Math.cos(z * 7) + 0.05 * (r / 1.5)) * (0.6 + 0.4 * grill);
    return new THREE.Color().setHSL(0.04, 0.7, Math.max(0.06, l * 0.8));
  });
  g.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.02 })));
  return g;
}

function cheese(): THREE.Group {
  const g = new THREE.Group();
  const S = 3.0, N = 36;
  const geo = new THREE.PlaneGeometry(S, S, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const d = Math.max(Math.abs(x), Math.abs(z));
    const corner = Math.min(Math.abs(x), Math.abs(z)); // derrete mais nos cantos e nas pontas
    const drop = Math.pow(Math.max(0, (d - 1.05) / 0.45), 1.6) * 0.55;
    const ripple = Math.sin(x * 4 + z * 3) * 0.02 * Math.min(1, d);
    pos.setY(i, -drop - ripple + (1 - Math.min(1, corner)) * 0.0);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#FFB400', roughness: 0.3, metalness: 0.0, side: THREE.DoubleSide, emissive: '#552200', emissiveIntensity: 0.35 });
  g.add(new THREE.Mesh(geo, mat));
  // gotas de queijo escorrendo
  const dripGeo = new THREE.CapsuleGeometry(0.09, 0.32, 4, 10);
  [[1.5, 0.35, 0.6], [-1.45, 0.45, -0.7], [0.5, 0.3, 1.5], [-0.8, 0.5, -1.5], [1.2, 0.25, -1.25]].forEach(([x, h, z]) => {
    const d = new THREE.Mesh(dripGeo, mat);
    d.scale.y = h / 0.3;
    d.position.set(x, -0.52 - h * 0.1, z);
    g.add(d);
  });
  return g;
}

function tomato(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#D3231A', roughness: 0.3, emissive: '#3a0500', emissiveIntensity: 0.4 });
  const inner = new THREE.MeshStandardMaterial({ color: '#F0604A', roughness: 0.4 });
  [[-0.35, 0.1, 0.35], [0.55, -0.1, -0.4]].forEach(([x, z, rot], i) => {
    const t = new THREE.Group();
    const geo = new THREE.CylinderGeometry(1.0, 1.0, 0.13, 48);
    t.add(new THREE.Mesh(geo, mat));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.135, 36), inner);
    t.add(core);
    t.position.set(x as number, i * 0.07, z as number);
    t.rotation.y = rot as number;
    g.add(t);
  });
  return g;
}

function lettuce(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#6CC040', roughness: 0.45, side: THREE.DoubleSide, vertexColors: true });
  for (let k = 0; k < 2; k++) {
    const geo = new THREE.RingGeometry(0.02, 1.95 - k * 0.1, 72, 14);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const a = Math.atan2(z, x) + k;
      const r = Math.hypot(x, z) / 1.95;
      const ruf = 1 + 0.09 * Math.sin(a * 9) * r;
      pos.setX(i, x * ruf);
      pos.setZ(i, z * ruf);
      pos.setY(i, Math.sin(a * 11) * 0.13 * r * r + Math.sin(a * 5 + r * 6) * 0.08 * r + (k ? 0.07 : 0) - r * r * 0.12);
    }
    geo.computeVertexNormals();
    vcolor(geo, (x, _y, z) => {
      const r = Math.hypot(x, z) / 1.95;
      return new THREE.Color().setHSL(0.27 + 0.01 * r, 0.62, 0.3 + 0.2 * r);
    });
    g.add(new THREE.Mesh(geo, mat));
  }
  return g;
}

export async function createBurger(opts: {
  container: HTMLElement;
  labels: HTMLElement[];
  coarse: boolean;
}): Promise<BurgerApi> {
  const { container, labels, coarse } = opts;
  const mode = new URLSearchParams(location.search).get('lq'); // testes sem GPU: 1 = leve, hq = qualidade alta com poucos quadros
  const lq = mode === '1', hq = mode === 'hq', throttle = lq || hq;
  const renderer = new THREE.WebGLRenderer({ antialias: (!coarse && !lq) || hq, alpha: true, powerPreference: 'high-performance' });
  const maxDpr = lq ? 0.5 : coarse ? 1.5 : 2;
  renderer.setPixelRatio(hq ? 2 : Math.min(window.devicePixelRatio || 1, maxDpr));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  if (!lq) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.28;
    pmrem.dispose();
  }

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const key = new THREE.DirectionalLight('#ff9a4a', 2.6);
  key.position.set(4, 7, 5);
  const rim = new THREE.DirectionalLight('#ff4a1c', 2.4);
  rim.position.set(-6, 3, -4);
  const fill = new THREE.HemisphereLight('#ffd9a8', '#2a0d05', 0.5);
  scene.add(key, rim, fill);

  const group = new THREE.Group();
  scene.add(group);
  const layers = [bottomBun(), patty(), cheese(), tomato(), lettuce(), topBun()];
  const baseY = [0, 0.74, 0.98, 1.1, 1.22, 1.3];
  const tilt = new THREE.Group();
  group.add(tilt);
  layers.forEach((l, i) => { l.position.y = baseY[i]; tilt.add(l); });
  const CENTER = 1.15;
  tilt.position.y = -CENTER;

  const state = { p: 0, yaw: 0.4, yawVel: 0, px: 0, py: 0, drop: [0, 0, 0, 0, 0, 0], visible: true, dragging: false, lastX: 0, t: 0, scrollYaw: 0 };

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // enquadra: altura necessária cresce com a explosão
    const portrait = camera.aspect < 0.9;
    const dist = portrait ? 15.5 / Math.min(1, camera.aspect * 1.25) * 0.82 : 17.5;
    camera.position.set(0, 3.6, dist);
    camera.lookAt(0, portrait ? 0.0 : 0.2, 0);
    camera.updateProjectionMatrix();
  }
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const v = new THREE.Vector3();
  function render(dt: number) {
    state.t += dt;
    const e = 0.5 - 0.5 * Math.cos(2 * Math.PI * state.p); // 0 -> 1 -> 0
    const gap = camera.aspect < 0.9 ? 0.86 : 1.12;
    layers.forEach((l, i) => {
      l.position.y = baseY[i] + (i - 2.5) * gap * e * 1.05 + state.drop[i];
      l.rotation.y = (i % 2 ? 1 : -1) * e * 0.5 + (i === 4 ? state.t * 0.0 : 0);
    });
    if (!state.dragging) {
      state.yaw += state.yawVel * dt;
      state.yawVel += (0.16 - state.yawVel) * Math.min(1, dt * 1.5); // volta ao giro lento
    }
    group.rotation.y = state.yaw + state.p * Math.PI * 2;
    const tx = state.py * 0.18, tz = state.px * 0.1;
    group.rotation.x += (tx + 0.12 - group.rotation.x) * Math.min(1, dt * 6);
    group.rotation.z += (tz - group.rotation.z) * Math.min(1, dt * 6);
    group.position.y = Math.sin(state.t * 1.1) * 0.05;
    renderer.render(scene, camera);

    // posiciona etiquetas nas camadas
    const h = container.clientHeight;
    labels.forEach((el, i) => {
      v.set(0, layers[i].position.y - CENTER + (i === 5 ? 0.4 : 0.15), 0).applyMatrix4(group.matrixWorld).project(camera);
      const y = (1 - (v.y * 0.5 + 0.5)) * h;
      el.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      const on = e > 0.55;
      el.style.opacity = on ? String(Math.min(1, (e - 0.55) * 4)) : '0';
    });
  }

  // arrastar para girar
  const onDown = (ev: PointerEvent) => { state.dragging = true; state.lastX = ev.clientX; canvas.setPointerCapture(ev.pointerId); };
  const onMove = (ev: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    state.px = ((ev.clientX - r.left) / r.width - 0.5) * 2;
    state.py = ((ev.clientY - r.top) / r.height - 0.5) * 2;
    if (state.dragging) {
      const dx = ev.clientX - state.lastX;
      state.lastX = ev.clientX;
      state.yaw += dx * 0.012;
      state.yawVel = dx * 0.5;
    }
  };
  const onUp = () => { state.dragging = false; };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', () => { state.px = 0; state.py = 0; });

  // loop só enquanto visível
  let raf = 0, last = performance.now();
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop);
    if (throttle && now - last < 400) return; // modo de teste sem GPU: poucos quadros
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    render(dt);
  };
  const start = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; };
  const io = new IntersectionObserver(([en]) => { state.visible = en.isIntersecting; en.isIntersecting && !document.hidden ? start() : stop(); }, { threshold: 0 });
  io.observe(container);
  const onVis = () => (document.hidden ? stop() : state.visible && start());
  document.addEventListener('visibilitychange', onVis);

  // entrada: camadas caem e se montam
  state.drop = [0, 7, 8, 9, 10, 12];
  const tl = gsap.timeline({ delay: 0.15 });
  layers.forEach((_, i) => {
    tl.to(state.drop, { [i]: 0, duration: 1.1, ease: 'bounce.out' } as gsap.TweenVars, 0.12 * i);
  });
  tl.fromTo(state, { yaw: -1.6 }, { yaw: 0.4, duration: 1.8, ease: 'power3.out' }, 0);

  render(0.016);

  void LAYER_NAMES;
  return {
    setProgress(p: number) { state.p = p; },
    destroy() {
      stop();
      io.disconnect(); ro.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      tl.kill();
      renderer.dispose();
      canvas.remove();
    },
  };
}
