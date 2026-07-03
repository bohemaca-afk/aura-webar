import * as THREE from "three";

/* ============================================================
   АУРА — WebAR досвід кав'ярні «Богема»
   Повністю безкоштовний стек: Three.js (CDN, MIT) + Web Audio API.
   Без комерційних SDK, без зовнішніх аудіо/3D-файлів —
   геометрія та звук генеруються процедурно.
   ============================================================ */

/* ---------------------- Допоміжні утиліти ---------------------- */
const $ = (id) => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const choice = (arr) => arr[Math.floor(Math.random() * arr.length)];

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  $(id).classList.add("active");
}

function easeOutBack(t) {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}
function easeInOutSine(t) {
  return -(Math.cos(Math.PI * t) - 1) / 2;
}

/* Простий tween без залежностей */
function tween({ duration, onUpdate, onComplete, ease = (t) => t }) {
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    onUpdate(ease(t));
    if (t < 1) requestAnimationFrame(frame);
    else if (onComplete) onComplete();
  }
  requestAnimationFrame(frame);
}

/* ============================================================
   ЗВУК — усе синтезується через Web Audio API (нуль зовнішніх файлів)
   ============================================================ */
const Audio_ = (() => {
  let ctx = null;
  let master = null;
  let musicTimer = null;
  let muted = false;

  function init() {
    if (ctx) return;
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    startAmbientLoop();
  }

  function resume() {
    if (ctx && ctx.state === "suspended") ctx.resume();
  }

  function toneEnv({ freq, dur = 0.6, type = "sine", gain = 0.18, attack = 0.01, out = ctx?.destination }) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    env.gain.setValueAtTime(0, ctx.currentTime);
    env.gain.linearRampToValueAtTime(gain, ctx.currentTime + attack);
    env.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
    osc.connect(env).connect(out || master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.05);
  }

  /* Магічна музична скринька — пентатонічні дзвіночки, що зациклюються
     процедурно (тому без "швів") */
  function startAmbientLoop() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]; // C pentatonic
    function tick() {
      if (!muted && ctx) {
        toneEnv({ freq: choice(scale), dur: rand(1.6, 2.4), type: "sine", gain: 0.05, attack: 0.05 });
        if (Math.random() < 0.35) {
          toneEnv({ freq: choice(scale) * 2, dur: rand(1.0, 1.6), type: "sine", gain: 0.025, attack: 0.08 });
        }
      }
      musicTimer = setTimeout(tick, rand(1400, 2600));
    }
    tick();
  }

  function click() {
    if (!ctx || muted) return;
    toneEnv({ freq: rand(1400, 1900), dur: 0.045, type: "square", gain: 0.035, attack: 0.001 });
  }

  function chime() {
    if (!ctx || muted) return;
    [659.25, 830.6, 987.77].forEach((f, i) =>
      setTimeout(() => toneEnv({ freq: f, dur: 0.9, type: "sine", gain: 0.09 }), i * 70)
    );
  }

  function whoosh() {
    if (!ctx || muted) return;
    const bufferSize = ctx.sampleRate * 1.1;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(200, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2200, ctx.currentTime + 0.9);
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.1);
    noise.connect(filter).connect(gain).connect(master);
    noise.start();
  }

  function setMuted(v) {
    muted = v;
    if (master) master.gain.value = v ? 0 : 0.5;
  }

  return { init, resume, click, chime, whoosh, setMuted, get muted() { return muted; } };
})();

/* ============================================================
   ГЛОБАЛЬНИЙ СТАН
   ============================================================ */
let arMode = false;
let sceneReady = false;

/* ============================================================
   ІНІЦІАЛІЗАЦІЯ UI / ЕКРАНІВ
   ============================================================ */
function bootAudioOnce() {
  Audio_.init();
  Audio_.resume();
}

function toggleMuteAll() {
  const next = !Audio_.muted;
  Audio_.setMuted(next);
  const icon = next ? "🔇" : "🔊";
  $("btn-mute").textContent = icon;
  $("btn-hud-mute").textContent = icon;
}

$("btn-mute").addEventListener("click", () => { bootAudioOnce(); toggleMuteAll(); });
$("btn-hud-mute").addEventListener("click", () => { bootAudioOnce(); toggleMuteAll(); });

$("btn-ar").addEventListener("click", () => {
  bootAudioOnce();
  arMode = true;
  goToPermission();
});
$("btn-salon").addEventListener("click", () => {
  bootAudioOnce();
  arMode = false;
  goToLoading();
});
$("btn-permission-skip").addEventListener("click", () => {
  arMode = false;
  goToLoading();
});
$("btn-grant-permission").addEventListener("click", requestCamera);
$("btn-retry-permission").addEventListener("click", requestCamera);

$("btn-selfie").addEventListener("click", () => {
  $("dialogue-box").classList.add("hidden");
  $("selfie-overlay").classList.remove("hidden");
});
$("btn-selfie-back").addEventListener("click", () => {
  $("selfie-overlay").classList.add("hidden");
  $("dialogue-box").classList.remove("hidden");
});

function goToPermission() {
  showScreen("screen-permission");
  $("permission-denied-help").classList.add("hidden");
}

async function requestCamera() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    const video = $("camera-feed");
    video.srcObject = stream;
    video.style.display = "block";
    $("permission-denied-help").classList.add("hidden");
    goToLoading();
  } catch (err) {
    $("permission-denied-help").classList.remove("hidden");
  }
}

function goToLoading() {
  showScreen("screen-loading");
  const messages = ["Пробудження духу…", "Розкладання карт Таро…", "Запалювання золотих іскор…", "Майже поруч…"];
  let i = 0;
  $("loading-status").textContent = messages[0];
  const t = setInterval(() => {
    i++;
    if (i >= messages.length) { clearInterval(t); return; }
    $("loading-status").textContent = messages[i];
  }, 420);

  setTimeout(() => {
    clearInterval(t);
    showScreen("screen-experience");
    if (!sceneReady) initThree();
    else resetSceneForReplay();
    startSpawnSequence();
  }, 1700);
}

/* ============================================================
   THREE.JS СЦЕНА
   ============================================================ */
let renderer, scene, camera, canvas;
let portalGroup, spiritGroup, particles, cardsGroup;
let cardMeshes = [];
let raycaster, pointer;
let clock;
let pointerParallax = { x: 0, y: 0 };

function initThree() {
  sceneReady = true;
  canvas = $("three-canvas");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor(0x000000, 0);

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 1.4, 4.2);
  camera.lookAt(0, 1.1, 0);

  const ambient = new THREE.AmbientLight(0x2d5c47, 1.1);
  scene.add(ambient);
  const goldLight = new THREE.PointLight(0xf2d98a, 4.5, 12, 2);
  goldLight.position.set(0, 2.6, 1.6);
  scene.add(goldLight);
  const rim = new THREE.PointLight(0x1e5d47, 2.2, 10);
  rim.position.set(-2, 1, -2);
  scene.add(rim);

  clock = new THREE.Clock();
  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2(-10, -10);

  portalGroup = buildPortal();
  scene.add(portalGroup);

  spiritGroup = buildSpirit();
  scene.add(spiritGroup);

  cardsGroup = buildCards();
  scene.add(cardsGroup);

  particles = buildParticles();
  scene.add(particles);

  window.addEventListener("resize", onResize);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("deviceorientation", onDeviceOrientation, true);

  renderer.setAnimationLoop(renderLoop);
}

function onResize() {
  if (!renderer) return;
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}

function onPointerMove(e) {
  pointerParallax.x = (e.clientX / window.innerWidth - 0.5) * 2;
  pointerParallax.y = (e.clientY / window.innerHeight - 0.5) * 2;
}

function onDeviceOrientation(e) {
  if (e.gamma == null) return;
  pointerParallax.x = Math.max(-1, Math.min(1, e.gamma / 30));
  pointerParallax.y = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
}

function onPointerDown(e) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(cardMeshes, false);
  if (hits.length) handleCardTap(hits[0].object);
}

/* ---------------- Портал ---------------- */
function buildPortal() {
  const group = new THREE.Group();
  group.position.set(0, 0.02, 0);
  group.scale.setScalar(0.001);

  const ringGeo = new THREE.TorusGeometry(0.85, 0.02, 16, 100);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xc9a24b, emissive: 0xf2d98a, emissiveIntensity: 1.4, metalness: 0.6, roughness: 0.3,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const ring2Geo = new THREE.TorusGeometry(0.62, 0.008, 12, 90);
  const ring2 = new THREE.Mesh(ring2Geo, ringMat.clone());
  ring2.rotation.x = Math.PI / 2;
  group.add(ring2);
  group.userData.ring2 = ring2;

  const discTex = makeRadialGlowTexture("#f2d98a", "#0d3a2c");
  const discMat = new THREE.MeshBasicMaterial({ map: discTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.005;
  group.add(disc);

  return group;
}

function makeRadialGlowTexture(inner, outer) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, inner + "");
  g.addColorStop(1, outer + "00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

/* ---------------- Дух Аура ---------------- */
const spiritUniforms = { time: { value: 0 } };

function spiritShaderMaterial(coreColor, rimColor, opacity = 0.9, additive = false) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      time: spiritUniforms.time,
      colorCore: { value: new THREE.Color(coreColor) },
      colorRim: { value: new THREE.Color(rimColor) },
      opacity: { value: opacity },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      uniform float time;
      void main(){
        vUv = uv;
        vec3 pos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(pos,1.0);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      varying vec2 vUv;
      uniform float time;
      uniform vec3 colorCore;
      uniform vec3 colorRim;
      uniform float opacity;
      void main(){
        vec3 viewDir = normalize(vView);
        float fresnel = pow(1.0 - max(dot(viewDir, normalize(vNormal)), 0.0), 2.3);
        float pulse = 0.85 + 0.15 * sin(time * 1.6);
        vec3 color = mix(colorCore, colorRim, fresnel) * pulse;
        float alpha = clamp(fresnel * 1.3 + 0.22, 0.0, 1.0) * opacity;
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

function buildSpirit() {
  const group = new THREE.Group();
  group.position.set(0, 0.05, 0);
  group.visible = false;

  // Ядро — витягнута сфера (тіло)
  const bodyGeo = new THREE.SphereGeometry(0.42, 32, 32);
  bodyGeo.scale(1, 1.55, 1);
  const bodyMat = spiritShaderMaterial("#1e5d47", "#f2d98a", 0.85);
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.y = 1.05;
  group.add(body);

  // Голова
  const headGeo = new THREE.SphereGeometry(0.22, 24, 24);
  const headMat = spiritShaderMaterial("#245c48", "#f7e6ab", 0.92);
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.y = 1.72;
  group.add(head);

  // Очі — теплі золоті іскри
  const eyeGeo = new THREE.SphereGeometry(0.025, 8, 8);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf7e6ab });
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.07, 1.73, 0.19);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.07;
  group.add(eyeL, eyeR);

  // Мантія — стрічки з хвилястою анімацією у шейдері
  const ribbonMat = spiritShaderMaterial("#0d3a2c", "#c9a24b", 0.55, true);
  const ribbons = [];
  const ribbonCount = 5;
  for (let i = 0; i < ribbonCount; i++) {
    const geo = new THREE.PlaneGeometry(0.18, 1.15, 6, 24);
    const mesh = new THREE.Mesh(geo, ribbonMat.clone());
    const angle = (i / ribbonCount) * Math.PI * 2;
    mesh.position.set(Math.cos(angle) * 0.22, 0.55, Math.sin(angle) * 0.22);
    mesh.rotation.y = -angle;
    mesh.userData.phase = Math.random() * Math.PI * 2;
    ribbons.push(mesh);
    group.add(mesh);
    displaceRibbonAttribute(geo);
  }
  group.userData.ribbons = ribbons;
  group.userData.body = body;
  group.userData.head = head;

  return group;
}

/* зберігаємо базові позиції вершин стрічки для похитування в анімації */
function displaceRibbonAttribute(geo) {
  geo.userData.basePos = geo.attributes.position.array.slice();
}

function animateRibbon(mesh, time) {
  const geo = mesh.geometry;
  const base = geo.userData.basePos;
  const pos = geo.attributes.position;
  const phase = mesh.userData.phase;
  for (let i = 0; i < pos.count; i++) {
    const bx = base[i * 3];
    const by = base[i * 3 + 1];
    const bz = base[i * 3 + 2];
    const t = (by + 0.575) / 1.15; // 0 top .. 1 bottom-ish normalized
    const sway = Math.sin(time * 1.8 + phase + t * 5.0) * 0.09 * t;
    pos.setX(i, bx + sway);
    pos.setZ(i, bz + Math.cos(time * 1.4 + phase + t * 5.0) * 0.06 * t);
  }
  pos.needsUpdate = true;
}

/* ---------------- Карти Таро ---------------- */
const CARD_DEFS = [
  { type: "menu", glyph: "☕", label: "Підкріпитись" },
  { type: "prophecy", glyph: "🔮", label: "Пророцтво" },
  { type: "legend", glyph: "📜", label: "Таємниці" },
];

function makeCardTexture(glyph, label) {
  const w = 512, h = 768;
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const ctx = c.getContext("2d");

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#123c2e");
  g.addColorStop(1, "#07211a");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "#c9a24b";
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, w - 48, h - 48);
  ctx.lineWidth = 2;
  ctx.strokeRect(44, 44, w - 88, h - 88);

  ctx.save();
  ctx.shadowColor = "rgba(242,217,138,0.85)";
  ctx.shadowBlur = 40;
  ctx.font = "260px serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(glyph, w / 2, h / 2 - 40);
  ctx.restore();

  ctx.fillStyle = "#f2d98a";
  ctx.font = "italic 46px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(label, w / 2, h - 120);

  ctx.strokeStyle = "rgba(242,217,138,0.6)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(90, h - 170);
  ctx.lineTo(w - 90, h - 170);
  ctx.stroke();

  return new THREE.CanvasTexture(c);
}

function buildCards() {
  const group = new THREE.Group();
  group.visible = false;
  const radius = 0.95;
  const baseY = 1.15;
  CARD_DEFS.forEach((def, i) => {
    const tex = makeCardTexture(def.glyph, def.label);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.15, side: THREE.DoubleSide });
    const geo = new THREE.PlaneGeometry(0.46, 0.7);
    const mesh = new THREE.Mesh(geo, mat);
    const angle = (i - 1) * 0.5; // fan spread
    mesh.position.set(Math.sin(angle) * radius, baseY, 0.6 + Math.cos(angle) * radius * 0.25);
    mesh.rotation.y = -angle * 0.9;
    mesh.rotation.z = -angle * 0.15;
    mesh.userData.type = def.type;
    mesh.userData.basePos = mesh.position.clone();
    mesh.userData.baseRotY = mesh.rotation.y;
    mesh.userData.phase = i * 1.3;
    mesh.userData.spinning = false;
    group.add(mesh);
    cardMeshes.push(mesh);
  });
  return group;
}

/* ---------------- Частки (золоті іскри) ---------------- */
function buildParticles() {
  const count = 220;
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const speeds = new Float32Array(count);
  const radii = new Float32Array(count);
  const angles = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const r = rand(0.05, 0.9);
    const a = rand(0, Math.PI * 2);
    radii[i] = r;
    angles[i] = a;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = rand(0, 2.0);
    positions[i * 3 + 2] = Math.sin(a) * r;
    speeds[i] = rand(0.15, 0.5);
  }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.userData = { speeds, radii, angles };

  const sprite = makeRadialGlowTexture("#f7e6ab", "#c9a24b");
  const mat = new THREE.PointsMaterial({
    size: 0.045,
    map: sprite,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    color: 0xf2d98a,
    opacity: 0.9,
  });
  const points = new THREE.Points(geo, mat);
  points.visible = false;
  return points;
}

function animateParticles(dt, active) {
  if (!active) return;
  const geo = particles.geometry;
  const pos = geo.attributes.position;
  const { speeds, radii, angles } = geo.userData;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i) + speeds[i] * dt;
    if (y > 2.1) y = 0;
    angles[i] += dt * 0.3;
    const r = radii[i];
    pos.setX(i, Math.cos(angles[i]) * r);
    pos.setZ(i, Math.sin(angles[i]) * r);
    pos.setY(i, y);
  }
  pos.needsUpdate = true;
}

/* ============================================================
   ПОСЛІДОВНІСТЬ МАТЕРІАЛІЗАЦІЇ (Ентранс-шоу)
   ============================================================ */
function resetSceneForReplay() {
  portalGroup.scale.setScalar(0.001);
  spiritGroup.visible = false;
  spiritGroup.scale.setScalar(0.001);
  cardsGroup.visible = false;
  cardMeshes.forEach((m) => {
    m.scale.setScalar(0.001);
    m.position.y = 3.5;
  });
  particles.visible = false;
  $("dialogue-box").classList.add("hidden");
  $("dialogue-text").textContent = "";
}

function startSpawnSequence() {
  resetSceneForReplay();
  Audio_.whoosh();

  // 1. Портал розкривається
  tween({
    duration: 900,
    ease: easeOutBack,
    onUpdate: (t) => portalGroup.scale.setScalar(Math.max(0.001, t)),
  });

  // 2. Частки з'являються
  setTimeout(() => { particles.visible = true; }, 300);

  // 3. Дух піднімається
  setTimeout(() => {
    spiritGroup.visible = true;
    Audio_.chime();
    tween({
      duration: 1100,
      ease: easeOutBack,
      onUpdate: (t) => {
        spiritGroup.scale.setScalar(Math.max(0.001, t));
        spiritGroup.position.y = -0.3 + t * 0.35;
      },
    });
  }, 700);

  // 4. Карти вилітають на орбіту і шикуються у віяло
  setTimeout(() => {
    cardsGroup.visible = true;
    Audio_.chime();
    cardMeshes.forEach((m, i) => {
      const target = m.userData.basePos;
      setTimeout(() => {
        tween({
          duration: 800,
          ease: easeOutBack,
          onUpdate: (t) => {
            m.scale.setScalar(Math.max(0.001, t));
            m.position.y = 3.5 + (target.y - 3.5) * t;
          },
        });
      }, i * 150);
    });
  }, 1500);

  // 5. Привітання Аури
  setTimeout(() => {
    greetUser();
  }, 2600);
}

/* ============================================================
   ДІАЛОГ (ефект друкарської машинки)
   ============================================================ */
const GREETINGS = {
  morning: [
    "Доброго ранку, подорожній. Аромат свіжозмеленої кави ще тільки прокидається разом із сонцем — приєднуйтесь.",
    "Ранок у Богемі пахне корицею й обіцянками. Я — Аура, дух цього дому. Що покаже вам сьогодні доля?",
  ],
  day: [
    "Вітаю опівдні! Час на мить зупинитись, вдихнути аромат кави та зазирнути у три карти долі.",
    "День у розпалі, а я вже тут, серед пари від філіжанок. Оберіть карту — я щось та й підкажу.",
  ],
  evening: [
    "Добрий вечір. Свічки тихо тремтять, і саме час для теплої розмови та келиха чогось затишного.",
    "Вечір — мій улюблений час. Тіні довші, а таємниці — цікавіші. Готові дізнатись більше?",
  ],
  night: [
    "Тиха ніч огортає Хрещатик… а я, дух Богеми, чекав саме на вас. Що привело вас так пізно?",
    "Опівнічна тиша найкраще зберігає легенди цього міста. Хочете почути одну?",
  ],
};

function timeOfDayKey() {
  const h = new Date().getHours();
  if (h >= 5 && h < 11) return "morning";
  if (h >= 11 && h < 17) return "day";
  if (h >= 17 && h < 22) return "evening";
  return "night";
}

function typewrite(text, el, speed = 34, onDone) {
  el.textContent = "";
  let i = 0;
  const t = setInterval(() => {
    el.textContent += text[i];
    if (text[i] !== " ") Audio_.click();
    i++;
    if (i >= text.length) { clearInterval(t); if (onDone) onDone(); }
  }, speed);
}

function greetUser() {
  $("dialogue-box").classList.remove("hidden");
  const text = choice(GREETINGS[timeOfDayKey()]);
  typewrite(text, $("dialogue-text"));
}

function sayLine(text) {
  $("dialogue-box").classList.remove("hidden");
  typewrite(text, $("dialogue-text"));
}

/* ============================================================
   ВЗАЄМОДІЯ З КАРТАМИ
   ============================================================ */
const PROPHECIES = [
  "Сьогодні час уповільнить свій біг за філіжанкою міцної кави. Чекайте на поетичну звістку.",
  "Хтось, кого ви давно не бачили, згадає про вас раніше, ніж сяде сонце.",
  "Маленьке рішення, прийняте сьогодні за цим столиком, обернеться приємним дивом за тиждень.",
  "Аромат кориці приведе до розмови, яка залишиться з вами надовго.",
  "Не поспішайте із висновками — найкраще ще заварюється, як добра кава.",
  "Сьогоднішній вечір приховує маленьку, але щиру радість. Будьте уважні.",
  "Хмара за вікном розійдеться швидше, ніж ви очікуєте — як і ваші сумніви.",
  "Хтось усміхнеться вам сьогодні щиро — усміхніться у відповідь, це важливо.",
];

const LEGENDS = [
  "Кажуть, під старими будівлями Хрещатика в Черкасах донині ховаються підземні ходи — колись ними носили каву просто із порту на набережну.",
  "Легенда розповідає, що актори давнього черкаського театру залишали монету на підвіконні «для духів куліс» — на удачу перед прем'єрою.",
  "Старожили згадують: у надвечір'я на Хрещатику інколи чути далекий сміх — ніби місто пам'ятає всі розмови, що велися в його кав'ярнях.",
  "Подейкують, що ім'я Заньковецької й донині оберігає черкаські сцени — тож актори перед виходом торкаються лаштунків.",
  "Кажуть, перша кав'ярня на цій вулиці з'явилася там, де колись бив підземний струмок — тому кава тут завжди виходить особливо м'якою.",
  "Стара легенда стверджує: якщо загадати бажання під час першого ковтка кави в Богемі, воно неодмінно почує вас — головне, нікому не розповідати.",
];

const MENU_ITEMS = [
  { name: "Фірмова кава Богема", desc: "Еспресо на власному бленді з нотами какао та карамелізованого горіха." },
  { name: "Медовий тарт з горіхом", desc: "Хрумка основа, карамелізований мед, злегка гірка нотка кави в кремі." },
  { name: "Келих вина «Вечір у Богемі»", desc: "Легке, ароматне, ідеальне для тихої розмови за столиком." },
  { name: "Матча-latte з лавандою", desc: "Освіжаюче поєднання гіркуватої матчі та ніжної лаванди." },
];

const ADVICE_LINES = [
  "О, чудовий вибір — саме такий смак пасує мріям, що збуваються повільно.",
  "Це замовлення обирають ті, хто вміє насолоджуватись миттю. Довіртесь смаку.",
  "Аромат цієї страви, кажуть, приваблює приємні несподіванки.",
  "Дух Богеми схвалює: саме цей смак найкраще пасує сьогоднішньому вечору.",
  "Спробуйте — і, можливо, саме ця філіжанка стане початком гарної історії.",
];

function handleCardTap(mesh) {
  if (mesh.userData.spinning) return;
  mesh.userData.spinning = true;
  Audio_.chime();
  const baseY = mesh.userData.baseRotY;
  tween({
    duration: 620,
    ease: easeInOutSine,
    onUpdate: (t) => { mesh.rotation.y = baseY + t * Math.PI * 2; },
    onComplete: () => {
      mesh.rotation.y = baseY;
      mesh.userData.spinning = false;
      openCardModal(mesh.userData.type);
    },
  });
}

function openCardModal(type) {
  if (type === "menu") openMenuModal();
  else if (type === "prophecy") openSimpleModal("Пророцтво", "🔮", choice(PROPHECIES));
  else if (type === "legend") openSimpleModal("Таємниці Хрещатика", "📜", choice(LEGENDS));
}

function openSimpleModal(title, eyebrowIcon, bodyText) {
  const panel = $("modal-panel");
  panel.innerHTML = `
    <button class="btn btn-ghost btn-small modal-close" id="modal-close-btn">Закрити ✕</button>
    <span class="modal-eyebrow">${eyebrowIcon} Аура каже</span>
    <h2>${title}</h2>
    <p class="modal-body">${bodyText}</p>
  `;
  $("modal-overlay").classList.remove("hidden");
  $("modal-close-btn").addEventListener("click", closeModal);
  sayLine("Оберіть іншу карту, коли будете готові дізнатись більше…");
}

function openMenuModal() {
  const panel = $("modal-panel");
  const itemsHtml = MENU_ITEMS.map((item, idx) => `
    <div class="dish">
      <div class="dish-name">${item.name}</div>
      <div class="dish-desc">${item.desc}</div>
      <button class="btn btn-ghost btn-small ask-aura" data-idx="${idx}">Спитати пораду Аури</button>
      <div class="dish-advice" id="advice-${idx}"></div>
    </div>
  `).join("");

  panel.innerHTML = `
    <button class="btn btn-ghost btn-small modal-close" id="modal-close-btn">Закрити ✕</button>
    <span class="modal-eyebrow">☕ Фірмове меню</span>
    <h2>Підкріпитись у Богемі</h2>
    ${itemsHtml}
    <a class="menu-order-link" href="https://bohema-cafe.choiceqr.com/" target="_blank" rel="noopener">Перейти до замовлення →</a>
  `;
  $("modal-overlay").classList.remove("hidden");
  $("modal-close-btn").addEventListener("click", closeModal);
  panel.querySelectorAll(".ask-aura").forEach((btn) => {
    btn.addEventListener("click", () => {
      Audio_.click();
      $("advice-" + btn.dataset.idx).textContent = "— " + choice(ADVICE_LINES);
    });
  });
}

function closeModal() {
  $("modal-overlay").classList.add("hidden");
}
$("modal-overlay").addEventListener("click", (e) => {
  if (e.target.id === "modal-overlay") closeModal();
});

/* ============================================================
   ЦИКЛ РЕНДЕРИНГУ
   ============================================================ */
function renderLoop() {
  const dt = clock.getDelta();
  const t = clock.elapsedTime;
  spiritUniforms.time.value = t;

  if (portalGroup) {
    portalGroup.userData.ring2.rotation.z = t * 0.4;
  }

  if (spiritGroup && spiritGroup.visible) {
    spiritGroup.position.y += 0; // base handled by tween; add bob:
    const bob = Math.sin(t * 1.1) * 0.03;
    spiritGroup.userData.body.position.y = 1.05 + bob;
    spiritGroup.userData.head.position.y = 1.72 + bob;
    spiritGroup.rotation.y = Math.sin(t * 0.3) * 0.15 + pointerParallax.x * 0.15;
    spiritGroup.userData.ribbons.forEach((r) => animateRibbon(r, t));
  }

  if (cardsGroup && cardsGroup.visible) {
    cardMeshes.forEach((m) => {
      if (m.userData.spinning) return;
      const float = Math.sin(t * 1.3 + m.userData.phase) * 0.04;
      m.position.y = m.userData.basePos.y + float;
    });
  }

  animateParticles(dt, particles.visible);

  // легкий параллакс камери
  camera.position.x += (pointerParallax.x * 0.4 - camera.position.x) * 0.04;
  camera.position.y += (1.4 - pointerParallax.y * 0.25 - camera.position.y) * 0.04;
  camera.lookAt(0, 1.15, 0);

  renderer.render(scene, camera);
}

/* iOS 13+ вимагає явного дозволу на deviceorientation після жесту користувача */
document.addEventListener("click", function requestOrientationOnce() {
  if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
    DeviceOrientationEvent.requestPermission().catch(() => {});
  }
  document.removeEventListener("click", requestOrientationOnce);
}, { once: true });
