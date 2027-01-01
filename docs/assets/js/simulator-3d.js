/* ═══════════════════════════════════════════════════════════════════════
   HSWDC — 화옹지구 3D 심시티 다이오라마 (simulator-3d.js)
   · 실제 서울·경기·화성 서해안 지도(고온항/화옹지구) 위에 구현한 인터랙티브
     Three.js 3D isometric diorama.
   · 모든 단계·수치·건물·노선은 개념·추정 시뮬레이션이며 확정된 정부 계획이나
     공식 예측이 아닙니다.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const wrap = document.getElementById('sc3dWrap');
  if (!wrap) return;

  const stageEl = document.getElementById('sc3dStage');
  const labelsEl = document.getElementById('sc3dLabels');
  const loadingEl = document.getElementById('sc3dLoading');
  const fallbackEl = document.getElementById('sc3dFallback');
  const fallbackMsgEl = document.getElementById('sc3dFallbackMsg');
  const retryEl = document.getElementById('sc3dRetry');
  const cardEl = document.getElementById('sc3dCard');
  const cardBadge = document.getElementById('sc3dCardBadge');
  const cardTitle = document.getElementById('sc3dCardTitle');
  const cardRole = document.getElementById('sc3dCardRole');
  const cardBenefit = document.getElementById('sc3dCardBenefit');
  const cardFocusBtn = document.getElementById('sc3dCardFocus');
  const cardActivateBtn = document.getElementById('sc3dCardActivate');
  const cardPointsEl = document.getElementById('sc3dCardPoints');
  const cardCloseBtn = document.getElementById('sc3dCardClose');
  const cardCloseBtn2 = document.getElementById('sc3dCardClose2');

  let engine = null;
  let pendingState = null;

  const API = {
    ready: false,
    update: function (phase, toggles) {
      if (engine) engine.update(phase, toggles);
      else pendingState = { phase: phase, toggles: toggles };
    },
    setMood: function (name) { if (engine) engine.setMood(name); },
    focusLandmark: function (id) { if (engine) engine.focusLandmark(id); },
    getState: function () { return engine && engine.getState ? engine.getState() : null; }
  };
  window.HwaseongSim3D = API;

  if (retryEl) retryEl.addEventListener('click', function () { window.location.reload(); });

  function showFallback(message) {
    if (fallbackMsgEl && message) fallbackMsgEl.textContent = message;
    if (fallbackEl) fallbackEl.hidden = false;
    if (loadingEl) loadingEl.classList.add('is-done');
    wrap.classList.add('has-fallback');
    wrap.classList.remove('is-ready');
  }

  function getDomState() {
    const mapWrap = document.getElementById('scMapWrap');
    let phase = 0;
    let toggles = [];
    if (mapWrap) {
      phase = parseInt(mapWrap.dataset.phase || '0', 10) || 0;
      toggles = String(mapWrap.dataset.chips || '').split(',').filter(Boolean);
    }
    return { phase: phase, toggles: toggles };
  }

  function loadImage(url) {
    return new Promise(function (resolve, reject) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('map image load failed: ' + url)); };
      img.src = url;
    });
  }

  async function boot() {
    let THREE;
    let OrbitControls;
    try {
      const threeMod = await import('three');
      THREE = threeMod;
      const ocMod = await import('three/addons/controls/OrbitControls.js');
      OrbitControls = ocMod.OrbitControls;
    } catch (err) {
      console.error('[HSWDC 3D] Three.js module load failed', err);
      showFallback('3D 그래픽 라이브러리를 불러오지 못했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요. 단계·도시 타일 버튼과 균형 도시 대시보드는 그대로 이용할 수 있습니다.');
      return;
    }
    if (!THREE || !OrbitControls) {
      showFallback('3D 그래픽을 초기화하지 못했습니다. 단계·도시 타일 버튼과 균형 도시 대시보드는 그대로 이용할 수 있습니다.');
      return;
    }
    try {
      const api = await createEngine(THREE, OrbitControls);
      if (!api) return;
      engine = api;
      API.ready = true;
      wrap.classList.add('is-ready');
      wrap.classList.remove('has-fallback');
      if (fallbackEl) fallbackEl.hidden = true;
      if (loadingEl) loadingEl.classList.add('is-done');
      const initState = pendingState || getDomState();
      engine.update(initState.phase, initState.toggles);
    } catch (err) {
      console.error('[HSWDC 3D] init failed', err);
      showFallback('이 브라우저에서는 WebGL 3D 그래픽을 초기화하지 못했습니다. 단계·도시 타일 버튼과 균형 도시 대시보드는 그대로 이용할 수 있습니다.');
    }
  }

  /* ═══════════════════════════════════════════════════════════════════════
     ENGINE
     ═══════════════════════════════════════════════════════════════════════ */
  async function createEngine(THREE, OrbitControls) {
    const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const maxAniso = 8;

    /* ── 기본 상수 ─────────────────────────────────────────────────── */
    const MAP_URL = '../assets/img/hwaong_region_map.jpg';
    const MAP_W = 34;
    const MAP_H = MAP_W * (816 / 1383);        // 20.06
    const H_POS = new THREE.Vector3(-5.05, 0.16, 6.0);
    const LOCAL_S = 0.5;
    const GROUND_Y = 0.16;
    const localCenter = new THREE.Vector3(H_POS.x, GROUND_Y + 0.2, H_POS.z);
    const VIEW_DIR = new THREE.Vector3(0.52, 0.68, 0.62).normalize();
    const NORTH_VIEW_DIR = new THREE.Vector3(0.18, 0.66, -0.73).normalize();

    function w2l() {}
    function localToWorld(lx, ly, lz) {
      return new THREE.Vector3(H_POS.x + lx * LOCAL_S, H_POS.y + ly * LOCAL_S, H_POS.z + lz * LOCAL_S);
    }
    function pxWorld(px, py) {
      return new THREE.Vector3((px / 1383 - 0.5) * MAP_W, 0, (py / 816 - 0.5) * MAP_H);
    }

    /* ── 유틸 ──────────────────────────────────────────────────────── */
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function lerp(a, b, t) { return a + (b - a) * t; }
    function easeOutBack(t) {
      const c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
    }
    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }
    function smoothstep(a, b, x) {
      const t = clamp((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    }
    function rngFactory(seed) {
      let s = (seed || 1) >>> 0;
      return function () {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
      };
    }
    function makeCanvas(w, h) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }
    function canvasTex(canvas, srgb) {
      const t = new THREE.CanvasTexture(canvas);
      if (srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = maxAniso;
      return t;
    }

    /* ── 렌더러 & 씬 ────────────────────────────────────────────────── */
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch (err) {
      throw new Error('WebGLRenderer creation failed');
    }
    if (!renderer || !renderer.getContext()) throw new Error('WebGL context unavailable');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    renderer.domElement.style.display = 'block';
    stageEl.appendChild(renderer.domElement);
    const maxTextureAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xb8d8ea, 58, 175);

    const camera = new THREE.PerspectiveCamera(34, 1.35, 0.1, 320);
    camera.position.set(20, 24, 27);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.68;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.65;
    controls.screenSpacePanning = false;
    controls.minDistance = 3.2;
    controls.maxDistance = 112;
    controls.minPolarAngle = 0.16;
    controls.maxPolarAngle = 1.44;
    controls.autoRotateSpeed = 0.62;
    controls.target.copy(localCenter);
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

    /* ── 레지스트리 ────────────────────────────────────────────────── */
    const glowMats = [];         // { mat, day, sunset, night }
    const opacityMats = [];      // { mat, day, sunset, night }
    const growItems = [];
    const fadeItems = [];
    const proxies = [];
    const blinkers = [];
    const bobbers = [];
    const flights = [];
    const trailMats = [];
    const cars = [];
    const shuttles = [];
    const pointLights = [];
    const arcPulses = [];
    const labelDefs = [];
    const markerDefs = [];
    const activeMap = { rail: false, airport: false, construction: false, open: false, skyline: false, eco: false, hub: false, culture: false, gtx: false, edu: false, global: false, jobs: false, mall: false, hotel: false, hospital: false, mart: false, auto: false, cargohub: false, lifeCommon: false, hubArea: false };
    const featureLevel = { rail: 0, airport: 0, construction: 0, open: 0, skyline: 0, eco: 0, hub: 0, culture: 0, gtx: 0, edu: 0, global: 0, jobs: 0, mall: 0, hotel: 0, hospital: 0, mart: 0, auto: 0, cargohub: 0, lifeCommon: 0, hubArea: 0 };
    const trafficState = { level: 0.1, target: 0.1 };

    function registerGlow(mat, day, sunset, night) {
      glowMats.push({ mat: mat, day: day, sunset: sunset, night: night });
      return mat;
    }
    function registerMoodOpacity(mat, day, sunset, night) {
      opacityMats.push({ mat: mat, day: day, sunset: sunset, night: night });
      return mat;
    }
    function registerGrow(obj, feature, delay, mode) {
      const base = obj.scale.clone();
      obj.visible = false;
      obj.scale.set(base.x, 0.0001, base.z);
      const item = {
        obj: obj, base: base, feature: feature, delay: delay || 0, mode: mode || 'y',
        target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.72
      };
      growItems.push(item);
      return item;
    }
    function registerFade(meshes, feature, delay, baseOpacity) {
      const arr = Array.isArray(meshes) ? meshes : [meshes];
      const mat = arr[0].material;
      mat.transparent = true;
      mat.depthWrite = false;
      mat.opacity = 0;
      arr.forEach(function (m) { m.renderOrder = 3; m.visible = false; });
      const item = {
        meshes: arr, mat: mat, feature: feature, delay: delay || 0,
        baseOpacity: baseOpacity == null ? 1 : baseOpacity,
        target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55
      };
      fadeItems.push(item);
      return item;
    }

    /* ── 공유 지오메트리/머티리얼 ──────────────────────────────────── */
    const BOX = new THREE.BoxGeometry(1, 1, 1);
    function std(color, rough, metal, extra) {
      const p = Object.assign({ color: color, roughness: rough == null ? 0.65 : rough, metalness: metal == null ? 0.06 : metal });
      return new THREE.MeshStandardMaterial(Object.assign(p, extra || {}));
    }
    const MAT = {
      white: std(0xf0f3f7, 0.42, 0.08),
      whiteWarm: std(0xefe8da, 0.55, 0.03),
      pearl: std(0xf7f3ea, 0.28, 0.12, { side: THREE.DoubleSide }),
      roofWhite: std(0xf5f7fa, 0.3, 0.12, { side: THREE.DoubleSide }),
      concrete: std(0xc5ccd4, 0.82, 0.02),
      concreteDark: std(0x8f98a4, 0.82, 0.03),
      steel: std(0x9aa7b6, 0.4, 0.55),
      darkSteel: std(0x3d495a, 0.45, 0.5),
      asphalt: std(0x2e3646, 0.86, 0.02),
      earth: std(0x352e2a, 0.94, 0.0),
      sand: std(0xdcc79a, 0.9, 0.0),
      wood: std(0xa56f3d, 0.78, 0.02),
      woodDark: std(0x6f4a2c, 0.82, 0.02),
      grass: std(0x4b7d55, 0.92, 0.0),
      berm: std(0x3f7150, 0.95, 0.0),
      cream: std(0xe9dfcc, 0.78, 0.02),
      terracotta: std(0xb35f43, 0.8, 0.03),
      slateRoof: std(0x4b6687, 0.68, 0.08),
      charcoal: std(0x3b4452, 0.7, 0.08),
      brownRoof: std(0x815638, 0.8, 0.04),
      hubWhite: std(0xeef3f8, 0.35, 0.12),
      hubDark: std(0x5a6a7d, 0.6, 0.25),
      hubGlass: std(0x3a82b8, 0.18, 0.42, { emissive: 0x1a4d78, emissiveIntensity: 0.15 }),
      yellow: std(0xd9b554, 0.7, 0.1),
      pinkMetal: std(0xe6a0bb, 0.36, 0.32, { emissive: 0x7a2b48, emissiveIntensity: 0.06 }),
      cyanDark: std(0x274c62, 0.36, 0.3)
    };
    const goldTrimMat = registerGlow(std(0xdcb565, 0.3, 0.68, { emissive: 0xffc35a, emissiveIntensity: 0.25 }), 0.25, 1.05, 2.1);
    const cyanTrimMat = registerGlow(std(0x1d8aa3, 0.32, 0.35, { emissive: 0x1fc8e8, emissiveIntensity: 0.5 }), 0.7, 1.5, 2.9);
    const warmWinMat = registerGlow(std(0xffe2a8, 0.5, 0.02, { emissive: 0xffbe62, emissiveIntensity: 0.12 }), 0.06, 0.85, 2.3);
    const ferrisRimMat = registerGlow(std(0xffdca0, 0.36, 0.3, { emissive: 0xffa94d, emissiveIntensity: 0.35 }), 0.28, 1.3, 3.0);
    const ferrisBulbMat = registerGlow(std(0xffc7de, 0.35, 0.2, { emissive: 0xff7eb6, emissiveIntensity: 0.35 }), 0.25, 1.35, 3.1);
    const carHeadMat = registerGlow(std(0xfff4d6, 0.4, 0.1, { emissive: 0xfff0c2, emissiveIntensity: 0.35 }), 0.25, 1.4, 3.0);
    const carTailMat = registerGlow(std(0xff6b5a, 0.4, 0.1, { emissive: 0xff3d33, emissiveIntensity: 0.35 }), 0.2, 1.3, 2.8);
    const trainHeadMat = registerGlow(std(0xfff2cf, 0.4, 0.1, { emissive: 0xffe8a6, emissiveIntensity: 0.5 }), 0.35, 1.6, 3.4);
    const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff4d4d, toneMapped: false, transparent: true, opacity: 0.95 });
    const lagoonMat = registerGlow(std(0x1c7d92, 0.12, 0.28, { emissive: 0x0d4a5c, emissiveIntensity: 0.08, transparent: true, opacity: 0.92 }), 0.05, 0.35, 0.85);
    MAT.goldTrim = goldTrimMat;
    MAT.cyanTrim = cyanTrimMat;
    MAT.warmWin = warmWinMat;
    MAT.ferrisRim = ferrisRimMat;
    MAT.ferrisBulb = ferrisBulbMat;
    MAT.carHead = carHeadMat;
    MAT.carTail = carTailMat;
    MAT.lagoon = lagoonMat;

    /* ── 메시 헬퍼 ──────────────────────────────────────────────────── */
    function addBox(parent, w, h, d, mat, x, y, z, opts) {
      opts = opts || {};
      const m = new THREE.Mesh(BOX, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      m.castShadow = opts.cast !== false;
      m.receiveShadow = opts.receive !== false;
      parent.add(m);
      return m;
    }
    function addCyl(parent, rTop, rBot, h, mat, x, y, z, seg, opts) {
      opts = opts || {};
      const geo = new THREE.CylinderGeometry(rTop, rBot, h, seg || 12);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      if (opts.rot) m.rotation.set(opts.rot[0], opts.rot[1], opts.rot[2]);
      m.castShadow = opts.cast !== false;
      m.receiveShadow = opts.receive !== false;
      parent.add(m);
      return m;
    }
    function addBeam(parent, a, b, thick, mat, opts) {
      opts = opts || {};
      const dir = new THREE.Vector3().subVectors(b, a);
      const len = dir.length() || 0.001;
      const m = new THREE.Mesh(BOX, mat);
      m.scale.set(thick, len, opts.depth || thick);
      m.position.copy(a).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
      m.castShadow = opts.cast !== false;
      m.receiveShadow = opts.receive !== false;
      parent.add(m);
      return m;
    }
    const PROXY_MAT = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, transparent: true, opacity: 0 });
    function addProxy(parent, sx, sy, sz, x, y, z, landmark, feature, opts) {
      opts = opts || {};
      const m = new THREE.Mesh(BOX, PROXY_MAT);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      if (opts.rotY) m.rotation.y = opts.rotY;
      m.userData.landmark = landmark;
      m.userData.infra = opts.infra || null;
      m.userData.feature = feature || null;
      m.visible = false;
      m.renderOrder = -1;
      parent.add(m);
      proxies.push(m);
      return m;
    }

    /* ══ 캔버스 텍스처 ══════════════════════════════════════════════ */
    // 1) 잔디(난류한 에메랄드·올리브)
    function makeGrassTexture() {
      const c = makeCanvas(256, 256);
      const g = c.getContext('2d');
      g.fillStyle = '#4a7852';
      g.fillRect(0, 0, 256, 256);
      const rnd = rngFactory(41);
      for (let i = 0; i < 320; i++) {
        const x = rnd() * 256, y = rnd() * 256, r = 4 + rnd() * 18;
        const tones = ['rgba(70,120,78,.20)', 'rgba(96,138,88,.18)', 'rgba(44,94,68,.22)', 'rgba(120,146,92,.12)', 'rgba(58,108,82,.20)'];
        g.fillStyle = tones[Math.floor(rnd() * tones.length)];
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      for (let i = 0; i < 40; i++) {
        g.strokeStyle = 'rgba(32,74,56,.12)';
        g.lineWidth = 1;
        const y = rnd() * 256;
        g.beginPath(); g.moveTo(0, y); g.lineTo(256, y + (rnd() - 0.5) * 30); g.stroke();
      }
      const t = canvasTex(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = maxTextureAniso;
      return t;
    }
    const grassTex = makeGrassTexture();
    grassTex.repeat.set(0.24, 0.24);

    // 2) 활주로 텍스처 (09/27, 임계구 표식, 센터라인, 터치다운존, 활주로 번호)
    function makeRunwayTexture() {
      const W = 1400, H = 106;
      const c = makeCanvas(W, H);
      const g = c.getContext('2d');
      g.fillStyle = '#343d4c';
      g.fillRect(0, 0, W, H);
      // subtle asphalt variation
      const rnd = rngFactory(9);
      for (let i = 0; i < 1800; i++) {
        g.fillStyle = 'rgba(' + (rnd() > 0.5 ? '255,255,255' : '0,0,0') + ',' + (0.015 + rnd() * 0.03) + ')';
        g.fillRect(rnd() * W, rnd() * H, 1 + rnd() * 5, 1);
      }
      // side stripes
      g.fillStyle = 'rgba(226,232,240,.78)';
      g.fillRect(0, 5, W, 2.4);
      g.fillRect(0, H - 8, W, 2.4);
      // threshold piano keys (left & right)
      function keys(x0, dir) {
        g.fillStyle = 'rgba(238,242,247,.94)';
        for (let i = 0; i < 8; i++) {
          const y = 16 + i * 10.2;
          g.fillRect(dir > 0 ? x0 : x0 - 45, y, 45, 4.4);
        }
      }
      keys(22, 1);
      keys(W - 22, -1);
      // runway designators 09 / 27 (rotated so tops point along runway direction)
      g.save();
      g.font = '900 52px "Noto Sans KR", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(242,246,250,.96)';
      g.translate(112, H / 2);
      g.rotate(Math.PI / 2);
      g.scale(1, 0.72);
      g.fillText('09', 0, 0);
      g.restore();
      g.save();
      g.translate(W - 112, H / 2);
      g.rotate(-Math.PI / 2);
      g.scale(1, 0.72);
      g.fillText('27', 0, 0);
      g.restore();
      // centerline dashes
      g.fillStyle = 'rgba(238,243,248,.92)';
      for (let x = 190; x < W - 190; x += 72) g.fillRect(x, H / 2 - 2.2, 42, 4.4);
      // aiming point blocks
      g.fillRect(275, 26, 50, 10); g.fillRect(275, H - 36, 50, 10);
      g.fillRect(W - 325, 26, 50, 10); g.fillRect(W - 325, H - 36, 50, 10);
      // touchdown zone marks
      g.fillStyle = 'rgba(232,238,244,.82)';
      [[195, 22, 20], [195, 72, 20], [540, 34, 8], [540, 72, 8], [620, 34, 8], [620, 72, 8]].forEach(function (m) {
        g.fillRect(m[0], m[1], 18, 3.4);
      });
      [[W - 220, 22, 20], [W - 220, 72, 20], [W - 560, 34, 8], [W - 560, 72, 8], [W - 640, 34, 8], [W - 640, 72, 8]].forEach(function (m) {
        g.fillRect(m[0], m[1], 18, 3.4);
      });
      const t = canvasTex(c);
      t.anisotropy = maxTextureAniso;
      return t;
    }
    const runwayTex = makeRunwayTexture();

    // 3) 콘크리트/광장 그리드 텍스처
    function makePavingTexture(base, line, grid) {
      const c = makeCanvas(128, 128);
      const g = c.getContext('2d');
      g.fillStyle = base; g.fillRect(0, 0, 128, 128);
      const rnd = rngFactory(17);
      for (let i = 0; i < 250; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (rnd() * 0.025) + ')';
        g.fillRect(rnd() * 128, rnd() * 128, 1 + rnd() * 3, 1);
      }
      g.strokeStyle = line; g.lineWidth = 1;
      for (let i = 0; i <= 128; i += grid) {
        g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.stroke();
        g.beginPath(); g.moveTo(0, i); g.lineTo(128, i); g.stroke();
      }
      const t = canvasTex(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      return t;
    }
    const padConcreteTex = makePavingTexture('#aeb7c0', 'rgba(60,74,88,.28)', 16);
    padConcreteTex.repeat.set(4, 3);
    const plazaTex = makePavingTexture('#c4b89f', 'rgba(91,77,58,.25)', 16);
    plazaTex.repeat.set(3, 3);
    const hubPadTex = makePavingTexture('#b6bec8', 'rgba(70,84,98,.28)', 16);
    hubPadTex.repeat.set(3, 2);

    // 4) 도로 텍스처 (아스팔트 + 점선)
    function makeRoadTexture() {
      const c = makeCanvas(128, 40);
      const g = c.getContext('2d');
      g.fillStyle = '#2f3747'; g.fillRect(0, 0, 128, 40);
      g.fillStyle = 'rgba(230,236,242,.75)';
      g.fillRect(0, 6, 128, 1.5); g.fillRect(0, 32, 128, 1.5);
      g.fillStyle = 'rgba(240,214,142,.95)';
      g.fillRect(18, 18.6, 52, 2.8);
      const t = canvasTex(c);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = maxTextureAniso;
      return t;
    }
    const roadTex = makeRoadTexture();
    const roadMat = std(0xffffff, 0.86, 0.03, { map: roadTex, side: THREE.DoubleSide });
    const roadMatFade = roadMat.clone(); roadMatFade.map = roadTex; roadMatFade.transparent = true; roadMatFade.opacity = 0; roadMatFade.depthWrite = false; roadMatFade.side = THREE.DoubleSide;
    const dirtRoadMat = std(0x8a7b64, 0.94, 0.0, { side: THREE.DoubleSide });

    // 5) 빌딩 유리 커튼월 (주간 맵 + 야간 창문 emissive)
    function makeFacadeMaterial(seed, hue) {
      const W = 96, H = 256;
      const cm = makeCanvas(W, H), ce = makeCanvas(W, H);
      const gm = cm.getContext('2d'), ge = ce.getContext('2d');
      const rnd = rngFactory(seed);
      // glass gradient base
      const grad = gm.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, hue[0]); grad.addColorStop(0.55, hue[1]); grad.addColorStop(1, hue[2]);
      gm.fillStyle = grad; gm.fillRect(0, 0, W, H);
      ge.fillStyle = '#000000'; ge.fillRect(0, 0, W, H);
      const cols = 5, rows = 20;
      const cw = W / cols, rh = H / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * cw + 2.6, y = r * rh + 2.2, w = cw - 5.2, h = rh - 4.4;
          const shade = 0.72 + rnd() * 0.28;
          const g2 = gm.createLinearGradient(x, y, x + w, y + h);
          g2.addColorStop(0, 'rgba(172,214,246,' + (0.55 * shade) + ')');
          g2.addColorStop(0.5, 'rgba(54,110,166,' + (0.5 * shade) + ')');
          g2.addColorStop(1, 'rgba(16,48,88,' + (0.68 * shade) + ')');
          gm.fillStyle = g2; gm.fillRect(x, y, w, h);
          // crisp mullions
          gm.strokeStyle = 'rgba(206,222,238,.72)'; gm.lineWidth = 1.5;
          gm.strokeRect(x, y, w, h);
          // lit windows (sharp, crisp)
          const lit = rnd();
          if (lit < 0.52) {
            const warm = rnd() > 0.32;
            ge.fillStyle = warm ? 'rgba(255,212,132,' + (0.62 + rnd() * 0.38) + ')' : 'rgba(160,224,255,' + (0.5 + rnd() * 0.4) + ')';
            const split = rnd() > 0.6 ? 0.55 : 1;
            ge.fillRect(x + 1.2, y + 1.2, (w - 2.4) * split, h - 2.4);
            if (split < 1) {
              ge.fillStyle = 'rgba(255,222,158,.42)';
              ge.fillRect(x + w * 0.58, y + 1.2, w * 0.4 - 1.2, h - 2.4);
            }
          } else if (lit < 0.7) {
            ge.fillStyle = 'rgba(255,228,170,.32)';
            ge.fillRect(x + 1.4, y + h * 0.52, w - 2.8, h * 0.34);
          }
        }
        // floor line
        gm.fillStyle = 'rgba(225,235,245,.5)';
        gm.fillRect(0, r * rh, W, 1.6);
      }
      const tm = canvasTex(cm); tm.anisotropy = maxTextureAniso;
      const te = canvasTex(ce); te.anisotropy = maxTextureAniso;
      const mat = new THREE.MeshStandardMaterial({
        map: tm, emissiveMap: te, emissive: 0xffffff, emissiveIntensity: 0.06,
        roughness: 0.36, metalness: 0.2
      });
      registerGlow(mat, 0.05, 0.7, 2.6);
      return mat;
    }
    const facadeMats = [
      makeFacadeMaterial(101, ['#2b5f8f', '#1c416d', '#102c4f']),
      makeFacadeMaterial(207, ['#2c6f86', '#1a4d65', '#0d2d45']),
      makeFacadeMaterial(313, ['#4a638b', '#2b3d63', '#151f3d']),
      makeFacadeMaterial(419, ['#3e708c', '#23516c', '#102f44'])
    ];

    // 6) 터미널/역 유리막
    function makeGlassMaterial(seed, baseA, baseB, litA) {
      const W = 512, H = 96;
      const cm = makeCanvas(W, H), ce = makeCanvas(W, H);
      const gm = cm.getContext('2d'), ge = ce.getContext('2d');
      const rnd = rngFactory(seed);
      const gr = gm.createLinearGradient(0, 0, 0, H);
      gr.addColorStop(0, baseA); gr.addColorStop(1, baseB);
      gm.fillStyle = gr; gm.fillRect(0, 0, W, H);
      ge.fillStyle = '#000000'; ge.fillRect(0, 0, W, H);
      const bays = 16;
      const bw = W / bays;
      for (let i = 0; i < bays; i++) {
        const x = i * bw + 3;
        const w = bw - 6;
        gm.fillStyle = i % 2 === 0 ? 'rgba(150,208,240,.28)' : 'rgba(24,66,108,.3)';
        gm.fillRect(x, 8, w, H - 16);
        gm.strokeStyle = 'rgba(230,240,248,.8)'; gm.lineWidth = 2.4;
        gm.strokeRect(x, 8, w, H - 16);
        if (rnd() < 0.8) {
          ge.fillStyle = litA;
          ge.fillRect(x + 2, 12, w - 4, H - 24);
          if (rnd() < 0.4) {
            ge.fillStyle = 'rgba(10,26,50,.55)';
            ge.fillRect(x + w * 0.42, 8, 3, H - 16);
          }
        }
      }
      // horizontal transoms
      gm.strokeStyle = 'rgba(225,236,245,.8)'; gm.lineWidth = 2.2;
      gm.beginPath(); gm.moveTo(0, H * 0.38); gm.lineTo(W, H * 0.38); gm.stroke();
      gm.beginPath(); gm.moveTo(0, H * 0.72); gm.lineTo(W, H * 0.72); gm.stroke();
      const tm = canvasTex(cm); const te = canvasTex(ce);
      const mat = new THREE.MeshStandardMaterial({
        map: tm, emissiveMap: te, emissive: 0xffffff, emissiveIntensity: 0.15,
        roughness: 0.24, metalness: 0.32
      });
      registerGlow(mat, 0.2, 0.95, 2.5);
      return mat;
    }
    const terminalGlassMat = makeGlassMaterial(55, '#3b7da6', '#133a5b', 'rgba(255,214,146,.9)');
    const stationGlassMat = makeGlassMaterial(77, '#3a7c98', '#143a55', 'rgba(255,222,160,.85)');
    const eduGlassMat = makeGlassMaterial(91, '#78b9da', '#2a6c94', 'rgba(224,244,255,.92)');

    // 7) 발광 글로우 스프라이트
    function makeGlowCanvas() {
      const c = makeCanvas(128, 128);
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.22, 'rgba(255,255,255,.92)');
      gr.addColorStop(0.48, 'rgba(255,255,255,.34)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
      return c;
    }
    const glowCanvas = makeGlowCanvas();
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    glowTex.colorSpace = THREE.SRGBColorSpace;
    function makeGlowSprite(color, scale, opacity) {
      const mat = new THREE.SpriteMaterial({
        map: glowTex, color: color, transparent: true, opacity: opacity == null ? 1 : opacity,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
      });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(scale, scale, 1);
      return sp;
    }

    // 8) 포말 텍스처
    function makeFoamTexture() {
      const c = makeCanvas(128, 32);
      const g = c.getContext('2d');
      g.clearRect(0, 0, 128, 32);
      const rnd = rngFactory(303);
      for (let i = 0; i < 120; i++) {
        const x = rnd() * 128, y = 7 + rnd() * 18, r = 0.8 + rnd() * 2.2;
        g.fillStyle = 'rgba(255,255,255,' + (0.15 + rnd() * 0.5) + ')';
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      const t = canvasTex(c, false);
      t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      return t;
    }
    const foamTex = makeFoamTexture();
    const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, color: 0xffffff, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    registerMoodOpacity(foamMat, 0.55, 0.72, 0.5);

    // 9) 문패 플라크
    function makePlaqueTexture() {
      const c = makeCanvas(512, 64);
      const g = c.getContext('2d');
      g.fillStyle = 'rgba(17,28,44,.9)'; g.fillRect(0, 0, 512, 64);
      g.strokeStyle = 'rgba(214,176,96,.9)'; g.lineWidth = 2; g.strokeRect(4, 4, 504, 56);
      g.fillStyle = '#e6c781';
      g.font = '700 17px "Noto Serif KR", "Noto Sans KR", serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('HWAONG DISTRICT  ·  화옹지구 미니 심시티  ·  2027 →', 256, 33);
      const t = canvasTex(c); t.anisotropy = maxTextureAniso;
      return t;
    }

    /* ── 실제 지도 로딩·마스크 처리 ──────────────────────────────── */
    let mapImg;
    try {
      mapImg = await loadImage(MAP_URL);
    } catch (err) {
      console.error('[HSWDC 3D] map load error', err);
      showFallback('지역 지도 이미지를 불러오지 못했습니다. 페이지를 새로고침해 주세요. 단계·도시 타일 버튼과 균형 도시 대시보드는 그대로 이용할 수 있습니다.');
      return null;
    }

    const mapCanvas = makeCanvas(mapImg.naturalWidth, mapImg.naturalHeight);
    const mapCtx = mapCanvas.getContext('2d');
    mapCtx.drawImage(mapImg, 0, 0);
    const mapData = mapCtx.getImageData(0, 0, mapCanvas.width, mapCanvas.height).data;

    function buildMapMasks() {
      const w = mapCanvas.width, h = mapCanvas.height;
      const cw = makeCanvas(w, h), cr = makeCanvas(w, h);
      const gw = cw.getContext('2d'), gr = cr.getContext('2d');
      const iw = gw.createImageData(w, h), ir = gr.createImageData(w, h);
      const dw = iw.data, dr = ir.data;
      for (let i = 0, p = 0; i < mapData.length; i += 4, p += 4) {
        const r = mapData[i], g = mapData[i + 1], b = mapData[i + 2];
        // 바다(진한 청록) : 밝은 도로·강조 아이콘 제외
        const isWater = (r < 60 && g < 140 && b < 165 && b > g * 1.12 && g > r * 1.45);
        if (isWater) { dw[p] = 255; dw[p + 1] = 255; dw[p + 2] = 255; dw[p + 3] = 255; }
        else { dw[p + 3] = 255; }
        // 도로(골드) : 붉은기를 띤 밝은 선
        const isRoad = (r > 140 && g > 105 && (r - b) > 42 && (g - b) > 22 && r >= g - 10);
        if (isRoad) { dr[p] = 255; dr[p + 1] = 255; dr[p + 2] = 255; dr[p + 3] = 255; }
        else { dr[p + 3] = 255; }
      }
      gw.putImageData(iw, 0, 0); gr.putImageData(ir, 0, 0);
      return { water: cw, road: cr };
    }
    const maskCanvases = buildMapMasks();
    const waterMaskTex = canvasTex(maskCanvases.water, false);
    waterMaskTex.anisotropy = maxTextureAniso; waterMaskTex.wrapS = waterMaskTex.wrapT = THREE.ClampToEdgeWrapping;
    const roadMaskTex = canvasTex(maskCanvases.road, false);
    roadMaskTex.anisotropy = maxTextureAniso; roadMaskTex.wrapS = roadMaskTex.wrapT = THREE.ClampToEdgeWrapping;
    const mapTex = canvasTex(mapCanvas);
    mapTex.anisotropy = maxTextureAniso; mapTex.wrapS = mapTex.wrapT = THREE.ClampToEdgeWrapping;

    /* ══ 하늘 · 조명 · 대기 ═════════════════════════════════════════ */
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x2c6fb5) },
        uMid: { value: new THREE.Color(0x70afd9) },
        uBottom: { value: new THREE.Color(0xd8ecf6) },
        uBelow: { value: new THREE.Color(0x4a84b3) }
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; uniform vec3 uBelow; varying vec3 vDir;',
        'void main(){',
        '  float h = vDir.y;',
        '  vec3 c = mix(uBottom, uMid, smoothstep(-0.10, 0.24, h));',
        '  c = mix(c, uTop, smoothstep(0.18, 0.78, h));',
        '  c = mix(uBelow, c, smoothstep(-0.62, 0.02, h));',
        '  gl_FragColor = vec4(c, 1.0);',
        '}'
      ].join('\n')
    });
    const skySphere = new THREE.Mesh(new THREE.SphereGeometry(145, 32, 16), skyMat);
    skySphere.renderOrder = -10;
    scene.add(skySphere);

    const starGroup = new THREE.Group();
    (function buildStars() {
      const N = 700, pos = new Float32Array(N * 3);
      const rnd = rngFactory(888);
      for (let i = 0; i < N; i++) {
        const az = rnd() * Math.PI * 2;
        const el = Math.asin(0.05 + rnd() * 0.95);
        const R = 132;
        pos[i * 3] = Math.cos(el) * Math.cos(az) * R;
        pos[i * 3 + 1] = Math.sin(el) * R;
        pos[i * 3 + 2] = Math.cos(el) * Math.sin(az) * R;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ color: 0xe8f2ff, size: 1.35, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: THREE.AdditiveBlending });
      const pts = new THREE.Points(geo, mat);
      pts.renderOrder = -9;
      starGroup.add(pts);
      starGroup.userData.mat = mat;
    })();
    scene.add(starGroup);

    const celestialGroup = new THREE.Group();
    const celestialGlow = makeGlowSprite(0xfff1cf, 34, 0.5);
    const celestialCore = makeGlowSprite(0xfffbf0, 12, 1);
    celestialGroup.add(celestialGlow);
    celestialGroup.add(celestialCore);
    scene.add(celestialGroup);

    const hemi = new THREE.HemisphereLight(0xd4ebff, 0x6e835f, 1.12);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff4dd, 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -4.6;
    sun.shadow.camera.right = 4.6;
    sun.shadow.camera.top = 4.2;
    sun.shadow.camera.bottom = -4.2;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 75;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.025;
    sun.shadow.radius = 2.2;
    sun.target.position.set(H_POS.x, 0.2, H_POS.z);
    scene.add(sun);
    scene.add(sun.target);

    const fillLight = new THREE.DirectionalLight(0x8cb9ff, 0.42);
    fillLight.position.set(12, 10, -14);
    scene.add(fillLight);

    /* ══ 타임오브데이 프리셋 ════════════════════════════════════════ */
    const MOODS = {
      day: {
        skyTop: new THREE.Color(0x2b69ad), skyMid: new THREE.Color(0x6baad8), skyBottom: new THREE.Color(0xdceef8), skyBelow: new THREE.Color(0x4a86b6),
        fog: new THREE.Color(0xc2e0f0), exposure: 1.02,
        hemiSky: new THREE.Color(0xd6ecff), hemiGround: new THREE.Color(0x758a62), hemiInt: 1.15,
        sunColor: new THREE.Color(0xfff4dd), sunInt: 2.7, sunDir: new THREE.Vector3(-0.45, 0.82, 0.35).normalize(),
        fillColor: new THREE.Color(0x8cb9ff), fillInt: 0.42, fillDir: new THREE.Vector3(0.65, 0.5, -0.58).normalize(),
        waterDeep: new THREE.Color(0x0d456b), waterShallow: new THREE.Color(0x2486a8), waterSky: new THREE.Color(0xc2e7fb), waterSpec: 1.0,
        mapTint: new THREE.Color(0xffffff), roadGlow: new THREE.Color(0xe8c67b), roadOpacity: 0.18,
        celestialColor: new THREE.Color(0xfff8e2), celestialOpacity: 0.85, celestialSize: 1.0,
        celestialDir: new THREE.Vector3(-0.35, 0.62, -0.70).normalize(),
        star: 0.0
      },
      sunset: {
        skyTop: new THREE.Color(0x3d326f), skyMid: new THREE.Color(0xd9766c), skyBottom: new THREE.Color(0xffc07d), skyBelow: new THREE.Color(0x462444),
        fog: new THREE.Color(0xe69b7d), exposure: 0.98,
        hemiSky: new THREE.Color(0xffc49a), hemiGround: new THREE.Color(0x463a52), hemiInt: 0.8,
        sunColor: new THREE.Color(0xffb066), sunInt: 2.55, sunDir: new THREE.Vector3(-0.86, 0.3, 0.18).normalize(),
        fillColor: new THREE.Color(0x7788ff), fillInt: 0.38, fillDir: new THREE.Vector3(0.72, 0.36, -0.52).normalize(),
        waterDeep: new THREE.Color(0x2b2959), waterShallow: new THREE.Color(0x864f6c), waterSky: new THREE.Color(0xffb27a), waterSpec: 1.55,
        mapTint: new THREE.Color(0xffd6c2), roadGlow: new THREE.Color(0xffb066), roadOpacity: 0.55,
        celestialColor: new THREE.Color(0xffb35e), celestialOpacity: 1.0, celestialSize: 1.25,
        celestialDir: new THREE.Vector3(-0.62, 0.16, -0.77).normalize(),
        star: 0.06
      },
      night: {
        skyTop: new THREE.Color(0x030818), skyMid: new THREE.Color(0x0a1a3a), skyBottom: new THREE.Color(0x15305a), skyBelow: new THREE.Color(0x02060f),
        fog: new THREE.Color(0x08122a), exposure: 1.1,
        hemiSky: new THREE.Color(0x233c70), hemiGround: new THREE.Color(0x080f1e), hemiInt: 0.58,
        sunColor: new THREE.Color(0x9ec0ff), sunInt: 1.05, sunDir: new THREE.Vector3(-0.36, 0.82, -0.42).normalize(),
        fillColor: new THREE.Color(0x3f6bb8), fillInt: 0.34, fillDir: new THREE.Vector3(0.55, 0.5, 0.52).normalize(),
        waterDeep: new THREE.Color(0x05132b), waterShallow: new THREE.Color(0x0c2d53), waterSky: new THREE.Color(0x294a80), waterSpec: 0.4,
        mapTint: new THREE.Color(0x7087c2), roadGlow: new THREE.Color(0xffcf7a), roadOpacity: 0.92,
        celestialColor: new THREE.Color(0xdfeaff), celestialOpacity: 0.95, celestialSize: 0.82,
        celestialDir: new THREE.Vector3(-0.25, 0.45, -0.86).normalize(),
        star: 0.9
      }
    };
    const MOOD_COLOR_KEYS = ['skyTop', 'skyMid', 'skyBottom', 'skyBelow', 'fog', 'hemiSky', 'hemiGround', 'sunColor', 'fillColor', 'waterDeep', 'waterShallow', 'waterSky', 'mapTint', 'roadGlow', 'celestialColor'];
    const MOOD_NUM_KEYS = ['exposure', 'hemiInt', 'sunInt', 'fillInt', 'waterSpec', 'roadOpacity', 'celestialOpacity', 'celestialSize'];
    const MOOD_VEC_KEYS = ['sunDir', 'fillDir', 'celestialDir'];
    const moodCur = { colors: {}, nums: {}, vecs: {} };
    const moodW = { day: 1, sunset: 0, night: 0 };
    let moodName = 'day';
    MOOD_COLOR_KEYS.forEach(function (k) { moodCur.colors[k] = MOODS.day[k].clone(); });
    MOOD_NUM_KEYS.forEach(function (k) { moodCur.nums[k] = MOODS.day[k]; });
    MOOD_VEC_KEYS.forEach(function (k) { moodCur.vecs[k] = MOODS.day[k].clone(); });

    function setMood(name) {
      if (!MOODS[name]) name = 'day';
      moodName = name;
      wrap.querySelectorAll('.sc3d-mood .sc3d-pill').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.mood === name));
      });
    }
    function stepMood(dt) {
      const target = MOODS[moodName];
      const k = 1 - Math.exp(-dt * 3.8);
      moodW.day += ((moodName === 'day' ? 1 : 0) - moodW.day) * k;
      moodW.sunset += ((moodName === 'sunset' ? 1 : 0) - moodW.sunset) * k;
      moodW.night += ((moodName === 'night' ? 1 : 0) - moodW.night) * k;
      const w = moodW;
      // 정확한 색 보간: 현재값을 목표로 지수 감쇠
      MOOD_COLOR_KEYS.forEach(function (key) { moodCur.colors[key].lerp(target[key], k); });
      MOOD_NUM_KEYS.forEach(function (key) { moodCur.nums[key] = lerp(moodCur.nums[key], target[key], k); });
      MOOD_VEC_KEYS.forEach(function (key) {
        moodCur.vecs[key].lerp(target[key], k).normalize();
      });

      const C = moodCur.colors, N = moodCur.nums, V = moodCur.vecs;
      skyMat.uniforms.uTop.value.copy(C.skyTop);
      skyMat.uniforms.uMid.value.copy(C.skyMid);
      skyMat.uniforms.uBottom.value.copy(C.skyBottom);
      skyMat.uniforms.uBelow.value.copy(C.skyBelow);
      scene.fog.color.copy(C.fog);
      renderer.toneMappingExposure = N.exposure;

      hemi.color.copy(C.hemiSky); hemi.groundColor.copy(C.hemiGround); hemi.intensity = N.hemiInt;
      sun.color.copy(C.sunColor); sun.intensity = N.sunInt;
      sun.position.copy(sun.target.position).addScaledVector(V.sunDir, 34);
      fillLight.color.copy(C.fillColor); fillLight.intensity = N.fillInt;
      fillLight.position.copy(sun.target.position).addScaledVector(V.fillDir, 22);

      if (waterUniforms) {
        waterUniforms.uTime.value = worldT;
        waterUniforms.uDeep.value.copy(C.waterDeep);
        waterUniforms.uShallow.value.copy(C.waterShallow);
        waterUniforms.uSkyCol.value.copy(C.waterSky);
        waterUniforms.uSunColor.value.copy(C.sunColor);
        waterUniforms.uSunDir.value.copy(V.sunDir);
        waterUniforms.uSpec.value = N.waterSpec;
      }
      mapMat.color.copy(C.mapTint);
      if (roadGlowMat) {
        roadGlowMat.color.copy(C.roadGlow);
        roadGlowMat.opacity = N.roadOpacity;
      }
      if (starGroup.userData.mat) {
        const tw = 0.86 + 0.14 * Math.sin(worldT * 1.7);
        starGroup.userData.mat.opacity = clamp(w.night * 0.92 + w.sunset * 0.05 + w.day * 0.0, 0, 1) * tw;
      }
      celestialGroup.position.copy(V.celestialDir).multiplyScalar(120);
      celestialCore.material.color.copy(C.celestialColor);
      celestialGlow.material.color.copy(C.celestialColor);
      const cs = N.celestialSize;
      celestialCore.scale.set(12 * cs, 12 * cs, 1);
      celestialGlow.scale.set(38 * cs, 38 * cs, 1);
      celestialCore.material.opacity = N.celestialOpacity;
      celestialGlow.material.opacity = 0.45 * N.celestialOpacity * (0.8 + 0.2 * w.sunset + 0.2 * w.night);

      glowMats.forEach(function (it) {
        it.mat.emissiveIntensity = it.day * w.day + it.sunset * w.sunset + it.night * w.night;
      });
      opacityMats.forEach(function (it) {
        it.mat.opacity = it.day * w.day + it.sunset * w.sunset + it.night * w.night;
      });
      trailMats.forEach(function (m) {
        m.opacity = 0.35 * w.day + 0.5 * w.sunset + 0.62 * w.night;
      });
      pointLights.forEach(function (it) {
        const lv = featureLevel[it.feature] || 0;
        it.light.intensity = it.base * lv * (w.night * 1.0 + w.sunset * 0.22 + w.day * 0.0);
      });
      redBeaconMat.opacity = 0.42 + 0.48 * w.night + 0.2 * w.sunset;
    }

    /* ══ 다이오라마 슬래브 · 지도 평면 · 바다 오버레이 ═════════════ */
    function roundedRectShape(w, d, r) {
      const sh = new THREE.Shape();
      const x = -w / 2, y = -d / 2;
      sh.moveTo(x + r, y);
      sh.lineTo(x + w - r, y);
      sh.quadraticCurveTo(x + w, y, x + w, y + r);
      sh.lineTo(x + w, y + d - r);
      sh.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
      sh.lineTo(x + r, y + d);
      sh.quadraticCurveTo(x, y + d, x, y + d - r);
      sh.lineTo(x, y + r);
      sh.quadraticCurveTo(x, y, x + r, y);
      return sh;
    }
    function addSlab(w, d, h, r, mat, topY, bevel) {
      const geo = new THREE.ExtrudeGeometry(roundedRectShape(w, d, r), {
        depth: h, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6
      });
      geo.rotateX(-Math.PI / 2);
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = topY - geo.boundingBox.max.y;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    }
    const slabMats = {
      top: std(0x15263c, 0.72, 0.14),
      soil: std(0x3d332d, 0.92, 0.02),
      rock: std(0x202c3c, 0.86, 0.05),
      brass: std(0xb58c40, 0.34, 0.76),
      plinth: std(0x111a29, 0.62, 0.18)
    };
    addSlab(34.95, 20.98, 0.18, 0.72, slabMats.top, 0.0, 0.07);
    addSlab(35.05, 21.08, 0.40, 0.72, slabMats.soil, -0.17, 0.06);
    addSlab(35.05, 21.08, 0.48, 0.72, slabMats.rock, -0.56, 0.06);
    addSlab(35.42, 21.45, 0.09, 0.72, slabMats.brass, -1.025, 0.04);
    addSlab(35.72, 21.75, 0.42, 0.74, slabMats.plinth, -1.12, 0.08);

    // 남쪽 전면 명판
    (function addPlaque() {
      const mat = new THREE.MeshBasicMaterial({ map: makePlaqueTexture(), transparent: true, toneMapped: false });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 0.41), mat);
      m.position.set(0, -0.37, 10.565);
      scene.add(m);
    })();

    // 지도 평면
    const mapMat = new THREE.MeshBasicMaterial({ map: mapTex, color: 0xffffff, toneMapped: false });
    const mapPlane = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), mapMat);
    mapPlane.rotation.x = -Math.PI / 2;
    mapPlane.position.y = 0.012;
    scene.add(mapPlane);

    // 지도 테두리 얇은 프레임(금속)
    (function mapBorder() {
      const w = MAP_W, d = MAP_H, t = 0.055;
      const mat = std(0xb8954b, 0.35, 0.72);
      addBox(scene, w + 0.14, 0.035, t, mat, 0, 0.022, -d / 2 - 0.02, { cast: false, receive: false });
      addBox(scene, w + 0.14, 0.035, t, mat, 0, 0.022, d / 2 + 0.02, { cast: false, receive: false });
      addBox(scene, t, 0.035, d + 0.14, mat, -w / 2 - 0.02, 0.022, 0, { cast: false, receive: false });
      addBox(scene, t, 0.035, d + 0.14, mat, w / 2 + 0.02, 0.022, 0, { cast: false, receive: false });
    })();

    // 실제 바다 마스크 위 애니메이션 물결
    const waterUniforms = {
      uMask: { value: waterMaskTex }, uTime: { value: 0 },
      uDeep: { value: MOODS.day.waterDeep.clone() }, uShallow: { value: MOODS.day.waterShallow.clone() },
      uSkyCol: { value: MOODS.day.waterSky.clone() }, uSunColor: { value: MOODS.day.sunColor.clone() },
      uSunDir: { value: MOODS.day.sunDir.clone() }, uSpec: { value: 1.0 }
    };
    const waterMat = new THREE.ShaderMaterial({
      uniforms: waterUniforms, transparent: true, depthWrite: false,
      vertexShader: [
        'varying vec2 vUv; varying vec3 vWorldPos;',
        'void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vWorldPos = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }'
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D uMask; uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSkyCol; uniform vec3 uSunColor; uniform vec3 uSunDir; uniform float uSpec;',
        'varying vec2 vUv; varying vec3 vWorldPos;',
        'void main(){',
        '  float m = texture2D(uMask, vUv).r;',
        '  if (m < 0.04) discard;',
        '  vec2 p = vWorldPos.xz; float t = uTime;',
        '  float w1 = sin(p.x * 1.9 + t * 0.85) * cos(p.y * 1.55 - t * 0.62);',
        '  float w2 = sin((p.x + p.y) * 2.35 - t * 1.15);',
        '  float w3 = sin(p.x * 4.2 - t * 1.9) * sin(p.y * 3.5 + t * 1.45);',
        '  vec3 N = normalize(vec3(w1 * 0.11 + w3 * 0.045, 1.0, w2 * 0.085 - w3 * 0.035));',
        '  vec3 V = normalize(cameraPosition - vWorldPos);',
        '  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);',
        '  vec3 base = mix(uDeep, uShallow, clamp(0.45 + 0.33 * w1 + 0.22 * w2, 0.0, 1.0));',
        '  vec3 col = mix(base, uSkyCol, fres * 0.55);',
        '  vec3 R = reflect(-normalize(uSunDir), N);',
        '  float sd = max(dot(R, V), 0.0);',
        '  float sp = pow(sd, 85.0);',
        '  float gl = pow(sd, 520.0);',
        '  float tw = pow(max(0.0, sin(p.x * 12.0 + t * 2.1) * sin(p.y * 11.0 - t * 1.6)), 8.0) * 0.32;',
        '  col += uSunColor * (sp * 1.05 + gl * 1.55 + tw * max(w3, 0.0)) * uSpec;',
        '  gl_FragColor = vec4(col, smoothstep(0.06, 0.62, m) * 0.92);',
        '}'
      ].join('\n')
    });
    const waterOverlay = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), waterMat);
    waterOverlay.rotation.x = -Math.PI / 2;
    waterOverlay.position.y = 0.022;
    waterOverlay.renderOrder = 1;
    scene.add(waterOverlay);

    // 도로 발광 오버레이 (야간·노을에 금빛 고속도로망)
    const roadGlowMat = new THREE.MeshBasicMaterial({
      map: roadMaskTex, color: MOODS.day.roadGlow.clone(), transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
    });
    const roadGlowMesh = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_H), roadGlowMat);
    roadGlowMesh.rotation.x = -Math.PI / 2;
    roadGlowMesh.position.y = 0.027;
    roadGlowMesh.renderOrder = 2;
    scene.add(roadGlowMesh);

    // 화옹지구 집중 조망 프레임 (실제 지도 위 점선 사각형)
    (function focusFrame() {
      const x0 = H_POS.x - 5.42 * LOCAL_S - 0.22, x1 = H_POS.x + 6.46 * LOCAL_S + 0.22;
      const z0 = H_POS.z - 5.08 * LOCAL_S - 0.22, z1 = H_POS.z + 6.95 * LOCAL_S + 0.22;
      const pts = [
        new THREE.Vector3(x0, 0.07, z0), new THREE.Vector3(x1, 0.07, z0),
        new THREE.Vector3(x1, 0.07, z1), new THREE.Vector3(x0, 0.07, z1),
        new THREE.Vector3(x0, 0.07, z0)
      ];
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = new THREE.LineDashedMaterial({ color: 0xe8c77c, dashSize: 0.26, gapSize: 0.17, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      line.renderOrder = 4;
      scene.add(line);
      registerMoodOpacity(mat, 0.55, 0.85, 0.9);
    })();

    /* ══ 화옹지구 로컬 3D 다이오라마 (실제 고온항·화옹지구 위치) ══ */
    const localRoot = new THREE.Group();
    localRoot.position.copy(H_POS);
    localRoot.scale.setScalar(LOCAL_S);
    scene.add(localRoot);

    function shoreX(z) {
      return -3.35 + 0.32 * Math.sin(z * 0.85 + 0.5) + 0.12 * Math.sin(z * 2.1 + 0.3);
    }

    // 로컬 지형(잔디 상판 + 흙 단면)
    const landTopMat = std(0xffffff, 0.95, 0.0, { map: grassTex });
    const landSideMat = std(0x3a322b, 0.94, 0.02);
    (function buildLand() {
      const sh = new THREE.Shape();
      const zMin = -5.0, zMax = 6.8, steps = 64, xEast = 6.32;
      // shape y = -zWorld (ExtrudeGeometry rotateX(-PI/2) 후 z = -y)
      sh.moveTo(shoreX(zMin), -zMin);
      for (let i = 1; i <= steps; i++) {
        const z = zMin + (zMax - zMin) * i / steps;
        sh.lineTo(shoreX(z), -z);
      }
      sh.lineTo(xEast, -zMax);
      sh.lineTo(xEast, 5.0);
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, {
        depth: 0.30, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.035, bevelSegments: 2, curveSegments: 4
      });
      geo.rotateX(-Math.PI / 2);
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, [landTopMat, landSideMat]);
      mesh.position.y = -geo.boundingBox.max.y; // top = 0
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      localRoot.add(mesh);
    })();

    // 모래 해변 리본 & 포말 라인
    function buildShoreRibbons() {
      const zMin = -5.0, zMax = 6.8, N = 104;
      const sandPos = [], sandUv = [], foamPos = [], foamUv = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const z = zMin + (zMax - zMin) * t;
        const sx = shoreX(z);
        // verified sand ribbon: outer(sea) -> inner(land root)
        sandPos.push(sx - 0.72, -0.265, z);
        sandPos.push(sx + 0.04, -0.012, z);
        sandUv.push(t * 8, 0, t * 8, 1);
        // foam ribbon
        foamPos.push(sx - 0.86, -0.245, z);
        foamPos.push(sx - 0.55, -0.238, z);
        foamUv.push(t * 7, 0, t * 7, 1);
      }
      function strip(pos, uv) {
        const idx = [];
        for (let i = 0; i < N; i++) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, c, b, b, c, d);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        return g;
      }
      const sandMat = std(0xdcc69a, 0.9, 0.0, { side: THREE.DoubleSide });
      const sandMesh = new THREE.Mesh(strip(sandPos, sandUv), sandMat);
      sandMesh.receiveShadow = true;
      localRoot.add(sandMesh);
      const foamMesh = new THREE.Mesh(strip(foamPos, foamUv), foamMat);
      foamMesh.renderOrder = 4;
      localRoot.add(foamMesh);
    }
    buildShoreRibbons();

    // 공통 지오메트리 헬퍼: 리본(도로/산책로)
    function ribbonGeometry(pts, width, y, tileLen) {
      const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], y, p[1]); }), false, 'catmullrom', 0.35);
      const len = curve.getLength();
      const segs = Math.max(16, Math.round(len * 7));
      const pos = [], uv = [], idx = [];
      let acc = 0; let prev = null;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const p = curve.getPointAt(u);
        const tg = curve.getTangentAt(u);
        const nx = -tg.z, nz = tg.x;
        const nl = Math.hypot(nx, nz) || 1;
        const ox = nx / nl * width * 0.5, oz = nz / nl * width * 0.5;
        if (prev) acc += p.distanceTo(prev);
        prev = p.clone();
        pos.push(p.x - ox, y, p.z - oz, p.x + ox, y, p.z + oz);
        const uu = acc / (tileLen || 0.9);
        uv.push(uu, 0, uu, 1);
        if (i < segs) {
          const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
          idx.push(a, c, b, b, c, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return { geo: g, curve: curve, length: len };
    }
    function addRibbon(parent, pts, width, y, mat, tileLen) {
      const r = ribbonGeometry(pts, width, y, tileLen);
      const m = new THREE.Mesh(r.geo, mat);
      m.receiveShadow = true;
      // DoubleSide ensures visibility
      parent.add(m);
      return { mesh: m, curve: r.curve, length: r.length };
    }
    function sweepGeometry(curve, width, height, lateral, segments) {
      const segs = segments || 90;
      const pos = [], idx = [];
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const p = curve.getPointAt(u);
        const tg = curve.getTangentAt(u);
        const sx = tg.z, sz = -tg.x; // side vector
        const sl = Math.hypot(sx, sz) || 1;
        const lx = sx / sl * (width * 0.5 + (lateral || 0));
        const lz = sz / sl * (width * 0.5 + (lateral || 0));
        const rx = -lx, rz = -lz;
        pos.push(p.x + lx, p.y - height * 0.5, p.z + lz); // 0 bottom-left
        pos.push(p.x + rx, p.y - height * 0.5, p.z + rz); // 1 bottom-right
        pos.push(p.x + rx, p.y + height * 0.5, p.z + rz); // 2 top-right
        pos.push(p.x + lx, p.y + height * 0.5, p.z + lz); // 3 top-left
        if (i < segs) {
          const a = i * 4, b = a + 4;
          // top
          idx.push(a + 3, b + 3, b + 2, a + 3, b + 2, a + 2);
          // bottom
          idx.push(a + 0, a + 1, b + 1, a + 0, b + 1, b + 0);
          // left
          idx.push(a + 0, b + 0, b + 3, a + 0, b + 3, a + 3);
          // right
          idx.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }
    function sweepMesh(curve, width, height, lateral, mat, segments) {
      const m = new THREE.Mesh(sweepGeometry(curve, width, height, lateral, segments), mat);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }
    function vaultRoofGeometry(len, depth, rise, baseY, nx, nz, waveAmp) {
      nx = nx || 24; nz = nz || 8;
      const pos = [], uv = [], idx = [];
      const wv = waveAmp == null ? 0.15 : waveAmp;
      for (let i = 0; i <= nx; i++) {
        const tx = i / nx;
        const x = -len / 2 + len * tx;
        const wave = (1 - wv) + wv * Math.cos((tx - 0.5) * Math.PI * 2);
        for (let j = 0; j <= nz; j++) {
          const tz = j / nz;
          const z = -depth / 2 + depth * tz;
          const y = baseY + rise * Math.pow(Math.max(0, Math.sin(Math.PI * tz)), 0.82) * wave;
          pos.push(x, y, z);
          uv.push(tx, tz);
        }
      }
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const a = i * (nz + 1) + j, b = a + 1, c = a + nz + 1, d = c + 1;
          idx.push(a, c, b, b, c, d);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    }

    /* ── 나무 인스턴스 ─────────────────────────────────────────────── */
    function buildTreeInstances(parent, specs, opts) {
      opts = opts || {};
      const N = specs.length;
      if (!N) return new THREE.Group();
      const g = new THREE.Group();
      const trunkGeo = new THREE.CylinderGeometry(0.5, 0.75, 1, 5);
      const coneGeo = new THREE.ConeGeometry(0.5, 1, 6);
      const blobGeo = new THREE.IcosahedronGeometry(0.5, 0);
      const trunkMat = std(0x6b4a2e, 0.9, 0.0);
      const leafMat = std(0xffffff, 0.85, 0.02);
      const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
      const pines = specs.filter(function (s) { return s.pine; });
      const broads = specs.filter(function (s) { return !s.pine; });
      const coneCount = pines.length * 2;
      const blobCount = broads.length * 2;
      const coneMesh = new THREE.InstancedMesh(coneGeo, leafMat, Math.max(1, coneCount));
      const blobMesh = new THREE.InstancedMesh(blobGeo, leafMat.clone(), Math.max(1, blobCount));
      const dummy = new THREE.Object3D();
      const greens = [0x2e7b50, 0x3f9660, 0x57ad6f, 0x75c185, 0x2a6c4a, 0x8db85c, 0x3c8a6c, 0x4c9f5b];
      const col = new THREE.Color();
      specs.forEach(function (s, i) {
        const h = s.s;
        const th = h * 0.42;
        dummy.position.set(s.x, th / 2, s.z);
        dummy.scale.set(h * 0.075, th, h * 0.075);
        dummy.rotation.set(0, s.rot || 0, 0);
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
      });
      let ci = 0, bi = 0;
      pines.forEach(function (s) {
        const h = s.s;
        const baseCol = new THREE.Color(greens[(s.tone == null ? 0 : s.tone) % greens.length]);
        for (let l = 0; l < 2; l++) {
          const r = h * (l === 0 ? 0.48 : 0.34);
          const ch = h * (l === 0 ? 0.62 : 0.5);
          const cy = h * (l === 0 ? 0.42 : 0.74) + ch * 0.5 * (l === 0 ? 0.2 : 0.45);
          dummy.position.set(s.x + (l === 1 ? 0.01 : 0), h * 0.42 + ch * (l === 0 ? 0.42 : 0.55), s.z);
          dummy.scale.set(r, ch, r);
          dummy.rotation.set(0, s.rot || 0, 0);
          dummy.updateMatrix();
          coneMesh.setMatrixAt(ci, dummy.matrix);
          col.copy(baseCol).multiplyScalar(l === 0 ? 0.9 : 1.08);
          coneMesh.setColorAt(ci, col);
          ci++;
        }
      });
      broads.forEach(function (s) {
        const h = s.s;
        const baseCol = new THREE.Color(greens[(s.tone == null ? 1 : s.tone) % greens.length]);
        for (let l = 0; l < 2; l++) {
          const r = h * (l === 0 ? 0.62 : 0.46);
          const cy = h * (l === 0 ? 0.55 : 0.72);
          dummy.position.set(s.x + (l === 0 ? 0 : h * 0.12), h * 0.42 + (cy - 0.42) * h * 0.55, s.z + (l === 0 ? 0 : -h * 0.08));
          dummy.scale.set(r, r * 0.82, r);
          dummy.rotation.set(0, (s.rot || 0) + l, 0);
          dummy.updateMatrix();
          blobMesh.setMatrixAt(bi, dummy.matrix);
          col.copy(baseCol).multiplyScalar(l === 0 ? 0.94 : 1.1);
          blobMesh.setColorAt(bi, col);
          bi++;
        }
      });
      coneMesh.count = coneCount;
      blobMesh.count = blobCount;
      if (coneCount === 0) coneMesh.visible = false;
      if (blobCount === 0) blobMesh.visible = false;
      trunkMesh.castShadow = true; trunkMesh.receiveShadow = false;
      coneMesh.castShadow = true; coneMesh.receiveShadow = false;
      blobMesh.castShadow = true; blobMesh.receiveShadow = false;
      [trunkMesh, coneMesh, blobMesh].forEach(function (m) {
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.instanceMatrix.needsUpdate = true;
        g.add(m);
      });
      parent.add(g);
      return g;
    }

    /* ── 흔들리는 배 · 보트 모델 ───────────────────────────────────── */
    function makeSailboat() {
      const grp = new THREE.Group();
      // hull: elongated box + pointed bow
      addBox(grp, 0.12, 0.045, 0.32, MAT.white, 0, 0.02, 0, { cast: false, receive: false });
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.13, 6), MAT.white);
      bow.rotation.x = Math.PI / 2;
      bow.position.set(0, 0.02, 0.22);
      grp.add(bow);
      addBox(grp, 0.145, 0.012, 0.335, std(0x3a6b8c, 0.6, 0.1), 0, 0.043, 0, { cast: false, receive: false });
      addBox(grp, 0.012, 0.36, 0.012, MAT.woodDark, 0, 0.23, 0.01, { cast: false, receive: false });
      // mainsail
      const sailGeo = new THREE.BufferGeometry();
      sailGeo.setAttribute('position', new THREE.Float32BufferAttribute([
        0.012, 0.12, 0.005, 0.012, 0.40, 0.005, 0.012, 0.14, 0.18
      ], 3));
      sailGeo.setIndex([0, 1, 2]); sailGeo.computeVertexNormals();
      const sailMat = std(0xf6f1e4, 0.8, 0.0, { side: THREE.DoubleSide });
      const sail = new THREE.Mesh(sailGeo, sailMat);
      sail.castShadow = false; grp.add(sail);
      // jib
      const sail2 = new THREE.BufferGeometry();
      sail2.setAttribute('position', new THREE.Float32BufferAttribute([
        0.0, 0.14, -0.005, 0.0, 0.36, -0.005, 0.0, 0.14, -0.15
      ], 3));
      sail2.setIndex([0, 1, 2]); sail2.computeVertexNormals();
      const jib = new THREE.Mesh(sail2, sailMat);
      grp.add(jib);
      return grp;
    }
    function makeYacht() {
      const grp = new THREE.Group();
      addBox(grp, 0.13, 0.055, 0.36, MAT.white, 0, 0.035, 0, { cast: true, receive: false });
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.16, 6), MAT.white);
      bow.rotation.x = Math.PI / 2; bow.position.set(0, 0.04, 0.255); grp.add(bow);
      addBox(grp, 0.155, 0.012, 0.36, std(0x2c5f86, 0.5, 0.2), 0, 0.063, 0, { cast: false, receive: false });
      addBox(grp, 0.095, 0.055, 0.15, MAT.whiteWarm, 0, 0.092, -0.025, { cast: false, receive: false });
      addBox(grp, 0.1, 0.022, 0.05, std(0x1d3d5e, 0.2, 0.4), 0, 0.105, 0.035, { cast: false, receive: false });
      addBox(grp, 0.008, 0.2, 0.008, MAT.white, 0, 0.21, -0.07, { cast: false, receive: false });
      // sleek wood stern deck
      addBox(grp, 0.11, 0.008, 0.12, MAT.wood, 0, 0.07, -0.17, { cast: false, receive: false });
      return grp;
    }

    /* ═════════════════════════════════════════════════════════════════
       BASE : 조용한 농어촌 마을 · 서해 돛단배 · 논밭 (0단계부터)
       ═════════════════════════════════════════════════════════════════ */
    const villageGroup = new THREE.Group();
    localRoot.add(villageGroup);

    // 농가 마을
    (function buildVillage() {
      const gableGeo = (function () {
        const sh = new THREE.Shape();
        sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.lineTo(0, 1); sh.closePath();
        const geo = new THREE.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false });
        geo.translate(0, 0, -0.5);
        return geo;
      })();
      const rnd = rngFactory(2027);
      const houses = [
        [-1.78, -2.42, 0.34, 0.30, 0.20, 0], [-1.26, -2.55, 0.38, 0.30, 0.22, 1],
        [-0.72, -2.40, 0.32, 0.30, 0.19, 2], [-1.88, -1.82, 0.32, 0.28, 0.18, 3],
        [-1.36, -1.84, 0.36, 0.32, 0.22, 0], [-0.80, -1.80, 0.34, 0.30, 0.20, 1],
        [-1.62, -1.18, 0.32, 0.30, 0.19, 2], [-1.08, -1.22, 0.38, 0.32, 0.23, 3],
        [-0.56, -1.22, 0.28, 0.26, 0.17, 0], [-1.74, -0.58, 0.32, 0.28, 0.20, 1],
        [-1.18, -0.62, 0.36, 0.30, 0.22, 2], [-0.62, -0.58, 0.30, 0.27, 0.18, 3],
        [-1.52, -2.98, 0.30, 0.26, 0.17, 3]
      ];
      const roofMats = [MAT.terracotta, MAT.slateRoof, MAT.charcoal, MAT.brownRoof];
      houses.forEach(function (h, idx) {
        const w = h[2], d = h[3], hh = h[4];
        const hg = new THREE.Group();
        hg.position.set(h[0], 0, h[1]);
        const rotY = (rnd() - 0.5) * 0.5;
        hg.rotation.y = rotY;
        const wallMat = idx % 4 === 0 ? MAT.cream : (idx % 4 === 1 ? MAT.whiteWarm : (idx % 4 === 2 ? std(0xe3d5bd, 0.8, 0.02) : std(0xebe3d3, 0.8, 0.02)));
        addBox(hg, w, hh, d, wallMat, 0, hh / 2, 0, { cast: true });
        const roof = new THREE.Mesh(gableGeo, roofMats[h[5]]);
        roof.scale.set(w * 1.14, hh * 0.68, d * 1.14);
        roof.position.y = hh;
        roof.castShadow = true;
        hg.add(roof);
        // front window glow + door
        addBox(hg, w * 0.22, hh * 0.26, 0.012, warmWinMat, -w * 0.2, hh * 0.55, d / 2 + 0.008, { cast: false, receive: false });
        addBox(hg, w * 0.16, hh * 0.42, 0.012, MAT.woodDark, w * 0.18, hh * 0.22, d / 2 + 0.008, { cast: false, receive: false });
        if (idx % 3 === 0) {
          addBox(hg, 0.045, 0.14, 0.045, MAT.charcoal, w * 0.24, hh + hh * 0.48, -d * 0.1, { cast: false });
        }
        villageGroup.add(hg);
      });

      // 비닐하우스 2동
      const greenMat = std(0xd8e8ee, 0.35, 0.05, { transparent: true, opacity: 0.78 });
      [[-1.72, 0.61], [-1.22, 0.72]].forEach(function (p) {
        const gh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.48, 10, 1, false, 0, Math.PI), greenMat);
        gh.rotation.z = Math.PI / 2;
        gh.rotation.y = 0.04;
        gh.position.set(p[0], 0.015, p[1]);
        gh.scale.set(1, 1, 0.72);
        gh.castShadow = true;
        villageGroup.add(gh);
        addBox(villageGroup, 0.5, 0.01, 0.22, MAT.earth, p[0], 0.008, p[1], { cast: false });
      });

      // 논밭 구획
      const fields = [
        [-1.96, 0.42, 0.34, 0.26, 0x7f9a54], [-1.65, 0.94, 0.34, 0.26, 0xb09a5b],
        [-0.72, 0.58, 0.48, 0.28, 0x6c8f58], [-0.72, 0.90, 0.48, 0.22, 0x93a45d],
        [-2.06, 0.76, 0.22, 0.26, 0x9c8a55]
      ];
      fields.forEach(function (f) {
        addBox(villageGroup, f[2], 0.012, f[3], std(f[4], 0.95, 0.0), f[0], 0.01, f[1], { cast: false });
        for (let k = -1; k <= 1; k++) {
          addBox(villageGroup, f[2] * 0.82, 0.006, 0.014, std(0x4c5a3c, 0.95, 0), f[0], 0.018, f[1] + k * f[3] * 0.24, { cast: false, receive: false });
        }
      });

      // 촌락 가장자리 기본 나무들
      const baseTrees = [
        { x: -2.15, z: -3.15, s: 0.62, pine: true, tone: 4 }, { x: -1.95, z: -2.1, s: 0.5, tone: 1 },
        { x: -0.22, z: -2.95, s: 0.56, pine: false, tone: 2 }, { x: -2.05, z: -0.95, s: 0.52, pine: true, tone: 0 },
        { x: -0.28, z: -0.28, s: 0.5, tone: 3 }, { x: -2.15, z: 0.35, s: 0.45, pine: false, tone: 5 },
        { x: 0.18, z: 0.42, s: 0.42, pine: true, tone: 1 }, { x: -1.92, z: -3.75, s: 0.58, pine: true, tone: 3 }
      ];
      buildTreeInstances(villageGroup, baseTrees);
    })();

    // 서해 돛단배 3척 (항상)
    const baseBoats = new THREE.Group();
    localRoot.add(baseBoats);
    [[-4.45, -2.45, 0.85, 0.0], [-4.92, -0.95, 0.72, 1.9], [-4.18, -3.35, 0.66, 3.6]].forEach(function (b) {
      const boat = makeSailboat();
      boat.position.set(b[0], -0.22, b[1]);
      boat.scale.setScalar(b[2]);
      boat.rotation.y = 0.5 + b[0] * 0.3;
      baseBoats.add(boat);
      bobbers.push({ obj: boat, baseY: -0.22, amp: 0.028, speed: 1.25, phase: b[3], tiltAmp: 0.055, baseRotX: 0, baseRotZ: 0.02, drift: 0.06 });
    });

    // 기초 농로(0단계부터)
    const ruralCurvePts = [[-2.3, 0.18], [-1.1, 0.18], [0.4, 0.18], [1.9, 0.17], [3.4, 0.18], [4.9, 0.2]];
    const ruralRoad = addRibbon(villageGroup, ruralCurvePts, 0.18, 0.022, dirtRoadMat, 1.2);
    // 길가 풀숲 리드(갈대) 해안 스트립
    (function buildReeds() {
      const rnd = rngFactory(717);
      const N = 46;
      const geo = new THREE.ConeGeometry(0.5, 1, 4);
      const mat = std(0x9fb47d, 0.9, 0.0);
      const inst = new THREE.InstancedMesh(geo, mat, N);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const z = -3.9 + rnd() * 8.0;
        const sx = shoreX(z);
        const x = sx + 0.08 + rnd() * 0.42;
        const h = 0.17 + rnd() * 0.17;
        dummy.position.set(x, h * 0.5, z);
        dummy.scale.set(0.05 + rnd() * 0.035, h, 0.05 + rnd() * 0.03);
        dummy.rotation.set((rnd() - 0.5) * 0.25, rnd() * 3, (rnd() - 0.5) * 0.25);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        col.setHex(rnd() > 0.45 ? 0xa9be83 : 0x7e9d6a);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = false;
      villageGroup.add(inst);
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 철도·도로 기반 (rail) — 1단계+
       ═════════════════════════════════════════════════════════════════ */
    // 도로망 (아스팔트, 반투명 페이드)
    const roadGroup = new THREE.Group();
    localRoot.add(roadGroup);
    let localStreetLampPositions = [];
    (function buildLocalRoads() {
      const r1 = [[-2.4, 0.18], [-1.0, 0.18], [0.5, 0.17], [2.2, 0.17], [3.8, 0.18], [4.96, 0.22]];
      const r2 = [[-2.32, 3.95], [-2.33, 2.6], [-2.36, 1.2], [-2.38, 0.18], [-2.46, -1.2], [-2.56, -2.7], [-2.6, -3.85]];
      const r4 = [[-0.1, -0.62], [1.2, -0.62], [2.6, -0.62], [4.9, -0.62]];
      const r3 = [[2.7, 0.18], [2.7, 0.42], [2.7, 0.70]];
      const meshes = [];
      [[r1, 0.24], [r2, 0.21], [r4, 0.21], [r3, 0.17]].forEach(function (r, idx) {
        const rb = addRibbon(roadGroup, r[0], r[1], 0.026 + idx * 0.002, roadMatFade, 0.85);
        meshes.push(rb.mesh);
        // street lamp positions along edges
        const L = rb.length;
        const n = Math.max(2, Math.round(L / 0.9));
        for (let i = 0; i <= n; i++) {
          const p = rb.curve.getPointAt(i / n);
          const tg = rb.curve.getTangentAt(i / n);
          const sx = tg.z, sz = -tg.x;
          const sl = Math.hypot(sx, sz) || 1;
          const side = (i % 2 === 0 ? 1 : -1) * (r[1] * 0.5 + 0.04);
          localStreetLampPositions.push([p.x + sx / sl * side, 0.16, p.z + sz / sl * side]);
        }
      });
      // 실제 도로 재질(shared) 페이드
      const fadeMat = roadMatFade;
      fadeMat.transparent = true; fadeMat.depthWrite = false; fadeMat.opacity = 0;
      meshes.forEach(function (m) { m.renderOrder = 3; m.visible = false; });
      fadeItems.push({
        meshes: meshes, mat: fadeMat, feature: 'rail', delay: 0.05, baseOpacity: 1,
        target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55
      });
      // 가로등 글로우 포인트
      const pos = new Float32Array(localStreetLampPositions.length * 3);
      localStreetLampPositions.forEach(function (p, i) { pos[i * 3] = p[0]; pos[i * 3 + 1] = p[1]; pos[i * 3 + 2] = p[2]; });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({ map: glowTex, color: 0xffd992, size: 0.15, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
      registerMoodOpacity(mat, 0.05, 0.5, 0.95);
      const pts = new THREE.Points(geo, mat);
      pts.visible = false;
      roadGroup.add(pts);
      roadGroup.userData.streetPoints = pts;
    })();

    // 광역철도 고가교 + 역사 + 역세권 마을
    const railGroup = new THREE.Group();
    localRoot.add(railGroup);
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(5.08, 1.02, -1.60), new THREE.Vector3(4.15, 1.03, -1.68),
      new THREE.Vector3(3.15, 1.04, -1.72), new THREE.Vector3(2.15, 1.05, -1.68),
      new THREE.Vector3(1.45, 1.06, -1.60), new THREE.Vector3(0.85, 1.07, -1.55)
    ], false, 'catmullrom', 0.35);
    const railDeckMat = std(0xcfd6df, 0.62, 0.08, { transparent: true, opacity: 0 });
    const railRailMat = std(0x445064, 0.5, 0.5, { transparent: true, opacity: 0 });
    const railGoldMat = (function () {
      const m = std(0xd8b263, 0.35, 0.5, { emissive: 0xffc15a, emissiveIntensity: 0.3, transparent: true, opacity: 0 });
      registerGlow(m, 0.25, 1.0, 2.0);
      return m;
    })();
    (function buildRailViaduct() {
      const deck = sweepMesh(railCurve, 0.26, 0.11, 0, railDeckMat, 64);
      deck.receiveShadow = true; railGroup.add(deck);
      const railL = sweepMesh(railCurve, 0.024, 0.026, 0.068, railRailMat, 64);
      const railR = sweepMesh(railCurve, 0.024, 0.026, -0.068, railRailMat, 64);
      railL.castShadow = false; railR.castShadow = false; railGroup.add(railL); railGroup.add(railR);
      const glowL = sweepMesh(railCurve, 0.022, 0.022, 0.132, railGoldMat, 64);
      const glowR = sweepMesh(railCurve, 0.022, 0.022, -0.132, railGoldMat, 64);
      glowL.castShadow = false; glowR.castShadow = false; railGroup.add(glowL); railGroup.add(glowR);
      // pylons
      const pylonMat = std(0xc9d0d9, 0.78, 0.04);
      for (let i = 0; i < 6; i++) {
        const u = 0.12 + i * 0.155;
        const p = railCurve.getPointAt(Math.min(0.97, u));
        const h = p.y - 0.06;
        const wrap = new THREE.Group();
        wrap.position.set(p.x, 0, p.z);
        addBox(wrap, 0.07, h, 0.07, pylonMat, 0, h / 2, 0, { cast: true });
        addBox(wrap, 0.16, 0.035, 0.09, pylonMat, 0, h - 0.02, 0, { cast: true });
        railGroup.add(wrap);
        registerGrow(wrap, 'rail', 0.08 + i * 0.035, 'y');
      }
      // deck/rail fade with rail
      [railDeckMat, railRailMat, railGoldMat].forEach(function (mat) {
        mat.transparent = true; mat.depthWrite = false; mat.opacity = 0;
      });
      deck.renderOrder = 3; railL.renderOrder = 3; railR.renderOrder = 3; glowL.renderOrder = 4; glowR.renderOrder = 4;
      fadeItems.push({ meshes: [deck], mat: railDeckMat, feature: 'rail', delay: 0.02, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });
      fadeItems.push({ meshes: [railL, railR], mat: railRailMat, feature: 'rail', delay: 0.04, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });
      fadeItems.push({ meshes: [glowL, glowR], mat: railGoldMat, feature: 'rail', delay: 0.05, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });
    })();

    // 역사(환승 스테이션) + 역 광장
    (function buildStation() {
      const station = new THREE.Group();
      station.position.set(0.85, 0, -1.55);
      railGroup.add(station);
      // ground concourse
      addBox(station, 1.05, 0.26, 0.44, MAT.white, 0, 0.13, 0, { cast: true });
      addBox(station, 0.74, 0.16, 0.46, stationGlassMat, 0, 0.15, 0.012, { cast: false, receive: false });
      addBox(station, 1.24, 0.05, 0.56, MAT.roofWhite, 0, 0.29, 0, { cast: true });
      addBox(station, 1.0, 0.024, 0.05, goldTrimMat, 0, 0.325, 0.25, { cast: false, receive: false });
      // columns holding platform & canopy
      const colMat = MAT.white;
      [[-0.72, -0.33], [-0.72, 0.33], [0.72, -0.33], [0.72, 0.33], [0, -0.34], [0, 0.34]].forEach(function (c) {
        addBox(station, 0.055, 1.03, 0.055, colMat, c[0], 0.52, c[1], { cast: true });
      });
      // platform slab & stairs
      addBox(station, 1.76, 0.08, 0.66, MAT.roofWhite, 0, 1.03, 0, { cast: true });
      addBox(station, 1.7, 0.022, 0.28, std(0x596579, 0.85, 0.02), 0, 1.085, -0.16, { cast: false, receive: false });
      for (let i = 0; i < 4; i++) {
        addBox(station, 0.22, 0.035, 0.07, MAT.concrete, -0.66 + i * 0.07, 0.12 + i * 0.21, 0.43 - i * 0.12, { cast: false });
      }
      // sweeping canopy (vault)
      const canopyGeo = vaultRoofGeometry(1.88, 0.88, 0.26, 1.34, 22, 8, 0.11);
      const canopy = new THREE.Mesh(canopyGeo, MAT.roofWhite);
      canopy.castShadow = true; canopy.receiveShadow = true;
      station.add(canopy);
      // gold edge trims
      addBox(station, 1.86, 0.026, 0.026, goldTrimMat, 0, 1.36, 0.43, { cast: false, receive: false });
      addBox(station, 1.86, 0.026, 0.026, goldTrimMat, 0, 1.36, -0.43, { cast: false, receive: false });
      addBox(station, 0.7, 0.035, 0.045, warmWinMat, 0, 1.32, 0.315, { cast: false, receive: false });
      // glass skylight strip along canopy crest
      addBox(station, 1.15, 0.02, 0.11, stationGlassMat, 0, 1.60, 0, { cast: false, receive: false });
      registerGrow(station, 'rail', 0.12, 'y');

      // 역 광장 (따뜻한 포석, 페이드)
      const plazaMatSt = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const plazaGeo = new THREE.PlaneGeometry(2.22, 1.86);
      const plaza = new THREE.Mesh(plazaGeo, plazaMatSt);
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(0.86, 0.014, -1.62);
      railGroup.add(plaza);
      registerFade(plaza, 'rail', 0.02, 0.94);
    })();

    // 역세권 마을 건물 8동
    (function buildStationTown() {
      const town = [
        [0.24, -2.55, 0.34, 0.32, 0.56, 1], [0.86, -2.72, 0.38, 0.28, 0.80, 2], [1.46, -2.56, 0.36, 0.32, 0.64, 0],
        [1.88, -2.32, 0.26, 0.28, 0.48, 3], [0.20, -0.96, 0.34, 0.28, 0.52, 2], [0.82, -1.00, 0.40, 0.26, 0.74, 0],
        [1.46, -0.96, 0.34, 0.28, 0.60, 3], [1.88, -1.02, 0.26, 0.26, 0.46, 1]
      ];
      town.forEach(function (t, i) {
        const grp = new THREE.Group();
        grp.position.set(t[0], 0, t[1]);
        const w = t[2], d = t[3], h = t[4];
        addBox(grp, w + 0.09, 0.1, d + 0.09, MAT.concrete, 0, 0.05, 0, { cast: true });
        addBox(grp, w, h, d, facadeMats[t[5]], 0, 0.1 + h / 2, 0, { cast: true });
        addBox(grp, w + 0.035, 0.035, d + 0.035, MAT.darkSteel, 0, 0.1 + h + 0.017, 0, { cast: true });
        addBox(grp, w + 0.11, 0.07, d + 0.11, warmWinMat, 0, 0.145, 0, { cast: false, receive: false });
        if (i % 3 === 0) {
          addBox(grp, w * 0.5, 0.13, d * 0.5, MAT.concreteDark, 0, 0.1 + h + 0.1, 0, { cast: true });
        }
        railGroup.add(grp);
        registerGrow(grp, 'rail', 0.16 + i * 0.045, 'y');
      });
    })();

    // 광역철도 통근열차 (2량, 왕복)
    const localTrain = (function () {
      const grp = new THREE.Group();
      const cars = [];
      for (let i = 0; i < 2; i++) {
        const car = new THREE.Group();
        addBox(car, 0.25, 0.24, 0.92, MAT.white, 0, 0, 0, { cast: true });
        addBox(car, 0.26, 0.055, 0.88, goldTrimMat, 0, 0.01, 0, { cast: false, receive: false });
        addBox(car, 0.262, 0.085, 0.72, std(0x23466b, 0.22, 0.35), 0, 0.055, 0, { cast: false, receive: false });
        addBox(car, 0.16, 0.035, 0.8, MAT.concreteDark, 0, 0.13, 0, { cast: false });
        if (i === 0) addBox(car, 0.25, 0.24, 0.08, MAT.roofWhite, 0, 0, 0.47, { cast: true });
        // head/tail lights at both ends (swap handled by travel direction colour)
        const front = addBox(car, 0.13, 0.045, 0.012, trainHeadMat, 0, 0.0, 0.466, { cast: false, receive: false });
        const rear = addBox(car, 0.13, 0.045, 0.012, carTailMat, 0, 0.0, -0.466, { cast: false, receive: false });
        car.userData.front = front; car.userData.rear = rear;
        grp.add(car);
        cars.push(car);
      }
      grp.visible = false;
      localRoot.add(grp);
      return { group: grp, cars: cars, curve: railCurve, length: railCurve.getLength(), dir: 1, t: 0.98, dwell: 0, state: 'dwell' };
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 반도체 물류허브 (hub)
       ═════════════════════════════════════════════════════════════════ */
    (function buildHub() {
      const g = new THREE.Group();
      localRoot.add(g);
      // pad (fade)
      const padMat = std(0xffffff, 0.88, 0.02, { map: hubPadTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.18, 1.24), padMat);
      pad.rotation.x = -Math.PI / 2; pad.position.set(3.93, 0.015, -0.885);
      g.add(pad);
      registerFade(pad, 'hubArea', 0.02, 0.9);

      // Fab A
      const fabA = new THREE.Group(); fabA.position.set(3.32, 0, -1.12); g.add(fabA);
      addBox(fabA, 0.62, 0.30, 0.42, MAT.hubWhite, 0, 0.15, 0, { cast: true });
      addBox(fabA, 0.64, 0.035, 0.44, MAT.hubGlass, 0, 0.31, 0, { cast: true });
      addBox(fabA, 0.56, 0.055, 0.01, cyanTrimMat, 0, 0.16, 0.216, { cast: false, receive: false });
      addBox(fabA, 0.56, 0.04, 0.01, cyanTrimMat, 0, 0.25, 0.216, { cast: false, receive: false });
      addCyl(fabA, 0.045, 0.045, 0.16, MAT.concreteDark, -0.16, 0.4, -0.06, 10);
      addCyl(fabA, 0.045, 0.045, 0.13, MAT.concreteDark, 0.14, 0.385, -0.06, 10);
      addBox(fabA, 0.16, 0.08, 0.13, MAT.hubDark, 0.1, 0.37, 0.1, { cast: true });
      registerGrow(fabA, 'hub', 0.06, 'y');

      // Fab B
      const fabB = new THREE.Group(); fabB.position.set(4.08, 0, -1.15); g.add(fabB);
      addBox(fabB, 0.52, 0.40, 0.40, MAT.hubWhite, 0, 0.20, 0, { cast: true });
      addBox(fabB, 0.54, 0.04, 0.42, MAT.hubGlass, 0, 0.415, 0, { cast: true });
      addBox(fabB, 0.46, 0.06, 0.01, cyanTrimMat, 0, 0.19, 0.206, { cast: false, receive: false });
      addBox(fabB, 0.46, 0.045, 0.01, warmWinMat, 0, 0.29, 0.206, { cast: false, receive: false });
      addBox(fabB, 0.15, 0.09, 0.13, MAT.hubDark, -0.1, 0.48, 0.05, { cast: true });
      addCyl(fabB, 0.03, 0.03, 0.11, MAT.concreteDark, 0.14, 0.49, -0.06, 8);
      registerGrow(fabB, 'hub', 0.12, 'y');
      // glass bridge
      const bridge = new THREE.Group(); bridge.position.set(3.71, 0, -1.14); g.add(bridge);
      addBox(bridge, 0.2, 0.09, 0.1, stationGlassMat, 0, 0.26, 0, { cast: true });
      addBox(bridge, 0.22, 0.02, 0.12, MAT.hubWhite, 0, 0.315, 0, { cast: false });
      registerGrow(bridge, 'hub', 0.18, 'y');

      // cargo hangar with sawtooth roof
      const hangar = new THREE.Group(); hangar.position.set(3.35, 0, -0.62); g.add(hangar);
      addBox(hangar, 0.66, 0.17, 0.27, MAT.hubWhite, 0, 0.085, 0, { cast: true });
      addBox(hangar, 0.58, 0.07, 0.012, warmWinMat, 0, 0.085, 0.137, { cast: false, receive: false });
      // sawtooth prisms
      const sawShape = new THREE.Shape();
      sawShape.moveTo(0, 0); sawShape.lineTo(0.16, 0); sawShape.lineTo(0, 0.10); sawShape.closePath();
      const sawGeo = new THREE.ExtrudeGeometry(sawShape, { depth: 0.24, bevelEnabled: false });
      sawGeo.translate(0, 0, -0.12);
      for (let i = 0; i < 4; i++) {
        const tooth = new THREE.Mesh(sawGeo, MAT.hubWhite);
        tooth.position.set(-0.27 + i * 0.16, 0.17, 0);
        tooth.castShadow = true; hangar.add(tooth);
        addBox(hangar, 0.012, 0.075, 0.23, MAT.hubGlass, -0.27 + i * 0.16 + 0.01, 0.205, 0, { cast: false, receive: false, rot: [0, 0, -0.55] });
      }
      registerGrow(hangar, 'cargohub', 0.06, 'y');

      // cold-chain cargo annex (동북아 항공물류센터 — 콜드체인 창고)
      const cold = new THREE.Group(); cold.position.set(3.86, 0, -0.62); g.add(cold);
      addBox(cold, 0.2, 0.19, 0.27, MAT.hubWhite, 0, 0.095, 0, { cast: true });
      addBox(cold, 0.205, 0.055, 0.275, std(0x3fa9d8, 0.4, 0.25, { emissive: 0x2a8fc4, emissiveIntensity: 0.25 }), 0, 0.15, 0, { cast: false, receive: false });
      addBox(cold, 0.14, 0.05, 0.012, std(0xc8f2ff, 0.3, 0.15, { emissive: 0xbdefff, emissiveIntensity: 0.5 }), 0, 0.085, 0.138, { cast: false, receive: false });
      addCyl(cold, 0.03, 0.03, 0.1, MAT.steel, -0.05, 0.21, -0.06, 8, { cast: false });
      registerGrow(cold, 'cargohub', 0.11, 'y');

      // container yard (InstancedMesh boxes)
      const yard = new THREE.Group(); yard.position.set(4.72, 0, -0.62); g.add(yard);
      const cGeo = new THREE.BoxGeometry(1, 1, 1);
      const cMat = std(0xffffff, 0.65, 0.12);
      const N = 15;
      const inst = new THREE.InstancedMesh(cGeo, cMat, N);
      const colors = [0xe07a3f, 0xc84d3f, 0x3f89a8, 0x4b9b74, 0xd8a441, 0x6c6f8c, 0xb85a4a];
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      let ci = 0;
      for (let row = 0; row < 3; row++) {
        for (let stack = 0; stack < 2; stack++) {
          const levels = stack === 0 ? 3 : (row === 1 ? 2 : 1);
          for (let lv = 0; lv < levels && ci < N; lv++) {
            dummy.position.set(-0.52 + row * 0.17, 0.035 + lv * 0.066, -0.12 + stack * 0.135 + (row % 2) * 0.02);
            dummy.scale.set(0.15, 0.058, 0.105);
            dummy.rotation.set(0, (row * 0.12) - 0.12, 0);
            dummy.updateMatrix();
            inst.setMatrixAt(ci, dummy.matrix);
            col.setHex(colors[(ci + row) % colors.length]);
            inst.setColorAt(ci, col);
            ci++;
          }
        }
      }
      inst.count = ci;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = true; inst.receiveShadow = true;
      yard.add(inst);
      registerGrow(yard, 'cargohub', 0.12, 'y');

      // amber cargo shuttles
      for (let i = 0; i < 2; i++) {
        const sh = new THREE.Group();
        addBox(sh, 0.09, 0.032, 0.055, std(0xf0a33a, 0.55, 0.18), 0, 0.022, 0, { cast: false, receive: false });
        addBox(sh, 0.055, 0.022, 0.05, MAT.charcoal, 0, 0.048, -0.005, { cast: false, receive: false });
        const light = makeGlowSprite(0xffb347, 0.16, 0.9);
        light.position.set(0, 0.06, 0); sh.add(light);
        sh.position.set(3.55 + i * 0.55, 0.03, -0.42);
        g.add(sh);
        shuttles.push({ obj: sh, x0: 3.52, x1: 4.78, z: -0.42, speed: 0.38, phase: i * 0.5, dir: i === 0 ? 1 : -1, baseY: 0.03, feature: 'cargohub' });
      }
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 복합문화·해양관광 (culture) — 마리나 · 관람차 · 돔
       ═════════════════════════════════════════════════════════════════ */
    const ferrisAnim = { wheel: null, gondolas: [], hubY: 1.25, radius: 0.68, angle: 0 };
    (function buildCulture() {
      const g = new THREE.Group();
      localRoot.add(g);

      // stone waterfront plaza pad
      const plazaMatC = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const plaza = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.6), plazaMatC);
      plaza.rotation.x = -Math.PI / 2; plaza.position.set(-2.85, 0.014, 2.2);
      g.add(plaza);
      registerFade(plaza, 'culture', 0.02, 0.9);

      // ── Ferris wheel ──
      const ferris = new THREE.Group();
      ferris.position.set(-2.95, 0, 2.78);
      ferris.rotation.y = 0.5;
      g.add(ferris);
      addCyl(ferris, 0.55, 0.6, 0.055, MAT.concrete, 0, 0.028, 0, 24, { cast: true });
      addCyl(ferris, 0.36, 0.36, 0.012, goldTrimMat, 0, 0.062, 0, 24, { cast: false });
      // A-frame legs
      const hubY = 1.25;
      [[-0.42, -0.25], [0.42, -0.25], [-0.42, 0.25], [0.42, 0.25]].forEach(function (f) {
        addBeam(ferris, new THREE.Vector3(f[0], 0.06, f[1]), new THREE.Vector3(0, hubY, 0), 0.05, MAT.white, { depth: 0.06 });
      });
      addBeam(ferris, new THREE.Vector3(-0.3, 0.62, 0), new THREE.Vector3(0.3, 0.62, 0), 0.035, MAT.pinkMetal);
      // axle
      addCyl(ferris, 0.05, 0.05, 0.34, MAT.steel, 0, hubY, 0, 10, { rot: [Math.PI / 2, 0, 0], cast: true });
      const wheel = new THREE.Group();
      wheel.position.y = hubY;
      ferris.add(wheel);
      ferrisAnim.wheel = wheel;
      const R = 0.68;
      const rimGeo = new THREE.TorusGeometry(R, 0.022, 6, 44);
      [-0.085, 0.085].forEach(function (z) {
        const rim = new THREE.Mesh(rimGeo, MAT.pinkMetal);
        rim.position.z = z; rim.castShadow = true; wheel.add(rim);
      });
      // spokes & crossbars
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        addBeam(wheel, new THREE.Vector3(0, 0, -0.085), new THREE.Vector3(ca * R, sa * R, -0.085), 0.014, MAT.steel, { cast: false });
        addBeam(wheel, new THREE.Vector3(0, 0, 0.085), new THREE.Vector3(ca * R, sa * R, 0.085), 0.014, MAT.steel, { cast: false });
        addBeam(wheel, new THREE.Vector3(ca * R, sa * R, -0.085), new THREE.Vector3(ca * R, sa * R, 0.085), 0.016, MAT.steel, { cast: false });
        // rim bulbs
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), ferrisRimMat);
        bulb.position.set(ca * R, sa * R, 0);
        wheel.add(bulb);
      }
      addCyl(wheel, 0.055, 0.055, 0.19, MAT.pinkMetal, 0, 0, 0, 10, { rot: [Math.PI / 2, 0, 0] });
      // gondolas (kept upright)
      const gondolaColors = [0xffd6e4, 0xffe7bd, 0xcdefff, 0xfff5d6, 0xd8f0d0, 0xffd9c7];
      for (let i = 0; i < 10; i++) {
        const gd = new THREE.Group();
        addBox(gd, 0.105, 0.095, 0.085, std(gondolaColors[i % gondolaColors.length], 0.55, 0.1), 0, 0, 0, { cast: true });
        addBox(gd, 0.12, 0.018, 0.1, MAT.white, 0, 0.055, 0, { cast: false });
        addBox(gd, 0.088, 0.036, 0.088, std(0x31516b, 0.25, 0.35), 0, 0.012, 0, { cast: false, receive: false });
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), ferrisBulbMat);
        bulb.position.set(0, -0.058, 0); gd.add(bulb);
        ferris.add(gd);
        ferrisAnim.gondolas.push({ obj: gd, offset: i / 10 * Math.PI * 2 });
      }
      ferrisAnim.hubY = hubY; ferrisAnim.radius = R;
      registerGrow(ferris, 'culture', 0.08, 'y');

      // ── Seashell dome pavilion ──
      const dome = new THREE.Group(); dome.position.set(-2.74, 0, 1.32); g.add(dome);
      addCyl(dome, 0.44, 0.47, 0.06, MAT.concrete, 0, 0.03, 0, 24, { cast: true });
      const shellGeo = new THREE.SphereGeometry(0.42, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const shell = new THREE.Mesh(shellGeo, MAT.pearl);
      shell.scale.set(1, 0.82, 0.9); shell.position.y = 0.06; shell.castShadow = true; dome.add(shell);
      // overlapping shell fins
      [-1, 1].forEach(function (s) {
        const finGeo = new THREE.SphereGeometry(0.5, 18, 10, 0, Math.PI * 1.05, 0, Math.PI * 0.42);
        const fin = new THREE.Mesh(finGeo, MAT.pearl);
        fin.scale.set(1, 0.86, 0.62);
        fin.position.set(s * 0.12, 0.09, -0.08);
        fin.rotation.y = s * 0.85; fin.rotation.z = s * 0.22;
        fin.castShadow = true; dome.add(fin);
      });
      // glowing glass entrance facing south-east
      addBox(dome, 0.4, 0.17, 0.055, terminalGlassMat, 0, 0.115, 0.375, { cast: false, receive: false });
      addBox(dome, 0.46, 0.022, 0.09, goldTrimMat, 0, 0.215, 0.4, { cast: false, receive: false });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.435, 0.017, 6, 36), goldTrimMat);
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.07; dome.add(rim);
      registerGrow(dome, 'culture', 0.2, 'y');

      // ── Marina pier (extends from shore into bay) ──
      const pier = new THREE.Group();
      pier.position.set(-3.28, 0, 2.45);
      g.add(pier);
      const pierCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.02, 0.11, 0), new THREE.Vector3(-0.55, 0.11, 0.03),
        new THREE.Vector3(-1.18, 0.11, 0.1), new THREE.Vector3(-1.92, 0.11, 0.17)
      ], false, 'catmullrom', 0.3);
      const pLen = pierCurve.getLength();
      const planks = 16;
      for (let i = 0; i < planks; i++) {
        const u = (i + 0.5) / planks;
        const p = pierCurve.getPointAt(u);
        const tg = pierCurve.getTangentAt(u);
        const plank = addBox(pier, 0.16, 0.022, 0.105, i % 2 === 0 ? MAT.wood : MAT.woodDark, p.x, p.y, p.z, { cast: true });
        plank.rotation.y = Math.atan2(tg.x, tg.z) + Math.PI / 2;
      }
      // longitudinal beams & posts
      [-0.045, 0.045].forEach(function (off) {
        for (let i = 0; i < 8; i++) {
          const u0 = i / 8, u1 = (i + 1) / 8;
          const a = pierCurve.getPointAt(u0), b = pierCurve.getPointAt(u1);
          const tg = pierCurve.getTangentAt((u0 + u1) / 2);
          const nx = -tg.z, nz = tg.x;
          const nl = Math.hypot(nx, nz) || 1;
          addBeam(pier, new THREE.Vector3(a.x + nx / nl * off, a.y - 0.04, a.z + nz / nl * off), new THREE.Vector3(b.x + nx / nl * off, b.y - 0.04, b.z + nz / nl * off), 0.025, MAT.woodDark, { cast: false });
        }
      });
      for (let i = 0; i < 8; i++) {
        const u = i / 7;
        const p = pierCurve.getPointAt(u);
        const tg = pierCurve.getTangentAt(u);
        const nx = tg.z, nz = -tg.x; const nl = Math.hypot(nx, nz) || 1;
        [-0.055, 0.055].forEach(function (off) {
          addCyl(pier, 0.018, 0.022, 0.36, MAT.woodDark, p.x + nx / nl * off, p.y - 0.18, p.z + nz / nl * off, 6, { cast: false });
        });
      }
      // end platform
      addBox(pier, 0.32, 0.025, 0.22, MAT.wood, -1.96, 0.11, 0.17, { cast: true });
      registerGrow(pier, 'culture', 0.26, 'x');

      // moored yachts
      const yachtDefs = [
        [-4.15, 2.28, 0.86, 0.4], [-4.62, 2.84, 0.78, 2.1], [-4.05, 2.95, 0.7, 4.0], [-4.92, 2.32, 0.72, 1.2]
      ];
      yachtDefs.forEach(function (yd, i) {
        const wrapY = new THREE.Group();
        wrapY.position.set(yd[0], -0.235, yd[1]);
        const yacht = makeYacht();
        yacht.scale.setScalar(yd[2]);
        yacht.rotation.y = yd[3];
        wrapY.add(yacht);
        g.add(wrapY);
        registerGrow(wrapY, 'culture', 0.32 + i * 0.05, 'y');
        bobbers.push({ obj: wrapY, baseY: -0.235, amp: 0.02, speed: 1.5 + i * 0.16, phase: i * 1.4, tiltAmp: 0.05, baseRotX: 0, baseRotZ: 0.0, drift: 0.04 });
      });
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 생태완충공원 (eco) — 숲 · 습지 라군 · 데크 · 완충 언덕
       ═════════════════════════════════════════════════════════════════ */
    (function buildEco() {
      const g = new THREE.Group();
      localRoot.add(g);
      const rnd = rngFactory(4141);

      // 완충 언덕 (소음 완충 녹지)
      const moundGeo = new THREE.SphereGeometry(1, 18, 10);
      const mounds = [
        [-1.08, 1.22, 1.12, 0.22, 0.3], [-0.15, 1.3, 0.56, 0.18, 0.26], [-2.0, 1.55, 0.42, 0.16, 0.25]
      ];
      mounds.forEach(function (m) {
        const mm = new THREE.Mesh(moundGeo, MAT.berm);
        mm.scale.set(m[2], m[3], m[4]);
        mm.position.set(m[0], 0.0, m[1]);
        mm.castShadow = true; mm.receiveShadow = true;
        g.add(mm);
      });

      // 습지 라군
      (function lagoon() {
        const cx = -0.85, cz = 2.56, rx = 0.82, rz = 0.55;
        function blob(rScale) {
          const sh = new THREE.Shape();
          const n = 26;
          for (let i = 0; i < n; i++) {
            const a = i / n * Math.PI * 2;
            const wob = 1 + 0.12 * Math.sin(a * 3 + 0.5) + 0.06 * Math.sin(a * 5 - 1.2);
            const x = Math.cos(a) * rx * rScale * wob, y = Math.sin(a) * rz * rScale * wob;
            if (i === 0) sh.moveTo(x, y); else sh.lineTo(x, y);
          }
          sh.closePath();
          return sh;
        }
        const rimGeo = new THREE.ShapeGeometry(blob(1.14));
        rimGeo.rotateX(-Math.PI / 2);
        const rim = new THREE.Mesh(rimGeo, std(0xcdbb8e, 0.92, 0.0));
        rim.position.set(cx, 0.012, cz); rim.receiveShadow = true; g.add(rim);
        const watGeo = new THREE.ShapeGeometry(blob(1.0));
        watGeo.rotateX(-Math.PI / 2);
        const wat = new THREE.Mesh(watGeo, lagoonMat);
        wat.position.set(cx, 0.024, cz); wat.receiveShadow = true; g.add(wat);
        // tiny islet + lily pads
        const islet = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), MAT.berm);
        islet.scale.set(0.15, 0.09, 0.12); islet.position.set(-1.12, 0.03, 2.44); g.add(islet);
        for (let i = 0; i < 7; i++) {
          const a = rnd() * Math.PI * 2, r = 0.25 + rnd() * 0.52;
          const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 8), std(0x4c9c6e, 0.8, 0.0));
          pad.position.set(cx + Math.cos(a) * rx * r * 0.9, 0.033, cz + Math.sin(a) * rz * r * 0.9);
          pad.rotation.y = rnd() * 3; g.add(pad);
        }
      })();

      // 나무 데크 보행교 (라군 관통 아치형)
      (function boardwalk() {
        const bridgeCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(-2.02, 0, 2.3), new THREE.Vector3(-1.45, 0, 2.42),
          new THREE.Vector3(-0.85, 0, 2.6), new THREE.Vector3(-0.24, 0, 2.75), new THREE.Vector3(0.22, 0, 2.7)
        ], false, 'catmullrom', 0.3);
        const len = bridgeCurve.getLength();
        const n = 22;
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          const p = bridgeCurve.getPointAt(u);
          const tg = bridgeCurve.getTangentAt(u);
          const arch = Math.sin(Math.PI * u) * 0.075;
          const plank = addBox(g, 0.13, 0.02, 0.1, i % 2 === 0 ? MAT.wood : MAT.woodDark, p.x, 0.115 + arch, p.z, { cast: true });
          plank.rotation.y = Math.atan2(tg.x, tg.z) + Math.PI / 2;
        }
        [-0.058, 0.058].forEach(function (off) {
          for (let i = 0; i < n - 1; i++) {
            const u0 = i / (n - 1), u1 = (i + 1) / (n - 1);
            const p0 = bridgeCurve.getPointAt(u0), p1 = bridgeCurve.getPointAt(u1);
            const tg0 = bridgeCurve.getTangentAt((u0 + u1) / 2);
            const nx = tg0.z, nz = -tg0.x; const nl = Math.hypot(nx, nz) || 1;
            const a0 = Math.sin(Math.PI * u0) * 0.075, a1 = Math.sin(Math.PI * u1) * 0.075;
            addBeam(g, new THREE.Vector3(p0.x + nx / nl * off, 0.205 + a0, p0.z + nz / nl * off), new THREE.Vector3(p1.x + nx / nl * off, 0.205 + a1, p1.z + nz / nl * off), 0.016, MAT.wood, { cast: false });
          }
        });
        for (let i = 0; i <= 6; i++) {
          const u = i / 6;
          const p = bridgeCurve.getPointAt(u);
          const tg = bridgeCurve.getTangentAt(u);
          const nx = tg.z, nz = -tg.x; const nl = Math.hypot(nx, nz) || 1;
          const arch = Math.sin(Math.PI * u) * 0.075;
          [-0.062, 0.062].forEach(function (off) {
            addBox(g, 0.018, 0.105, 0.018, MAT.woodDark, p.x + nx / nl * off, 0.165 + arch, p.z + nz / nl * off, { cast: false });
          });
        }
      })();

      // eco 숲: 라군 주변 + 해안 북서 완충 띠
      const specs = [];
      const paletteTones = [0, 1, 2, 3, 4, 5, 6, 7];
      // deterministic scatter in eco zone x[-2.0,0.28] z[1.08,3.98]
      let tries = 0;
      while (specs.length < 32 && tries < 500) {
        tries++;
        const x = -2.0 + rnd() * 2.26;
        const z = 1.12 + rnd() * 2.86;
        const dx = (x + 0.85) / 1.03, dz = (z - 2.56) / 0.72;
        if (dx * dx + dz * dz < 1.0) continue; // lagoon
        // boardwalk path exclusion
        if (Math.abs(z - (2.32 + (x + 2.0) * 0.19)) < 0.13) continue;
        const pine = rnd() > 0.42;
        specs.push({ x: x, z: z, s: 0.42 + rnd() * 0.32, pine: pine, tone: paletteTones[Math.floor(rnd() * 8)], rot: rnd() * 3 });
      }
      // coastal north-west buffer strip (between culture and sea, north of village)
      for (let i = 0; i < 13; i++) {
        const z = -3.95 + (i / 12) * 4.0 + (rnd() - 0.5) * 0.2;
        const sx = shoreX(z);
        const x = sx + 0.22 + rnd() * 0.42;
        specs.push({ x: x, z: z, s: 0.4 + rnd() * 0.28, pine: rnd() > 0.5, tone: paletteTones[Math.floor(rnd() * 8)], rot: rnd() * 3 });
      }
      // extra along south-west shore edge
      for (let i = 0; i < 6; i++) {
        const z = 1.1 + i * 0.48;
        const sx = shoreX(z);
        specs.push({ x: sx + 0.26 + rnd() * 0.16, z: z, s: 0.38 + rnd() * 0.26, pine: rnd() > 0.45, tone: paletteTones[Math.floor(rnd() * 8)], rot: rnd() * 3 });
      }
      buildTreeInstances(g, specs);
      registerGrow(g, 'eco', 0.06, 'y');
      // extra instanceColor needsUpdate already set

      // wetland reed clumps along north-west coastal strip
      const reedN = 26;
      const reedGeo = new THREE.ConeGeometry(0.5, 1, 4);
      const reedMat = std(0x9fb47d, 0.9, 0.0);
      const reedInst = new THREE.InstancedMesh(reedGeo, reedMat, reedN);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < reedN; i++) {
        const z = -3.7 + rnd() * 3.4;
        const sx = shoreX(z);
        const h = 0.15 + rnd() * 0.15;
        dummy.position.set(sx + 0.1 + rnd() * 0.35, h * 0.5, z);
        dummy.scale.set(0.055, h, 0.055);
        dummy.rotation.set((rnd() - 0.5) * 0.2, rnd() * 3, (rnd() - 0.5) * 0.2);
        dummy.updateMatrix();
        reedInst.setMatrixAt(i, dummy.matrix);
      }
      reedInst.instanceMatrix.needsUpdate = true;
      reedInst.castShadow = false;
      g.add(reedInst);
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 공항 개항 (airport) — 활주로 · 터미널 · 관제탑 · 항공기
       ═════════════════════════════════════════════════════════════════ */
    let parkedAircraftXs = [];
    const runwayY = 0.04;
    const airportGroup = new THREE.Group();
    localRoot.add(airportGroup);
    let taxiLightGroup = null;
    (function buildAirport() {
      // 1) pad (concrete fade)
      const padMat = std(0xffffff, 0.86, 0.02, { map: padConcreteTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(4.56, 3.48), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(2.79, 0.014, 2.24);
      airportGroup.add(pad);
      registerFade(pad, 'airport', 0.02, 0.92);

      // taxiways & apron (fade panels)
      const taxiMatBase = std(0x3f4858, 0.85, 0.02);
      const taxiMat = taxiMatBase.clone(); taxiMat.transparent = true; taxiMat.depthWrite = false; taxiMat.opacity = 0;
      const taxiLineMatBase = std(0xe7c158, 0.6, 0.08);
      const taxiLineMat = taxiLineMatBase.clone(); taxiLineMat.transparent = true; taxiLineMat.depthWrite = false; taxiLineMat.opacity = 0;
      const apronMatBase = std(0x8993a0, 0.88, 0.02);
      const apronMat = apronMatBase.clone(); apronMat.transparent = true; apronMat.depthWrite = false; apronMat.opacity = 0;
      const flatMeshes = [];
      function addFlat(w, d, x, z, mat, y) {
        const m = addBox(airportGroup, w, 0.008, d, mat, x, y || 0.028, z, { cast: false, receive: true });
        m.renderOrder = 3; m.visible = false; flatMeshes.push(m);
        return m;
      }
      // taxiway parallel between runways
      addFlat(3.8, 0.15, 2.95, 2.66, taxiMat, 0.027);
      addFlat(3.78, 0.025, 2.95, 2.66, taxiLineMat, 0.032);
      // connectors
      [1.22, 2.95, 4.66].forEach(function (x) {
        addFlat(0.13, 1.66, x, 2.66, taxiMat, 0.027);
        addFlat(0.022, 1.64, x, 2.66, taxiLineMat, 0.032);
      });
      // apron
      addFlat(2.72, 0.56, 2.68, 1.40, apronMat, 0.028);
      addFlat(2.5, 0.022, 2.68, 1.15, taxiLineMat, 0.033);
      addFlat(2.5, 0.022, 2.68, 1.65, taxiLineMat, 0.033);
      [taxiMat, taxiLineMat, apronMat].forEach(function (mat, idx) {
        fadeItems.push({ meshes: flatMeshes, mat: mat, feature: 'airport', delay: 0.03 + idx * 0.02, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });
      });
      // Note: fadeItems share flat meshes; visibility driven by the item with largest value is fine via update below.

      // 2) twin runways (grow wide)
      function makeRunway(zCenter, delay) {
        const grp = new THREE.Group();
        grp.position.set(2.95, 0, zCenter);
        const bedMat = std(0x353d4c, 0.86, 0.02);
        addBox(grp, 4.22, 0.022, 0.36, bedMat, 0, 0.026, 0, { cast: false, receive: true });
        const surfaceMat = std(0xffffff, 0.78, 0.04, { map: runwayTex });
        const surface = new THREE.Mesh(new THREE.PlaneGeometry(3.95, 0.30), surfaceMat);
        surface.rotation.x = -Math.PI / 2;
        surface.position.y = 0.041;
        surface.receiveShadow = true;
        grp.add(surface);
        // blast pads
        addBox(grp, 0.23, 0.02, 0.33, std(0x394252, 0.85, 0.02), -2.11, 0.033, 0, { cast: false, receive: true });
        addBox(grp, 0.23, 0.02, 0.33, std(0x394252, 0.85, 0.02), 2.11, 0.033, 0, { cast: false, receive: true });
        airportGroup.add(grp);
        registerGrow(grp, 'airport', delay, 'wide');
        return grp;
      }
      makeRunway(2.02, 0.12);
      makeRunway(3.32, 0.24);

      // 3) terminal (sweeping white roof + glass hall)
      const terminal = new THREE.Group();
      terminal.position.set(2.66, 0, 0.93);
      airportGroup.add(terminal);
      // base plinth
      addBox(terminal, 2.46, 0.035, 0.52, MAT.concrete, 0, 0.017, 0, { cast: false, receive: true });
      // glass curtain wall hall
      const hallMats = [
        terminalGlassMat, terminalGlassMat, MAT.roofWhite, MAT.concrete,
        terminalGlassMat, terminalGlassMat
      ];
      const hall = new THREE.Mesh(BOX, hallMats);
      hall.scale.set(2.22, 0.34, 0.40);
      hall.position.set(0, 0.185, 0);
      hall.castShadow = true; hall.receiveShadow = true;
      terminal.add(hall);
      // white side wings
      addBox(terminal, 0.24, 0.27, 0.33, MAT.white, -1.28, 0.17, -0.02, { cast: true });
      addBox(terminal, 0.24, 0.27, 0.33, MAT.white, 1.28, 0.17, -0.02, { cast: true });
      // sweeping roof
      const roofGeo = vaultRoofGeometry(2.94, 0.94, 0.35, 0.40, 30, 10, 0.17);
      const roof = new THREE.Mesh(roofGeo, MAT.roofWhite);
      roof.position.z = 0.03;
      roof.castShadow = true; roof.receiveShadow = true;
      terminal.add(roof);
      // roof front gold trim (curved)
      const trimPts = [];
      for (let i = 0; i <= 20; i++) {
        const tx = i / 20, x = -1.48 + 2.96 * tx;
        const wave = 0.83 + 0.17 * Math.cos((tx - 0.5) * Math.PI * 2);
        // near front eave (tz ~0.08) roof height low; place trim at front lip
        trimPts.push(new THREE.Vector3(x, 0.415 + 0.035 * wave, 0.50));
      }
      const trimCurve = new THREE.CatmullRomCurve3(trimPts);
      const trim = new THREE.Mesh(new THREE.TubeGeometry(trimCurve, 36, 0.018, 6, false), goldTrimMat);
      terminal.add(trim);
      // supporting columns along front canopy
      [-1.08, -0.55, 0, 0.55, 1.08].forEach(function (x) {
        addCyl(terminal, 0.022, 0.026, 0.37, MAT.white, x, 0.265, 0.44, 8, { cast: false });
      });
      // roof crest skylight strip
      addBox(terminal, 1.25, 0.022, 0.10, stationGlassMat, 0, 0.765, 0.03, { cast: false, receive: false });
      // jet bridges
      [-0.5, 0.44].forEach(function (x) {
        addBox(terminal, 0.1, 0.075, 0.24, MAT.white, x, 0.21, 0.33, { cast: true });
        addBox(terminal, 0.086, 0.032, 0.2, MAT.hubGlass, x, 0.218, 0.34, { cast: false, receive: false });
        addCyl(terminal, 0.016, 0.02, 0.14, MAT.steel, x, 0.135, 0.42, 6, { cast: false });
      });
      // rooftop sign dots
      addBox(terminal, 0.55, 0.025, 0.035, goldTrimMat, 0, 0.80, 0.36, { cast: false, receive: false });
      registerGrow(terminal, 'airport', 0.30, 'y');

      // 4) control tower with rotating radar
      const tower = new THREE.Group();
      tower.position.set(4.46, 0, 0.86);
      airportGroup.add(tower);
      addBox(tower, 0.34, 0.2, 0.34, MAT.hubWhite, 0, 0.10, 0, { cast: true });
      addBox(tower, 0.36, 0.035, 0.36, MAT.hubGlass, 0, 0.215, 0, { cast: false, receive: false });
      addCyl(tower, 0.062, 0.105, 0.96, MAT.white, 0, 0.70, 0, 12, { cast: true });
      addCyl(tower, 0.185, 0.135, 0.17, MAT.hubGlass, 0, 1.235, 0, 10, { cast: true });
      addCyl(tower, 0.21, 0.21, 0.03, MAT.roofWhite, 0, 1.335, 0, 10, { cast: true });
      addCyl(tower, 0.012, 0.016, 0.36, MAT.steel, 0, 1.52, 0, 6, { cast: false });
      const radar = new THREE.Group();
      radar.position.y = 1.47;
      addCyl(radar, 0.02, 0.02, 0.12, MAT.steel, 0, 0, 0, 6, { rot: [0, 0, Math.PI / 2], cast: false });
      addBox(radar, 0.16, 0.035, 0.075, MAT.roofWhite, 0.07, 0.02, 0, { cast: false, rot: [0, 0, 0.28] });
      tower.add(radar);
      tower.userData.radar = radar;
      const beacon = makeGlowSprite(0xff4d4d, 0.22, 0.95);
      beacon.position.set(0, 1.73, 0);
      tower.add(beacon);
      blinkers.push({ mat: beacon.material, phase: 0, speed: 2.4, base: 0.95 });
      registerGrow(tower, 'airport', 0.42, 'y');
      airportGroup.userData.towerRadar = radar;

      // 5) parked aircraft on apron
      parkedAircraftXs = [1.68, 2.66, 3.64];
      parkedAircraftXs.forEach(function (x, i) {
        const wrap = new THREE.Group();
        wrap.position.set(x, 0.028, 1.42);
        const ac = createAircraft(0.62, false);
        ac.position.y = 0.11 * 0.62;
        ac.rotation.y = Math.PI;
        wrap.add(ac);
        airportGroup.add(wrap);
        registerGrow(wrap, 'open', 0.08 + i * 0.06, 'y');
      });

      // 6) runway lights & approach strobes
      buildAirportLights();

      // 7) 건설 현장 장비 (2단계 착공 ~ 3단계 개항 전까지)
      const site = new THREE.Group();
      airportGroup.add(site);
      airportGroup.userData.cranes = [];
      const craneYellow = std(0xf0b429, 0.5, 0.25, { emissive: 0x9a6a10, emissiveIntensity: 0.15 });
      const mastMat = std(0xd8dde4, 0.5, 0.3);
      function addCrane(x, z, h, jibLen, phase) {
        const grp = new THREE.Group(); grp.position.set(x, 0, z); site.add(grp);
        addBox(grp, 0.045, h, 0.045, craneYellow, 0, h / 2, 0, { cast: false, receive: false });
        const jib = new THREE.Group(); jib.position.y = h; grp.add(jib);
        addBox(jib, jibLen, 0.035, 0.035, craneYellow, jibLen * 0.35, 0, 0, { cast: false, receive: false });
        addBox(jib, jibLen * 0.3, 0.05, 0.05, mastMat, -jibLen * 0.2, 0, 0, { cast: false, receive: false });
        addBox(jib, 0.02, 0.3, 0.02, mastMat, jibLen * 0.72, -0.15, 0, { cast: false, receive: false });
        addBox(jib, 0.05, 0.07, 0.05, MAT.roofWhite, 0, 0.06, 0, { cast: false, receive: false });
        const bl = makeGlowSprite(0xff9a3c, 0.14, 0.9); bl.position.set(jibLen * 0.7, 0.05, 0); jib.add(bl);
        blinkers.push({ mat: bl.material, phase: phase, speed: 2.0, base: 0.9 });
        airportGroup.userData.cranes.push({ jib: jib, speed: 0.22 + phase * 0.05, phase: phase });
      }
      addCrane(1.55, 0.9, 0.78, 0.55, 0.0);
      addCrane(3.45, 0.78, 0.92, 0.62, 1.3);
      addCrane(4.15, 3.0, 0.62, 0.46, 2.1);
      // 터미널 골조 스캐폴딩
      for (let i = 0; i < 5; i++) {
        const fx = 1.55 + i * 0.56;
        addBox(site, 0.028, 0.46, 0.028, mastMat, fx, 0.23, 1.14, { cast: false, receive: false });
        addBox(site, 0.028, 0.46, 0.028, mastMat, fx, 0.23, 0.72, { cast: false, receive: false });
        addBox(site, 0.56, 0.024, 0.024, craneYellow, fx + 0.28, 0.45, 1.14, { cast: false, receive: false });
      }
      // 안전펜스 포스트
      const fGeo = new THREE.BoxGeometry(0.02, 0.09, 0.02);
      const fMat = std(0xf97316, 0.6, 0.1);
      const fence = new THREE.InstancedMesh(fGeo, fMat, 26);
      const fDummy = new THREE.Object3D();
      let fi = 0;
      for (let i = 0; i < 14; i++) { fDummy.position.set(1.05 + i * 0.28, 0.05, 3.9); fDummy.updateMatrix(); fence.setMatrixAt(fi++, fDummy.matrix); }
      for (let i = 0; i < 5; i++) { fDummy.position.set(1.02, 0.05, 0.7 + i * 0.62); fDummy.updateMatrix(); fence.setMatrixAt(fi++, fDummy.matrix); }
      for (let i = 0; i < 5; i++) { fDummy.position.set(4.95, 0.05, 0.7 + i * 0.62); fDummy.updateMatrix(); fence.setMatrixAt(fi++, fDummy.matrix); }
      fence.count = fi; fence.instanceMatrix.needsUpdate = true;
      site.add(fence);
      // 토사 더미·현장 사무소
      const earthMat = std(0x6b5a45, 0.95, 0.0);
      [[1.2, 1.5, 0.3, 0.1, 0.22], [5.35, 2.4, 0.26, 0.09, 0.2], [3.0, 0.6, 0.24, 0.08, 0.2]].forEach(function (m) {
        const mm = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), earthMat);
        mm.scale.set(m[2], m[3], m[4]); mm.position.set(m[0], 0.03, m[1]); site.add(mm);
      });
      addBox(site, 0.36, 0.12, 0.16, MAT.white, 0.75, 0.08, 0.86, { cast: false, receive: false });
      addBox(site, 0.3, 0.1, 0.15, MAT.roofWhite, 5.25, 0.07, 0.78, { cast: false, receive: false });
      registerGrow(site, 'construction', 0.05, 'y');
    })();
    // 항공기 모델 (nose +Z, wings X)
    function createAircraft(scale, withLights) {
      const grp = new THREE.Group();
      const bodyMat = std(0xf3f6fa, 0.32, 0.25);
      const accentMat = std(0x2e7da8, 0.35, 0.3);
      const darkMat = std(0x1e3450, 0.2, 0.35);
      // fuselage along Z (cylinder rotated X)
      const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.07, 0.96, 10), bodyMat);
      fus.rotation.x = Math.PI / 2; fus.position.y = 0.0; fus.castShadow = true; grp.add(fus);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.22, 10), bodyMat);
      nose.rotation.x = Math.PI / 2; nose.position.set(0, 0, 0.585); nose.castShadow = true; grp.add(nose);
      const tailCone = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 10), bodyMat);
      tailCone.rotation.x = -Math.PI / 2; tailCone.position.set(0, 0.015, -0.57); tailCone.castShadow = true; grp.add(tailCone);
      // cockpit window
      addBox(grp, 0.09, 0.035, 0.07, darkMat, 0, 0.06, 0.46, { cast: false });
      // passenger window strips (warm glow at dusk/night)
      addBox(grp, 0.012, 0.028, 0.62, warmWinMat, -0.084, 0.02, 0.0, { cast: false, receive: false });
      addBox(grp, 0.012, 0.028, 0.62, warmWinMat, 0.084, 0.02, 0.0, { cast: false, receive: false });
      // wing (swept) via ExtrudeGeometry? Use tapered boxes angled
      const wingMat = bodyMat;
      const wL = new THREE.Mesh(BOX, wingMat);
      wL.scale.set(0.52, 0.028, 0.2);
      wL.position.set(-0.32, -0.01, 0.02); wL.rotation.y = -0.3; wL.rotation.z = 0.04; wL.castShadow = true; grp.add(wL);
      const wR = new THREE.Mesh(BOX, wingMat);
      wR.scale.set(0.52, 0.028, 0.2);
      wR.position.set(0.32, -0.01, 0.02); wR.rotation.y = 0.3; wR.rotation.z = -0.04; wR.castShadow = true; grp.add(wR);
      // winglets
      addBox(grp, 0.025, 0.09, 0.08, accentMat, -0.585, 0.035, 0.08, { cast: false, rot: [0, 0, -0.25] });
      addBox(grp, 0.025, 0.09, 0.08, accentMat, 0.585, 0.035, 0.08, { cast: false, rot: [0, 0, 0.25] });
      // tail fin & stabilizers
      addBox(grp, 0.026, 0.24, 0.17, accentMat, 0, 0.15, -0.48, { cast: true, rot: [-0.22, 0, 0] });
      addBox(grp, 0.3, 0.02, 0.11, wingMat, 0, 0.025, -0.52, { cast: false });
      // engines
      [-0.24, 0.24].forEach(function (x) {
        const eng = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.16, 8), MAT.steel);
        eng.rotation.x = Math.PI / 2; eng.position.set(x, -0.075, 0.06); eng.castShadow = false; grp.add(eng);
      });
      // landing gear
      if (withLights !== false) {
        addBox(grp, 0.012, 0.11, 0.012, MAT.darkSteel, 0, -0.105, 0.22, { cast: false });
        addBox(grp, 0.012, 0.11, 0.012, MAT.darkSteel, -0.12, -0.105, -0.05, { cast: false });
        addBox(grp, 0.012, 0.11, 0.012, MAT.darkSteel, 0.12, -0.105, -0.05, { cast: false });
      }
      grp.scale.setScalar(scale);
      return grp;
    }

    // 비행기 나브등 & 항적
    function createFlyingAircraft() {
      const holder = new THREE.Group();
      const ac = createAircraft(1.0, false);
      ac.traverse(function (o) { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      holder.add(ac);
      const lights = [];
      // red left, green right, white tail, nose landing light
      // 기수 +Z 기준 좌현(port) = +X, 우현(starboard) = -X → 좌현 적색, 우현 녹색
      const lRed = makeGlowSprite(0xff4b4b, 0.2, 0.95); lRed.position.set(0.58, 0.02, 0.04); holder.add(lRed); lights.push(lRed);
      const lGreen = makeGlowSprite(0x4dff88, 0.2, 0.95); lGreen.position.set(-0.58, 0.02, 0.04); holder.add(lGreen); lights.push(lGreen);
      const lTail = makeGlowSprite(0xffffff, 0.16, 0.9); lTail.position.set(0, 0.15, -0.58); holder.add(lTail); lights.push(lTail);
      const lNose = makeGlowSprite(0xfff3c4, 0.23, 0.85); lNose.position.set(0, 0.0, 0.6); holder.add(lNose); lights.push(lNose);
      // white anti-collision strobe (fast blink)
      const lStrobe = makeGlowSprite(0xffffff, 0.26, 0.0); lStrobe.position.set(0, 0.14, -0.5); holder.add(lStrobe);
      // landing light cone (visible on approach)
      const beamMat = new THREE.MeshBasicMaterial({ color: 0xfff0bf, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const beam = new THREE.Mesh(new THREE.ConeGeometry(0.26, 1.18, 14, 1, true), beamMat);
      beam.rotation.x = -Math.PI / 2;
      beam.position.set(0, -0.04, 0.56 + 0.59);
      beam.visible = false;
      holder.add(beam);
      return { holder: holder, lights: lights, strobe: lStrobe, beam: beam, beamMat: beamMat };
    }
    // 대형 항적 리본 (흰 연기 궤적, additive fade)
    const TRAIL_N = 30;
    function createTrail() {
      const pos = new Float32Array(TRAIL_N * 2 * 3);
      const col = new Float32Array(TRAIL_N * 2 * 3);
      for (let i = 0; i < TRAIL_N; i++) {
        const f = 1 - i / (TRAIL_N - 1);
        const b = Math.pow(f, 1.35);
        for (let s = 0; s < 2; s++) {
          const o = (i * 2 + s) * 3;
          col[o] = b; col[o + 1] = b; col[o + 2] = b;
        }
      }
      const idx = [];
      for (let i = 0; i < TRAIL_N - 1; i++) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
        idx.push(a, c, b, b, c, d);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const ribbon = new THREE.Mesh(geo, mat);
      ribbon.frustumCulled = false;
      ribbon.renderOrder = 5;
      ribbon.visible = false;
      localRoot.add(ribbon);
      return ribbon;
    }
    // 곡선 표본(매 프레임 getPointAt 호출 제거 — 성능 최적화)
    function sampleCurve(curve, N) {
      const pts = [], tans = [];
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        pts.push(curve.getPointAt(u));
        tans.push(curve.getTangentAt(u).normalize());
      }
      return { pts: pts, tans: tans, N: N };
    }
    const _sp = new THREE.Vector3();
    const _st = new THREE.Vector3();
    function sampleAt(s, u) {
      const f = clamp(u, 0, 1) * (s.N - 1);
      const i0 = Math.floor(f), i1 = Math.min(s.N - 1, i0 + 1), fr = f - i0;
      _sp.copy(s.pts[i0]).lerp(s.pts[i1], fr);
      _st.copy(s.tans[i0]).lerp(s.tans[i1], fr).normalize();
      return _sp;
    }

    // 비행 경로 & 스케줄 (이륙 3대 + 착륙 3대 = 항상 최소 2대 이상 공중 비행)
    (function setupFlights() {
      function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
      const depPts = [
        v3(0.85, 0.18, 2.02), v3(2.4, 0.17, 2.02), v3(4.05, 0.17, 2.02), v3(4.95, 0.23, 2.02),
        v3(6.35, 0.8, 2.0), v3(8.15, 2.15, 1.2), v3(9.5, 3.6, -1.4), v3(8.2, 4.85, -4.8),
        v3(5.2, 5.55, -7.9), v3(1.0, 6.0, -10.6)
      ];
      const arrPts = [
        v3(12.2, 4.1, 4.9), v3(9.0, 2.15, 3.95), v3(6.5, 0.85, 3.46), v3(4.75, 0.27, 3.32),
        v3(3.2, 0.18, 3.32), v3(1.7, 0.18, 3.32), v3(1.15, 0.17, 3.12), v3(1.06, 0.16, 2.7),
        v3(1.35, 0.16, 2.28), v3(2.0, 0.16, 2.08)
      ];
      const depCurve = new THREE.CatmullRomCurve3(depPts, false, 'centripetal');
      const arrCurve = new THREE.CatmullRomCurve3(arrPts, false, 'centripetal');
      const depSamples = sampleCurve(depCurve, 160);
      const arrSamples = sampleCurve(arrCurve, 160);
      const defs = [
        { curve: depCurve, samples: depSamples, dur: 15.0, offset: 0.0, scale: 0.78, arrival: false },
        { curve: depCurve, samples: depSamples, dur: 15.0, offset: 5.0, scale: 0.78, arrival: false },
        { curve: depCurve, samples: depSamples, dur: 15.0, offset: 10.0, scale: 0.78, arrival: false },
        { curve: arrCurve, samples: arrSamples, dur: 14.0, offset: 2.0, scale: 0.78, arrival: true },
        { curve: arrCurve, samples: arrSamples, dur: 14.0, offset: 6.7, scale: 0.78, arrival: true },
        { curve: arrCurve, samples: arrSamples, dur: 14.0, offset: 11.3, scale: 0.78, arrival: true }
      ];
      defs.forEach(function (d, idx) {
        const ac = createFlyingAircraft();
        localRoot.add(ac.holder);
        const trail = createTrail();
        const len = d.curve.getLength();
        flights.push({
          holder: ac.holder, lights: ac.lights, strobe: ac.strobe, beam: ac.beam, beamMat: ac.beamMat,
          trail: trail, trailArr: trail.geometry.attributes.position.array,
          curve: d.curve, samples: d.samples, length: len, dur: d.dur, offset: d.offset, scale: d.scale, arrival: d.arrival,
          staticP: [0.33, 0.66, 0.86, 0.26, 0.6, 0.9][idx],
          visible: false
        });
      });
    })();

    /* ══ 공항 활주로등 · 접근 스트로브 ═══════════════════════════════ */
    function buildAirportLights() {
      const pos = [], col = [], colors = [];
      const cGold = new THREE.Color(0xffe1a0), cGreen = new THREE.Color(0x5bffa0), cRed = new THREE.Color(0xff5d5d);
      function addPt(x, y, z, c) { pos.push(x, y, z); col.push(c.r, c.g, c.b); }
      // runway A (09) z 2.02
      for (let x = 1.12; x <= 4.9; x += 0.31) {
        addPt(x, runwayY + 0.05, 2.02 - 0.18, cGold);
        addPt(x, runwayY + 0.05, 2.02 + 0.18, cGold);
      }
      addPt(0.99, runwayY + 0.05, 2.02, cGreen); addPt(4.92, runwayY + 0.05, 2.02, cRed);
      // runway B (27) z 3.32
      for (let x = 1.12; x <= 4.9; x += 0.31) {
        addPt(x, runwayY + 0.05, 3.32 - 0.18, cGold);
        addPt(x, runwayY + 0.05, 3.32 + 0.18, cGold);
      }
      addPt(4.92, runwayY + 0.05, 3.32, cGreen); addPt(0.99, runwayY + 0.05, 3.32, cRed);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ map: glowTex, size: 0.1, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
      registerMoodOpacity(mat, 0.12, 0.5, 1.0);
      const pts = new THREE.Points(geo, mat);
      pts.visible = false;
      airportGroup.add(pts);
      // sequential approach strobes at east of runway B threshold (arrival 27 from east)
      const strobes = [];
      for (let i = 0; i < 6; i++) {
        const sp = makeGlowSprite(0xfff6e0, 0.24, 0.2);
        sp.position.set(5.1 + i * 0.24, 0.26, 3.32);
        airportGroup.add(sp);
        strobes.push(sp);
      }
      airportGroup.userData.runwayPoints = pts;
      airportGroup.userData.strobes = strobes;
      // taxi edge amber lights along apron/taxiway
      const tpos = [];
      for (let x = 1.4; x <= 4.5; x += 0.36) { tpos.push(x, 0.09, 1.73, x, 0.09, 2.54); }
      const tgeo = new THREE.BufferGeometry();
      tgeo.setAttribute('position', new THREE.Float32BufferAttribute(tpos, 3));
      const tmat = new THREE.PointsMaterial({ map: glowTex, color: 0xffb84d, size: 0.065, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
      registerMoodOpacity(tmat, 0.06, 0.4, 0.9);
      const tpts = new THREE.Points(tgeo, tmat);
      tpts.visible = false;
      airportGroup.add(tpts);
      airportGroup.userData.taxiPoints = tpts;
      taxiLightGroup = tpts;
    }

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 친환경 스마트시티 스카이라인 (skyline) — 3단계
       ═════════════════════════════════════════════════════════════════ */
    (function buildSkyline() {
      const g = new THREE.Group();
      localRoot.add(g);
      // plaza pad
      const padMat = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.26), padMat);
      pad.rotation.x = -Math.PI / 2; pad.position.set(3.64, 0.014, -2.84);
      g.add(pad);
      registerFade(pad, 'skyline', 0.02, 0.9);

      const towers = [
        // x, z, w, d, h, variant, feature, opts
        [2.55, -3.55, 0.36, 0.36, 1.42, 0, 'setback', 0.22, 'gold'],
        [3.05, -3.66, 0.32, 0.32, 2.12, 1, 'spire', 0.28, 'cyan'],
        [3.56, -3.60, 0.44, 0.40, 2.95, 2, 'setbackSpire', 0.56, 'gold'],
        [4.15, -3.56, 0.36, 0.36, 1.82, 3, 'garden', 0, ''],
        [4.67, -3.44, 0.32, 0.34, 1.32, 0, 'plain', 0, ''],
        [2.48, -2.93, 0.38, 0.36, 1.22, 2, 'helipad', 0, 'cyan'],
        [3.02, -2.94, 0.36, 0.40, 2.04, 3, 'setback', 0.34, 'gold'],
        [3.58, -2.90, 0.42, 0.38, 1.64, 1, 'garden', 0, ''],
        [4.16, -2.88, 0.36, 0.38, 2.32, 2, 'spire', 0.30, 'cyan'],
        [4.66, -2.76, 0.38, 0.36, 1.52, 0, 'plain', 0, 'gold'],
        [2.63, -2.24, 0.34, 0.32, 1.04, 1, 'garden', 0, ''],
        [3.19, -2.23, 0.38, 0.34, 1.72, 2, 'helipad', 0, 'gold'],
        [3.77, -2.21, 0.38, 0.36, 1.48, 3, 'plain', 0, 'gold'],
        [4.37, -2.20, 0.42, 0.34, 1.92, 0, 'setback', 0.28, 'cyan']
      ];
      towers.forEach(function (t, idx) {
        const grp = new THREE.Group();
        grp.position.set(t[0], 0, t[1]);
        const w = t[2], d = t[3], h = t[4], variant = t[5], type = t[6];
        // podium
        addBox(grp, w + 0.11, 0.13, d + 0.11, MAT.concreteDark, 0, 0.065, 0, { cast: true });
        addBox(grp, w + 0.13, 0.026, d + 0.13, warmWinMat, 0, 0.102, 0, { cast: false, receive: false });
        // tower shaft
        addBox(grp, w, h, d, facadeMats[variant], 0, 0.13 + h / 2, 0, { cast: true });
        // crown
        addBox(grp, w + 0.035, 0.035, d + 0.035, MAT.darkSteel, 0, 0.13 + h + 0.018, 0, { cast: true });
        let topY = 0.13 + h;
        if (type === 'setback' || type === 'setbackSpire') {
          const sw = w * 0.62, sd = d * 0.62, sh = t[7] || 0.3;
          addBox(grp, sw, sh, sd, facadeMats[(variant + 1) % 4], 0, topY + sh / 2, 0, { cast: true });
          addBox(grp, sw + 0.03, 0.03, sd + 0.03, MAT.darkSteel, 0, topY + sh + 0.015, 0, { cast: true });
          topY += sh;
        }
        if (type === 'spire' || type === 'setbackSpire' || idx === 2) {
          const sh2 = t[7] && type !== 'spire' ? 0.36 : (t[7] || 0.26);
          if (type !== 'setbackSpire') {
            addBox(grp, 0.1, 0.09, 0.1, MAT.concreteDark, 0, topY + 0.05, 0, { cast: true });
            topY += 0.09;
          }
          addCyl(grp, 0.008, 0.015, sh2, MAT.steel, 0, topY + sh2 / 2, 0, 6, { cast: false });
          const bl = makeGlowSprite(0xff5a5a, 0.15, 0.95);
          bl.position.set(0, topY + sh2 + 0.03, 0);
          grp.add(bl);
          blinkers.push({ mat: bl.material, phase: idx * 0.7, speed: 2.0 + (idx % 3) * 0.3, base: 0.95 });
          topY += sh2;
        }
        if (type === 'garden') {
          addBox(grp, w * 0.72, 0.035, d * 0.72, MAT.grass, 0, topY + 0.03, 0, { cast: false });
          addCyl(grp, 0.02, 0.03, 0.16, std(0x2f7d50, 0.9, 0), -w * 0.15, topY + 0.13, 0, 6, { cast: false });
          addCyl(grp, 0.018, 0.026, 0.12, std(0x3a9160, 0.9, 0), w * 0.16, topY + 0.115, d * 0.08, 6, { cast: false });
          topY += 0.14;
        }
        if (type === 'helipad') {
          addCyl(grp, w * 0.24, w * 0.24, 0.025, MAT.charcoal, 0, topY + 0.015, 0, 14, { cast: false });
          const ring = new THREE.Mesh(new THREE.TorusGeometry(w * 0.17, 0.008, 5, 18), MAT.white);
          ring.rotation.x = Math.PI / 2; ring.position.y = topY + 0.032; grp.add(ring);
          addBox(grp, w * 0.16, 0.012, 0.018, MAT.white, 0, topY + 0.034, 0, { cast: false });
          topY += 0.03;
        }
        // neon crown strip
        if (t[8] === 'gold') {
          addBox(grp, w + 0.02, 0.022, d + 0.02, goldTrimMat, 0, 0.13 + h - 0.04, 0, { cast: false, receive: false });
        } else if (t[8] === 'cyan') {
          addBox(grp, w + 0.02, 0.022, d + 0.02, cyanTrimMat, 0, 0.13 + h - 0.04, 0, { cast: false, receive: false });
        }
        g.add(grp);
        registerGrow(grp, 'skyline', 0.06 + idx * 0.036, 'y');
      });
      // tiny plaza trees
      const treeSpecs = [
        { x: 2.35, z: -2.06, s: 0.35, pine: false, tone: 2 }, { x: 4.95, z: -2.12, s: 0.32, pine: true, tone: 1 },
        { x: 4.95, z: -3.85, s: 0.3, pine: true, tone: 3 }, { x: 2.3, z: -3.86, s: 0.34, pine: false, tone: 4 }
      ];
      const tg = new THREE.Group(); g.add(tg);
      buildTreeInstances(tg, treeSpecs);
      registerGrow(tg, 'skyline', 0.6, 'y');
    })();

    /* ═════════════════════════════════════════════════════════════════
       INFRA : ③ 교육시설 (edu) — 글로벌 캠퍼스 · 항공/AI R&D 타운
       ═════════════════════════════════════════════════════════════════ */
    (function buildEducationCampus() {
      const g = new THREE.Group();
      localRoot.add(g);
      const padMat = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 1.2), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(-1.03, 0.014, -4.33);
      g.add(pad);
      registerFade(pad, 'edu', 0.02, 0.88);

      // 중정 광장 · 잔디 · 반사 연못 · 항공기 조형물
      const court = new THREE.Group();
      court.position.set(-1.02, 0.02, -4.05);
      g.add(court);
      registerGrow(court, 'edu', 0.08, 'y');
      addBox(court, 1.36, 0.012, 0.32, MAT.grass, 0, 0, 0, { cast: false, receive: true });
      addBox(court, 0.3, 0.014, 0.42, MAT.concrete, -0.52, 0.01, 0.01, { cast: false });
      addBox(court, 0.86, 0.012, 0.09, MAT.concrete, 0.08, 0.01, 0.07, { cast: false });
      const poolMatE = registerGlow(std(0x2b93b0, 0.12, 0.28, { emissive: 0x1a6680, emissiveIntensity: 0.1 }), 0.06, 0.4, 0.85);
      addCyl(court, 0.125, 0.125, 0.014, poolMatE, 0.14, 0.018, -0.01, 20, { cast: false });
      addCyl(court, 0.06, 0.07, 0.085, MAT.concreteDark, -0.36, 0.045, -0.02, 10, { cast: true });
      const airModel = createAircraft(0.11, false);
      airModel.position.set(-0.36, 0.135, -0.02);
      airModel.rotation.set(-Math.PI / 2, 0, 0.55);
      court.add(airModel);
      const ctree = new THREE.Group(); court.add(ctree);
      buildTreeInstances(ctree, [
        { x: 0.5, z: 0.05, s: 0.25, pine: false, tone: 2 },
        { x: -0.66, z: -0.04, s: 0.21, pine: true, tone: 4 }
      ]);

      function eduBlock(x, z, w, d, h, mat, delay, kind) {
        const grp = new THREE.Group();
        grp.position.set(x, 0, z);
        g.add(grp);
        // white floating plinth
        addBox(grp, w + 0.07, 0.035, d + 0.07, MAT.concrete, 0, 0.017, 0, { cast: true });
        addBox(grp, w, h, d, mat, 0, 0.035 + h / 2, 0, { cast: true });
        // white architectural roof slab + fins
        addBox(grp, w + 0.09, 0.035, d + 0.09, MAT.roofWhite, 0, 0.035 + h + 0.018, 0, { cast: true });
        addBox(grp, w + 0.12, 0.02, 0.025, goldTrimMat, 0, 0.035 + h + 0.04, d / 2 + 0.045, { cast: false, receive: false });
        [-1, 1].forEach(function (s) {
          addBox(grp, 0.025, h + 0.06, d + 0.06, MAT.white, s * (w / 2 + 0.018), 0.035 + h / 2, 0, { cast: true });
        });
        // warm lobby glow
        addBox(grp, w * 0.8, 0.045, 0.012, warmWinMat, 0, 0.09, d / 2 + 0.008, { cast: false, receive: false });
        if (kind === 'observatory') {
          const obs = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.26, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.pearl);
          obs.position.set(0, 0.035 + h + 0.035, -d * 0.08);
          obs.castShadow = true; grp.add(obs);
          addCyl(grp, 0.015, 0.015, 0.055, MAT.steel, 0, 0.035 + h + 0.035 + Math.min(w, d) * 0.26 + 0.02, -d * 0.08, 6, { cast: false });
        }
        if (kind === 'library') {
          addBox(grp, w * 0.3, 0.035, d * 0.34, cyanTrimMat, 0, 0.035 + h + 0.055, 0, { cast: false, receive: false });
          addCyl(grp, 0.012, 0.016, 0.2, MAT.steel, 0, 0.035 + h + 0.14, 0, 6, { cast: false });
        }
        if (kind === 'pavilion') {
          addBox(grp, w + 0.12, 0.018, d + 0.12, MAT.roofWhite, 0, 0.035 + h + 0.02, 0, { cast: true });
        }
        registerGrow(grp, 'edu', delay, 'y');
      }
      eduBlock(-1.62, -4.57, 0.46, 0.32, 0.36, eduGlassMat, 0.06, 'hall');
      eduBlock(-1.05, -4.63, 0.4, 0.26, 0.27, facadeMats[1], 0.12, 'observatory');
      eduBlock(-0.48, -4.56, 0.4, 0.32, 0.48, eduGlassMat, 0.18, 'library');
      eduBlock(-0.2, -4.11, 0.23, 0.19, 0.16, stationGlassMat, 0.24, 'pavilion');
    })();

    /* ═════════════════════════════════════════════════════════════════
       INFRA : ⑤ 고용·산업 생태계 (jobs) — 오피스 캠퍼스 · 상가 거리
       ═════════════════════════════════════════════════════════════════ */
    const jobsCommuterData = [];
    const jobsCommuterInst = (function buildJobsCampus() {
      const g = new THREE.Group();
      localRoot.add(g);
      const padMat = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.82, 0.92), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(1.66, 0.014, -4.41);
      g.add(pad);
      registerFade(pad, 'jobs', 0.02, 0.88);
      // warm commercial avenue strip
      const avenueMat = registerGlow(std(0xc9a66a, 0.58, 0.18, { emissive: 0xffb45c, emissiveIntensity: 0.16 }), 0.12, 0.65, 1.5);
      const avenue = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 0.12), avenueMat);
      avenue.rotation.x = -Math.PI / 2;
      avenue.position.set(1.64, 0.024, -4.06);
      g.add(avenue);
      registerFade(avenue, 'jobs', 0.08, 0.9);

      function jobsBlock(x, z, w, d, h, mat, delay, crown, roofGarden) {
        const grp = new THREE.Group();
        grp.position.set(x, 0, z);
        g.add(grp);
        addBox(grp, w + 0.08, 0.1, d + 0.08, MAT.concreteDark, 0, 0.05, 0, { cast: true });
        addBox(grp, w + 0.1, 0.028, d + 0.1, warmWinMat, 0, 0.092, 0, { cast: false, receive: false });
        addBox(grp, w, h, d, mat, 0, 0.11 + h / 2, 0, { cast: true });
        addBox(grp, w + 0.035, 0.032, d + 0.035, MAT.darkSteel, 0, 0.11 + h + 0.016, 0, { cast: true });
        if (crown === 'gold') addBox(grp, w + 0.02, 0.022, d + 0.02, goldTrimMat, 0, 0.11 + h - 0.035, 0, { cast: false, receive: false });
        if (crown === 'cyan') addBox(grp, w + 0.02, 0.022, d + 0.02, cyanTrimMat, 0, 0.11 + h - 0.035, 0, { cast: false, receive: false });
        if (roofGarden) {
          addBox(grp, w * 0.7, 0.03, d * 0.68, MAT.grass, 0, 0.11 + h + 0.055, 0, { cast: false });
          addCyl(grp, 0.018, 0.026, 0.13, std(0x317f52, 0.9, 0), -w * 0.14, 0.11 + h + 0.12, 0, 6, { cast: false });
        }
        registerGrow(grp, 'jobs', delay, 'y');
      }
      jobsBlock(0.58, -4.5, 0.43, 0.38, 0.54, facadeMats[0], 0.06, 'gold', false);
      jobsBlock(1.1, -4.54, 0.39, 0.34, 0.42, facadeMats[1], 0.1, '', true);
      jobsBlock(1.61, -4.48, 0.43, 0.38, 0.62, facadeMats[2], 0.14, 'cyan', false);
      jobsBlock(2.13, -4.52, 0.39, 0.36, 0.78, facadeMats[3], 0.18, 'gold', true);
      jobsBlock(2.64, -4.48, 0.43, 0.38, 0.36, stationGlassMat, 0.22, '', false);
      // service center warm canopy
      const svc = new THREE.Group(); svc.position.set(2.64, 0, -4.48); g.add(svc);
      addBox(svc, 0.53, 0.024, 0.46, MAT.roofWhite, 0, 0.53, 0, { cast: true });
      addBox(svc, 0.46, 0.022, 0.02, warmWinMat, 0, 0.512, 0.225, { cast: false, receive: false });
      registerGrow(svc, 'jobs', 0.34, 'y');

      // animated commuter flow dots along the commercial avenue
      const N = 26;
      const cGeo = new THREE.SphereGeometry(0.028, 6, 5);
      const cMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, toneMapped: false });
      registerMoodOpacity(cMat, 0.55, 0.9, 1.0);
      const inst = new THREE.InstancedMesh(cGeo, cMat, N);
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      inst.frustumCulled = false;
      inst.visible = false;
      const rnd = rngFactory(6060);
      const col = new THREE.Color();
      for (let i = 0; i < N; i++) {
        jobsCommuterData.push({
          x0: 0.34 + rnd() * 2.55, z: -4.075 + (rnd() - 0.5) * 0.12,
          speed: 0.28 + rnd() * 0.36, dir: rnd() > 0.5 ? 1 : -1, phase: rnd()
        });
        col.setHex(i % 3 === 0 ? 0x9fe6ff : (i % 3 === 1 ? 0xffe2a8 : 0xffffff));
        inst.setColorAt(i, col);
      }
      inst.instanceColor.needsUpdate = true;
      localRoot.add(inst);
      g.userData.commuters = inst;
      return inst;
    })();

    /* ═════════════════════════════════════════════════════════════════
       INFRA : ④ 해외투자 인프라 (global) — 국제비즈니스·컨벤션·호텔
       ═════════════════════════════════════════════════════════════════ */
    (function buildGlobalBusinessDistrict() {
      const g = new THREE.Group();
      localRoot.add(g);
      const padMat = std(0xffffff, 0.86, 0.02, { map: plazaTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.74, 1.0), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(4.85, 0.014, -4.42);
      g.add(pad);
      registerFade(pad, 'global', 0.02, 0.9);

      function globalTower(x, z, w, d, h, mat, delay, opts) {
        opts = opts || {};
        const grp = new THREE.Group();
        grp.position.set(x, 0, z);
        g.add(grp);
        addBox(grp, w + 0.1, 0.12, d + 0.1, MAT.concreteDark, 0, 0.06, 0, { cast: true });
        addBox(grp, w + 0.12, 0.028, d + 0.12, warmWinMat, 0, 0.11, 0, { cast: false, receive: false });
        addBox(grp, w, h, d, mat, 0, 0.12 + h / 2, 0, { cast: true });
        addBox(grp, w + 0.035, 0.032, d + 0.035, MAT.darkSteel, 0, 0.12 + h + 0.016, 0, { cast: true });
        let top = 0.12 + h;
        if (opts.setback) {
          const sw = w * 0.6, sd = d * 0.6;
          addBox(grp, sw, opts.setback, sd, mat, 0, top + opts.setback / 2, 0, { cast: true });
          addBox(grp, sw + 0.03, 0.028, sd + 0.03, MAT.darkSteel, 0, top + opts.setback + 0.014, 0, { cast: true });
          top += opts.setback;
        }
        if (opts.crown === 'gold') addBox(grp, w + 0.02, 0.022, d + 0.02, goldTrimMat, 0, 0.12 + h - 0.04, 0, { cast: false, receive: false });
        if (opts.crown === 'cyan') addBox(grp, w + 0.02, 0.022, d + 0.02, cyanTrimMat, 0, 0.12 + h - 0.04, 0, { cast: false, receive: false });
        if (opts.spire) {
          addBox(grp, 0.08, 0.07, 0.08, MAT.concreteDark, 0, top + 0.035, 0, { cast: true });
          addCyl(grp, 0.008, 0.015, opts.spire, MAT.steel, 0, top + 0.07 + opts.spire / 2, 0, 6, { cast: false });
          const bl = makeGlowSprite(0xff5a5a, 0.16, 0.95);
          bl.position.set(0, top + 0.08 + opts.spire, 0);
          grp.add(bl);
          blinkers.push({ mat: bl.material, phase: 0.5, speed: 2.1, base: 0.95 });
        }
        registerGrow(grp, 'global', delay, 'y');
      }
      globalTower(3.79, -4.53, 0.4, 0.38, 2.02, facadeMats[2], 0.06, { setback: 0.36, crown: 'gold', spire: 0.28 });
      globalTower(4.28, -4.49, 0.34, 0.34, 1.4, facadeMats[0], 0.12, { crown: 'cyan' });
      // convention & hotel low campus with sweeping glass roof
      const conv = new THREE.Group();
      conv.position.set(4.98, 0, -4.43);
      g.add(conv);
      addBox(conv, 0.76, 0.1, 0.5, MAT.concrete, 0, 0.05, 0, { cast: true });
      const convMats = [terminalGlassMat, terminalGlassMat, MAT.roofWhite, MAT.concrete, terminalGlassMat, terminalGlassMat];
      const convHall = new THREE.Mesh(BOX, convMats);
      convHall.scale.set(0.68, 0.3, 0.42); convHall.position.set(0, 0.25, 0); convHall.castShadow = true; convHall.receiveShadow = true; conv.add(convHall);
      const convRoof = new THREE.Mesh(vaultRoofGeometry(0.84, 0.52, 0.14, 0.4, 18, 8, 0.16), MAT.roofWhite);
      convRoof.castShadow = true;
      conv.add(convRoof);
      addBox(conv, 0.82, 0.02, 0.025, goldTrimMat, 0, 0.415, 0.27, { cast: false, receive: false });
      addBox(conv, 0.46, 0.04, 0.03, warmWinMat, 0, 0.43, 0.02, { cast: false, receive: false });
      registerGrow(conv, 'global', 0.18, 'y');
      globalTower(5.74, -4.49, 0.38, 0.34, 1.3, facadeMats[3], 0.24, { crown: 'gold' });

      // global plaza globe monument
      const plazaG = new THREE.Group();
      plazaG.position.set(4.86, 0.02, -4.03);
      g.add(plazaG);
      addCyl(plazaG, 0.3, 0.3, 0.012, MAT.concreteDark, 0, 0.006, 0, 20, { cast: false });
      addCyl(plazaG, 0.035, 0.05, 0.09, MAT.steel, 0, 0.05, 0, 10, { cast: false });
      const globeMat = registerGlow(std(0x6aa8c8, 0.25, 0.3, { emissive: 0x45b7e8, emissiveIntensity: 0.18 }), 0.15, 0.8, 1.8);
      const globe = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), globeMat);
      globe.position.y = 0.15; plazaG.add(globe);
      const globeRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.009, 5, 24), goldTrimMat);
      globeRing.rotation.x = Math.PI / 2.4; globeRing.position.y = 0.15; plazaG.add(globeRing);
      registerGrow(plazaG, 'global', 0.28, 'y');
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 국제공항 생활·상업 지구 (lifestyle) — 2단계+
       국제 쇼핑몰 · 특급 호텔 · 국제의료센터 · 대형마트 · 수변 휴식광장
       (모두 개념·추정 시뮬레이션. 특정 브랜드 입점 계약을 의미하지 않음)
       ═════════════════════════════════════════════════════════════════ */
    const lifestyleAnim = { buses: [], busCurve: null, busLen: 0, walkers: null, walkerData: [], fountains: [] };
    (function buildLifestyleDistrict() {
      const g = new THREE.Group();
      localRoot.add(g);

      // ── 재질 ──
      const mallGlassMat = makeGlassMaterial(131, '#4c94b8', '#173e60', 'rgba(255,224,170,.92)');
      const mallSkyMat = registerGlow(new THREE.MeshStandardMaterial({
        color: 0x8fd0ec, emissive: 0xffdca0, emissiveIntensity: 0.2, roughness: 0.22, metalness: 0.35,
        side: THREE.DoubleSide, transparent: true, opacity: 0.88
      }), 0.25, 1.05, 2.6);
      const poolMat = registerGlow(std(0x36c6e0, 0.14, 0.22, { emissive: 0x25c9ef, emissiveIntensity: 0.5 }), 0.55, 1.5, 3.0);
      const pondMat = registerGlow(std(0x1f8ea6, 0.12, 0.26, { emissive: 0x1a7d96, emissiveIntensity: 0.12 }), 0.06, 0.42, 0.9);
      const crossRedMat = registerGlow(std(0xe24949, 0.42, 0.1, { emissive: 0xff4d4d, emissiveIntensity: 0.55 }), 0.5, 1.25, 2.6);
      const crossTealMat = registerGlow(std(0x1fa8b8, 0.35, 0.2, { emissive: 0x2ad4e6, emissiveIntensity: 0.55 }), 0.6, 1.4, 2.8);
      const martStripeMat = registerGlow(std(0xe8603f, 0.5, 0.12, { emissive: 0xff6a3d, emissiveIntensity: 0.3 }), 0.3, 0.9, 1.9);
      const martBlueMat = std(0x2f7fa6, 0.5, 0.2);
      const signWhiteMat = registerGlow(std(0xfaf5e6, 0.42, 0.08, { emissive: 0xfff1c8, emissiveIntensity: 0.18 }), 0.18, 0.95, 2.2);
      const jetMat = registerGlow(std(0xa8e6f6, 0.25, 0.1, { emissive: 0x9fe6ff, emissiveIntensity: 0.5 }), 0.5, 1.2, 2.4);

      // ── 1) 광장 바닥 + 도로·산책로 ──
      const padMat = std(0xffffff, 0.88, 0.02, { map: plazaTex });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(9.1, 2.34), padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(1.5, 0.014, 5.48);
      pad.receiveShadow = true;
      g.add(pad);
      registerFade(pad, 'lifeCommon', 0.02, 0.9);

      const lifeRoadMat = roadMat.clone();
      lifeRoadMat.map = roadTex; lifeRoadMat.side = THREE.DoubleSide;
      lifeRoadMat.transparent = true; lifeRoadMat.depthWrite = false; lifeRoadMat.opacity = 0;
      const promMat = std(0xcbbf9f, 0.86, 0.02, { side: THREE.DoubleSide, transparent: true, depthWrite: false, opacity: 0 });
      const blvd = addRibbon(g, [
        [4.95, -0.62], [5.20, -0.42], [5.22, 0.10], [5.22, 1.20], [5.22, 2.40], [5.22, 3.50],
        [5.18, 3.96], [5.02, 4.14], [4.40, 4.14], [3.30, 4.14], [2.10, 4.14], [1.05, 4.14], [0.62, 4.12]
      ], 0.17, 0.026, lifeRoadMat, 0.85);
      const stationLink = addRibbon(g, [[0.85, 0.20], [0.85, -0.20], [0.85, -0.60]], 0.14, 0.0265, lifeRoadMat, 0.85);
      const prom = addRibbon(g, [[0.62, 4.12], [0.45, 3.92], [0.40, 3.30], [0.40, 2.20], [0.40, 1.10], [0.40, 0.42], [0.55, 0.22]], 0.12, 0.027, promMat, 0.6);
      blvd.mesh.receiveShadow = false; stationLink.mesh.receiveShadow = false; prom.mesh.receiveShadow = false;
      blvd.mesh.renderOrder = 3; stationLink.mesh.renderOrder = 3; prom.mesh.renderOrder = 3;
      blvd.mesh.visible = false; stationLink.mesh.visible = false; prom.mesh.visible = false;
      fadeItems.push({ meshes: [blvd.mesh, stationLink.mesh], mat: lifeRoadMat, feature: 'lifeCommon', delay: 0.05, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });
      fadeItems.push({ meshes: [prom.mesh], mat: promMat, feature: 'lifeCommon', delay: 0.08, baseOpacity: 1, target: 0, value: 0, from: 0, p: 1, timer: 0, dur: 0.55 });

      // ── 2) 수변 휴식·관광 광장 (x -3.0 ~ -0.5) ──
      const leisure = new THREE.Group();
      g.add(leisure);
      // 해변 쪽 목재 전망 데크
      addBox(leisure, 1.25, 0.028, 0.92, MAT.wood, -2.28, 0.034, 5.84, { cast: false, receive: true });
      for (let i = 0; i < 8; i++) addBox(leisure, 1.27, 0.008, 0.018, MAT.woodDark, -2.28, 0.052, 5.43 + i * 0.118, { cast: false, receive: false });
      // 전망 페르골라
      const pergola = new THREE.Group(); pergola.position.set(-2.55, 0, 6.18); leisure.add(pergola);
      [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]].forEach(function (p) {
        addCyl(pergola, 0.018, 0.022, 0.36, MAT.white, p[0], 0.18, p[1], 6, { cast: false, receive: false });
      });
      addBox(pergola, 0.76, 0.03, 0.52, MAT.roofWhite, 0, 0.375, 0, { cast: true });
      addBox(pergola, 0.78, 0.018, 0.03, goldTrimMat, 0, 0.395, 0.25, { cast: false, receive: false });
      // 분수 연못
      const pond = new THREE.Group(); pond.position.set(-1.95, 0, 5.42); leisure.add(pond);
      addCyl(pond, 0.62, 0.62, 0.03, MAT.concrete, 0, 0.016, 0, 26, { cast: false, receive: true });
      addCyl(pond, 0.57, 0.57, 0.024, MAT.white, 0, 0.032, 0, 26, { cast: false, receive: false });
      addCyl(pond, 0.52, 0.52, 0.016, pondMat, 0, 0.044, 0, 24, { cast: false, receive: false });
      addCyl(pond, 0.05, 0.085, 0.1, MAT.concreteDark, 0, 0.085, 0, 12, { cast: false });
      addCyl(pond, 0.014, 0.022, 0.26, jetMat, 0, 0.21, 0, 6, { cast: false, receive: false });
      const f1 = makeGlowSprite(0xbdefff, 0.2, 0.55); f1.position.set(0, 0.36, 0); pond.add(f1);
      const f2 = makeGlowSprite(0xffffff, 0.12, 0.5); f2.position.set(0, 0.3, 0); pond.add(f2);
      lifestyleAnim.fountains.push({ sp: f1, base: 0.2, phase: 0.0 }, { sp: f2, base: 0.12, phase: 1.3 });
      // 벤치
      [[-2.9, 5.05, 0.3], [-2.72, 5.92, 1.1], [-1.22, 5.05, -0.3], [-1.08, 6.0, -1.0], [-2.3, 4.64, 0.0]].forEach(function (bp) {
        const b = new THREE.Group(); b.position.set(bp[0], 0.05, bp[1]); b.rotation.y = bp[2]; leisure.add(b);
        addBox(b, 0.26, 0.022, 0.07, MAT.wood, 0, 0.02, 0, { cast: false, receive: false });
        addBox(b, 0.26, 0.075, 0.018, MAT.wood, 0, 0.062, -0.036, { cast: false, receive: false });
      });
      // 가로등 기둥 + 불빛 포인트
      const lampPos = [[-2.95, 4.72], [-2.92, 6.05], [-1.24, 4.7], [-1.05, 6.02], [-0.55, 5.1], [0.72, 4.5], [2.2, 4.5], [3.9, 4.5], [5.65, 4.5]];
      lampPos.forEach(function (p) { addCyl(leisure, 0.012, 0.016, 0.24, MAT.darkSteel, p[0], 0.12, p[1], 5, { cast: false, receive: false }); });
      const lampGeo = new THREE.BufferGeometry();
      const lampArr = new Float32Array(lampPos.length * 3);
      lampPos.forEach(function (p, i) { lampArr[i * 3] = p[0]; lampArr[i * 3 + 1] = 0.25; lampArr[i * 3 + 2] = p[1]; });
      lampGeo.setAttribute('position', new THREE.BufferAttribute(lampArr, 3));
      const lampMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffd992, size: 0.15, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true, toneMapped: false });
      registerMoodOpacity(lampMat, 0.08, 0.55, 0.95);
      const lampPts = new THREE.Points(lampGeo, lampMat);
      leisure.add(lampPts);
      // 수변 광장 나무
      const treeSpecs = [
        { x: -2.95, z: 5.08, s: 0.46, pine: true, tone: 4 }, { x: -2.55, z: 6.42, s: 0.42, pine: false, tone: 2 },
        { x: -1.22, z: 6.38, s: 0.4, pine: true, tone: 1 }, { x: -1.0, z: 4.62, s: 0.38, pine: false, tone: 3 },
        { x: -2.8, z: 4.55, s: 0.34, pine: false, tone: 5 }, { x: -1.4, z: 6.45, s: 0.34, pine: false, tone: 6 },
        { x: -0.85, z: 5.92, s: 0.36, pine: true, tone: 0 }
      ];
      buildTreeInstances(leisure, treeSpecs);
      // 기존 문화·생태 광장과 잇는 목재 산책로
      addRibbon(leisure, [[-2.82, 3.46], [-2.7, 3.9], [-2.45, 4.32]], 0.16, 0.03, MAT.wood, 0.5);
      registerGrow(leisure, 'culture', 0.14, 'y');

      // ── 3) 특급 호텔 — 트윈 타워 (x -0.3 ~ 0.8) ──
      const hotel = new THREE.Group(); g.add(hotel);
      // 포디움·로비
      addBox(hotel, 1.08, 0.15, 1.04, MAT.concrete, 0.22, 0.075, 5.44, { cast: true });
      addBox(hotel, 1.1, 0.026, 1.06, warmWinMat, 0.22, 0.152, 5.44, { cast: false, receive: false });
      addBox(hotel, 0.64, 0.05, 0.22, MAT.roofWhite, 0.2, 0.27, 6.0, { cast: true });
      addBox(hotel, 0.66, 0.02, 0.03, goldTrimMat, 0.2, 0.298, 6.11, { cast: false, receive: false });
      // Tower A
      addBox(hotel, 0.44, 1.86, 0.44, facadeMats[2], -0.02, 0.15 + 0.93, 5.26, { cast: true });
      addBox(hotel, 0.47, 0.035, 0.47, MAT.darkSteel, -0.02, 0.15 + 1.86 + 0.018, 5.26, { cast: true });
      addBox(hotel, 0.46, 0.024, 0.46, goldTrimMat, -0.02, 0.15 + 1.86 - 0.06, 5.26, { cast: false, receive: false });
      addBox(hotel, 0.28, 0.24, 0.28, facadeMats[3], -0.02, 0.15 + 1.86 + 0.16, 5.26, { cast: true });
      addBox(hotel, 0.30, 0.03, 0.30, MAT.darkSteel, -0.02, 0.15 + 1.86 + 0.295, 5.26, { cast: true });
      addCyl(hotel, 0.01, 0.016, 0.24, MAT.steel, -0.02, 0.15 + 1.86 + 0.43, 5.26, 6, { cast: false });
      const hb1 = makeGlowSprite(0xff5a5a, 0.14, 0.95); hb1.position.set(-0.02, 0.15 + 1.86 + 0.58, 5.26); hotel.add(hb1);
      blinkers.push({ mat: hb1.material, phase: 0.3, speed: 2.2, base: 0.95 });
      // Tower B + 루프톱 수영장
      addBox(hotel, 0.36, 1.48, 0.36, facadeMats[0], 0.46, 0.15 + 0.74, 5.62, { cast: true });
      addBox(hotel, 0.39, 0.03, 0.39, MAT.darkSteel, 0.46, 0.15 + 1.48 + 0.015, 5.62, { cast: true });
      addBox(hotel, 0.38, 0.022, 0.38, cyanTrimMat, 0.46, 0.15 + 1.48 - 0.05, 5.62, { cast: false, receive: false });
      addBox(hotel, 0.31, 0.02, 0.31, MAT.white, 0.46, 0.15 + 1.48 + 0.03, 5.62, { cast: false, receive: false });
      addBox(hotel, 0.27, 0.02, 0.27, poolMat, 0.46, 0.15 + 1.48 + 0.045, 5.62, { cast: false, receive: false });
      addBox(hotel, 0.04, 0.07, 0.34, MAT.white, 0.655, 0.15 + 1.48 + 0.07, 5.62, { cast: false });
      // 스카이브리지
      addBox(hotel, 0.48, 0.09, 0.14, terminalGlassMat, 0.2, 1.02, 5.44, { cast: true });
      addBox(hotel, 0.5, 0.02, 0.16, MAT.roofWhite, 0.2, 1.078, 5.44, { cast: false });
      registerGrow(hotel, 'hotel', 0.28, 'y');

      // ── 4) 국제 쇼핑몰 (x 0.95 ~ 2.75) ──
      const mall = new THREE.Group(); mall.position.set(1.78, 0, 5.36); g.add(mall);
      addBox(mall, 1.84, 0.035, 1.44, MAT.concrete, 0, 0.018, 0, { cast: false, receive: true });
      const mallHallMats = [mallGlassMat, mallGlassMat, MAT.roofWhite, MAT.concrete, mallGlassMat, mallGlassMat];
      const mallHall = new THREE.Mesh(BOX, mallHallMats);
      mallHall.scale.set(1.7, 0.46, 1.3);
      mallHall.position.set(0, 0.035 + 0.23, 0);
      mallHall.castShadow = true; mallHall.receiveShadow = true;
      mall.add(mallHall);
      addBox(mall, 1.82, 0.05, 1.42, MAT.roofWhite, 0, 0.55, 0, { cast: true });
      const mSkylight = new THREE.Mesh(vaultRoofGeometry(1.42, 0.66, 0.26, 0.0, 20, 8, 0.06), mallSkyMat);
      mSkylight.position.set(0, 0.58, 0);
      mall.add(mSkylight);
      addBox(mall, 1.84, 0.026, 0.026, goldTrimMat, 0, 0.585, 0.7, { cast: false, receive: false });
      addBox(mall, 1.38, 0.085, 0.03, signWhiteMat, 0, 0.43, 0.665, { cast: false, receive: false });
      addBox(mall, 1.38, 0.022, 0.032, goldTrimMat, 0, 0.485, 0.668, { cast: false, receive: false });
      addBox(mall, 0.8, 0.03, 0.24, MAT.roofWhite, 0, 0.34, 0.76, { cast: true });
      addBox(mall, 0.82, 0.02, 0.025, goldTrimMat, 0, 0.362, 0.87, { cast: false, receive: false });
      [-0.34, 0.34].forEach(function (x) { addCyl(mall, 0.016, 0.02, 0.32, MAT.white, x, 0.17, 0.85, 6, { cast: false }); });
      addBox(mall, 0.42, 0.2, 0.02, MAT.hubGlass, 0, 0.14, 0.655, { cast: false, receive: false });
      addBox(mall, 0.02, 0.16, 0.72, warmWinMat, 0.856, 0.36, 0, { cast: false, receive: false });
      addBox(mall, 0.22, 0.06, 0.16, MAT.concreteDark, -0.5, 0.6, -0.38, { cast: true });
      addBox(mall, 0.18, 0.05, 0.14, MAT.concreteDark, 0.52, 0.6, -0.36, { cast: true });
      registerGrow(mall, 'mall', 0.38, 'y');

      // ── 5) 대형 마트 · 복합 리테일 (x 2.98 ~ 4.48) ──
      const mart = new THREE.Group(); mart.position.set(3.72, 0, 5.36); g.add(mart);
      addBox(mart, 1.46, 0.03, 1.36, MAT.concrete, 0, 0.015, 0, { cast: false, receive: true });
      addBox(mart, 1.34, 0.44, 1.24, std(0xdfe4ea, 0.6, 0.08), 0, 0.03 + 0.22, 0, { cast: true });
      addBox(mart, 1.36, 0.075, 1.26, martStripeMat, 0, 0.36, 0, { cast: false, receive: false });
      addBox(mart, 1.365, 0.032, 1.265, martBlueMat, 0, 0.29, 0, { cast: false, receive: false });
      addBox(mart, 1.1, 0.15, 0.025, terminalGlassMat, 0, 0.13, 0.622, { cast: false, receive: false });
      addBox(mart, 1.24, 0.1, 0.03, signWhiteMat, 0, 0.44, 0.62, { cast: false, receive: false });
      addBox(mart, 0.5, 0.03, 0.2, MAT.roofWhite, -0.18, 0.26, 0.72, { cast: true });
      addBox(mart, 0.32, 0.18, 0.02, MAT.hubGlass, -0.18, 0.11, 0.615, { cast: false, receive: false });
      // 루프톱 주차장 데크
      addBox(mart, 1.3, 0.03, 1.2, std(0x3a4354, 0.9, 0.02), 0, 0.485, 0, { cast: false, receive: true });
      addBox(mart, 1.36, 0.05, 0.025, MAT.white, 0, 0.515, 0.62, { cast: false });
      addBox(mart, 1.36, 0.05, 0.025, MAT.white, 0, 0.515, -0.62, { cast: false });
      addBox(mart, 0.025, 0.05, 1.26, MAT.white, 0.68, 0.515, 0, { cast: false });
      addBox(mart, 0.025, 0.05, 1.26, MAT.white, -0.68, 0.515, 0, { cast: false });
      for (let i = 0; i < 7; i++) {
        addBox(mart, 0.012, 0.006, 0.26, MAT.white, -0.5 + i * 0.17, 0.502, 0.36, { cast: false, receive: false });
        addBox(mart, 0.012, 0.006, 0.26, MAT.white, -0.5 + i * 0.17, 0.502, -0.36, { cast: false, receive: false });
      }
      const roofCarCols = [0xe8edf3, 0xc25a4a, 0x4a7c6f, 0xd8a24a, 0x3c4b67];
      [[-0.42, 0.37, 0.2], [0.08, 0.37, -0.15], [0.42, 0.37, 0.3], [-0.25, -0.37, 3.1], [0.25, -0.37, 1.2]].forEach(function (c, i) {
        addBox(mart, 0.075, 0.032, 0.145, std(roofCarCols[i % 5], 0.42, 0.22), c[0], 0.522, c[1], { cast: false, receive: false, rot: [0, c[2], 0] });
        addBox(mart, 0.06, 0.024, 0.07, std(0x27384e, 0.2, 0.35), c[0], 0.548, c[1], { cast: false, receive: false, rot: [0, c[2], 0] });
      });
      registerGrow(mart, 'mart', 0.44, 'y');

      // ── 6) 국제의료센터 · 종합병원 (x 4.72 ~ 6.05) ──
      const hosp = new THREE.Group(); hosp.position.set(5.36, 0, 5.34); g.add(hosp);
      addBox(hosp, 1.34, 0.03, 1.4, MAT.concrete, 0, 0.015, 0, { cast: false, receive: true });
      // 메인 흰색 타워
      addBox(hosp, 0.74, 0.92, 0.86, MAT.white, -0.08, 0.03 + 0.46, -0.02, { cast: true });
      addBox(hosp, 0.75, 0.1, 0.87, eduGlassMat, -0.08, 0.28, -0.02, { cast: false, receive: false });
      addBox(hosp, 0.75, 0.1, 0.87, eduGlassMat, -0.08, 0.52, -0.02, { cast: false, receive: false });
      addBox(hosp, 0.75, 0.1, 0.87, eduGlassMat, -0.08, 0.76, -0.02, { cast: false, receive: false });
      addBox(hosp, 0.78, 0.05, 0.9, cyanTrimMat, -0.08, 0.03 + 0.92 + 0.025, -0.02, { cast: false, receive: false });
      // 동쪽 저층 별관
      addBox(hosp, 0.44, 0.46, 0.7, MAT.white, 0.46, 0.03 + 0.23, 0.14, { cast: true });
      addBox(hosp, 0.46, 0.04, 0.72, cyanTrimMat, 0.46, 0.03 + 0.46 + 0.02, 0.14, { cast: false, receive: false });
      addBox(hosp, 0.36, 0.1, 0.02, eduGlassMat, 0.46, 0.26, 0.499, { cast: false, receive: false });
      // 옥상 헬기장 + 적십자 표식
      const padY = 0.03 + 0.92 + 0.05;
      addCyl(hosp, 0.3, 0.3, 0.02, MAT.charcoal, -0.08, padY + 0.01, -0.02, 24, { cast: false, receive: false });
      const hring = new THREE.Mesh(new THREE.TorusGeometry(0.225, 0.016, 6, 28), MAT.white);
      hring.rotation.x = Math.PI / 2; hring.position.set(-0.08, padY + 0.03, -0.02); hosp.add(hring);
      addBox(hosp, 0.07, 0.014, 0.26, crossRedMat, -0.08, padY + 0.033, -0.02, { cast: false, receive: false });
      addBox(hosp, 0.26, 0.014, 0.07, crossRedMat, -0.08, padY + 0.033, -0.02, { cast: false, receive: false });
      // 남쪽 정면 청록 십자 표시 + 출입 캐노피
      addBox(hosp, 0.24, 0.24, 0.02, MAT.white, -0.08, 0.42, 0.415, { cast: false, receive: false });
      addBox(hosp, 0.07, 0.2, 0.02, crossTealMat, -0.08, 0.42, 0.43, { cast: false, receive: false });
      addBox(hosp, 0.2, 0.07, 0.02, crossTealMat, -0.08, 0.42, 0.432, { cast: false, receive: false });
      addBox(hosp, 0.64, 0.03, 0.22, MAT.roofWhite, -0.08, 0.26, 0.54, { cast: true });
      addBox(hosp, 0.66, 0.02, 0.03, crossTealMat, -0.08, 0.282, 0.64, { cast: false, receive: false });
      [-0.38, 0.22].forEach(function (x) { addCyl(hosp, 0.016, 0.02, 0.24, MAT.white, x, 0.13, 0.63, 6, { cast: false }); });
      const hb2 = makeGlowSprite(0xff5a5a, 0.14, 0.95); hb2.position.set(0.2, padY + 0.07, 0.36); hosp.add(hb2);
      blinkers.push({ mat: hb2.material, phase: 1.1, speed: 2.0, base: 0.95 });
      registerGrow(hosp, 'hospital', 0.50, 'y');

      // ── 7) 공항도시 순환 셔틀버스 (역 ↔ 터미널 ↔ 쇼핑·호텔·병원) ──
      const busPts = [
        [2.70, 0.64], [2.70, 0.30], [2.55, 0.18], [1.75, 0.18], [1.00, 0.18], [0.86, 0.05],
        [0.85, -0.30], [0.95, -0.54], [1.35, -0.62], [2.40, -0.62], [3.60, -0.62], [4.65, -0.62],
        [5.00, -0.52], [5.21, -0.22], [5.22, 0.55], [5.22, 1.70], [5.22, 2.90], [5.22, 3.80],
        [5.10, 4.09], [4.75, 4.14], [3.70, 4.14], [2.50, 4.14], [1.30, 4.14], [0.66, 4.13],
        [0.46, 3.98], [0.40, 3.60], [0.40, 2.50], [0.40, 1.40], [0.40, 0.50], [0.50, 0.24],
        [0.80, 0.18], [1.60, 0.18], [2.45, 0.18], [2.68, 0.32], [2.70, 0.50]
      ];
      const busCurve = new THREE.CatmullRomCurve3(busPts.map(function (p) { return new THREE.Vector3(p[0], 0.042, p[1]); }), true, 'centripetal');
      lifestyleAnim.busCurve = busCurve;
      lifestyleAnim.busLen = busCurve.getLength();
      const busCols = [0x2f7fd0, 0x2aa88a, 0xd98a2b];
      for (let i = 0; i < 3; i++) {
        const bus = new THREE.Group();
        addBox(bus, 0.15, 0.07, 0.36, std(0xf4f7fa, 0.38, 0.2), 0, 0.065, 0, { cast: false, receive: false });
        addBox(bus, 0.153, 0.028, 0.33, std(busCols[i], 0.4, 0.15), 0, 0.082, 0, { cast: false, receive: false });
        addBox(bus, 0.135, 0.034, 0.3, std(0x1e3450, 0.2, 0.35), 0, 0.1, 0, { cast: false, receive: false });
        addBox(bus, 0.124, 0.014, 0.012, carHeadMat, 0, 0.048, 0.185, { cast: false, receive: false });
        addBox(bus, 0.11, 0.014, 0.012, carTailMat, 0, 0.048, -0.185, { cast: false, receive: false });
        bus.visible = false;
        g.add(bus);
        lifestyleAnim.buses.push({ obj: bus, offset: [0.02, 0.36, 0.70][i], speed: 0.55 });
      }

      // ── 8) 보행자 도트 (보행 흐름) ──
      const walkerData = lifestyleAnim.walkerData;
      const wrnd = rngFactory(4242);
      // 남쪽 생활·상업 대로 보도 (호텔~병원 앞)
      for (let i = 0; i < 38; i++) walkerData.push({ kind: 'line', x0: -0.15, x1: 5.92, z: 4.46 + wrnd() * 0.14, v: 0.14 + wrnd() * 0.2, phase: wrnd() * 2, wob: wrnd() * 6 });
      // 서쪽 산책로 (수변광장 ↔ 역 방향)
      for (let i = 0; i < 14; i++) walkerData.push({ kind: 'line', x0: 0.40, x1: 0.40, z: 0, z0: 0.5, z1: 3.95, v: 0.12 + wrnd() * 0.16, phase: wrnd() * 2, wob: wrnd() * 6 });
      // 수변 분수광장 링 산책
      for (let i = 0; i < 12; i++) walkerData.push({ kind: 'ring', cx: -1.95, cz: 5.42, rx: 0.86 + wrnd() * 0.22, rz: 0.8 + wrnd() * 0.18, speed: (wrnd() > 0.5 ? 1 : -1) * (0.045 + wrnd() * 0.05), phase: wrnd() * Math.PI * 2 });
      // 터미널 앞 광장
      for (let i = 0; i < 10; i++) walkerData.push({ kind: 'line', x0: 2.3, x1: 3.1, z: 0.6 + wrnd() * 0.07, v: 0.12 + wrnd() * 0.18, phase: wrnd() * 2, wob: wrnd() * 6 });
      // 환승역 광장
      for (let i = 0; i < 10; i++) walkerData.push({ kind: 'line', x0: 0.15, x1: 1.75, z: -0.82 + wrnd() * 0.1, v: 0.12 + wrnd() * 0.16, phase: wrnd() * 2, wob: wrnd() * 6 });
      const wN = walkerData.length;
      const wGeo = new THREE.SphereGeometry(0.021, 5, 4);
      const wMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.86, toneMapped: false });
      registerMoodOpacity(wMat, 0.6, 0.92, 1.0);
      const wInst = new THREE.InstancedMesh(wGeo, wMat, wN);
      wInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      wInst.frustumCulled = false;
      wInst.visible = false;
      const wcols = [0xffffff, 0xffe2a8, 0x9fe6ff, 0xffc1d9, 0xc7d2ff, 0xffd38a];
      const wc = new THREE.Color();
      for (let i = 0; i < wN; i++) { wc.setHex(wcols[i % wcols.length]); wInst.setColorAt(i, wc); }
      wInst.instanceColor.needsUpdate = true;
      localRoot.add(wInst);
      lifestyleAnim.walkers = wInst;
    })();

    /* ═════════════════════════════════════════════════════════════════
       FEATURE : 광역급행철도 (gtx) — 실제 회랑 화옹→마도→수원→동탄→서울
       ═════════════════════════════════════════════════════════════════ */
    const gtxState = { reveal: 0, target: 0, curve: null, deckMats: [], train: null, trail: null, trailArray: null, pylonMat: null, stationWorld: localToWorld(0.85, 1.05, -1.55) };
    (function buildRegionalGTX() {
      const pts = [
        new THREE.Vector3(-4.62, 0.82, 5.23),   // 화옹지구 환승역
        new THREE.Vector3(-5.25, 0.84, 4.88),
        new THREE.Vector3(-6.05, 0.87, 4.55),   // 캠퍼스 서쪽 바다 기슭을 감아 도는 구간
        new THREE.Vector3(-6.68, 0.89, 4.18),
        new THREE.Vector3(-6.78, 0.92, 3.55),   // 서해안 북서쪽 진입
        new THREE.Vector3(-6.20, 0.94, 2.72),
        new THREE.Vector3(-5.05, 0.96, 2.04),   // 마도·향남 방면
        new THREE.Vector3(-3.95, 0.98, 1.98),
        new THREE.Vector3(-2.91, 0.99, 2.02),   // 팔탄 JC
        new THREE.Vector3(-1.20, 1.03, 2.00),   // 화성 JC
        new THREE.Vector3(0.20, 1.06, 1.82),    // 서오산 방면
        new THREE.Vector3(1.19, 1.09, -0.07),   // 수원시
        new THREE.Vector3(2.18, 1.12, 1.05),
        new THREE.Vector3(2.54, 1.15, 1.77),    // 동탄
        new THREE.Vector3(2.88, 1.18, 0.42),
        new THREE.Vector3(2.99, 1.21, -1.06),   // 신갈·기흥
        new THREE.Vector3(2.67, 1.26, -4.82),   // 성남·수서
        new THREE.Vector3(1.62, 1.30, -6.72),
        new THREE.Vector3(0.70, 1.34, -8.20)    // 서울특별시
      ];
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      gtxState.curve = curve;
      const len = curve.getLength();
      gtxState.length = len;

      const group = new THREE.Group();
      scene.add(group);
      gtxState.group = group;

      const deckMat = new THREE.MeshStandardMaterial({ color: 0xc2d1e4, roughness: 0.5, metalness: 0.22, transparent: true, opacity: 0 });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x34475e, roughness: 0.45, metalness: 0.5, transparent: true, opacity: 0 });
      const neonMat = new THREE.MeshBasicMaterial({ color: 0x27c8ec, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const edgeMat = new THREE.MeshBasicMaterial({ color: 0x1fb5d6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      gtxState.deckMats = [
        { mat: deckMat, op: 0.96 }, { mat: steelMat, op: 0.92 }, { mat: neonMat, op: 0.8 }, { mat: edgeMat, op: 0.58 }
      ];
      const deck = sweepMesh(curve, 0.22, 0.10, 0, deckMat, 150);
      deck.castShadow = true; deck.renderOrder = 3; group.add(deck);
      const railL = sweepMesh(curve, 0.018, 0.02, 0.06, steelMat, 150);
      const railR = sweepMesh(curve, 0.018, 0.02, -0.06, steelMat, 150);
      railL.renderOrder = 3; railR.renderOrder = 3; group.add(railL); group.add(railR);
      // neon cyan edge strips
      const nL = sweepMesh(curve, 0.016, 0.022, 0.118, neonMat, 150);
      const nR = sweepMesh(curve, 0.016, 0.022, -0.118, neonMat, 150);
      nL.castShadow = false; nR.castShadow = false; nL.renderOrder = 4; nR.renderOrder = 4;
      group.add(nL); group.add(nR);
      // center glowing guideway
      const guide = sweepMesh(curve, 0.03, 0.012, 0, edgeMat, 150);
      guide.position.y = 0.052; guide.castShadow = false; guide.renderOrder = 4; group.add(guide);

      // pylons
      const pylonMat = std(0xd3dbe7, 0.72, 0.08, { transparent: true, opacity: 0 });
      gtxState.pylonMat = pylonMat;
      gtxState.deckMats.push({ mat: pylonMat, op: 1.0 });
      const pN = 15;
      for (let i = 0; i < pN; i++) {
        const u = 0.035 + (i / (pN - 1)) * 0.93;
        const p = curve.getPointAt(u);
        const h = Math.max(0.12, p.y - 0.1);
        const wrap = new THREE.Group();
        wrap.position.set(p.x, 0.02, p.z);
        addCyl(wrap, 0.05, 0.075, h, pylonMat, 0, h / 2, 0, 8, { cast: false, receive: false });
        addBox(wrap, 0.3, 0.045, 0.11, pylonMat, 0, h - 0.015, 0, { cast: false, receive: false });
        group.add(wrap);
        registerGrow(wrap, 'gtx', 0.05 + i * 0.025, 'y');
      }

      // regional express train (4 cars)
      const train = new THREE.Group();
      group.add(train);
      const carLen = 0.62, gap = 0.07;
      const trainCars = [];
      const whiteMat = std(0xf7f9fc, 0.28, 0.2);
      const cyanBandMat = registerGlow(std(0x2f9fc4, 0.25, 0.35, { emissive: 0x39d7ff, emissiveIntensity: 0.6 }), 0.8, 1.7, 3.3);
      for (let i = 0; i < 4; i++) {
        const car = new THREE.Group();
        if (i === 0) {
          // streamlined nose (tapered cylinder)
          const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.095, 0.3, 8), whiteMat);
          nose.rotation.x = Math.PI / 2; nose.position.set(0, 0.02, carLen / 2 + 0.08); nose.scale.set(1, 1, 0.8); nose.castShadow = true; car.add(nose);
        }
        addBox(car, 0.17, 0.15, carLen, whiteMat, 0, 0.04, 0, { cast: true });
        addBox(car, 0.175, 0.04, carLen * 0.82, cyanBandMat, 0, 0.072, 0, { cast: false, receive: false });
        addBox(car, 0.155, 0.026, carLen * 0.86, std(0x1d3a55, 0.2, 0.4), 0, 0.096, 0, { cast: false, receive: false });
        addBox(car, 0.13, 0.025, carLen * 0.8, std(0x7d8da8, 0.5, 0.3), 0, 0.128, 0, { cast: false });
        train.add(car);
        trainCars.push(car);
      }
      // head/tail light sprites at both ends of train
      const frontLight = makeGlowSprite(0xfff2cc, 0.42, 0.95); frontLight.position.set(0, 0.06, carLen * 0.5 + 0.26); train.add(frontLight);
      const rearLight = makeGlowSprite(0xff6a5a, 0.36, 0.85); rearLight.position.set(0, 0.06, -(2 * carLen + gap) - 0.08); train.add(rearLight);
      gtxState.train = train;
      gtxState.trainCars = trainCars;
      gtxState.carLen = carLen; gtxState.gap = gap;
      gtxState.trainLen = 4 * carLen + 3 * gap;
      train.visible = false;

      // glow trail line behind train
      const TN = 26;
      const tpos = new Float32Array(TN * 3), tcol = new Float32Array(TN * 3);
      for (let i = 0; i < TN; i++) {
        const f = 1 - i / (TN - 1), b = f * f;
        tcol[i * 3] = 0.22 * b; tcol[i * 3 + 1] = 0.86 * b; tcol[i * 3 + 2] = b;
      }
      const tgeo = new THREE.BufferGeometry();
      tgeo.setAttribute('position', new THREE.BufferAttribute(tpos, 3));
      tgeo.setAttribute('color', new THREE.BufferAttribute(tcol, 3));
      const tmat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const trail = new THREE.Line(tgeo, tmat);
      trail.frustumCulled = false; trail.renderOrder = 5; trail.visible = false;
      group.add(trail);
      gtxState.trail = trail; gtxState.trailArray = tpos; gtxState.trailMat = tmat;

      gtxState.dir = 1; gtxState.t = 0.06; gtxState.dwell = 0.5; gtxState.state = 'move';
    })();

    /* ══ 도로 위 자동차 (지역 미니카) ════════════════════════════════ */
    (function buildTraffic() {
      // curve routes (local coords)
      const r1 = new THREE.CatmullRomCurve3(ruralCurvePts.map(function (p) { return new THREE.Vector3(p[0], 0, p[1]); }), false, 'catmullrom', 0.35);
      const r2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.32, 0, 3.95), new THREE.Vector3(-2.34, 0, 2.6), new THREE.Vector3(-2.36, 0, 1.2),
        new THREE.Vector3(-2.38, 0, 0.18), new THREE.Vector3(-2.46, 0, -1.2), new THREE.Vector3(-2.56, 0, -2.7), new THREE.Vector3(-2.6, 0, -3.85)
      ], false, 'catmullrom', 0.35);
      const rLoop = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.32, 0, 0.17), new THREE.Vector3(2.39, 0, 0.17), new THREE.Vector3(4.44, 0, 0.2),
        new THREE.Vector3(4.67, 0, 0.02), new THREE.Vector3(4.66, 0, -0.42), new THREE.Vector3(4.4, 0, -0.62),
        new THREE.Vector3(2.4, 0, -0.62), new THREE.Vector3(0.34, 0, -0.62), new THREE.Vector3(0.13, 0, -0.42),
        new THREE.Vector3(0.12, 0, 0.0)
      ], true, 'catmullrom', 0.15);
      const r3 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(2.7, 0, 0.18), new THREE.Vector3(2.7, 0, 0.44), new THREE.Vector3(2.7, 0, 0.70)
      ], false, 'catmullrom', 0.35);

      const carBodyColors = [0xe8edf3, 0xc7d1dc, 0x6083a6, 0xc25a4a, 0x4a7c6f, 0xf0ede4, 0x3c4b67, 0xd8a24a];
      const carGeoBody = new THREE.BoxGeometry(1, 1, 1);
      // rural + rail-feature routes
      const routeDefs = [
        { curve: r1, len: r1.getLength(), feature: null, count: 2, thresholds: [0.0, 0.06], speed: 0.55 },
        { curve: r1, len: r1.getLength(), feature: 'rail', count: 5, thresholds: [0.28, 0.38, 0.5, 0.62, 0.78], speed: 0.7 },
        { curve: r2, len: r2.getLength(), feature: 'rail', count: 6, thresholds: [0.25, 0.36, 0.46, 0.58, 0.7, 0.88], speed: 0.62 },
        { curve: rLoop, len: rLoop.getLength(), feature: 'rail', count: 4, thresholds: [0.32, 0.5, 0.68, 0.86], speed: 0.58 },
        { curve: r3, len: r3.getLength(), feature: 'airport', count: 2, thresholds: [0.55, 0.8], speed: 0.36 }
      ];
      const rnd = rngFactory(5151);
      routeDefs.forEach(function (rd, ri) {
        for (let i = 0; i < rd.count; i++) {
          const grp = new THREE.Group();
          const cMat = std(carBodyColors[Math.floor(rnd() * carBodyColors.length)], 0.42, 0.22);
          addBox(grp, 0.075, 0.035, 0.155, cMat, 0, 0.035, 0, { cast: false, receive: false });
          addBox(grp, 0.06, 0.028, 0.075, std(0x27384e, 0.2, 0.35), 0, 0.064, -0.012, { cast: false, receive: false });
          addBox(grp, 0.048, 0.016, 0.008, carHeadMat, 0, 0.034, 0.08, { cast: false, receive: false });
          addBox(grp, 0.048, 0.016, 0.008, carTailMat, 0, 0.034, -0.08, { cast: false, receive: false });
          localRoot.add(grp);
          grp.visible = false;
          const dir = i % 2 === 0 ? 1 : -1;
          cars.push({
            obj: grp, curve: rd.curve, len: rd.len, feature: rd.feature,
            t: rnd(), dir: dir, speed: rd.speed * (0.82 + rnd() * 0.38),
            threshold: rd.thresholds[i], level: 0, active: false
          });
        }
      });
    })();

    /* ═════════════════════════════════════════════════════════════════
       BASE + FEATURE(auto) : 기아 오토랜드 화성(자동차 산업단지 · 실제 시설)
       + EV·PBV 확장 단지·물류 회랑(개념) → 동북아 항공물류센터
       위치: 우정읍 기아자동차로 95 일원(지도 위 실제 위치 부근에 배치)
       ═════════════════════════════════════════════════════════════════ */
    const kiaAnim = { trackers: [], pulses: [], corridorGroup: null, corridorMats: [], curve: null };
    (function buildKiaAutoland() {
      const kia = new THREE.Group();
      kia.position.set(-6.5, 0.03, 1.9);
      scene.add(kia);
      const hallWhite = std(0xeef1f5, 0.45, 0.1);
      const hallBlue = std(0x2f6fb0, 0.4, 0.22, { emissive: 0x1d4f86, emissiveIntensity: 0.08 });
      const glassBand = registerGlow(std(0x9fd4ee, 0.25, 0.25, { emissive: 0xffe2a8, emissiveIntensity: 0.25 }), 0.12, 0.8, 2.0);
      // 바닥 패드
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 1.4), std(0x8b949f, 0.86, 0.03));
      pad.rotation.x = -Math.PI / 2; pad.position.set(0, 0.006, 0);
      kia.add(pad);
      // 공장동
      function kiaHall(x, z, w, h, d) {
        const grp = new THREE.Group(); grp.position.set(x, 0, z); kia.add(grp);
        addBox(grp, w, h, d, hallWhite, 0, 0.012 + h / 2, 0, { cast: true, receive: true });
        addBox(grp, w + 0.012, 0.03, d + 0.012, hallBlue, 0, 0.012 + h - 0.045, 0, { cast: false, receive: false });
        addBox(grp, w * 0.86, 0.09, 0.012, glassBand, 0, 0.012 + h * 0.56, d / 2 + 0.008, { cast: false, receive: false });
        for (let i = 0; i < 3; i++) addBox(grp, w * 0.18, 0.02, d * 0.5, glassBand, -w * 0.3 + i * w * 0.3, 0.012 + h + 0.012, 0, { cast: false, receive: false });
      }
      kiaHall(-0.68, -0.32, 0.78, 0.2, 0.32);
      kiaHall(-0.68, 0.06, 0.78, 0.17, 0.3);
      kiaHall(-0.76, 0.39, 0.6, 0.13, 0.22);
      // 본사·R&D 오피스 타워
      addBox(kia, 0.24, 0.34, 0.22, facadeMats[1], -0.12, 0.012 + 0.17, -0.42, { cast: true });
      addBox(kia, 0.27, 0.028, 0.25, MAT.roofWhite, -0.12, 0.012 + 0.34 + 0.014, -0.42, { cast: false });
      addBox(kia, 0.25, 0.02, 0.23, goldTrimMat, -0.12, 0.012 + 0.34 - 0.03, -0.42, { cast: false, receive: false });
      // 굴뚝
      addCyl(kia, 0.018, 0.024, 0.28, MAT.steel, -1.0, 0.012 + 0.14, -0.05, 6, { cast: false });
      addCyl(kia, 0.016, 0.022, 0.24, MAT.steel, -0.98, 0.012 + 0.12, -0.47, 6, { cast: false });
      // EV 주형시험장 타원 트랙
      const trackMat = std(0x333c4a, 0.9, 0.02);
      const infield = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.012, 22), MAT.grass);
      infield.scale.set(1.1, 1, 0.66); infield.position.set(0.55, 0.02, -0.27); kia.add(infield);
      const ringGeo = new THREE.RingGeometry(0.8, 1.0, 44);
      const ring = new THREE.Mesh(ringGeo, trackMat);
      ring.rotation.x = -Math.PI / 2; ring.scale.set(0.42, 0.26, 1); ring.position.set(0.55, 0.028, -0.27); kia.add(ring);
      const laneMat = new THREE.MeshBasicMaterial({ color: 0xf2f5f8, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
      const lane = new THREE.Mesh(new THREE.RingGeometry(0.895, 0.915, 44), laneMat);
      lane.rotation.x = -Math.PI / 2; lane.scale.set(0.42, 0.26, 1); lane.position.set(0.55, 0.031, -0.27); kia.add(lane);
      // 트랙 주행 전기차 3대
      const tCols = [0xffffff, 0x8fd8ff, 0xffd38a];
      for (let i = 0; i < 3; i++) {
        const car = new THREE.Group();
        addBox(car, 0.055, 0.026, 0.11, std(tCols[i], 0.35, 0.25), 0, 0.018, 0, { cast: false, receive: false });
        addBox(car, 0.045, 0.02, 0.055, std(0x1e3450, 0.2, 0.35), 0, 0.04, -0.006, { cast: false, receive: false });
        kia.add(car);
        kiaAnim.trackers.push({ obj: car, phase: i * (Math.PI * 2 / 3), speed: 1.35 + i * 0.12, cx: 0.55, cz: -0.27, rx: 0.385, rz: 0.22 });
      }
      // 완성차 출고 대기 야드
      addBox(kia, 0.94, 0.008, 0.5, std(0x2e3644, 0.9, 0.02), 0.62, 0.014, 0.36, { cast: false, receive: true });
      const N_CARS = 42;
      const carInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.03, 0.105), std(0xffffff, 0.45, 0.2), N_CARS);
      const cabInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.042, 0.022, 0.055), std(0x24364c, 0.25, 0.3), N_CARS);
      const carDummy = new THREE.Object3D();
      const carCol = new THREE.Color();
      const carCols = [0xf2f5f8, 0xdfe5ec, 0x9fb4c9, 0x39557a, 0xd8584a, 0x4d8f7e, 0xe0b45a, 0x2b3546];
      let ci = 0;
      for (let row = 0; row < 3; row++) {
        for (let colI = 0; colI < 14 && ci < N_CARS; colI++) {
          const cx = 0.2 + colI * 0.062, cz = 0.17 + row * 0.15;
          carDummy.position.set(cx, 0.03, cz); carDummy.rotation.set(0, 0, 0); carDummy.updateMatrix();
          carInst.setMatrixAt(ci, carDummy.matrix);
          carDummy.position.set(cx, 0.052, cz - 0.012); carDummy.updateMatrix();
          cabInst.setMatrixAt(ci, carDummy.matrix);
          carCol.setHex(carCols[Math.floor((ci * 7 + row) % carCols.length)]);
          carInst.setColorAt(ci, carCol);
          ci++;
        }
      }
      carInst.count = ci; cabInst.count = ci;
      carInst.instanceMatrix.needsUpdate = true; cabInst.instanceMatrix.needsUpdate = true;
      if (carInst.instanceColor) carInst.instanceColor.needsUpdate = true;
      carInst.castShadow = false; cabInst.castShadow = false; carInst.receiveShadow = false; cabInst.receiveShadow = false;
      kia.add(carInst); kia.add(cabInst);
      // 수출부두 + 완성차 운반선 + 게이트
      addBox(kia, 0.46, 0.028, 0.24, MAT.concrete, -1.42, 0.02, 0.3, { cast: false });
      addBox(kia, 0.06, 0.012, 0.2, goldTrimMat, -1.62, 0.038, 0.3, { cast: false, receive: false });
      addBox(kia, 0.24, 0.035, 0.1, std(0xf2f5f8, 0.5, 0.1), -1.62, 0.08, 0.3, { cast: false });
      addBox(kia, 0.09, 0.05, 0.085, hallBlue, -1.55, 0.115, 0.3, { cast: false });
      addBox(kia, 0.34, 0.03, 0.22, MAT.roofWhite, 0.98, 0.11, 0.58, { cast: false });
      addBox(kia, 0.36, 0.018, 0.03, hallBlue, 0.98, 0.132, 0.69, { cast: false, receive: false });
      addCyl(kia, 0.012, 0.015, 0.11, MAT.steel, 0.84, 0.055, 0.64, 5, { cast: false });
      addCyl(kia, 0.012, 0.015, 0.11, MAT.steel, 1.12, 0.055, 0.64, 5, { cast: false });
      addBox(kia, 1.1, 0.006, 0.08, std(0x2f3747, 0.9, 0.02), 0.42, 0.011, 0.63, { cast: false, receive: false });

      // ── EV·PBV 확장 단지 + 물류 회랑 (auto 타일과 함께 성장) ──
      const exp = new THREE.Group();
      kia.add(exp);
      const ePad = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.24), std(0x8f98a3, 0.86, 0.03));
      ePad.rotation.x = -Math.PI / 2; ePad.position.set(1.4, 0.006, 0); exp.add(ePad);
      addBox(exp, 0.5, 0.22, 0.7, hallWhite, 1.4, 0.012 + 0.11, -0.25, { cast: true });
      addBox(exp, 0.51, 0.035, 0.71, hallBlue, 1.4, 0.012 + 0.22 - 0.04, -0.25, { cast: false, receive: false });
      addBox(exp, 0.4, 0.09, 0.012, glassBand, 1.4, 0.012 + 0.13, 0.106, { cast: false, receive: false });
      addBox(exp, 0.16, 0.03, 0.016, goldTrimMat, 1.4, 0.012 + 0.175, 0.112, { cast: false, receive: false });
      addBox(exp, 0.5, 0.02, 0.22, MAT.roofWhite, 1.4, 0.14, 0.42, { cast: false });
      [-0.2, 0, 0.2].forEach(function (dx) { addCyl(exp, 0.01, 0.012, 0.13, MAT.steel, 1.4 + dx, 0.07, 0.5, 5, { cast: false }); });
      addBox(exp, 0.46, 0.014, 0.016, cyanTrimMat, 1.4, 0.154, 0.53, { cast: false, receive: false });
      registerGrow(exp, 'auto', 0.05, 'y');

      // 물류 회랑: 기아 오토랜드 → 화옹 공항 화물터미널(동북아 항공물류센터)
      const corridor = new THREE.Group();
      scene.add(corridor);
      kiaAnim.corridorGroup = corridor;
      kiaAnim.corridorGroup.visible = false;
      const cCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-5.6, 0.28, 2.35), new THREE.Vector3(-5.0, 0.92, 2.95),
        new THREE.Vector3(-4.4, 1.28, 3.85), new THREE.Vector3(-3.7, 1.05, 4.75),
        new THREE.Vector3(-3.1, 0.62, 5.5)
      ], false, 'centripetal');
      kiaAnim.curve = cCurve;
      const matMain = new THREE.MeshBasicMaterial({ color: 0x5ff2c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const matCore = new THREE.MeshBasicMaterial({ color: 0xe9fff8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const tube = new THREE.Mesh(new THREE.TubeGeometry(cCurve, 44, 0.05, 6, false), matMain); tube.renderOrder = 5; corridor.add(tube);
      const tubeCore = new THREE.Mesh(new THREE.TubeGeometry(cCurve, 44, 0.022, 6, false), matCore); tubeCore.renderOrder = 6; corridor.add(tubeCore);
      kiaAnim.corridorMats = [matMain, matCore];
      for (let i = 0; i < 5; i++) {
        const sp = makeGlowSprite(0xa8fff0, 0.22, 0.9);
        sp.visible = false;
        corridor.add(sp);
        kiaAnim.pulses.push({ sp: sp, offset: i / 5, speed: 0.16 });
      }
    })();

    /* ══ 랜드마크 프록시 & 지점 ═════════════════════════════════════ */
    addProxy(localRoot, 4.5, 1.55, 3.4, 2.80, 0.78, 2.20, 'airport', 'airport');
    addProxy(localRoot, 2.2, 1.1, 1.28, 3.93, 0.55, -0.89, null, 'hubArea', { infra: 'logistics' });
    addProxy(localRoot, 2.6, 1.8, 3.4, -3.85, 0.9, 2.2, 'culture', 'culture');
    addProxy(localRoot, 2.4, 1.0, 2.9, -0.9, 0.5, 2.65, 'eco', 'eco');
    addProxy(localRoot, 1.85, 1.5, 1.0, 0.85, 0.75, -1.55, 'station', 'rail');
    addProxy(localRoot, 2.75, 2.2, 2.1, 3.65, 1.1, -2.85, 'skyline', 'skyline');
    addProxy(localRoot, 2.2, 1.0, 1.22, -1.03, 0.55, -4.32, null, 'edu', { infra: 'education' });
    addProxy(localRoot, 2.76, 1.7, 1.06, 4.84, 0.88, -4.4, null, 'global', { infra: 'global' });
    addProxy(localRoot, 2.84, 1.1, 1.0, 1.66, 0.56, -4.4, null, 'jobs', { infra: 'jobs' });
    // 생활·상업 지구 랜드마크 (쇼핑몰 · 호텔 · 병원 · 마트 · 수변광장)
    addProxy(localRoot, 1.86, 1.2, 1.46, 1.78, 0.6, 5.36, 'mall', 'mall');
    addProxy(localRoot, 1.12, 2.0, 1.08, 0.22, 1.1, 5.44, 'hotel', 'hotel');
    addProxy(localRoot, 1.36, 1.1, 1.4, 5.36, 0.55, 5.34, 'hospital', 'hospital');
    addProxy(localRoot, 1.48, 0.62, 1.38, 3.72, 0.32, 5.36, 'mart', 'mart');
    addProxy(localRoot, 2.6, 0.6, 2.1, -1.85, 0.3, 5.5, 'leisure', 'culture');
    // 기아 오토랜드 화성 (지도 레이어 · 항상 존재하는 실제 산업단지)
    const kiaProxy = addProxy(scene, 2.55, 0.72, 1.52, -6.5, 0.2, 1.9, 'kia', null);
    kiaProxy.visible = true;
    // gtx proxies (world)
    addProxy(scene, 2.6, 0.8, 0.8, -1.9, 1.15, 2.0, 'gtx', 'gtx');
    addProxy(scene, 0.8, 0.8, 4.4, 2.8, 1.35, -2.3, 'gtx', 'gtx');

    /* ══ 지도 위 실제 도시 마커 (3D 링·빔) ═══════════════════════════ */
    const cityDefs = [
      { id: 'seoul', label: '서울특별시', sub: '수도권', x: 0.70, z: -8.20, tier: 'major', tone: 'cyan' },
      { id: 'icn', label: '인천국제공항', sub: '현재 관문', x: -13.36, z: -5.43, tier: 'major', tone: 'blue', icon: '✈️' },
      { id: 'suwon', label: '수원시', sub: '', x: 1.19, z: -0.07, tier: 'major', tone: 'cyan' },
      { id: 'pyeongtaek', label: '평택시', sub: '', x: 3.40, z: 8.11, tier: 'major', tone: 'cyan' },
      { id: 'ansan', label: '안산시', sub: '', x: -5.25, z: -2.16, tier: 'major', tone: 'cyan' },
      { id: 'jebu', label: '제부도', sub: '', x: -8.91, z: 2.58, tier: 'major', tone: 'cyan' },
      { id: 'incheon', label: '인천광역시', x: -6.18, z: -6.64, tier: 'minor', tone: 'cyan' },
      { id: 'siheung', label: '시흥시', x: -4.22, z: -4.01, tier: 'minor', tone: 'cyan' },
      { id: 'anyang', label: '안양시', x: -0.82, z: -4.25, tier: 'minor', tone: 'cyan' },
      { id: 'seongnam', label: '성남시', x: 2.67, z: -4.82, tier: 'minor', tone: 'cyan' },
      { id: 'yongin', label: '용인시', x: 4.76, z: 0.22, tier: 'minor', tone: 'cyan' },
      { id: 'osan', label: '오산시', x: 2.15, z: 3.25, tier: 'minor', tone: 'cyan' },
      { id: 'sihwa', label: '시화호', x: -7.78, z: -1.30, tier: 'minor', tone: 'water' },
      { id: 'daebu', label: '대부도', x: -10.44, z: -0.20, tier: 'minor', tone: 'water' },
      { id: 'gimpo', label: '김포공항', x: -8.15, z: -9.45, tier: 'minor', tone: 'blue' }
    ];
    const routeDefs = [
      { label: '서해안고속도로', x: -1.05, z: 4.05, tier: 'route' },
      { label: '평택시흥고속도로', x: -5.45, z: -0.35, tier: 'route' },
      { label: '경부고속도로', x: 3.85, z: 4.55, tier: 'route' }
    ];

    // city markers 3D
    const markerMatCyan = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const markerMatGold = new THREE.MeshBasicMaterial({ color: 0xf3d78a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const markerMatBlue = new THREE.MeshBasicMaterial({ color: 0x53b7ff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    registerMoodOpacity(markerMatCyan, 0.55, 0.8, 0.95);
    registerMoodOpacity(markerMatGold, 0.68, 0.9, 1.0);
    registerMoodOpacity(markerMatBlue, 0.65, 0.9, 1.0);
    const markerGroup = new THREE.Group();
    scene.add(markerGroup);
    cityDefs.forEach(function (c) {
      const major = c.tier === 'major';
      const mat = c.tone === 'blue' ? markerMatBlue : (c.tone === 'water' ? markerMatCyan : markerMatCyan);
      const grp = new THREE.Group();
      grp.position.set(c.x, 0.035, c.z);
      const s = major ? 1 : 0.72;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15 * s, 0.018 * s, 6, 28), mat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; grp.add(ring);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.012 * s, 0.03 * s, 0.42 * s, 6), mat);
      beam.position.y = 0.23 * s; grp.add(beam);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055 * s, 0), mat);
      gem.position.y = 0.48 * s; grp.add(gem);
      markerGroup.add(grp);
      markerDefs.push({ obj: grp, gem: gem, baseY: 0.48 * s, phase: (c.x * 0.7 + c.z * 0.3), major: major });
    });
    // hero marker (gold ring + taller beam at 실제 고온항 pin)
    const heroGroup = new THREE.Group();
    heroGroup.position.set(-5.62, 0.045, 6.35);
    const heroRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.024, 6, 32), markerMatGold);
    heroRing.rotation.x = Math.PI / 2; heroRing.position.y = 0.02; heroGroup.add(heroRing);
    const heroRing2 = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 32), markerMatGold);
    heroRing2.rotation.x = Math.PI / 2; heroRing2.position.y = 0.03; heroGroup.add(heroRing2);
    const heroBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.045, 0.72, 6), markerMatGold);
    heroBeam.position.y = 0.4; heroGroup.add(heroBeam);
    const heroGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), markerMatGold);
    heroGem.position.y = 0.82; heroGroup.add(heroGem);
    scene.add(heroGroup);

    /* ══ 화성특례시 4개 구(만세·효행·병점·동탄) 개념 마커 ══ */
    const districtDefs = [
      { id: 'manse', label: '만세구', sub: '서부권 · 면적 66.6%', x: -4.2, z: 2.7, major: true },
      { id: 'hyohaeng', label: '효행구', sub: '봉담·매송·비봉·정남', x: -1.4, z: 0.7, major: false },
      { id: 'byeongjeom', label: '병점구', sub: '진안·병점·반월·화산', x: 0.7, z: 1.55, major: false },
      { id: 'dongtan', label: '동탄구', sub: '동탄1~9동', x: 2.85, z: 1.5, major: false }
    ];
    const districtGroup = new THREE.Group();
    scene.add(districtGroup);
    const distRingMat = new THREE.MeshBasicMaterial({ color: 0xf3d78a, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const distRingMatCyan = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    registerMoodOpacity(distRingMat, 0.5, 0.72, 0.85);
    registerMoodOpacity(distRingMatCyan, 0.38, 0.6, 0.75);
    districtDefs.forEach(function (d) {
      const mat = d.major ? markerMatGold : markerMatCyan;
      const grp = new THREE.Group();
      grp.position.set(d.x, 0.04, d.z);
      const s = d.major ? 1.05 : 0.78;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26 * s, 0.022 * s, 6, 30), mat);
      ring.rotation.x = Math.PI / 2; ring.position.y = 0.02; grp.add(ring);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.55 * s, 0.6 * s, 44), d.major ? distRingMat : distRingMatCyan);
      halo.rotation.x = -Math.PI / 2; halo.position.y = 0.012; grp.add(halo);
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.014 * s, 0.036 * s, 0.5 * s, 6), mat);
      beam.position.y = 0.27 * s; grp.add(beam);
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06 * s, 0), mat);
      gem.position.y = 0.56 * s; grp.add(gem);
      districtGroup.add(grp);
      markerDefs.push({ obj: grp, gem: gem, baseY: 0.56 * s, phase: (d.x * 0.9 + d.z * 0.4), major: d.major });
    });

    /* ══ 비교 이동 아크: 수원·동탄·평택 → 인천공항 vs → 화옹지구 ══ */
    const arcState = { farMats: [], nearMats: [], pulses: [], group: null };
    (function buildArcs() {
      const arcGroup = new THREE.Group();
      arcState.group = arcGroup;
      scene.add(arcGroup);
      const origins = [
        { id: 'suwon', x: 1.19, z: -0.07 },
        { id: 'dongtan', x: 2.54, z: 1.77 },
        { id: 'pyeongtaek', x: 3.40, z: 8.11 }
      ];
      const targetICN = new THREE.Vector3(-13.10, 0.14, -5.15);
      const targetHwa = new THREE.Vector3(-4.35, 0.35, 6.15);
      const matFarBase = { color: 0x69b8ff };
      const matNearBase = { color: 0xf5d486 };
      origins.forEach(function (o, idx) {
        const start = new THREE.Vector3(o.x, 0.13, o.z);
        function addArc(end, isNear) {
          const mid = start.clone().add(end).multiplyScalar(0.5);
          const dist = start.distanceTo(end);
          const peak = isNear ? (1.05 + dist * 0.085) : (1.45 + dist * 0.155);
          // Quadratic midpoint y = .25*y0 + .5*cy + .25*y1  → cy = 2*(peak - .25*(y0+y1))
          mid.y = 2 * (peak - 0.25 * (start.y + end.y));
          mid.x += (isNear ? -0.25 : 0.45) * (idx - 1);
          const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
          const mat = new THREE.MeshBasicMaterial({
            color: isNear ? matNearBase.color : matFarBase.color, transparent: true,
            opacity: isNear ? 0.8 : 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
          });
          const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 44, isNear ? 0.032 : 0.02, 5, false), mat);
          tube.renderOrder = 4;
          arcGroup.add(tube);
          (isNear ? arcState.nearMats : arcState.farMats).push(mat);
          // moving glow pulses along the arc
          const pulseCount = isNear ? 2 : 1;
          for (let k = 0; k < pulseCount; k++) {
            const sp = makeGlowSprite(isNear ? 0xffe1a0 : 0xb9e0ff, isNear ? 0.36 : 0.28, 0.95);
            arcGroup.add(sp);
            arcPulses.push({ sprite: sp, curve: curve, speed: isNear ? 0.2 : 0.11, offset: idx * 0.23 + k * 0.5 + (isNear ? 0.17 : 0) });
          }
        }
        addArc(targetICN, false);
        addArc(targetHwa, true);
      });
    })();

    /* ══ HTML 라벨 (도시·노선·랜드마크) ════════════════════════════ */
    function makeLabelEl(text, opts) {
      opts = opts || {};
      const el = document.createElement(opts.button ? 'button' : 'span');
      el.className = 'sc3d-label ' + (opts.className || '');
      if (opts.button) {
        el.type = 'button';
      } else {
        el.setAttribute('aria-hidden', 'true');
      }
      if (opts.landmark) el.dataset.landmark = opts.landmark;
      if (opts.infra) el.dataset.infra = opts.infra;
      const inner = document.createElement('span');
      inner.className = 'sc3d-label-inner';
      inner.innerHTML = (opts.icon ? '<span class="sc3d-label-ico">' + opts.icon + '</span>' : (opts.dot ? '<i class="sc3d-label-dot"></i>' : '')) +
        '<span class="sc3d-label-txt">' + text + '</span>' + (opts.sub ? '<small>' + opts.sub + '</small>' : '');
      el.appendChild(inner);
      labelsEl.appendChild(el);
      return el;
    }
    function addFixedLabel(def) {
      const el = makeLabelEl(def.text, {
        className: 'is-' + def.kind + ' ' + (def.cls || ''),
        icon: def.icon, dot: def.dot != null ? def.dot : true,
        landmark: def.landmark || null, infra: def.infra || null,
        button: !!(def.landmark || def.infra), sub: def.sub
      });
      const obj = {
        el: el, world: def.world.clone(), kind: def.kind, landmark: def.landmark || null,
        infra: def.infra || null, feature: def.feature || null, active: def.active !== false, count: def.count || 0
      };
      labelDefs.push(obj);
      if (def.landmark || def.infra) {
        el.addEventListener('click', function (ev) {
          ev.preventDefault(); ev.stopPropagation();
          if (def.infra) openInfraZone(def.infra);
          else openLandmark(def.landmark);
        });
      }
      return obj;
    }
    function addLocalLabel(def) {
      const w = localToWorld(def.local[0], def.local[1], def.local[2]);
      return addFixedLabel({
        text: def.text, kind: 'feature', cls: def.cls || '', icon: def.icon, sub: def.sub,
        dot: true, landmark: def.landmark, infra: def.infra, feature: def.feature, world: w, active: false
      });
    }
    // city labels
    cityDefs.forEach(function (c) {
      addFixedLabel({
        text: c.label, kind: c.tier === 'major' ? 'city-major' : 'city-minor',
        cls: (c.tone === 'blue' ? 'is-blue ' : '') + ((c.id === 'ansan' || c.id === 'jebu') ? 'hide-sm' : ''),
        icon: c.icon || null, dot: !c.icon, sub: c.sub || '',
        world: new THREE.Vector3(c.x, 0.45, c.z), active: true, count: c.tier === 'major' ? 1 : 2
      });
    });
    routeDefs.forEach(function (r) {
      addFixedLabel({
        text: r.label, kind: 'route', cls: '', icon: null, dot: false,
        world: new THREE.Vector3(r.x, 0.28, r.z), active: true
      });
    });
    // hero label (actual pin)
    addFixedLabel({
      text: '화옹지구 · 고온항', kind: 'hero', cls: '', icon: null, dot: true,
      sub: '경기국제공항(가상) 무대', landmark: 'hwaong',
      world: new THREE.Vector3(-5.55, 0.95, 6.25), active: true
    });
    // 화성특례시 4개 구 라벨 (클릭 → 구 스토리 카드)
    districtDefs.forEach(function (d) {
      addFixedLabel({
        text: d.label, kind: 'district', cls: (d.id === 'manse' ? 'is-manse' : ''),
        icon: d.id === 'manse' ? '🌟' : '🏛️', dot: false, sub: d.sub,
        landmark: d.id, feature: null, active: true,
        world: new THREE.Vector3(d.x, 0.64, d.z)
      });
    });
    // 기아 오토랜드 화성 (실제 산업단지 · 지도 레이어)
    addFixedLabel({
      text: '기아 오토랜드 화성', kind: 'district', cls: 'is-auto',
      icon: '🚗', dot: false, sub: '자동차 산업단지 · 수출부두',
      landmark: 'kia', feature: null, active: true,
      world: new THREE.Vector3(-6.5, 0.78, 1.9)
    });
    // feature labels (local anchors, clickable)
    addLocalLabel({ text: '경기국제공항(가상)', local: [2.45, 1.22, 1.78], landmark: 'airport', feature: 'airport', icon: '✈️' });
    addLocalLabel({ text: '반도체 물류허브', local: [3.42, 0.86, -1.14], infra: 'logistics', feature: 'hub', icon: '🏭' });
    addLocalLabel({ text: '동북아 항공물류센터', local: [4.55, 0.78, -0.62], infra: 'logistics', feature: 'cargohub', icon: '📦' });
    addLocalLabel({ text: '마리나·해양관광', local: [-2.95, 1.68, 2.78], landmark: 'culture', feature: 'culture', icon: '🎡' });
    addLocalLabel({ text: '생태완충공원', local: [-0.85, 1.02, 2.58], landmark: 'eco', feature: 'eco', icon: '🌳' });
    addLocalLabel({ text: '화옹지구역', local: [0.85, 1.86, -1.55], landmark: 'station', feature: 'rail', icon: '🚉' });
    addLocalLabel({ text: '스마트시티 스카이라인', local: [3.6, 3.16, -2.86], landmark: 'skyline', feature: 'skyline', icon: '🏙️' });
    addLocalLabel({ text: '글로벌 캠퍼스·항공AI', local: [-1.03, 0.82, -4.22], infra: 'education', feature: 'edu', icon: '🎓' });
    addLocalLabel({ text: '국제비즈니스 지구', local: [4.86, 1.42, -4.28], infra: 'global', feature: 'global', icon: '🌐' });
    addLocalLabel({ text: '고용·혁신 오피스', local: [1.66, 0.98, -4.26], infra: 'jobs', feature: 'jobs', icon: '💼' });
    addLocalLabel({ text: '국제 쇼핑몰', local: [1.78, 1.18, 5.36], landmark: 'mall', feature: 'mall', icon: '🛍️' });
    addLocalLabel({ text: '특급 호텔', local: [0.22, 2.3, 5.44], landmark: 'hotel', feature: 'hotel', icon: '🏨' });
    addLocalLabel({ text: '국제 종합병원', local: [5.36, 1.55, 5.34], landmark: 'hospital', feature: 'hospital', icon: '🏥' });
    addLocalLabel({ text: '대형 마트·복합리테일', local: [3.72, 1.08, 5.36], landmark: 'mart', feature: 'mart', icon: '🛒' });
    addLocalLabel({ text: '수변 휴식광장', local: [-1.95, 0.76, 5.5], landmark: 'leisure', feature: 'culture', icon: '🌊' });
    addFixedLabel({
      text: '광역급행철도 · 서울 직결', kind: 'feature', cls: '', icon: '🚄', dot: true, sub: '',
      landmark: 'gtx', feature: 'gtx', world: new THREE.Vector3(-0.30, 1.78, 1.45), active: false
    });

    /* ══ 포인트 라이트 (야간/노을 랜드마크 은은한 조명) ═══════════════ */
    function addPointLight(feature, color, base, distance, localPos) {
      const light = new THREE.PointLight(color, 0, distance, 2);
      light.position.copy(localToWorld(localPos[0], localPos[1], localPos[2]));
      scene.add(light);
      pointLights.push({ light: light, feature: feature, base: base });
      return light;
    }
    addPointLight('airport', 0xffd08a, 6.2, 2.8, [2.75, 0.65, 1.3]);
    addPointLight('rail', 0xffcf80, 4.2, 2.2, [0.85, 1.0, -1.55]);
    addPointLight('skyline', 0x8ec9ff, 4.8, 2.8, [3.58, 1.35, -2.85]);
    addPointLight('culture', 0xff8fc4, 4.0, 2.2, [-2.95, 0.95, 2.78]);
    addPointLight('hub', 0xffb066, 3.2, 1.8, [3.9, 0.6, -0.85]);
    addPointLight('edu', 0x9ddcff, 3.2, 2.0, [-1.03, 0.7, -4.2]);
    addPointLight('global', 0xa9c9ff, 3.4, 2.2, [4.85, 0.9, -4.2]);
    addPointLight('jobs', 0xffd38a, 2.8, 2.0, [1.66, 0.6, -4.1]);

    /* ══ 선택 링 ═══════════════════════════════════════════════════ */
    const selectRing = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xf6da8f, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const ringA = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.39, 44), ringMat);
    ringA.rotation.x = -Math.PI / 2; selectRing.add(ringA);
    const ringB = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.51, 44), ringMat);
    ringB.rotation.x = -Math.PI / 2; selectRing.add(ringB);
    selectRing.visible = false;
    scene.add(selectRing);

    /* ══ 인프라 구역 소프트 하이라이트 (링 + 은은한 빛무리) ═══════════ */
    const zoneHalo = new THREE.Group();
    const haloRingMat = new THREE.MeshBasicMaterial({ color: 0xf3d78a, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const haloDiscMat = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xf3d78a, transparent: true, opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
    const haloRingA = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 64), haloRingMat);
    haloRingA.rotation.x = -Math.PI / 2; zoneHalo.add(haloRingA);
    const haloRingB = new THREE.Mesh(new THREE.RingGeometry(1.07, 1.105, 64), haloRingMat);
    haloRingB.rotation.x = -Math.PI / 2; zoneHalo.add(haloRingB);
    const haloDisc = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), haloDiscMat);
    haloDisc.rotation.x = -Math.PI / 2; haloDisc.position.y = -0.004; zoneHalo.add(haloDisc);
    zoneHalo.visible = false;
    zoneHalo.userData.radius = 1;
    scene.add(zoneHalo);

    /* ══ 랜드마크 정보 카드 데이터 ══════════════════════════════════ */
    const LANDMARKS = {
      hwaong: {
        feature: null, badge: '화옹지구 · 고온항 (개념 무대)', badgeVirtual: true,
        title: '화옹지구 · 고온항',
        role: '제부도 남쪽, 화옹방조제 안쪽 서해안 간척지입니다. 실제 지도 위에서 인천국제공항(영종도)과 평택항 사이, 수원·동탄·평택 배후권을 등지는 위치에 주목해 보세요.',
        benefit: '수원·동탄·평택 등 서남부 권역의 생활·산업 기반과 서해 해상 관문을 잇는 새로운 성장축을 상상해 볼 수 있는 무대입니다. 3D 다이오라마의 모든 건물과 단계는 개념·추정 시뮬레이션입니다.',
        anchor: localToWorld(0.4, 0.5, 0.6),
        focusTarget: localToWorld(0.4, 0.55, 0.7),
        focusDist: 5.8
      },
      airport: {
        feature: 'airport', badge: '2단계 · 가상 시나리오', badgeVirtual: true,
        title: '화옹지구 경기국제공항 (가상)',
        role: '고온항·화옹방조제 안쪽 간척지에 들어선다는 개념의 서해안 관문 공항입니다. 두 개의 활주로와 곡선 지붕 여객터미널, 관제탑, 계류장, 활주로 등대가 실제 지도 위치 위에 놓여 있습니다.',
        benefit: '수원·동탄·평택·안산 등 서남부 권역 주민이 인천국제공항보다 훨씬 가까운 곳에서 출국·귀국하는 경험을 상상해 봅니다. 항공화물 물류와 지역 일자리 창출의 거점 역할을 기대할 수 있습니다.',
        anchor: localToWorld(2.8, 0.6, 1.85),
        focusTarget: localToWorld(2.8, 0.45, 2.0),
        focusDist: 4.35
      },
      hub: {
        feature: 'hub', badge: '도시 타일 · 첨단산업', badgeVirtual: true,
        title: '반도체·물류 허브',
        role: '수원·동탄·평택 반도체 벨트와 맞닿은 동쪽 내륙에 놓인 개념의 첨단산업·물류 거점입니다. 클린룸 팹과 자동화 창고, 컨테이너 야드, 무인 셔틀이 움직입니다.',
        benefit: '공항과 급행철도로 원자재와 완제품이 빠르게 오가는 산업 클러스터를 상상해 볼 수 있습니다. 고임금 일자리와 지역 경제 활력을 키우는 성장 동력입니다.',
        anchor: localToWorld(3.93, 0.62, -0.88),
        focusTarget: localToWorld(3.9, 0.35, -0.86),
        focusDist: 3.15
      },
      culture: {
        feature: 'culture', badge: '도시 타일 · 해양관광', badgeVirtual: true,
        title: '복합문화·해양관광 (마리나)',
        role: '제부도·고온항으로 이어지는 서해안 물길을 따라 마리나 부두와 회전 관람차, 조개껍질을 닮은 문화 파빌리온을 배치한 개념 모델입니다.',
        benefit: '주말 해양 레저와 문화 공연, 야간 관광을 즐기는 생활·관광 거점으로 상상해 봅니다. 지역 상권과 관광 소비를 함께 키우는 역할을 기대할 수 있습니다.',
        anchor: localToWorld(-2.95, 1.15, 2.75),
        focusTarget: localToWorld(-3.45, 0.45, 2.35),
        focusDist: 3.55
      },
      eco: {
        feature: 'eco', badge: '도시 타일 · 친환경', badgeVirtual: true,
        title: '생태완충공원',
        role: '활주로와 인접 생활권 사이에 조성한 개념의 완충 녹지입니다. 다층 수종의 숲, 습지 라군, 나무 데크 보행교, 소음완충 언덕이 어우러집니다.',
        benefit: '공항·철도 소음을 완화하고 주민이 산책·휴식하는 생활 여가 공간이 됩니다. 개발과 생태가 함께 가는 균형 도시의 상징입니다.',
        anchor: localToWorld(-0.85, 0.62, 2.55),
        focusTarget: localToWorld(-0.9, 0.3, 2.55),
        focusDist: 3.35
      },
      station: {
        feature: 'rail', badge: '1단계 · 광역철도', badgeVirtual: true,
        title: '화옹지구 복합환승역',
        role: '봉담·마도 방면 광역철도와 서울 방면 급행철도가 만나는 개념의 입체 환승 거점입니다. 역사 주변으로 역세권 마을이 함께 자랍니다.',
        benefit: '서울·수원·동탄 방면 통근·출장 시간을 줄이고, 역 주변 상권과 청년 일자리, 스마트시티 생활권을 불러오는 촉매 역할을 기대할 수 있습니다.',
        anchor: localToWorld(0.85, 1.28, -1.55),
        focusTarget: localToWorld(0.9, 0.6, -1.55),
        focusDist: 3.35
      },
      skyline: {
        feature: 'skyline', badge: '3단계 · 친환경 배후도시', badgeVirtual: true,
        title: '스마트시티 스카이라인',
        role: '저마다 높이와 표정이 다른 유리 커튼월 타워와 루프톱 정원, 보행 광장이 숲처럼 이어지는 개념의 친환경 배후도시입니다.',
        benefit: '직장·주거·여가가 가까운 자족형 생활권을 상상해 봅니다. 밤에도 꺼지지 않는 도시의 불빛은 저녁까지 활력을 잃지 않는 지역 경제를 상징합니다.',
        anchor: localToWorld(3.55, 1.85, -2.85),
        focusTarget: localToWorld(3.6, 1.05, -2.85),
        focusDist: 3.95
      },
      gtx: {
        feature: 'gtx', badge: '도시 타일 · 서울 직결', badgeVirtual: true,
        title: '광역급행철도 (서울 직결)',
        role: '화옹지구에서 마도·향남·수원·동탄을 거쳐 서울특별시로 이어지는 네온 시안 빛의 급행철도 회랑(개념)입니다. 실제 지도 위 실제 도시 위치를 따라 놓여 있습니다.',
        benefit: '서울과 서남부 권역을 한 줄로 잇는 고속 이동축을 상상해 봅니다. 출퇴근·비즈니스·관광의 시간 거리를 줄이고 화옹지구를 수도권 통합 생활권으로 연결합니다.',
        anchor: new THREE.Vector3(-0.3, 1.6, 1.4),
        focusTarget: new THREE.Vector3(-1.0, 0.7, -1.2),
        focusDist: 20.5
      },
      mall: {
        feature: 'mall', badge: '4단계 · 쇼핑·생활', badgeVirtual: true,
        title: '국제 쇼핑몰 (개념)',
        role: '공항 터미널 바로 남쪽에 선 유리 아트리움형 라이프스타일 쇼핑몰(개념)입니다. 흰 지붕의 긴 천창 스카이라이트와 따뜻한 색 조명 파사드가 밤에도 켜져 있습니다.',
        benefit: '외국인 여행객과 지역 주민이 쇼핑·식당가·문화 콘텐츠를 함께 즐기는 관광·상업 거점을 상상해 봅니다. 공항에 내리자마자 쇼핑과 식사가 이어지는 국제공항 도시의 풍경입니다.',
        anchor: localToWorld(1.78, 0.78, 5.36),
        focusTarget: localToWorld(1.78, 0.42, 5.36),
        focusDist: 3.2
      },
      hotel: {
        feature: 'hotel', badge: '4단계 · 쇼핑·생활', badgeVirtual: true,
        title: '특급 호텔 · 트윈 타워 (개념)',
        role: '서해 바다와 마리나를 내려다보는 트윈 타워 호텔(개념)입니다. 스카이브리지로 이어진 두 타워와 루프톱 수영장, 따뜻한 로비 조명이 물빛과 어울립니다.',
        benefit: '새벽 출국을 앞둔 수원·화성·오산·평택 주민이 전날 하룻밤을 보내는 공항 호텔이자, 외국인 비즈니스 방문객·관광객의 숙박 수요를 함께 상상해 볼 수 있습니다.',
        anchor: localToWorld(0.22, 1.25, 5.44),
        focusTarget: localToWorld(0.22, 0.95, 5.44),
        focusDist: 3.5
      },
      hospital: {
        feature: 'hospital', badge: '4단계 · 쇼핑·생활', badgeVirtual: true,
        title: '국제 종합병원 · 국제의료센터 (개념)',
        role: '흰색과 청록색의 현대적인 의료 복합동(개념)입니다. 옥상 헬기장과 적십자 표식, 응급·외래 진료 동선을 갖추고 있습니다.',
        benefit: '외국인 환자 유치와 지역 응급·전문 진료를 함께 담당하는 의료 거점을 상상해 봅니다. 공항과 가까워 해외 환자의 이동이 편리하고, 지역 주민은 가까운 곳에서 진료를 받습니다.',
        anchor: localToWorld(5.36, 0.8, 5.34),
        focusTarget: localToWorld(5.36, 0.55, 5.34),
        focusDist: 3.15
      },
      mart: {
        feature: 'mart', badge: '4단계 · 쇼핑·생활', badgeVirtual: true,
        title: '대형 마트 · 복합 리테일 (개념)',
        role: '이마트·홈플러스급 대형 마트와 복합 리테일(개념)을 떠올려 볼 수 있도록 만든 넓은 창고형 매장 건물입니다. 옥상에는 주차장 데크, 앞면에는 주황·청록 포인트 스트라이프가 둘러져 있습니다.',
        benefit: '주말 장보기와 외국인 가정의 식료품·생활용품 쇼핑을 한 번에 해결하는 생활 편의 거점을 상상해 봅니다. (특정 유통 브랜드와의 실제 입점 계약·협약을 의미하지 않는 개념 모델입니다.)',
        anchor: localToWorld(3.72, 0.6, 5.36),
        focusTarget: localToWorld(3.72, 0.36, 5.36),
        focusDist: 2.95
      },
      leisure: {
        feature: 'culture', badge: '5단계 · 해양관광', badgeVirtual: true,
        title: '수변 휴식·관광 광장 (개념)',
        role: '바다와 마리나, 관람차로 이어지는 수변 광장(개념)입니다. 분수 연못과 넓은 목재 데크, 벤치, 전망 페르골라가 어우러져 주민과 여행객이 쉬어 갑니다.',
        benefit: '주말 저녁 산책과 가족 나들이, 여행객의 사진 명소가 되는 열린 휴식 공간을 상상해 봅니다. 관람차·마리나·쇼핑몰을 잇는 보행 물길이 지역 관광 소비를 키웁니다.',
        anchor: localToWorld(-1.95, 0.45, 5.45),
        focusTarget: localToWorld(-1.95, 0.28, 5.45),
        focusDist: 3.35
      },
      kia: {
        feature: null, badge: '실제 산업단지 · 우정읍', badgeVirtual: false,
        title: '기아 오토랜드 화성 (자동차 산업단지)',
        role: '화성시 우정읍 기아자동차로 95 일원, 약 100만 평 규모의 국내 대표 자동차 생산공장입니다. 1989년 준공 이후 완성차 1~3공장·엔진공장·주행시험장·수출부두를 갖췄고 연간 생산능력은 약 56만 3천대에 이릅니다. 3D 모델에는 공장동·EV 주행시험장 트랙·완성차 출고 야드·수출부두를 배치했습니다.',
        benefit: '공항 화물·철도·고속도로·평택항과 연결되면 완성차와 부품의 이동 시간이 짧아지고 EV·PBV 등 미래 모빌리티 산업과 일자리가 만세구에 모입니다. (확장 단지·물류 회랑은 개념 시뮬레이션입니다.)',
        anchor: new THREE.Vector3(-6.5, 0.08, 1.9),
        focusTarget: new THREE.Vector3(-6.5, 0.16, 1.95),
        focusDist: 4.9
      },
      manse: {
        feature: null, badge: '만세구 스토리 · 비전·개념 시뮬레이션', badgeVirtual: true,
        title: '만세구 — 서해안에서 피어나는 새로운 중심',
        role: '만세구는 우정·향남·남양읍과 마도·송산·서신·팔탄·장안·양감면, 새솔동을 아우르는 화성특례시의 서부권 구(2026.2.1. 출범)입니다. 화성시 면적의 66.6%를 차지하지만 인구는 약 23.8%에 머물렀던, 오랫동안 수도권 서쪽 끝으로 불리던 땅입니다.',
        points: [
          '<b>아이들의 내일</b> 국제교육·산학 캠퍼스와 배움터가 가까워져 아이와 손주가 고향을 떠나지 않고도 꿈을 키웁니다',
          '<b>좋은 일자리</b> 국제공항·동북아 항공물류·기아 오토랜드 EV·PBV 산업이 만세구 안에서 일자리를 만들고 청년이 돌아옵니다',
          '<b>생활의 완성</b> 국제 종합병원·국제 쇼핑몰·특급 호텔·대형마트·수변 휴식광장이 걸어서 닿는 곳에 함께 생깁니다',
          '<b>균형 성장</b> 화성시 땅의 66.6%를 지닌 만세구가 동탄구·병점구·효행구와 어깨를 나란히 하는 새로운 중심으로 자랍니다'
        ],
        benefit: '수십 년간 "서쪽 끝"으로 불리던 만세구가 공항·철도·산업·생활 인프라를 갖춘 국제공항 도시로 다시 태어난다는 꿈을 그려 봅니다. 이는 다음 세대까지 이어지는 비전·개념 시뮬레이션이며, 확정된 정부·지자체 계획이나 투자 약속이 아닙니다.',
        anchor: new THREE.Vector3(-4.2, 0.06, 2.7),
        focusTarget: new THREE.Vector3(-4.5, 0.3, 4.0),
        focusDist: 13.0
      },
      hyohaeng: {
        feature: null, badge: '화성특례시 4개 구 · 효행구', badgeVirtual: true,
        title: '효행구 — 봉담·비봉·매송·정남의 배움·주거 거점',
        role: '효행구는 봉담읍과 매송·비봉·정남면, 기배동을 관할하는 구(2026.2.1. 출범)입니다. 면적 153.5㎢(21.9%), 인구 약 15만 9천명(16.0%)으로 대학가와 신도시 주거권이 어우러져 있습니다.',
        benefit: '광역철도와 공항이 가까워지면 봉담·비봉 주민의 출퇴근·출국 시간이 크게 줄고, 대학·교육 기관과 국제교육 캠퍼스가 함께 성장하는 배움의 관문이 됩니다.',
        anchor: new THREE.Vector3(-1.4, 0.06, 0.7),
        focusTarget: new THREE.Vector3(-1.4, 0.2, 0.7),
        focusDist: 5.2
      },
      byeongjeom: {
        feature: null, badge: '화성특례시 4개 구 · 병점구', badgeVirtual: true,
        title: '병점구 — 역사·문화가 있는 원도심 생활권',
        role: '병점구는 진안동·병점1·2동·반월동·화산동을 관할하는 구(2026.2.1. 출범)입니다. 면적 24.3㎢(3.5%)에 인구 약 17만 2천명(17.5%)이 사는 촘촘한 원도심 생활권입니다.',
        benefit: '1호선·광역철도와 공항 접근성이 좋아지며 병점·진안 원도심 주민이 서부 만세구의 새 일자리와 배후 생활 인프라를 가깝게 누리는 연결 거점이 됩니다.',
        anchor: new THREE.Vector3(0.7, 0.06, 1.55),
        focusTarget: new THREE.Vector3(0.7, 0.2, 1.55),
        focusDist: 5.0
      },
      dongtan: {
        feature: null, badge: '화성특례시 4개 구 · 동탄구', badgeVirtual: true,
        title: '동탄구 — 첨단산업·젊은 인구의 성장 동력',
        role: '동탄구는 동탄1~9동을 관할하는 구(2026.2.1. 출범)입니다. 면적 56.3㎢(8.0%)에 인구 약 42만 2천명(42.7%)이 모여 화성특례시 인구의 절반 가까이를 이루는 성장 엔진입니다.',
        benefit: '동탄의 반도체·첨단산업과 만세구의 국제공항·기아 EV·PBV 산단이 GTX·광역철도로 이어지며, 동탄구와 만세구가 함께 커지는 균형 성장 시너지를 기대해 볼 수 있습니다.',
        anchor: new THREE.Vector3(2.85, 0.06, 1.5),
        focusTarget: new THREE.Vector3(2.85, 0.2, 1.5),
        focusDist: 5.6
      }
    };

    /* ══ 인프라 가상 체험 구역 6종 (인프라 포커스 필) ═════════════════ */
    const INFRA_ZONES = {
      logistics: {
        pill: '물류', feature: 'hub', featureList: ['hub', 'cargohub'], color: 0xffb066,
        badge: '가상 체험 1 · 동북아 항공물류센터',
        title: '동북아 항공물류센터 · 에어카고 허브 (개념)',
        role: '공항 활주로 바로 위 북쪽에 붙은 동북아 항공물류센터(개념)입니다. 자동화 항공 화물터미널·콜드체인 창고·컨테이너 야드와 반도체 클린룸 팹이 한데 모여, 우정읍 기아 오토랜드 화성에서 올라온 완성차·부품과 수원·동탄·평택 반도체 화물을 공항·평택항·고속도로로 잇습니다.',
        points: [
          '<b>하루 생활</b> 밤새 도착한 반도체·신선 화물이 콜드체인·무인 셔틀·항공기로 다음 날 아침 출국',
          '<b>기아·동북아 연계</b> 기아 오토랜드 화성의 완성차·부품이 항공·항만·고속도로 물류 회랑으로 수출',
          '<b>일자리·산업</b> 물류·창고·관제·콜드체인 전문 일자리가 지역 청년의 새 선택지로'
        ],
        benefit: '인천공항 중심이던 항공화물 흐름에 서남부 전용 동북아 물류 거점이 더해지는 개념입니다. 공항·철도·고속도로·평택항이 맞닿아 원자재와 완제품의 이동 시간이 짧아지고, 관련 산업 투자와 일자리가 따라오는 효과를 기대해 볼 수 있습니다.',
        anchor: localToWorld(3.93, 0.06, -0.89), radius: 0.78,
        focusTarget: localToWorld(3.95, 0.42, -0.88), focusDist: 3.25,
        ctaLabel: '📦 4단계로 켜고 보기',
        isAvailable: function () { return activeMap.hub || activeMap.cargohub; },
        activate: function () {
          if (state.phase < 4) clickPhase(4);
          else { setChipOn('hub'); setChipOn('cargohub'); }
        }
      },
      transit: {
        pill: '교통', feature: 'rail', featureList: ['rail', 'gtx'], color: 0x3be4ff,
        badge: '가상 체험 2 · 교통·급행철도',
        title: '교통시설 · 광역/급행철도 & 고속도로',
        role: '화옹지구 복합환승역에서 마도·향남·수원·동탄을 거쳐 서울로 이어지는 시안빛 급행철도, 봉담 방면 광역철도, 그리고 실제 지도 위 서해안·평택시흥·경부고속도로가 함께 만드는 개념의 교통 생태계입니다.',
        points: [
          '<b>출퇴근</b> 서울은 급행열차 한 번으로, 수원·동탄·평택은 가까운 환승 거리로',
          '<b>공항 접근</b> 철도·고속도로·공항철도가 한곳에서 갈아타는 복합환승',
          '<b>지역 연결</b> 서해안·평택시흥·경부고속도로가 도심과 항만·공항을 촘촘히 연결'
        ],
        benefit: '출퇴근·출장·관광의 시간 거리를 줄여 화옹지구를 수도권 통합 생활권으로 묶는다는 개념입니다. 철길과 도로가 한곳에서 만나 역세권 상권과 물류 흐름이 함께 커지는 효과를 상상할 수 있습니다.',
        anchor: localToWorld(0.85, 0.06, -1.55), radius: 0.95,
        focusTarget: localToWorld(0.95, 0.48, -1.7), focusDist: 4.75,
        ctaLabel: '🚄 철도·급행철도 켜고 보기',
        isAvailable: function () { return activeMap.rail && activeMap.gtx; },
        activate: function () { if (state.phase < 1) clickPhase(1); setChipOn('gtx'); }
      },
      education: {
        pill: '교육', feature: 'edu', featureList: ['edu'], color: 0x9ddcff,
        badge: '가상 체험 3 · 교육·인재양성',
        title: '교육시설 · 글로벌 캠퍼스 & 항공·AI R&D 타운',
        role: '공항 북서쪽 완충 녹지 옆, 밝은 유리 캠퍼스와 중정 광장·항공/AI 실습 랩·기숙사가 모인 개념의 교육·연구 타운입니다. 국제교육·산학 캠퍼스가 들어서며 아이들과 손주들이 고향을 떠나지 않고도 배움을 이어 갑니다.',
        points: [
          '<b>배움</b> 항공정비·드론·AI 물류 인재를 현장 실습으로 키우는 캠퍼스',
          '<b>산학협력</b> 수원·동탄 대학·연구소와 공항 사이를 잇는 공동 R&D',
          '<b>다음 세대</b> 지역을 떠나지 않고도 꿈꿀 수 있는 배움터'
        ],
        benefit: '공항 운영·물류·첨단산업에 필요한 실무 인재를 지역에서 길러내는 개념입니다. 캠퍼스와 연구소가 공항·산업단지와 가까워 학생·교수·프로젝트가 오가며 지역의 미래 인재 경쟁력을 키우는 효과를 기대해 볼 수 있습니다.',
        anchor: localToWorld(-1.03, 0.07, -4.32), radius: 0.62,
        focusTarget: localToWorld(-1.03, 0.5, -4.32), focusDist: 3.05, focusDir: NORTH_VIEW_DIR,
        ctaLabel: '🎓 5단계로 켜고 보기',
        isAvailable: function () { return activeMap.edu; },
        activate: function () { if (state.phase < 5) clickPhase(5); else setChipOn('edu'); }
      },
      global: {
        pill: '해외투자', feature: 'global', featureList: ['global'], color: 0xf3d78a,
        badge: '가상 체험 4 · 해외투자·국제비즈니스',
        title: '해외투자 인프라 · 국제비즈니스 지구',
        role: '공항 북동쪽에 들어선다는 개념의 국제비즈니스센터, 컨벤션·호텔, 글로벌 R&D 타워 클러스터입니다. 반짝이는 유리 커튼월과 야경 조명으로 해외 기업·투자자를 맞이합니다.',
        points: [
          '<b>글로벌 기업</b> 인천공항 너머로 들어오는 해외 기업의 지역 본부·R&D 센터',
          '<b>컨퍼런스</b> 국제 회의와 비즈니스 호텔이 만들어 내는 야간 경제',
          '<b>투자 생태계</b> 외국인 투자와 지역 스타트업이 만나는 비즈니스 광장'
        ],
        benefit: '서울·수원·평택의 산업 기반과 공항을 등에 업은 국제 비즈니스 거점을 상상해 봅니다. 해외 기업 본사·컨퍼런스·R&D 투자가 지역으로 유입되며 상업·호텔·통번역·법률 서비스 일자리가 함께 생기는 효과를 기대할 수 있습니다.',
        anchor: localToWorld(4.85, 0.07, -4.4), radius: 0.72,
        focusTarget: localToWorld(4.85, 0.78, -4.38), focusDist: 3.35, focusDir: NORTH_VIEW_DIR,
        ctaLabel: '🌐 5단계로 켜고 보기',
        isAvailable: function () { return activeMap.global; },
        activate: function () { if (state.phase < 5) clickPhase(5); else setChipOn('global'); }
      },
      jobs: {
        pill: '고용', feature: 'jobs', featureList: ['jobs'], color: 0xffd38a,
        badge: '가상 체험 5 · 고용·산업 생태계',
        title: '고용 인프라 · 첨단산업·공항운영·서비스 클러스터',
        role: '공항과 물류허브, 역세권 상권 사이에 조성된 개념의 오피스 캠퍼스와 커뮤니티 상가 거리입니다. 출근길 통근 물결이 공항·물류·서비스 일자리를 함께 밝힙니다.',
        points: [
          '<b>다양한 직무</b> 항공 운영·정비·보안부터 AI 물류·스타트업·상권까지',
          '<b>출근길</b> 역세권 오피스와 상가 거리에서 일하고 소비하는 라이프',
          '<b>지역 노동시장</b> 서비스·문화·교육 일자리가 함께 새로 생기는 생태계'
        ],
        benefit: '공항 하나가 끝이 아니라 운영·정비·서비스·연구·물류로 이어지는 일자리 생태계를 만든다는 개념입니다. 청년이 지역에서 일하고 가족과 함께 살아갈 수 있는 자족형 고용 기반을 기대해 볼 수 있습니다.',
        anchor: localToWorld(1.66, 0.07, -4.4), radius: 0.78,
        focusTarget: localToWorld(1.66, 0.46, -4.36), focusDist: 3.2, focusDir: NORTH_VIEW_DIR,
        ctaLabel: '💼 4단계로 켜고 보기',
        isAvailable: function () { return activeMap.jobs; },
        activate: function () { if (state.phase < 4) clickPhase(4); }
      },
      lifestyle: {
        pill: '만세구 생활·상업', feature: 'mall', featureList: ['mall', 'hotel', 'hospital', 'mart', 'culture'], color: 0xff9ecb,
        badge: '가상 체험 7 · 만세구 생활·상업',
        title: '만세구 생활·상업 지구 (개념)',
        role: '공항 터미널 바로 남쪽, 서해 바다를 마주한 자리에 국제 쇼핑몰·특급 호텔·국제 종합병원·대형 마트·수변 휴식광장이 모인 개념의 공항 배후 생활·상업 지구입니다. 우측 도시 타일에서 건물별로 하나씩 켜고 끌 수 있으며, 4~5단계 도시에서는 하루 종일 사람과 셔틀이 오갑니다.',
        points: [
          '<b>주말 나들이</b> 국제 쇼핑몰과 수변 공원·마리나를 잇는 산책로에서 쇼핑·휴식·관광을 한 번에',
          '<b>장보기·외식</b> 이마트·홈플러스급 대형 마트와 복합 리테일 파크에서 장을 보고 가족과 식사·영화',
          '<b>의료·숙박</b> 국제 종합병원과 특급 호텔이 외국인 환자·여행객과 지역 주민의 진료·숙박을 함께 담당'
        ],
        benefit: '수원·화성·오산·평택 주민이 출국 전날 호텔에서 머물고, 쇼핑몰·대형마트에서 장을 보며, 병원 진료 후 수변 광장에서 쉬는 일상을 공항 옆에서 누린다는 개념입니다. 외국인 환자·관광객의 체류가 늘며 관광·의료·유통 서비스 일자리와 지역 상권이 함께 커지는 효과를 기대해 볼 수 있습니다. (특정 브랜드 입점 계약을 의미하지 않는 개념 모델입니다.)',
        anchor: localToWorld(1.5, 0.06, 5.48), radius: 2.5,
        focusTarget: localToWorld(1.35, 0.42, 5.45), focusDist: 8.6,
        ctaLabel: '🛍️ 4단계로 켜고 보기',
        isAvailable: function () { return activeMap.mall || activeMap.hotel || activeMap.hospital || activeMap.mart; },
        activate: function () {
          if (state.phase < 4) clickPhase(4);
          else { setChipOn('mall'); setChipOn('hotel'); setChipOn('hospital'); setChipOn('mart'); }
        }
      },
      auto: {
        pill: '기아·동북아 물류', feature: 'auto', featureList: ['auto'], color: 0x5ff2c8,
        badge: '가상 체험 8 · 기아 오토랜드·동북아 물류',
        title: '기아 오토랜드 화성 ↔ 동북아 항공물류센터 (개념)',
        role: '우정읍의 기아 오토랜드 화성(자동차 산업단지)에서 생산된 완성차와 부품이 EV·PBV 확장 단지와 물류 전용 회랑을 타고 화옹 공항의 동북아 항공물류센터, 평택항, 서해안고속도로로 이어지는 개념의 산업·물류 벨트입니다.',
        points: [
          '<b>생산</b> 공장동·EV 주행시험장·완성차 출고 야드에서 전기차와 PBV가 하루 종일 생산',
          '<b>수출</b> 완성차·부품이 공항 화물터미널·평택항·고속도로로 빠르게 이동하는 동북아 수출 관문',
          '<b>일자리</b> 제조·물류·정비·관제·R&D 일자리가 만세구에 함께 모여 청년이 돌아오는 산업 생태계'
        ],
        benefit: '이미 만세구에서 가동 중인 기아 오토랜드 화성에 국제공항과 동북아 물류 회랑이 더해지며, 제조와 물류·항만·항공이 한 묶음으로 커진다는 개념입니다. 완성차 수출의 시간·비용이 줄고, EV·PBV와 물류 서비스 일자리가 지역에 쌓이는 효과를 기대해 볼 수 있습니다. (확장 단지·물류 회랑·동북아 항공물류센터는 개념 시뮬레이션입니다.)',
        anchor: new THREE.Vector3(-6.5, 0.07, 1.9), radius: 1.55,
        focusTarget: new THREE.Vector3(-6.15, 0.3, 3.85), focusDist: 10.2,
        ctaLabel: '🚗 4단계로 켜고 보기',
        isAvailable: function () { return activeMap.auto; },
        activate: function () { if (state.phase < 4) clickPhase(4); else setChipOn('auto'); }
      },
      cities: {
        pill: '주변도시', feature: null, featureList: ['skyline', 'eco', 'culture'], color: 0xf3d78a,
        badge: '가상 체험 6 · 주변도시·생활 인프라',
        title: '주변 도시 인프라 · 스마트시티·생활도시',
        role: '스마트시티 스카이라인과 생태완충공원, 제부도·고온항 마리나까지 어우러진 개념의 생활 도시입니다. 실제 지도 위 화성(향남·봉담·동탄)·수원·오산·평택·안산이 화옹지구를 중심으로 촘촘히 연결됩니다.',
        points: [
          '<b>생활권</b> 숲과 습지를 곁에 둔 스마트시티에서 출근·산책·주말 나들이',
          '<b>주변 도시</b> 수원·동탄·평택·안산·오산은 물론 제부도·고온항 해양관광까지 한 생활권',
          '<b>삶의 질</b> 공항 배후의 교육·문화·의료·상업이 모여 일상이 편리해지는 도시'
        ],
        benefit: '공항이 배후도시의 주거·여가·상업·관광을 함께 끌어올리는 개념입니다. 수도권 남부 서해안에 새로운 생활 중심지가 생겨, 기존 도시들과 시너지를 내며 다음 세대가 살고 싶어 하는 지역으로 성장하는 모습을 상상할 수 있습니다.',
        anchor: localToWorld(1.3, 0.06, 0.4), radius: 2.78,
        focusTarget: localToWorld(1.6, 0.45, 0.55), focusDist: 7.7,
        ctaLabel: '🏙️ 5단계 통합 공항도시로 보기',
        isAvailable: function () { return activeMap.skyline && activeMap.eco && activeMap.culture; },
        activate: function () { if (state.phase < 5) clickPhase(5); }
      }
    };

    /* ══ 초기 라벨 표시 상태 정의 ═══════════════════════════════════ */
    // count means: hide when zoomed if minor (count===2); route labels also hide when zoomed.
    labelsEl.querySelectorAll('.sc3d-label.is-feature').forEach(function (el) { el.classList.add('is-off'); });

    /* ══ 그림자 비용 최적화: 작은 장식·발광·투명 메시는 그림자 패스에서 제외 ══ */
    (function optimizeShadows() {
      const _bb = new THREE.Box3();
      const _sz = new THREE.Vector3();
      scene.updateMatrixWorld(true);
      scene.traverse(function (o) {
        if (!o.isMesh || o.isInstancedMesh) return;
        const mat = o.material;
        if (!mat) return;
        const mats = Array.isArray(mat) ? mat : [mat];
        let glowOnly = true;
        for (let i = 0; i < mats.length; i++) {
          const m = mats[i];
          if (!m) continue;
          if (!(m.isMeshBasicMaterial || m.blending === THREE.AdditiveBlending || m.transparent)) { glowOnly = false; break; }
        }
        if (glowOnly) { o.castShadow = false; o.receiveShadow = false; return; }
        const geo = o.geometry;
        if (!geo) return;
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (!geo.boundingBox) return;
        _bb.copy(geo.boundingBox);
        _bb.getSize(_sz);
        const maxDim = Math.max(_sz.x * Math.abs(o.scale.x), _sz.y * Math.abs(o.scale.y), _sz.z * Math.abs(o.scale.z));
        if (maxDim < 0.3) { o.castShadow = false; o.receiveShadow = false; }
        else if (maxDim < 0.7) { o.castShadow = false; }
      });
    })();

    /* ══ 상태 업데이트 (simulator.js 훅) ════════════════════════════ */
    const state = { phase: 0 };

    function normalizeToggles(t) {
      if (!t) return [];
      if (typeof t === 'string') return t.split(',');
      if (typeof t.forEach === 'function' && typeof t.has === 'function') return Array.from(t);
      return Array.prototype.slice.call(t);
    }
    function clickPhase(p) {
      const el = document.querySelector('#phaseBtns .sc-phase[data-phase="' + p + '"]');
      if (el) el.click();
    }
    function setChipOn(id) {
      const el = document.querySelector('#scToggles .sc-toggle[data-chip="' + id + '"]');
      if (el && el.getAttribute('aria-pressed') !== 'true') el.click();
    }
    function setFeature(key, on) {
      if (activeMap[key] === on) return;
      activeMap[key] = on;
      // grow items
      growItems.forEach(function (it) {
        if (it.feature !== key) return;
        const target = on ? 1 : 0;
        if (it.target !== target) {
          it.target = target; it.from = it.value; it.p = 0;
          it.timer = on ? it.delay : it.delay * 0.22;
          it.dur = on ? 0.74 : 0.42;
          if (on) it.obj.visible = true;
        }
      });
      // fade items
      fadeItems.forEach(function (it) {
        if (it.feature !== key) return;
        const target = on ? 1 : 0;
        if (it.target !== target) {
          it.target = target; it.from = it.value; it.p = 0;
          it.timer = on ? it.delay : 0.0;
          it.dur = on ? 0.55 : 0.35;
          if (on) it.meshes.forEach(function (m) { m.visible = true; });
        }
      });
      // proxies
      proxies.forEach(function (p) {
        if (p.userData.feature === key) p.visible = on;
      });
      // 선택된 랜드마크 카드가 비활성화되면 닫기 (인프라 카드는 CTA로 안내)
      if (!on && selected && selected.type === 'landmark') {
        const lm = LANDMARKS[selected.id];
        if (lm && lm.feature === key) closeCard();
      }
      // feature-specific visibility
      if (key === 'airport' && airportGroup) {
        if (airportGroup.userData.runwayPoints) airportGroup.userData.runwayPoints.visible = on;
        if (airportGroup.userData.taxiPoints) airportGroup.userData.taxiPoints.visible = on;
        if (airportGroup.userData.strobes) airportGroup.userData.strobes.forEach(function (s) { s.visible = on; });
      }
      if (key === 'rail') {
        if (roadGroup.userData.streetPoints) roadGroup.userData.streetPoints.visible = on;
        localTrain.group.visible = on;
        if (on) { localTrain.state = 'dwell'; localTrain.dwell = 0.4; localTrain.t = 0.975; localTrain.dir = -1; }
      }
      if (key === 'gtx') {
        gtxState.target = on ? 1 : 0;
        if (on) { gtxState.t = 0.05; gtxState.dir = 1; gtxState.state = 'move'; gtxState.dwell = 0; gtxState.train.visible = true; }
      }
      // feature labels active
      labelDefs.forEach(function (l) {
        if (l.feature === key) l.active = on;
      });
      // 인프라 카드 CTA 갱신
      refreshInfraCardAvailability();
    }

    function update(phase, toggles) {
      phase = clamp(parseInt(phase, 10) || 0, 0, 5);
      const list = normalizeToggles(toggles);
      const set = {};
      list.forEach(function (id) {
        const key = (id === 'tour') ? 'culture' : (id === 'ktx' ? 'gtx' : id);
        set[key] = true;
      });
      state.phase = phase;
      // 단계별 기반 시설 (0~5단계 개념 시나리오)
      setFeature('rail', phase >= 1);
      setFeature('airport', phase >= 2);
      setFeature('construction', phase === 2);
      setFeature('open', phase >= 3);
      setFeature('skyline', phase >= 5);
      setFeature('jobs', phase >= 4);
      // 12개 도시 타일 토글 (각각 매칭되는 3D 건물군을 스프링 성장/축소)
      const tileKeys = ['eco', 'hub', 'culture', 'gtx', 'mall', 'hotel', 'hospital', 'mart', 'edu', 'auto', 'cargohub', 'global'];
      tileKeys.forEach(function (k) { setFeature(k, !!set[k]); });
      // 파생 그룹: 생활·상업 공통 바닥·도로·보행자 / 물류 허브 공통 패드
      setFeature('lifeCommon', !!(set.mall || set.hotel || set.hospital || set.mart || set.culture));
      setFeature('hubArea', !!(set.hub || set.cargohub));
      // traffic density target
      let tt = 0.1;
      if (phase >= 1) tt = 0.4;
      if (phase >= 3) tt = 0.62;
      if (phase >= 5) tt = 0.82;
      if (set.hub) tt += 0.05;
      if (set.culture) tt += 0.04;
      if (set.gtx) tt += 0.04;
      if (set.mall) tt += 0.03;
      if (set.cargohub) tt += 0.03;
      if (set.auto) tt += 0.02;
      trafficState.target = clamp(tt, 0.08, 1.0);
    }

    /* ══ 카메라 뷰 · 정보카드 ═══════════════════════════════════════ */
    let camTween = null;
    let currentView = 'overview';
    let selected = null;   // { type:'landmark'|'infra', id:string }
    let zoomedState = false;
    let inView = true;

    function makePose(target, dist, dir) {
      const d = (dir || VIEW_DIR).clone().normalize();
      return { target: target.clone(), pos: target.clone().addScaledVector(d, dist) };
    }
    // 첫 화면에서 화옹지구 다이오라마(공항·항공기·생활상업 지구)가 크게 보이도록
    // 수도권 남서부(인천공항·서울·수원·동탄·평택·화옹) 권역에 맞춘 조망.
    function overviewBaseTarget() { return new THREE.Vector3(-2.0, 0.05, 0.78); }
    function overviewDist() {
      const aspect = camera.aspect || 1.35;
      const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
      const halfH = Math.tan(vf);
      const dW = 10.6 / (halfH * aspect);
      const dH = 8.8 / halfH;
      const margin = aspect < 1.0 ? 1.13 : 1.04;
      return clamp(Math.max(dW, dH) * margin + (aspect < 1.0 ? 2.0 : 0.8), 22, 108);
    }
    function getViewPose(name) {
      if (name === 'airport') return makePose(localToWorld(2.8, 0.3, 2.05), 4.7);
      if (name === 'skyline') return makePose(localToWorld(3.6, 1.1, -2.85), 4.15, new THREE.Vector3(0.52, 0.56, 0.65));
      return makePose(overviewBaseTarget(), overviewDist());
    }
    function flyToPose(pose, dur) {
      camTween = {
        t0: performance.now(), dur: dur || 950,
        fromPos: camera.position.clone(), toPos: pose.pos.clone(),
        fromTarget: controls.target.clone(), toTarget: pose.target.clone()
      };
    }
    function setActiveViewPill(name) {
      wrap.querySelectorAll('.sc3d-cam .sc3d-pill[data-view]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(b.dataset.view === name));
      });
    }
    function setInfraActive(id) {
      wrap.querySelectorAll('.sc3d-infra-pill').forEach(function (b) {
        const on = id === 'all' ? b.dataset.infra === 'all' : (id && b.dataset.infra === id);
        b.setAttribute('aria-pressed', String(!!on));
      });
    }
    function flyToView(name) {
      currentView = name;
      setActiveViewPill(name);
      if (name === 'overview') setInfraActive('all');
      else if (name === 'airport' || name === 'skyline') setInfraActive(null);
      flyToPose(getViewPose(name), 1000);
    }
    function focusLandmark(id) {
      const lm = LANDMARKS[id];
      if (!lm) return;
      if (lm.feature && !activeMap[lm.feature]) return;
      const pose = makePose(lm.focusTarget, lm.focusDist, VIEW_DIR);
      currentView = 'landmark';
      setActiveViewPill(null);
      flyToPose(pose, 950);
    }
    function focusSelected() {
      if (!selected) return;
      if (selected.type === 'landmark') { focusLandmark(selected.id); return; }
      const z = INFRA_ZONES[selected.id];
      if (!z) return;
      currentView = 'infra';
      setActiveViewPill(null);
      flyToPose(makePose(z.focusTarget, z.focusDist, z.focusDir || VIEW_DIR), 950);
    }
    function updateCardForLandmark(id) {
      const lm = LANDMARKS[id];
      if (!lm) return;
      let lmDyn = lm;
      if (id === 'station' && activeMap.gtx) {
        lmDyn = Object.assign({}, lm, {
          title: '화옹지구 복합환승역 (광역·급행 환승)',
          role: '봉담·마도 방면 광역철도와 수원·동탄·서울 방면 급행철도가 한곳에서 만나는 개념의 입체 환승 거점입니다. 역사 주변으로 역세권 마을이 함께 자랍니다.'
        });
      }
      cardBadge.textContent = lmDyn.badge;
      cardBadge.classList.toggle('is-gold', !!lmDyn.badgeVirtual);
      cardTitle.textContent = lmDyn.title;
      cardRole.textContent = lmDyn.role;
      cardBenefit.textContent = lmDyn.benefit;
      if (cardPointsEl) {
        if (lmDyn.points && lmDyn.points.length) {
          cardPointsEl.innerHTML = lmDyn.points.map(function (p) { return '<li>' + p + '</li>'; }).join('');
          cardPointsEl.hidden = false;
        } else {
          cardPointsEl.innerHTML = '';
          cardPointsEl.hidden = true;
        }
      }
      if (cardActivateBtn) cardActivateBtn.hidden = true;
      cardEl.dataset.kind = 'landmark';
      cardEl.dataset.landmark = id;
      delete cardEl.dataset.infra;
    }
    function updateCardForInfra(zoneId) {
      const z = INFRA_ZONES[zoneId];
      if (!z) return;
      cardBadge.textContent = z.badge;
      cardBadge.classList.add('is-gold');
      cardTitle.textContent = z.title;
      cardRole.textContent = z.role;
      cardBenefit.textContent = z.benefit;
      if (cardPointsEl) {
        cardPointsEl.innerHTML = z.points.map(function (p) { return '<li>' + p + '</li>'; }).join('');
        cardPointsEl.hidden = false;
      }
      if (cardActivateBtn) {
        const avail = z.isAvailable();
        cardActivateBtn.hidden = avail;
        cardActivateBtn.textContent = z.ctaLabel;
      }
      cardEl.dataset.kind = 'infra';
      cardEl.dataset.infra = zoneId;
      delete cardEl.dataset.landmark;
    }
    function refreshInfraCardAvailability() {
      if (!selected || selected.type !== 'infra') return;
      const z = INFRA_ZONES[selected.id];
      if (!z) return;
      if (cardActivateBtn) {
        cardActivateBtn.hidden = z.isAvailable();
        cardActivateBtn.textContent = z.ctaLabel;
      }
    }
    function showCardEl() {
      cardEl.hidden = false;
      void cardEl.offsetWidth;
      cardEl.classList.add('is-open');
    }
    function openLandmark(id) {
      if (id === 'hub') { openInfraZone('logistics'); return; }
      const lm = LANDMARKS[id];
      if (!lm) return;
      if (lm.feature && !activeMap[lm.feature]) return;
      selected = { type: 'landmark', id: id };
      setInfraActive(null);
      zoneHalo.visible = false;
      updateCardForLandmark(id);
      showCardEl();
      selectRing.position.copy(lm.anchor);
      selectRing.position.y = 0.075;
      selectRing.visible = true;
      labelDefs.forEach(function (l) {
        if (l.landmark) l.el.classList.toggle('is-selected', l.landmark === id);
      });
    }
    function openInfraZone(id) {
      if (id === 'all') {
        setInfraActive('all');
        flyToView('overview');
        if (selected) closeCard();
        return;
      }
      const z = INFRA_ZONES[id];
      if (!z) return;
      selected = { type: 'infra', id: id };
      setInfraActive(id);
      setActiveViewPill(null);
      currentView = 'infra';
      updateCardForInfra(id);
      showCardEl();
      selectRing.visible = false;
      zoneHalo.position.copy(z.anchor);
      zoneHalo.userData.radius = z.radius;
      zoneHalo.scale.set(z.radius, 1, z.radius);
      haloRingMat.color.setHex(z.color);
      haloDiscMat.color.setHex(z.color);
      zoneHalo.visible = true;
      labelDefs.forEach(function (l) {
        l.el.classList.toggle('is-selected', !!(l.infra && l.infra === id));
      });
      flyToPose(makePose(z.focusTarget, z.focusDist, z.focusDir || VIEW_DIR), 1000);
    }
    function runInfraActivate() {
      if (!selected || selected.type !== 'infra') return;
      const z = INFRA_ZONES[selected.id];
      if (!z) return;
      z.activate();
      refreshInfraCardAvailability();
      window.setTimeout(refreshInfraCardAvailability, 60);
    }
    function closeCard() {
      selected = null;
      cardEl.classList.remove('is-open');
      cardEl.hidden = true;
      selectRing.visible = false;
      zoneHalo.visible = false;
      if (cardPointsEl) { cardPointsEl.innerHTML = ''; cardPointsEl.hidden = true; }
      if (cardActivateBtn) cardActivateBtn.hidden = true;
      labelDefs.forEach(function (l) { l.el.classList.remove('is-selected'); });
      setInfraActive(currentView === 'overview' ? 'all' : null);
    }
    cardCloseBtn.addEventListener('click', closeCard);
    cardCloseBtn2.addEventListener('click', closeCard);
    cardFocusBtn.addEventListener('click', focusSelected);
    if (cardActivateBtn) cardActivateBtn.addEventListener('click', runInfraActivate);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && selected) closeCard();
    });

    /* ══ HUD 버튼 이벤트 ════════════════════════════════════════════ */
    wrap.querySelectorAll('.sc3d-mood .sc3d-pill').forEach(function (b) {
      b.addEventListener('click', function () { setMood(b.dataset.mood); });
    });
    wrap.querySelectorAll('.sc3d-cam .sc3d-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        if (b.dataset.action === 'autorotate') {
          const on = b.getAttribute('aria-pressed') !== 'true';
          b.setAttribute('aria-pressed', String(on));
          controls.autoRotate = on;
          return;
        }
        if (b.dataset.view) {
          if (selected) closeCard();
          flyToView(b.dataset.view);
        }
      });
    });
    // 인프라 포커스 필 6종 + 전체
    wrap.querySelectorAll('.sc3d-infra-pill').forEach(function (b) {
      b.addEventListener('click', function () {
        openInfraZone(b.dataset.infra || 'all');
      });
    });
    setInfraActive('all');

    /* ══ 포인터 레이캐스트 ══════════════════════════════════════════ */
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let pointerDown = null;
    function screenToPointer(e) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    }
    function pickLandmark(e) {
      screenToPointer(e);
      raycaster.setFromCamera(pointer, camera);
      const vis = proxies.filter(function (p) { return p.visible; });
      const hits = raycaster.intersectObjects(vis, false);
      if (hits.length) {
        const ud = hits[0].object.userData;
        if (ud.infra) return { type: 'infra', id: ud.infra };
        if (ud.landmark) return { type: 'landmark', id: ud.landmark };
      }
      return null;
    }
    renderer.domElement.addEventListener('pointerdown', function (e) {
      pointerDown = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId };
      if (camTween) camTween = null;
    });
    renderer.domElement.addEventListener('pointerup', function (e) {
      if (!pointerDown) return;
      const dx = e.clientX - pointerDown.x, dy = e.clientY - pointerDown.y;
      const dt = performance.now() - pointerDown.t;
      pointerDown = null;
      if (Math.sqrt(dx * dx + dy * dy) < 7 && dt < 550) {
        const hit = pickLandmark(e);
        if (hit) {
          if (hit.type === 'infra') openInfraZone(hit.id);
          else openLandmark(hit.id);
        } else if (selected) {
          closeCard();
        }
      }
    });
    renderer.domElement.addEventListener('pointercancel', function () { pointerDown = null; });
    controls.addEventListener('start', function () { camTween = null; });

    /* ══ 리사이즈 · 가시성 ══════════════════════════════════════════ */
    let viewW = 1, viewH = 1;
    function resize() {
      const rect = stageEl.getBoundingClientRect();
      const w = Math.max(10, Math.round(rect.width || 640));
      const h = Math.max(10, Math.round(rect.height || 460));
      if (w === viewW && h === viewH) return;
      viewW = w; viewH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // overview 재조정: 사용자가 overview 모드이고 카메라 이동이 없을 때만
      if (currentView === 'overview' && !camTween) {
        const pose = getViewPose('overview');
        camera.position.copy(pose.pos);
        controls.target.copy(pose.target);
        controls.update();
      }
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(function () { resize(); });
      ro.observe(stageEl);
    }
    window.addEventListener('resize', resize, { passive: true });

    if (window.IntersectionObserver) {
      const io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { inView = en.isIntersecting; });
      }, { rootMargin: '120px' });
      io.observe(wrap);
    }
    renderer.domElement.addEventListener('webglcontextlost', function (ev) {
      ev.preventDefault();
      console.warn('[HSWDC 3D] WebGL context lost');
      showFallback('3D 그래픽 컨텍스트가 중단되었습니다. 다른 탭을 정리하고 새로고침해 주세요. 단계·도시 타일 버튼과 대시보드는 그대로 이용할 수 있습니다.');
    });

    /* ══ 애니메이션 업데이트 ════════════════════════════════════════ */
    let worldT = 0;
    let lastNow = performance.now();
    let frameCount = 0;
    let firstResize = true;
    resize();
    // 초기 카메라 overview
    (function initialCamera() {
      const pose = getViewPose('overview');
      camera.position.copy(pose.pos);
      controls.target.copy(pose.target);
      controls.update();
    })();
    firstResize = false;

    // helper: step growers / fades
    function stepGrow(dt) {
      for (let i = 0; i < growItems.length; i++) {
        const it = growItems[i];
        if (it.value === it.target && it.p >= 1) { if (it.value === 0) it.obj.visible = false; continue; }
        if (it.timer > 0) { it.timer -= dt; if (it.timer > 0) continue; }
        it.p = Math.min(1, it.p + dt / it.dur);
        if (it.target === 1) it.value = it.from + (1 - it.from) * easeOutBack(it.p);
        else it.value = it.from * (1 - easeInOutCubic(it.p));
        if (it.p >= 1) it.value = it.target;
        const v = it.value;
        const o = it.obj;
        if (v < 0.003) { o.visible = false; }
        else { o.visible = true; }
        if (it.mode === 'y') o.scale.set(it.base.x, Math.max(0.0001, it.base.y * v), it.base.z);
        else if (it.mode === 'x') o.scale.set(it.base.x * Math.max(0.0001, v), it.base.y, it.base.z);
        else if (it.mode === 'wide') o.scale.set(it.base.x * Math.max(0.001, v), it.base.y, it.base.z * (0.45 + 0.55 * Math.min(1, Math.max(0, v))));
        else o.scale.copy(it.base).multiplyScalar(Math.max(0.0001, v));
      }
    }
    function stepFade(dt) {
      for (let i = 0; i < fadeItems.length; i++) {
        const it = fadeItems[i];
        if (it.value === it.target && it.p >= 1) { if (it.value === 0) it.meshes.forEach(function (m) { m.visible = false; }); continue; }
        if (it.timer > 0) { it.timer -= dt; if (it.timer > 0) continue; }
        it.p = Math.min(1, it.p + dt / it.dur);
        if (it.target === 1) it.value = it.from + (1 - it.from) * easeInOutCubic(it.p);
        else it.value = it.from * (1 - easeInOutCubic(it.p));
        if (it.p >= 1) it.value = it.target;
        const op = it.value * it.baseOpacity;
        it.mat.opacity = op;
        it.meshes.forEach(function (m) { m.visible = op > 0.004; });
      }
    }

    // helper: path orientation quaternion (nose +Z, wings +/-X)
    // 모델의 기수는 로컬 +Z. makeBasis(X, Y, Z)가 순수 회전(오른손 좌표계, det=+1)이 되려면
    // X = up × fwd 여야 한다 (fwd × up 을 쓰면 반사가 되어 기수가 진행 방향을 벗어남).
    const _qBase = new THREE.Quaternion();
    const _mBasis = new THREE.Matrix4();
    const _vFwd = new THREE.Vector3();
    const _vRight = new THREE.Vector3();
    const _vUp = new THREE.Vector3();
    const _vUpW = new THREE.Vector3(0, 1, 0);
    const _qRoll = new THREE.Quaternion();
    const _vSide = new THREE.Vector3(0, 0, 1); // 기수(+Z) 축 롤
    function orientAlong(holder, curve, u, bank) {
      const p = curve.getPointAt(clamp(u, 0, 1));
      const fwd = curve.getTangentAt(clamp(u, 0, 1)).normalize();
      _vRight.crossVectors(_vUpW, fwd);
      if (_vRight.lengthSq() < 1e-6) _vRight.set(1, 0, 0);
      _vRight.normalize();
      _vUp.crossVectors(fwd, _vRight).normalize();
      _mBasis.makeBasis(_vRight, _vUp, fwd);
      _qBase.setFromRotationMatrix(_mBasis);
      holder.quaternion.copy(_qBase);
      if (bank) {
        _qRoll.setFromAxisAngle(_vSide, bank);
        holder.quaternion.multiply(_qRoll);
      }
      return p;
    }

    function stepFlights(dt) {
      const active = activeMap.open && featureLevel.open > 0.25;
      const trailBase = 0.52 * moodW.day + 0.74 * moodW.sunset + 0.9 * moodW.night;
      for (let i = 0; i < flights.length; i++) {
        const f = flights[i];
        if (!active) {
          f.holder.visible = false;
          f.trail.visible = false;
          continue;
        }
        let p;
        if (REDUCED) p = f.staticP;
        else p = ((worldT + f.offset) % f.dur) / f.dur;
        const ramp = smoothstep(0, 0.03, p) * (1 - smoothstep(0.97, 1, p));
        if (ramp < 0.03) {
          f.holder.visible = false;
          f.trail.visible = false;
          continue;
        }
        const pc = clamp(p, 0.001, 0.999);
        const pos = sampleAt(f.samples, pc);
        _vFwd.copy(_st);
        _vRight.crossVectors(_vUpW, _vFwd);
        if (_vRight.lengthSq() < 1e-6) _vRight.set(1, 0, 0);
        _vRight.normalize();
        _vUp.crossVectors(_vFwd, _vRight).normalize();
        _mBasis.makeBasis(_vRight, _vUp, _vFwd);
        _qBase.setFromRotationMatrix(_mBasis);
        f.holder.quaternion.copy(_qBase);
        // bank from curvature (sample tangents ahead/behind in precomputed table)
        const SN = f.samples.N;
        const tA = f.samples.tans[Math.max(0, Math.round(clamp(pc - 0.014, 0, 1) * (SN - 1)))];
        const tB = f.samples.tans[Math.min(SN - 1, Math.round(clamp(pc + 0.014, 0, 1) * (SN - 1)))];
        const lat = (tB.x - tA.x) * _vRight.x + (tB.y - tA.y) * _vRight.y + (tB.z - tA.z) * _vRight.z;
        const bank = clamp(-lat * 16, -0.5, 0.5);
        _qRoll.setFromAxisAngle(_vSide, bank);
        f.holder.quaternion.multiply(_qRoll);
        f.holder.position.copy(pos);
        const sc = f.scale * ramp;
        f.holder.scale.setScalar(sc);
        f.holder.visible = true;
        // white anti-collision strobe
        const strobeOn = Math.sin(worldT * 8.0 + i * 1.9) > 0.72 ? 1 : 0;
        f.strobe.material.opacity = strobeOn * 0.95;
        // arrivals: landing light cone on final approach
        const alt = pos.y;
        const approach = f.arrival && p > 0.16 && p < 0.86 && alt < 3.1;
        f.beam.visible = approach;
        if (approach) {
          const bm = smoothstep(0.16, 0.3, p) * (1 - smoothstep(0.7, 0.86, p));
          f.beamMat.opacity = (0.14 + 0.36 * (moodW.night * 0.9 + moodW.sunset * 0.55 + moodW.day * 0.35)) * bm;
        }
        // contrail ribbon
        const showTrail = alt > 0.72 && p > 0.04 && p < 0.96;
        f.trail.visible = showTrail;
        f.trail.material.opacity = trailBase;
        if (showTrail) {
          const arr = f.trailArr;
          for (let k = 0; k < TRAIL_N; k++) {
            const uu = clamp(p - k * 0.0095, 0, 1);
            const fi = uu * (SN - 1);
            const i0 = Math.floor(fi), i1 = Math.min(SN - 1, i0 + 1), fr = fi - i0;
            const p0 = f.samples.pts[i0], p1 = f.samples.pts[i1];
            const t0 = f.samples.tans[i0], t1 = f.samples.tans[i1];
            const px = p0.x + (p1.x - p0.x) * fr;
            const py = p0.y + (p1.y - p0.y) * fr;
            const pz = p0.z + (p1.z - p0.z) * fr;
            const tx = t0.x + (t1.x - t0.x) * fr;
            const tz = t0.z + (t1.z - t0.z) * fr;
            const tl = Math.hypot(tx, tz) || 1;
            const nx = tz / tl, nz = -tx / tl;
            const w = 0.016 + 0.075 * (1 - k / (TRAIL_N - 1));
            const o = k * 6;
            arr[o] = px + nx * w; arr[o + 1] = py + 0.02; arr[o + 2] = pz + nz * w;
            arr[o + 3] = px - nx * w; arr[o + 4] = py + 0.02; arr[o + 5] = pz - nz * w;
          }
          f.trail.geometry.attributes.position.needsUpdate = true;
        }
      }
    }

    function stepTrains(dt) {
      // local commuter train
      const activeRail = activeMap.rail && featureLevel.rail > 0.15;
      if (!localTrain.group.visible && activeRail) localTrain.group.visible = true;
      if (!activeRail && localTrain.group.visible) localTrain.group.visible = false;
      if (activeRail) {
        const len = localTrain.length;
        if (!REDUCED) {
          if (localTrain.dwell > 0) {
            localTrain.dwell -= dt;
          } else {
            const speed = 0.105; // fraction per second
            localTrain.t += localTrain.dir * speed * dt;
            if (localTrain.t >= 0.985) { localTrain.t = 0.985; localTrain.dir = -1; localTrain.dwell = 1.5; }
            else if (localTrain.t <= 0.235) { localTrain.t = 0.235; localTrain.dir = 1; localTrain.dwell = 1.2; }
          }
        } else {
          localTrain.t = 0.86; localTrain.dir = -1;
        }
        for (let i = 0; i < localTrain.cars.length; i++) {
          const car = localTrain.cars[i];
          const uCenter = localTrain.t - (i * 0.93 + 0.46) / len;
          const uu = clamp(uCenter, 0.005, 0.995);
          const p = orientAlong(car, railCurve, uu, 0);
          car.position.copy(p);
          car.position.y += 0.21;
          // orientation: travel direction
          if (localTrain.dir < 0) car.rotateY(Math.PI);
          car.visible = (uCenter > -0.02 && uCenter < 1.02);
        }
      }
      // regional GTX reveal
      gtxState.reveal += (gtxState.target - gtxState.reveal) * (1 - Math.exp(-dt * 5.0));
      if (Math.abs(gtxState.reveal - gtxState.target) < 0.002) gtxState.reveal = gtxState.target;
      const rv = gtxState.reveal;
      // 근접 클로즈업(교육·해외투자·고용 등)에서는 지역 고가교를 은은하게 낮춰 시야를 확보
      const gtxFocus = !!(selected && ((selected.type === 'infra' && selected.id === 'transit') || (selected.type === 'landmark' && selected.id === 'gtx')));
      const closeup = camera.position.distanceTo(localCenter) < 13.0;
      const gtxDim = (closeup && !gtxFocus) ? 0.16 : 1;
      gtxState.deckMats.forEach(function (d) { d.mat.opacity = rv * d.op * gtxDim; });
      if (gtxState.trailMat) gtxState.trailMat.opacity = 0.7 * rv * gtxDim;
      const gtxActive = rv > 0.2 && activeMap.gtx;
      if (gtxState.group) gtxState.group.visible = rv > 0.01;
      if (!gtxActive) {
        if (gtxState.train) gtxState.train.visible = false;
        if (gtxState.trail) gtxState.trail.visible = false;
        return;
      }
      if (closeup && !gtxFocus) {
        if (gtxState.train) gtxState.train.visible = false;
        if (gtxState.trail) gtxState.trail.visible = false;
      }
      const curve = gtxState.curve;
      const len = gtxState.length;
      if (!REDUCED) {
        if (gtxState.dwell > 0) gtxState.dwell -= dt;
        else {
          const speed = 1.08; // world units / s
          gtxState.t += gtxState.dir * (speed / len) * dt;
          if (gtxState.t >= 0.995) { gtxState.t = 0.995; gtxState.dir = -1; gtxState.dwell = 2.0; }
          else if (gtxState.t <= 0.035) { gtxState.t = 0.035; gtxState.dir = 1; gtxState.dwell = 1.6; }
        }
      } else {
        gtxState.t = 0.48; gtxState.dir = 1;
      }
      // train front t
      const tFront = gtxState.t;
      const carLen = gtxState.carLen, gap = gtxState.gap;
      const train = gtxState.train;
      if (!(closeup && !gtxFocus)) train.visible = true;
      for (let i = 0; i < gtxState.trainCars.length; i++) {
        const car = gtxState.trainCars[i];
        const distBehind = i * (carLen + gap) + carLen * 0.5;
        const u = tFront - distBehind / len;
        const visible = u > 0.0 && u < 1.0;
        car.visible = visible;
        if (!visible) continue;
        const p = orientAlong(car, curve, clamp(u, 0.002, 0.998), 0);
        car.position.copy(p);
        car.position.y += 0.24;
        if (gtxState.dir < 0) car.rotateY(Math.PI);
      }
      // trail behind train direction
      if (gtxState.trail) {
        const visible = !(closeup && !gtxFocus) && tFront > 0.05 && ((gtxState.dir > 0 && tFront < 0.99) || (gtxState.dir < 0 && tFront > 0.04));
        gtxState.trail.visible = visible;
        if (visible) {
          const back = gtxState.trainLen / len + 0.09;
          for (let k = 0; k < 26; k++) {
            const frac = k / 25;
            const uu = gtxState.dir > 0 ? tFront - frac * back : tFront + frac * back;
            const q = curve.getPointAt(clamp(uu, 0, 1));
            gtxState.trailArray[k * 3] = q.x;
            gtxState.trailArray[k * 3 + 1] = q.y + 0.26;
            gtxState.trailArray[k * 3 + 2] = q.z;
          }
          gtxState.trail.geometry.attributes.position.needsUpdate = true;
        }
      }
      // front/rear light colours handled statically (front warm, rear red)
    }

    function stepTraffic(dt) {
      trafficState.level += (trafficState.target - trafficState.level) * (1 - Math.exp(-dt * 2.2));
      if (Math.abs(trafficState.level - trafficState.target) < 0.002) trafficState.level = trafficState.target;
      const lvl = trafficState.level;
      for (let i = 0; i < cars.length; i++) {
        const car = cars[i];
        const featureOk = (!car.feature) || (car.feature === 'rail' ? featureLevel.rail > 0.25 : featureLevel[car.feature] > 0.25);
        const should = featureOk && lvl > car.threshold;
        car.level += ((should ? 1 : 0) - car.level) * (1 - Math.exp(-dt * 4.5));
        if (car.level < 0.05) { car.obj.visible = false; continue; }
        car.obj.visible = true;
        const sc = car.level;
        car.obj.scale.setScalar(sc);
        if (!REDUCED) {
          car.t += car.dir * (car.speed / car.len) * dt;
          if (car.t > 1) car.t -= 1;
          if (car.t < 0) car.t += 1;
        } else if (car.t == null) car.t = 0.5;
        const t = clamp(car.t, 0, 1);
        const p = car.curve.getPointAt(t);
        const tg = car.curve.getTangentAt(t);
        car.obj.position.set(p.x, 0.035, p.z);
        const ang = Math.atan2(tg.x * car.dir, tg.z * car.dir);
        car.obj.rotation.y = ang;
      }
    }

    const _commDummy = new THREE.Object3D();
    const _lifeDummy = new THREE.Object3D();
    const _busP = new THREE.Vector3();
    const _busT = new THREE.Vector3();
    function stepMiscAnim(dt) {
      // employment commuter flow dots (jobs)
      if (jobsCommuterInst) {
        const jobsOn = activeMap.jobs && featureLevel.jobs > 0.12;
        jobsCommuterInst.visible = jobsOn;
        if (jobsOn) {
          const span = 2.58;
          for (let i = 0; i < jobsCommuterData.length; i++) {
            const cd = jobsCommuterData[i];
            let p;
            if (REDUCED) p = cd.phase * span;
            else {
              p = ((worldT * cd.speed + cd.phase * span * 0.5) % span + span) % span;
            }
            const x = 0.34 + (cd.dir > 0 ? p : span - p);
            _commDummy.position.set(x, 0.062 + Math.sin(worldT * 3 + i) * 0.007, cd.z);
            const sc = 0.78 + 0.32 * Math.abs(Math.sin(cd.phase * 17 + i));
            _commDummy.scale.set(sc, sc * 0.8, sc);
            _commDummy.rotation.set(0, 0, 0);
            _commDummy.updateMatrix();
            jobsCommuterInst.setMatrixAt(i, _commDummy.matrix);
          }
          jobsCommuterInst.instanceMatrix.needsUpdate = true;
        }
      }
      // ── 생활·상업 지구: 순환 셔틀버스 · 보행자 도트 · 분수 ──
      const lifeOn = activeMap.lifeCommon && featureLevel.lifeCommon > 0.18;
      if (lifestyleAnim.buses.length) {
        for (let i = 0; i < lifestyleAnim.buses.length; i++) {
          const b = lifestyleAnim.buses[i];
          if (!lifeOn) { b.obj.visible = false; continue; }
          b.obj.visible = true;
          const t = REDUCED ? (b.offset + 0.25) % 1 : ((worldT * b.speed / lifestyleAnim.busLen) + b.offset) % 1;
          lifestyleAnim.busCurve.getPointAt(t, _busP);
          lifestyleAnim.busCurve.getTangentAt(t, _busT);
          b.obj.position.set(_busP.x, 0.042, _busP.z);
          b.obj.rotation.y = Math.atan2(_busT.x, _busT.z);
          b.obj.scale.setScalar(0.55 + 0.45 * Math.min(1, featureLevel.lifeCommon * 1.4));
        }
      }
      if (lifestyleAnim.walkers) {
        lifestyleAnim.walkers.visible = lifeOn;
        if (lifeOn) {
          const wd = lifestyleAnim.walkerData;
          for (let i = 0; i < wd.length; i++) {
            const w = wd[i];
            let x, z;
            if (w.kind === 'ring') {
              const a = worldT * w.speed + w.phase;
              x = w.cx + Math.cos(a) * w.rx;
              z = w.cz + Math.sin(a) * w.rz;
            } else if (w.x0 === w.x1) {
              const dist = Math.abs(w.z1 - w.z0) || 1;
              let s = ((worldT * (w.v / dist) + w.phase) % 2 + 2) % 2;
              if (s > 1) s = 2 - s;
              x = w.x0 + Math.sin(worldT * 1.3 + w.wob) * 0.03;
              z = w.z0 + (w.z1 - w.z0) * s;
            } else {
              const dist = Math.abs(w.x1 - w.x0) || 1;
              let s = ((worldT * (w.v / dist) + w.phase) % 2 + 2) % 2;
              if (s > 1) s = 2 - s;
              x = w.x0 + (w.x1 - w.x0) * s;
              z = w.z + Math.sin(worldT * 1.5 + w.wob) * 0.025;
            }
            _lifeDummy.position.set(x, 0.062 + Math.sin(worldT * 4 + i) * 0.006, z);
            _lifeDummy.scale.setScalar(0.85 + 0.25 * Math.abs(Math.sin(w.phase + i)));
            _lifeDummy.rotation.set(0, 0, 0);
            _lifeDummy.updateMatrix();
            lifestyleAnim.walkers.setMatrixAt(i, _lifeDummy.matrix);
          }
          lifestyleAnim.walkers.instanceMatrix.needsUpdate = true;
        }
      }
      for (let i = 0; i < lifestyleAnim.fountains.length; i++) {
        const f = lifestyleAnim.fountains[i];
        const s = f.base * (0.86 + 0.2 * Math.sin(worldT * 3.4 + f.phase));
        f.sp.scale.set(s, s * 1.15, 1);
        f.sp.material.opacity = 0.42 + 0.2 * Math.sin(worldT * 4.1 + f.phase);
      }
      // ferris wheel
      if (ferrisAnim.wheel) {
        if (!REDUCED) ferrisAnim.angle = worldT * 0.28;
        const a0 = ferrisAnim.angle;
        ferrisAnim.wheel.rotation.z = a0;
        for (let i = 0; i < ferrisAnim.gondolas.length; i++) {
          const gd = ferrisAnim.gondolas[i];
          const a = a0 + gd.offset;
          gd.obj.position.set(Math.cos(a) * ferrisAnim.radius, ferrisAnim.hubY + Math.sin(a) * ferrisAnim.radius, 0);
          gd.obj.rotation.z = 0;
        }
      }
      // radar
      const radar = airportGroup.userData.towerRadar;
      if (radar) radar.rotation.y = worldT * 1.7;
      // 공항 착공 현장 타워크레인 회전 (2단계)
      const cranes = airportGroup.userData.cranes;
      if (cranes && activeMap.construction) {
        for (let i = 0; i < cranes.length; i++) {
          const cr = cranes[i];
          if (!REDUCED) cr.jib.rotation.y = cr.phase + worldT * cr.speed;
        }
      }
      // 기아 오토랜드 주행시험장 전기차 + 물류 회랑 펄스
      if (kiaAnim.trackers.length) {
        for (let i = 0; i < kiaAnim.trackers.length; i++) {
          const k = kiaAnim.trackers[i];
          const a = REDUCED ? k.phase : worldT * k.speed + k.phase;
          k.obj.position.set(k.cx + Math.cos(a) * k.rx, 0.042, k.cz + Math.sin(a) * k.rz);
          // 타원 궤적의 접선 방향: d/da (cx + rx cos a, cz + rz sin a) = (-rx sin a, rz cos a)
          k.obj.rotation.y = Math.atan2(-Math.sin(a) * k.rx, Math.cos(a) * k.rz);
        }
      }
      if (kiaAnim.corridorGroup) {
        const lvl = featureLevel.auto;
        kiaAnim.corridorGroup.visible = lvl > 0.02;
        if (lvl > 0.02) {
          const base = Math.min(1, lvl) * (0.5 + 0.35 * moodW.night + 0.15 * moodW.sunset);
          kiaAnim.corridorMats[0].opacity = base * 0.85;
          kiaAnim.corridorMats[1].opacity = base * 0.9;
          for (let i = 0; i < kiaAnim.pulses.length; i++) {
            const p = kiaAnim.pulses[i];
            const t = (((REDUCED ? p.offset + 0.2 : worldT * p.speed + p.offset) % 1) + 1) % 1;
            kiaAnim.curve.getPointAt(t, p.sp.position);
            p.sp.visible = true;
            const sc = 0.22 * (0.8 + 0.25 * Math.sin(worldT * 5 + i * 1.7));
            p.sp.scale.set(sc, sc, 1);
            p.sp.material.opacity = base * (0.7 + 0.3 * Math.sin(worldT * 6 + i));
          }
        }
      }
      // bobbers
      for (let i = 0; i < bobbers.length; i++) {
        const b = bobbers[i];
        const t = worldT * b.speed + b.phase;
        b.obj.position.y = b.baseY + Math.sin(t) * b.amp;
        b.obj.rotation.x = Math.sin(t * 0.85) * b.tiltAmp;
        b.obj.rotation.z = (b.baseRotZ || 0) + Math.cos(t * 0.7) * b.tiltAmp * 0.8;
        if (b.drift) {
          b.obj.position.x = b.obj.position.x; // drift could be applied separately by base; skip to preserve positions
        }
      }
      // shuttles
      for (let i = 0; i < shuttles.length; i++) {
        const s = shuttles[i];
        const active = activeMap[s.feature] && featureLevel[s.feature] > 0.25;
        if (!active) { s.obj.visible = false; continue; }
        s.obj.visible = true;
        let ph = (worldT * s.speed + s.phase) % 2;
        if (ph > 1) ph = 2 - ph;
        const x = s.x0 + (s.x1 - s.x0) * ph;
        s.obj.position.x = x;
        // 셔틀 모델의 긴 축은 로컬 X(진행 축과 동일) → 회전 없이 X축 주행 (π/2 회전 시 옆으로 미끄러짐)
        s.obj.rotation.y = 0;
        s.obj.position.y = s.baseY + Math.sin(worldT * 4 + i) * 0.004;
      }
      // blinkers
      for (let i = 0; i < blinkers.length; i++) {
        const b = blinkers[i];
        const on = Math.sin(worldT * b.speed + b.phase) > 0.35;
        b.mat.opacity = on ? b.base : 0.08;
      }
      // runway approach strobes
      const strobes = airportGroup.userData.strobes;
      if (strobes && activeMap.airport) {
        const phase = Math.floor((worldT * 6.5) % 6);
        const dimFactor = moodW.day * 0.12 + moodW.sunset * 0.55 + moodW.night * 1.0;
        for (let i = 0; i < strobes.length; i++) {
          strobes[i].material.opacity = ((i === phase) ? 0.98 : 0.09) * dimFactor;
        }
      }
      // map markers bob
      for (let i = 0; i < markerDefs.length; i++) {
        const m = markerDefs[i];
        m.obj.rotation.y = worldT * 0.35 + m.phase;
        m.gem.position.y = m.baseY + Math.sin(worldT * 1.5 + m.phase) * (m.major ? 0.035 : 0.02);
        m.gem.rotation.y = worldT * 0.9 + m.phase;
      }
      heroGroup.rotation.y = worldT * 0.22;
      heroGem.position.y = 0.82 + Math.sin(worldT * 1.7) * 0.05;
      heroGem.rotation.y = worldT * 1.0;
      // arc pulses (overview only — close-up에서는 시야를 가리지 않도록 부드럽게 페이드)
      const camDistForArc = camera.position.distanceTo(localCenter);
      const arcZoom = smoothstep(9.5, 17.5, camDistForArc);
      if (arcState.group) arcState.group.visible = arcZoom > 0.02;
      const nearBoost = 0.6 + 0.4 * featureLevel.airport;
      for (let i = 0; i < arcPulses.length; i++) {
        const ap = arcPulses[i];
        const isNear = ap.speed > 0.15;
        let t;
        if (REDUCED) t = (ap.offset + 0.3) % 1;
        else t = (worldT * ap.speed + ap.offset) % 1;
        const p = ap.curve.getPointAt(t);
        ap.sprite.position.copy(p);
        const pulse = 0.82 + 0.18 * Math.sin(worldT * 3 + i);
        const sc = (isNear ? 0.36 : 0.28) * pulse * (isNear ? (0.85 + 0.25 * featureLevel.airport) : 1) * (0.65 + 0.35 * arcZoom);
        ap.sprite.scale.set(sc, sc, 1);
        ap.sprite.visible = arcZoom > 0.03;
        ap.sprite.material.opacity = (isNear ? (0.65 + 0.3 * nearBoost) : (0.5 + 0.25 * moodW.night)) * arcZoom;
      }
      // arcs opacity
      const nearOp = (0.48 + 0.45 * featureLevel.airport + 0.12 * moodW.night) * (0.9 + 0.1 * moodW.sunset) * arcZoom;
      const farOp = (0.34 + 0.16 * moodW.night) * (0.9 + 0.15 * moodW.sunset) * arcZoom;
      for (let i = 0; i < arcState.nearMats.length; i++) arcState.nearMats[i].opacity = clamp(nearOp, 0, 1);
      for (let i = 0; i < arcState.farMats.length; i++) arcState.farMats[i].opacity = clamp(farOp, 0, 1);
      // selection ring
      if (selectRing.visible) {
        const s = 1 + 0.1 * Math.sin(worldT * 3.5);
        selectRing.scale.set(s, 1, s);
        ringMat.opacity = 0.72 + 0.25 * Math.sin(worldT * 3.5 + 0.6);
      }
      // infra zone halo pulse
      if (zoneHalo.visible) {
        const baseR = zoneHalo.userData.radius || 1;
        const pulse = 1 + 0.035 * Math.sin(worldT * 2.8);
        zoneHalo.scale.set(baseR * pulse, 1, baseR * pulse);
        haloRingMat.opacity = 0.64 + 0.26 * Math.sin(worldT * 2.8 + 0.5);
        haloDiscMat.opacity = 0.18 + 0.08 * Math.sin(worldT * 2.2 + 1.1);
      }
      // foam texture drift
      foamTex.offset.x = (REDUCED ? 0.1 : (worldT * 0.035) % 1);
      // labels zoom class
      const camDistToLocal = camera.position.distanceTo(localCenter);
      const zoomed = camDistToLocal < 15.5;
      if (zoomed !== zoomedState) {
        zoomedState = zoomed;
        wrap.classList.toggle('zoomed', zoomed);
      }
      // feature levels smoothing
      Object.keys(featureLevel).forEach(function (k) {
        const target = activeMap[k] ? 1 : 0;
        featureLevel[k] += (target - featureLevel[k]) * (1 - Math.exp(-dt * 4.5));
        if (Math.abs(featureLevel[k] - target) < 0.002) featureLevel[k] = target;
      });
    }

    // 카메라 tween
    const _ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
    function stepCamera(now) {
      if (!camTween) return;
      const t = clamp((now - camTween.t0) / camTween.dur, 0, 1);
      const e = _ease(t);
      camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
      controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
      if (t >= 1) camTween = null;
    }
    controls.addEventListener('start', function () { setActiveViewPill(null); });

    // HTML 라벨 위치 갱신
    const _proj = new THREE.Vector3();
    function updateLabels() {
      const w = viewW, h = viewH;
      for (let i = 0; i < labelDefs.length; i++) {
        const l = labelDefs[i];
        const el = l.el;
        let hide = false;
        if (l.kind === 'feature') {
          if (!l.active) hide = true;
          if (!zoomedState) hide = true;
        } else if (l.kind === 'route') {
          if (zoomedState || !l.active) hide = true;
        } else if (l.kind === 'city-minor') {
          if (zoomedState) hide = true;
        } else if (l.kind === 'district') {
          if (!l.active) hide = true;
        } else if (l.kind === 'hero') {
          // always visible
        }
        if (!hide) {
          _proj.copy(l.world).project(camera);
          if (_proj.z < -1 || _proj.z > 1) hide = true;
          else {
            const x = (_proj.x * 0.5 + 0.5) * w;
            const y = (-_proj.y * 0.5 + 0.5) * h;
            if (x < -60 || x > w + 60 || y < -30 || y > h + 40) hide = true;
            else {
              const rx = x.toFixed(1), ry = y.toFixed(1);
              if (l._lx !== rx || l._ly !== ry) {
                l._lx = rx; l._ly = ry;
                el.style.left = rx + 'px';
                el.style.top = ry + 'px';
              }
            }
          }
        }
        const offNow = el.classList.contains('is-off');
        if (hide !== offNow) el.classList.toggle('is-off', hide);
      }
    }

    function animate(now) {
      requestAnimationFrame(animate);
      const dt = Math.min(0.05, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      if (!REDUCED && inView) worldT += dt;
      if (!inView && !camTween) return;
      stepMood(dt);
      stepGrow(dt);
      stepFade(dt);
      stepCamera(now);
      stepMiscAnim(dt);
      stepFlights(dt);
      stepTrains(dt);
      stepTraffic(dt);
      controls.update();
      // clamp target in map bounds
      controls.target.x = clamp(controls.target.x, -16, 16);
      controls.target.y = clamp(controls.target.y, 0, 3.4);
      controls.target.z = clamp(controls.target.z, -9.5, 9.5);
      skySphere.position.copy(camera.position);
      starGroup.position.copy(camera.position);
      updateLabels();
      renderer.render(scene, camera);
      frameCount++;
    }

    // 웹폰트 로딩 후 텍스처 라벨(런웨이·플라크)은 이미 캔버스에 그려져 있으므로
    // 폰트가 준비되면 한 번 다시 그릴 필요 없음(기본 폰트로도 선명).
    requestAnimationFrame(animate);

    /* ══ API 반환 ═══════════════════════════════════════════════════ */
    return {
      update: update,
      setMood: setMood,
      focusLandmark: focusLandmark,
      getState: function () { return { phase: state.phase, active: Object.assign({}, activeMap), mood: moodName }; }
    };
  }

  /* ── 부트 ──────────────────────────────────────────────────────── */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
