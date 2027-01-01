/* ═══════════════════════════════════════════════════════════════════════
   HSWDC — 인터랙티브 시뮬레이터 (simulator.js)
   1) 출국/귀국 체험기   2) 화성 서부 발전 미니 심시티
   ※ 모든 수치·단계·지수는 개념·추정 시뮬레이션입니다.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  const REDUCED_MOTION = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ═══════════════════════════════════════════════════════════════════
     1. 출국 / 귀국 체험기 — TRIP SIMULATOR
     ═══════════════════════════════════════════════════════════════════ */
  const ARRIVE_EARLY = 120; // 국제선 권장 도착: 출국 2시간 전

  // 실제 위경도(WGS84) 등거리 투영 — X/Y 픽셀당 km 동일
  //   x = (lon - lon0) * cos(37.3°) * K,  y = (lat0 - lat) * K   (K = 430 px/deg ≈ 3.863 px/km)
  const MAP_PROJ = { latRef: 37.3, lat0: 37.578, lon0: 126.255, k: 430 };
  const MAP_COS = Math.cos(MAP_PROJ.latRef * Math.PI / 180);
  function mapProject(lat, lon) {
    return {
      x: (lon - MAP_PROJ.lon0) * MAP_COS * MAP_PROJ.k,
      y: (MAP_PROJ.lat0 - lat) * MAP_PROJ.k
    };
  }
  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371.0088, toRad = Math.PI / 180;
    const dLat = (lat2 - lat1) * toRad, dLon = (lon2 - lon1) * toRad;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  // 공항 위치(위경도): 인천국제공항 제1여객터미널 / 화옹지구 후보지 일원(사이트 데이터 기준)
  const ICN_GEO = { lat: 37.4602, lon: 126.4407 };
  const HWA_GEO = { lat: 37.1195, lon: 126.7760 };

  // 도로 거리·시간: 주요 도로 기준 대략적 추정치 (km / 분)
  // 지도 좌표(x,y)는 실제 위경도에서 등거리 투영으로 계산하고, 라벨은 (dx,dy) 오프셋으로 배치
  const CITY_GEO = [
    { id: 'hw-nam',     name: '화성(향남·봉담)', mapLabel: '향남·봉담', lat: 37.1750, lon: 126.9270, dx: -14, dy: -6, anchor: 'end',   kmICN: 68, minICN: 72, kmHWA: 32, minHWA: 38 },
    { id: 'hw-dong',    name: '화성(동탄)',      mapLabel: '동탄',      lat: 37.2005, lon: 127.0998, dx: 10,  dy: 14, anchor: 'start', kmICN: 82, minICN: 88, kmHWA: 46, minHWA: 52 },
    { id: 'suwon',      name: '수원',           mapLabel: '수원',      lat: 37.2636, lon: 127.0286, dx: 10,  dy: 14, anchor: 'start', kmICN: 72, minICN: 78, kmHWA: 40, minHWA: 46 },
    { id: 'osan',       name: '오산',           mapLabel: '오산',      lat: 37.1499, lon: 127.0774, dx: 10,  dy: 14, anchor: 'start', kmICN: 78, minICN: 82, kmHWA: 34, minHWA: 40 },
    { id: 'pyeongtaek', name: '평택',           mapLabel: '평택',      lat: 36.9921, lon: 127.1129, dx: 10,  dy: -4, anchor: 'start', kmICN: 98, minICN: 96, kmHWA: 32, minHWA: 36 },
    { id: 'yongin',     name: '용인',           mapLabel: '용인',      lat: 37.2411, lon: 127.1776, dx: 10,  dy: -4, anchor: 'start', kmICN: 92, minICN: 94, kmHWA: 54, minHWA: 58 },
    { id: 'seongnam',   name: '성남(판교)',      mapLabel: '판교',      lat: 37.3945, lon: 127.1112, dx: 10,  dy: -4, anchor: 'start', kmICN: 94, minICN: 98, kmHWA: 62, minHWA: 66 },
    { id: 'anyang',     name: '안양',           mapLabel: '안양',      lat: 37.3943, lon: 126.9568, dx: 12,  dy: 8,  anchor: 'start', kmICN: 68, minICN: 74, kmHWA: 52, minHWA: 56 },
    { id: 'ansan',      name: '안산',           mapLabel: '안산',      lat: 37.3219, lon: 126.8309, dx: -10, dy: 22, anchor: 'end',   kmICN: 52, minICN: 54, kmHWA: 34, minHWA: 38 }
  ];
  const CITIES = CITY_GEO.map(function (c) {
    const p = mapProject(c.lat, c.lon);
    const o = Object.assign({}, c);
    o.x = Math.round(p.x * 10) / 10;
    o.y = Math.round(p.y * 10) / 10;
    o.lx = Math.round((o.x + c.dx) * 10) / 10;
    o.ly = Math.round((o.y + c.dy) * 10) / 10;
    return o;
  });

  const PROFILES = [
    { id: 'family',   icon: '👨‍👩‍👧', label: '가족 여행', sub: '왕복',       buffer: 20, prep: 40, word: '연간 왕복 여행 횟수' },
    { id: 'business', icon: '💼',       label: '비즈니스',  sub: '당일·1박',  buffer: 10, prep: 25, word: '연간 출장 횟수' },
    { id: 'study',    icon: '🎓',       label: '유학·장거리', sub: '왕복',     buffer: 40, prep: 50, word: '연간 왕복 횟수' }
  ];

  const DEPARTURES = [
    { id: '0800',  label: '오전 8:00',  mins: 8 * 60 },
    { id: '1030',  label: '오전 10:30', mins: 10 * 60 + 30 },
    { id: '1400',  label: '오후 2:00',  mins: 14 * 60 },
    { id: '2300',  label: '밤 11:00',   mins: 23 * 60 }
  ];

  const _pICN = mapProject(ICN_GEO.lat, ICN_GEO.lon);
  const _pHWA = mapProject(HWA_GEO.lat, HWA_GEO.lon);
  const ICN = { x: Math.round(_pICN.x * 10) / 10, y: Math.round(_pICN.y * 10) / 10 };
  const HWA = { x: Math.round(_pHWA.x * 10) / 10, y: Math.round(_pHWA.y * 10) / 10 };

  const trip = {
    cityId: 'hw-nam',
    profileId: 'family',
    depId: '0800',
    trips: 3,
    paths: {},
    ctrl: {},
    obstacles: null,
    anim: { start: 0, durIcn: 3.2, durHwa: 2.4 }
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));

  function fmtDur(mins) {
    mins = Math.max(0, Math.round(mins));
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h <= 0) return m + '분';
    if (m === 0) return h + '시간';
    return h + '시간 ' + m + '분';
  }

  function fmtClock(minsAbs) {
    let m = Math.round(minsAbs);
    const prevDay = m < 0;
    m = ((m % 1440) + 1440) % 1440;
    const h24 = Math.floor(m / 60);
    const mm = m % 60;
    const period = h24 < 12 ? '오전' : '오후';
    let h12 = h24 % 12;
    if (h12 === 0) h12 = 12;
    return (prevDay ? '전날 ' : '') + period + ' ' + h12 + ':' + String(mm).padStart(2, '0');
  }

  function curveD(x1, y1, x2, y2, sign, bend) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const cx = mx + nx * len * bend * sign;
    const cy = my + ny * len * bend * sign;
    return {
      d: 'M ' + x1 + ' ' + y1 + ' Q ' + cx.toFixed(1) + ' ' + cy.toFixed(1) + ' ' + x2 + ' ' + y2,
      cx: cx, cy: cy, mx: mx, my: my
    };
  }

  /* ── 도시 칩 · 여행 유형 · 출국 시각 버튼 생성 ── */
  function buildTripControls() {
    const cityWrap = $('#cityChips');
    if (cityWrap) {
      cityWrap.innerHTML = CITIES.map(c =>
        '<button type="button" class="sim-chip" data-city="' + c.id + '" aria-pressed="false">' + c.name + '</button>'
      ).join('');
      cityWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sim-chip');
        if (btn) setTrip({ cityId: btn.dataset.city });
      });
    }

    const typeWrap = $('#tripTypeBtns');
    if (typeWrap) {
      typeWrap.innerHTML = PROFILES.map(p =>
        '<button type="button" class="sim-trip-btn" data-profile="' + p.id + '" aria-pressed="false">' +
          '<span class="ico" aria-hidden="true">' + p.icon + '</span>' +
          '<span class="t">' + p.label + '</span>' +
          '<span class="s">' + p.sub + '</span>' +
        '</button>'
      ).join('');
      typeWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sim-trip-btn');
        if (btn) setTrip({ profileId: btn.dataset.profile });
      });
    }

    const depWrap = $('#depBtns');
    if (depWrap) {
      depWrap.innerHTML = DEPARTURES.map(d =>
        '<button type="button" class="sim-dep-btn" data-dep="' + d.id + '" aria-pressed="false">' + d.label + '</button>'
      ).join('');
      depWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sim-dep-btn');
        if (btn) setTrip({ depId: btn.dataset.dep });
      });
    }

    const range = $('#tripsRange');
    if (range) {
      range.addEventListener('input', function () {
        setTrip({ trips: parseInt(range.value, 10) || 1 });
      });
    }
  }

  /* ── SVG 도시 점 생성 ── */
  function buildTripCities() {
    const layer = $('#tripCityLayer');
    if (!layer) return;
    const NS = 'http://www.w3.org/2000/svg';
    CITIES.forEach(function (c) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'trip-city');
      g.setAttribute('data-city', c.id);
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', c.name + ' 선택');
      g.innerHTML =
        '<circle class="trip-city-tap" cx="' + c.x + '" cy="' + c.y + '" r="18" fill="transparent"/>' +
        '<circle class="trip-city-ring" cx="' + c.x + '" cy="' + c.y + '" r="11" fill="none" stroke="#f3d78a" stroke-width="1.6" opacity="0"/>' +
        '<circle class="trip-city-dot" cx="' + c.x + '" cy="' + c.y + '" r="5"/>' +
        '<text class="trip-city-label" x="' + c.lx + '" y="' + c.ly + '" text-anchor="' + c.anchor + '">' + c.mapLabel + '</text>';
      g.addEventListener('click', function () { setTrip({ cityId: c.id }); });
      g.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setTrip({ cityId: c.id });
        }
      });
      layer.appendChild(g);
    });
  }

  function getTripState() {
    const city = CITIES.find(c => c.id === trip.cityId) || CITIES[0];
    const prof = PROFILES.find(p => p.id === trip.profileId) || PROFILES[0];
    const dep = DEPARTURES.find(d => d.id === trip.depId) || DEPARTURES[0];
    const arriveBy = dep.mins - ARRIVE_EARLY;
    const leaveICN = arriveBy - city.minICN - prof.buffer;
    const leaveHWA = arriveBy - city.minHWA - prof.buffer;
    const wakeICN = leaveICN - prof.prep;
    const wakeHWA = leaveHWA - prof.prep;
    const savedLeg = Math.max(0, city.minICN - city.minHWA); // 편도 절약(분)
    const savedRound = savedLeg * 2;
    const annualMin = savedRound * trip.trips;
    const annualKm = Math.max(0, (city.kmICN - city.kmHWA) * 2 * trip.trips);
    const durICN = prof.prep + city.minICN + prof.buffer + ARRIVE_EARLY;
    const durHWA = prof.prep + city.minHWA + prof.buffer + ARRIVE_EARLY;
    return {
      city: city, prof: prof, dep: dep,
      arriveBy: arriveBy, leaveICN: leaveICN, leaveHWA: leaveHWA,
      wakeICN: wakeICN, wakeHWA: wakeHWA,
      savedLeg: savedLeg, savedRound: savedRound,
      annualMin: annualMin, annualKm: annualKm,
      durICN: durICN, durHWA: durHWA
    };
  }

  function setTrip(patch) {
    Object.assign(trip, patch);
    renderTrip();
  }

  /* ── 타임라인 ── */
  function renderTimeline(s) {
    const maxDur = Math.max(s.durICN, s.durHWA, 1);
    const setRow = function (suffix, dur, isHwa) {
      const gap = isHwa ? Math.max(0, maxDur - dur) : 0;
      const barFrac = 1 - gap / maxDur;
      const gapEl = $('#simGap' + suffix);
      const barEl = $('#simBar' + suffix);
      const trackRect = $('#simTrack' + suffix);
      const trackW = trackRect ? (trackRect.clientWidth || 280) : 280;

      if (gapEl) {
        if (gap > 0.01) {
          gapEl.classList.remove('empty');
          gapEl.style.width = (gap / maxDur * 100).toFixed(2) + '%';
          const gapPx = trackW * (gap / maxDur);
          gapEl.textContent = gapPx >= 30 ? '+' + Math.round(gap) + '분' : '';
        } else {
          gapEl.classList.add('empty');
          gapEl.style.width = '0%';
          gapEl.textContent = '';
        }
      }
      if (barEl) barEl.style.width = (barFrac * 100).toFixed(2) + '%';

      const prepPct = s.prof.prep / dur * 100;
      const movePct = (isHwa ? s.city.minHWA : s.city.minICN) + s.prof.buffer;
      const moveWidth = movePct / dur * 100;
      const gatePct = ARRIVE_EARLY / dur * 100;
      const barPx = trackW * barFrac;
      const setSeg = function (id, pct) {
        const el = $(id);
        if (!el) return;
        el.style.width = pct.toFixed(2) + '%';
        const px = barPx * pct / 100;
        el.classList.toggle('tight', px < 30);
      };
      setSeg('#simSegPrep' + suffix, prepPct);
      setSeg('#simSegMove' + suffix, moveWidth);
      setSeg('#simSegGate' + suffix, gatePct);
    };
    setRow('Icn', s.durICN, false);
    setRow('Hwa', s.durHWA, true);
  }

  /* ── 경로선 · 비행기 ── */
  function textWidthSvg(str, size) {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === ' ') w += size * 0.3;
      else if (ch >= '0' && ch <= '9') w += size * 0.6;
      else if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z')) w += size * 0.62;
      else w += size;
    }
    return w;
  }

  function buildTripObstacles() {
    const obs = [];
    CITIES.forEach(function (c) {
      obs.push({ x: c.x, y: c.y, hw: 12, hh: 12 });
      const w = textWidthSvg(c.mapLabel, 15);
      let cx = c.lx;
      if (c.anchor === 'start') cx = c.lx + w / 2;
      else if (c.anchor === 'end') cx = c.lx - w / 2;
      obs.push({ x: cx, y: c.ly - 4.3, hw: w / 2 + 3, hh: 8.9 });
    });
    // 인천국제공항 노드 + 라벨(영종도 위 중앙 정렬)
    obs.push({ x: ICN.x, y: ICN.y, hw: 14, hh: 14 });
    const icnW = textWidthSvg('인천국제공항', 16);
    obs.push({ x: ICN.x, y: 21.3, hw: icnW / 2 + 3, hh: 9.3 });
    // 화옹지구 노드 + 두 줄 라벨(아래쪽 중앙)
    obs.push({ x: HWA.x, y: HWA.y, hw: 15, hh: 15 });
    const hwW = Math.max(textWidthSvg('화옹지구', 18), textWidthSvg('경기국제공항(가상)', 12.5));
    obs.push({ x: HWA.x, y: 243.7, hw: hwW / 2 + 3, hh: 21.6 });
    return obs;
  }

  function boxClearance(b, o) {
    const gx = Math.abs(b.x - o.x) - (b.hw + o.hw);
    const gy = Math.abs(b.y - o.y) - (b.hh + o.hh);
    return Math.max(gx, gy);
  }

  // 경로 라벨: 1행 "약 78분" + 2행 "직선 ~56km" 두 줄 블록을 장애물 없는 위치에 자동 배치
  const ROUTE_LABEL_LINE_H = 13;
  function placeRouteLabelAuto(el, pathEl, len, ctrl, lines, obstacles) {
    if (!el) return;
    const tsp = el.querySelectorAll('tspan');
    if (tsp.length >= 2) {
      tsp[0].textContent = lines[0].text;
      tsp[1].textContent = lines[1].text;
      tsp[1].setAttribute('dy', String(ROUTE_LABEL_LINE_H));
    } else {
      el.textContent = lines[0].text;
    }
    let maxW = 0;
    lines.forEach(function (l) { maxW = Math.max(maxW, textWidthSvg(l.text, l.size)); });
    const halfW = maxW / 2 + 2;
    // y 속성(=1행 기준선) 기준 실제 글자 잉크 영역: 위로 약 11.7px, 아래로 약 15.2px(2행 끝)
    // 여백을 더한 박스 중심은 기준선 + 1.75px, 반높이 약 15px
    const boxCy = 1.75, halfH = 14.95;
    const ox0 = ctrl.cx - ctrl.mx, oy0 = ctrl.cy - ctrl.my;
    const ol = Math.hypot(ox0, oy0) || 1;
    const ux = ox0 / ol, uy = oy0 / ol;
    let best = null;
    const sides = [1, -1];
    const dists = [20, 28, 36, 46, 58, 72, 88];
    const shifts = [0, -16, 16, -32, 32, -48, 48];
    for (let k = 0; k < sides.length; k++) {
      for (let d = 0; d < dists.length; d++) {
        const off = dists[d] * sides[k];
        for (let t = 0.10; t <= 0.92; t += 0.02) {
          const p = pathEl.getPointAtLength(len * t);
          const pa = pathEl.getPointAtLength(Math.max(0, len * (t - 0.015)));
          const pb = pathEl.getPointAtLength(Math.min(len, len * (t + 0.015)));
          const tl = Math.hypot(pb.x - pa.x, pb.y - pa.y) || 1;
          const tx = (pb.x - pa.x) / tl, ty = (pb.y - pa.y) / tl;
          for (let sh = 0; sh < shifts.length; sh++) {
            const along = shifts[sh];
            const cx = p.x + ux * off + tx * along;
            const cy = p.y + uy * off + ty * along;
            const cand = { x: cx, y: cy + boxCy, hw: halfW, hh: halfH };
            let clearance = 999;
            for (let i = 0; i < obstacles.length; i++) {
              const c = boxClearance(cand, obstacles[i]);
              if (c < clearance) clearance = c;
            }
            // 지도 밖으로 나가면 제외
            if (cx - halfW < 5 || cx + halfW > 435 || cy - 12 < 3 || cy + 16 > 297) {
              clearance -= 200;
            }
            // 겹침은 크게 감점, 충분한 여백(9px) 이상은 동일하게 보고 경로·가운데에 가까운 위치 선호
            let score = (clearance < 0 ? clearance * 40 : Math.min(clearance, 9)) -
              dists[d] * 0.8 - Math.abs(t - 0.5) * 10 - Math.abs(along) * 0.2;
            if (!best || score > best.score) {
              best = { x: cx, y: cy, hw: halfW, hh: halfH, score: score };
            }
          }
        }
      }
    }
    if (!best) return;
    el.setAttribute('x', best.x.toFixed(1));
    el.setAttribute('y', best.y.toFixed(1));
    // 두 줄 각각 같은 x에서 가운데 정렬 (tspan이 이어지지 않고 새 줄로 시작하도록 x 지정)
    if (tsp.length >= 2) {
      tsp[0].setAttribute('x', best.x.toFixed(1));
      tsp[1].setAttribute('x', best.x.toFixed(1));
    }
    obstacles.push({ x: best.x, y: best.y + boxCy, hw: best.hw + 2, hh: best.hh + 2 });
  }

  function updateRoutes(s) {
    const city = s.city;
    const dIcn = curveD(city.x, city.y, ICN.x, ICN.y, 1, 0.24);
    const dHwa = curveD(city.x, city.y, HWA.x, HWA.y, -1, 0.24);
    trip.ctrl.icn = dIcn;
    trip.ctrl.hwa = dHwa;

    ['#tripPathIcn', '#tripPathIcnFlow'].forEach(sel => { const el = $(sel); if (el) el.setAttribute('d', dIcn.d); });
    ['#tripPathHwa', '#tripPathHwaFlow'].forEach(sel => { const el = $(sel); if (el) el.setAttribute('d', dHwa.d); });

    const pathIcn = $('#tripPathIcn');
    const pathHwa = $('#tripPathHwa');
    if (!pathIcn || !pathHwa) return;

    const lenIcn = pathIcn.getTotalLength();
    const lenHwa = pathHwa.getTotalLength();
    trip.paths.icn = pathIcn;
    trip.paths.hwa = pathHwa;
    trip.paths.lenIcn = lenIcn;
    trip.paths.lenHwa = lenHwa;

    // 경로 라벨: 도시·공항 라벨과 겹치지 않는 위치를 자동 선택 (예상 시간 + Haversine 직선거리)
    trip.obstacles = buildTripObstacles();
    const icnStraightKm = Math.round(haversineKm(city.lat, city.lon, ICN_GEO.lat, ICN_GEO.lon));
    const hwaStraightKm = Math.round(haversineKm(city.lat, city.lon, HWA_GEO.lat, HWA_GEO.lon));
    placeRouteLabelAuto($('#tripLabelIcn'), pathIcn, lenIcn, dIcn, [
      { text: '약 ' + city.minICN + '분', size: 15 },
      { text: '직선 ~' + icnStraightKm + 'km', size: 11 }
    ], trip.obstacles);
    placeRouteLabelAuto($('#tripLabelHwa'), pathHwa, lenHwa, dHwa, [
      { text: '약 ' + city.minHWA + '분', size: 15 },
      { text: '직선 ~' + hwaStraightKm + 'km', size: 11 }
    ], trip.obstacles);

    // 비행 속도: 이동 시간에 비례
    trip.anim.durIcn = 1.9 + city.minICN * 0.017;
    trip.anim.durHwa = 1.9 + city.minHWA * 0.017;

    if (REDUCED_MOTION) {
      placePlane($('#tripPlaneIcn'), pathIcn, lenIcn, 0.55);
      placePlane($('#tripPlaneHwa'), pathHwa, lenHwa, 0.55);
    }
  }

  function placePlane(group, pathEl, len, t) {
    if (!group || !pathEl || !len) return;
    const p = pathEl.getPointAtLength(len * t);
    const p2 = pathEl.getPointAtLength(Math.min(len, len * t + 1.5));
    const p1 = pathEl.getPointAtLength(Math.max(0, len * t - 1.5));
    let angle = Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180 / Math.PI;
    if (!isFinite(angle)) angle = 0;
    group.setAttribute('transform', 'translate(' + p.x.toFixed(1) + ' ' + p.y.toFixed(1) + ') rotate(' + angle.toFixed(1) + ') scale(.86)');
  }

  function startPlaneLoop() {
    if (REDUCED_MOTION) return;
    let start = null;
    const frame = function (now) {
      if (start === null) start = now;
      const tSec = (now - start) / 1000;
      if (trip.paths.icn && trip.paths.lenIcn) {
        const cycle = trip.anim.durIcn + 0.8;
        let t = (tSec % cycle) / trip.anim.durIcn;
        t = Math.min(1, Math.max(0, t));
        placePlane($('#tripPlaneIcn'), trip.paths.icn, trip.paths.lenIcn, t);
      }
      if (trip.paths.hwa && trip.paths.lenHwa) {
        const cycle = trip.anim.durHwa + 0.8;
        let t = (tSec % cycle) / trip.anim.durHwa;
        t = Math.min(1, Math.max(0, t));
        placePlane($('#tripPlaneHwa'), trip.paths.hwa, trip.paths.lenHwa, t);
      }
      window.requestAnimationFrame(frame);
    };
    window.requestAnimationFrame(frame);
  }

  /* ── 전체 렌더 ── */
  function renderTrip() {
    const s = getTripState();
    const city = s.city, prof = s.prof, dep = s.dep;

    // 버튼 활성 상태
    $$('#cityChips .sim-chip').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.city === city.id)));
    $$('#tripTypeBtns .sim-trip-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.profile === prof.id)));
    $$('#depBtns .sim-dep-btn').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dep === dep.id)));
    $$('#tripCityLayer .trip-city').forEach(g => g.classList.toggle('selected', g.dataset.city === city.id));

    // 슬라이더
    const range = $('#tripsRange');
    if (range && parseInt(range.value, 10) !== trip.trips) range.value = String(trip.trips);
    if (range) range.setAttribute('aria-valuetext', '연 ' + trip.trips + '회');
    const tripsOut = $('#tripsOut');
    if (tripsOut) tripsOut.textContent = '연 ' + trip.trips + '회';
    const tripsLabel = $('#tripsLabel');
    if (tripsLabel) {
      tripsLabel.innerHTML = '<span class="sim-step" aria-hidden="true">4</span>' + prof.word;
    }
    $$('#tripsTicks span').forEach((el, i) => el.classList.toggle('on', (i + 1) === trip.trips));

    // 지도 요약
    const summary = $('#simMapSummary');
    if (summary) summary.textContent = city.name + ' 기준';

    // 카드 값
    $('#simWakeIcn').textContent = fmtClock(s.wakeICN);
    $('#simWakeHwa').textContent = fmtClock(s.wakeHWA);
    $('#simLeaveIcn').textContent = fmtClock(s.leaveICN);
    $('#simLeaveHwa').textContent = fmtClock(s.leaveHWA);
    $('#simKmIcn').textContent = '약 ' + city.kmICN + ' km';
    $('#simKmHwa').textContent = '약 ' + city.kmHWA + ' km';
    $('#simMinIcn').textContent = '약 ' + city.minICN + '분';
    $('#simMinHwa').textContent = '약 ' + city.minHWA + '분';
    $('#simArrIcn').textContent = fmtClock(s.arriveBy);
    $('#simArrHwa').textContent = fmtClock(s.arriveBy);
    $('#simTlWakeIcn').textContent = '기상 ' + fmtClock(s.wakeICN);
    $('#simTlWakeHwa').textContent = '기상 ' + fmtClock(s.wakeHWA);

    // 차이 배너
    const deltaText = $('#simDeltaText');
    if (deltaText) {
      deltaText.innerHTML =
        '<strong>' + city.name + '</strong>에서 화옹지구 경기국제공항을 이용하면 인천국제공항보다 ' +
        '<strong>기상이 ' + s.savedLeg + '분 늦어요</strong>. 왕복 1회면 <strong>' + fmtDur(s.savedRound) + '</strong>,' +
        ' 연 ' + trip.trips + '회면 <strong>' + fmtDur(s.annualMin) + '</strong>을 아낍니다.';
    }

    // KPI
    $('#simKpiTrip').textContent = fmtDur(s.savedRound);
    $('#simKpiAnnual').textContent = fmtDur(s.annualMin);
    const annualLabel = $('#simKpiAnnualLabel');
    if (annualLabel) annualLabel.textContent = '연간 ' + trip.trips + '회 절약';
    $('#simKpiKm').textContent = s.annualKm.toLocaleString('ko-KR') + ' km';

    // 타임라인
    renderTimeline(s);

    // 경로
    updateRoutes(s);
  }

  /* ═══════════════════════════════════════════════════════════════════
     2. 화성 서부 발전 미니 심시티 — MINI SIMCITY
     ═══════════════════════════════════════════════════════════════════ */
  const SC_PHASES = [
    {
      id: 0, name: '현재', sub: '2027 · 만세구', pill: '0단계 · 현재 (2027) · 만세구',
      badge: '현재 (2027)', virtual: false,
      title: '0단계 · 오늘의 만세구 (2027)',
      desc: '화성특례시 서부권 만세구는 우정·향남·남양읍과 마도·송산·서신·팔탄·장안·양감면, 새솔동을 아우르는 넓은 농어촌·간척지 지역입니다. 공항이 없어 주민들은 인천국제공항까지 장거리 이동이 필요합니다.',
      points: ['만세구 · 서부권 3읍 6면 1동', '화성시 면적 66.6% · 인구 23.8%의 서쪽 끝', '인천공항까지 장거리 이동']
    },
    {
      id: 1, name: '광역철도', sub: '2030 · 기반 연결', pill: '1단계 · 광역철도·기반 연결 (2030)',
      badge: '개념 시나리오', virtual: true,
      title: '1단계 · 광역철도·기반 연결 (2030)',
      desc: '봉담역에서 만세구 화옹지구로 이어지는 광역철도와 도로망·기반 정비가 착수됩니다. 서울·수원·봉담 방향 접근성이 좋아지고 역세권이 형성되기 시작합니다.',
      points: ['광역철도·도로망·기반 정비 착수', '봉담역(연장) ↔ 만세구 화옹지구 철도 축', '역세권 형성·통근 여건 개선']
    },
    {
      id: 2, name: '공항 착공', sub: '2033 · 활주로 기반', pill: '2단계 · 공항 착공·활주로 기반 (2033)',
      badge: '개념 시나리오', virtual: true,
      title: '2단계 · 공항 착공·활주로 기반 (2033)',
      desc: '만세구 화옹지구에 활주로와 관제탑, 여객터미널 골조가 모습을 드러냅니다. 공항 주변으로 소음완충 녹지(생태완충벨트)가 함께 조성됩니다.',
      points: ['활주로·관제탑·터미널 골조 공사', '생태완충벨트 조성', '공항 개항을 앞둔 기반 공사']
    },
    {
      id: 3, name: '공항 개항', sub: '2037 · 여객기 이착륙', pill: '3단계 · 국제공항 개항 (2037)',
      badge: '개념 시나리오', virtual: true,
      title: '3단계 · 국제공항 개항 (2037)',
      desc: '국제공항이 문을 열고 여객기가 이륙·착륙하기 시작합니다. 셔틀과 터미널, 1차 접근교통이 가동되며 서남부 권역의 출국 접근성이 도약합니다.',
      points: ['여객기 이착륙 가동', '터미널·셔틀·1차 접근교통', '서남부 권역 출국 접근성 도약']
    },
    {
      id: 4, name: '상업·물류 확장', sub: '2042 · 쇼핑·호텔·기아', pill: '4단계 · 상업·생활·기아 물류 확장 (2042)',
      badge: '개념 시나리오', virtual: true,
      title: '4단계 · 상업·생활·기아 물류 확장 (2042)',
      desc: '국제 쇼핑몰·특급 호텔·국제 종합병원·대형마트가 터미널 옆에 들어서고, 기아 오토랜드 화성과 동북아 항공물류센터를 잇는 화물 회랑이 가동됩니다.',
      points: ['국제 쇼핑몰·특급 호텔·국제 종합병원·대형마트', '기아 오토랜드 연계 화물허브·동북아 항공물류센터', '고용·혁신 오피스 캠퍼스']
    },
    {
      id: 5, name: '통합 공항도시', sub: '2047+ · 완전 자족', pill: '5단계 · 동북아 통합 공항도시 완성 (2047+)',
      badge: '개념 시나리오', virtual: true,
      title: '5단계 · 동북아 통합 공항도시 완성 (2047+)',
      desc: '국제교육 캠퍼스와 해외투자 비즈니스센터, 해양관광 풀세트, 친환경 배후도시가 어우러진 완전 자족형 만세구가 완성됩니다.',
      points: ['국제교육 캠퍼스·해외투자 비즈니스센터', '해양관광 풀세트·복합문화 지구', '친환경 배후도시·완전 자족 만세구']
    }
  ];

  const SC_CHIPS = [
    { id: 'eco',      icon: '🌳', name: '생태완충공원',         sub: '녹지·소음 완충' },
    { id: 'hub',      icon: '🏭', name: '반도체 물류허브',      sub: '첨단산업·화물' },
    { id: 'culture',  icon: '⛵', name: '복합문화·해양관광',    sub: '마리나·관람차·수변휴식' },
    { id: 'gtx',      icon: '🚄', name: '광역급행철도 직결',    sub: 'GTX·KTX·서해선' },
    { id: 'mall',     icon: '🛍️', name: '국제 쇼핑몰',         sub: '대형 복합몰·아트리움' },
    { id: 'hotel',    icon: '🏨', name: '특급 호텔·MICE',      sub: '비즈니스·관광 숙박' },
    { id: 'hospital', icon: '🏥', name: '국제 종합병원',        sub: '권역 의료·헬리패드' },
    { id: 'mart',     icon: '🛒', name: '대형마트·리테일',     sub: '이마트·홈플러스급 상권' },
    { id: 'edu',      icon: '🎓', name: '국제교육·산학캠퍼스', sub: '대학·자녀 글로벌 교육' },
    { id: 'auto',     icon: '🚗', name: '기아 오토랜드 연계',  sub: 'EV·PBV 산단·수출 물류' },
    { id: 'cargohub', icon: '📦', name: '동북아 항공물류센터', sub: '화물터미널·콜드체인' },
    { id: 'global',   icon: '🌐', name: '해외투자 비즈니스센터', sub: '글로벌 오피스·R&D' }
  ];

  const SC_PRESETS = {
    0: [],
    1: [],
    2: ['eco'],
    3: ['eco', 'gtx'],
    4: ['eco', 'gtx', 'mall', 'hotel', 'hospital', 'mart', 'auto', 'hub', 'cargohub'],
    5: ['eco', 'hub', 'culture', 'gtx', 'mall', 'hotel', 'hospital', 'mart', 'edu', 'auto', 'cargohub', 'global']
  };

  const SC_BASE = {
    0: { move: 22, econ: 18, eco: 74, link: 24 },
    1: { move: 46, econ: 30, eco: 70, link: 42 },
    2: { move: 56, econ: 42, eco: 64, link: 52 },
    3: { move: 70, econ: 56, eco: 58, link: 62 },
    4: { move: 64, econ: 58, eco: 62, link: 56 },
    5: { move: 66, econ: 56, eco: 72, link: 60 }
  };

  const SC_DELTAS = {
    eco:      { move: 0, econ: 2, eco: 12, link: 0 },
    hub:      { move: 2, econ: 6, eco: -5, link: 3 },
    culture:  { move: 2, econ: 5, eco: 3,  link: 2 },
    gtx:      { move: 8, econ: 3, eco: 2,  link: 9 },
    mall:     { move: 1, econ: 4, eco: -1, link: 1 },
    hotel:    { move: 1, econ: 3, eco: 0,  link: 3 },
    hospital: { move: 2, econ: 2, eco: 1,  link: 2 },
    mart:     { move: 2, econ: 3, eco: -1, link: 1 },
    edu:      { move: 1, econ: 3, eco: 2,  link: 4 },
    auto:     { move: 1, econ: 5, eco: -2, link: 3 },
    cargohub: { move: 1, econ: 5, eco: -3, link: 4 },
    global:   { move: 2, econ: 5, eco: 0,  link: 5 }
  };

  const SC_DIMS = ['move', 'econ', 'eco', 'link'];
  const SC_DIM_IDS = { move: 'Move', econ: 'Econ', eco: 'Eco', link: 'Link' };
  const RING_C = 2 * Math.PI * 29; // r=29

  // 첫 화면부터 완공 후 국제공항 도시(5단계)를 보여 주고, 전/후 비교(0↔5) 버튼으로 오늘의 만세구와 비교할 수 있게 한다.
  const city = {
    phase: 5,
    toggles: new Set(SC_PRESETS[5])
  };

  const PHASE_HINTS = {
    0: '🌱 오늘의 만세구 (2027) · 전/후 비교로 공항 완성 후 모습과 비교해 보세요',
    1: '🚉 광역철도·기반 연결 (2030) 개념 시점 · 0단계로 현재와 비교해 보세요',
    2: '🏗️ 공항 착공·활주로 기반 (2033) 개념 시점 · 3단계에서 개항합니다',
    3: '✈️ 국제공항 개항 (2037) 개념 시점 · 여객기가 이착륙합니다',
    4: '🛍️ 상업·생활·기아 물류 확장 (2042) 개념 시점 · 5단계에서 도시가 완성됩니다',
    5: '✨ 동북아 통합 공항도시 완성 (2047+) 가상 체험 중 · 0단계로 오늘의 만세구와 비교해 보세요'
  };

  function buildCityControls() {
    const phaseWrap = $('#phaseBtns');
    if (phaseWrap) {
      phaseWrap.innerHTML = SC_PHASES.map(p =>
        '<button type="button" class="sc-phase" data-phase="' + p.id + '" aria-pressed="false">' +
          '<span class="sc-phase-num">' + p.id + '</span>' +
          '<span class="sc-phase-name">' + p.name + '</span>' +
          '<span class="sc-phase-sub">' + p.sub + '</span>' +
        '</button>'
      ).join('');
      phaseWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sc-phase');
        if (btn) setPhase(parseInt(btn.dataset.phase, 10));
      });
    }

    const compareWrap = $('#scCompare');
    if (compareWrap) {
      compareWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sc-compare-btn');
        if (btn) setPhase(parseInt(btn.dataset.compare, 10));
      });
    }
    const phaseToggle = $('#scPhaseToggle');
    if (phaseToggle) {
      phaseToggle.addEventListener('click', function () {
        setPhase(city.phase === 0 ? 5 : 0);
      });
    }

    const toggleWrap = $('#scToggles');
    if (toggleWrap) {
      toggleWrap.innerHTML = SC_CHIPS.map(c =>
        '<button type="button" class="sc-toggle" data-chip="' + c.id + '" aria-pressed="false">' +
          '<span class="sc-toggle-ico" aria-hidden="true">' + c.icon + '</span>' +
          '<span class="sc-toggle-txt"><strong>' + c.name + '</strong><small>' + c.sub + '</small></span>' +
          '<span class="sc-toggle-mark" aria-hidden="true">+</span>' +
        '</button>'
      ).join('');
      toggleWrap.addEventListener('click', function (e) {
        const btn = e.target.closest('.sc-toggle');
        if (!btn) return;
        const id = btn.dataset.chip;
        if (city.toggles.has(id)) city.toggles.delete(id);
        else city.toggles.add(id);
        renderCity(false);
      });
    }

    const range = $('#phaseRange');
    if (range) {
      range.addEventListener('input', function () {
        setPhase(parseInt(range.value, 10));
      });
    }
  }

  function setPhase(p) {
    p = Math.max(0, Math.min(5, p || 0));
    const changed = p !== city.phase;
    city.phase = p;
    city.toggles = new Set(SC_PRESETS[p] || []);
    renderCity(changed);
  }

  function computeScores() {
    const base = Object.assign({}, SC_BASE[city.phase]);
    city.toggles.forEach(function (id) {
      const d = SC_DELTAS[id];
      if (!d) return;
      SC_DIMS.forEach(function (k) { base[k] += d[k]; });
    });
    SC_DIMS.forEach(function (k) { base[k] = Math.max(0, Math.min(100, base[k])); });
    base.overall = Math.round((base.move + base.econ + base.eco + base.link) / 4);
    return base;
  }

  function verdictFor(overall) {
    if (overall <= 39) return '🌱 출발선 — 이동·일자리 기반이 아직 부족한 상태예요.';
    if (overall <= 54) return '🌿 성장의 씨앗 — 철도·공항 기반이 하나둘 갖춰지는 중이에요.';
    if (overall <= 74) return '🏙️ 균형 성장 — 이동·경제·환경이 함께 자라는 중이에요.';
    if (overall <= 88) return '✈️ 국제공항 도시 — 공항·산업·생활 인프라가 함께 자라는 중이에요.';
    return '✨ 동북아 통합 공항도시 — 만세구가 서울–경기 서부의 새로운 중심이에요.';
  }

  function renderCity(flash) {
    const p = SC_PHASES[city.phase];
    const chips = Array.from(city.toggles);

    $$('#phaseBtns .sc-phase').forEach(function (b) {
      const on = parseInt(b.dataset.phase, 10) === city.phase;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $$('#scCompare .sc-compare-btn').forEach(function (b) {
      b.setAttribute('aria-pressed', String(parseInt(b.dataset.compare, 10) === city.phase));
    });
    const range = $('#phaseRange');
    if (range) {
      if (parseInt(range.value, 10) !== city.phase) range.value = String(city.phase);
      range.setAttribute('aria-valuetext', city.phase + '단계 ' + p.name);
    }
    $$('#phaseTicks span').forEach((el, i) => el.classList.toggle('on', i === city.phase));

    // 단계 설명
    const badge = $('#scStageBadge');
    if (badge) {
      badge.textContent = p.badge;
      badge.classList.toggle('virtual', p.virtual);
    }
    const title = $('#scStageTitle');
    if (title) title.textContent = p.title;
    const desc = $('#scStageDesc');
    if (desc) desc.textContent = p.desc;
    const points = $('#scStagePoints');
    if (points) points.innerHTML = p.points.map(t => '<li>' + t + '</li>').join('');
    const pill = $('#scPhasePill');
    if (pill) pill.textContent = p.pill;
    const phaseHint = $('#scPhaseHint');
    if (phaseHint) phaseHint.textContent = PHASE_HINTS[city.phase] || PHASE_HINTS[0];
    const phaseToggleBtn = $('#scPhaseToggle');
    if (phaseToggleBtn) {
      phaseToggleBtn.innerHTML = city.phase === 0
        ? '<span aria-hidden="true">↔</span> 5단계 공항도시 보기'
        : (city.phase === 5 ? '<span aria-hidden="true">↔</span> 0단계 현재 보기' : '<span aria-hidden="true">↔</span> 0↔5 전/후 비교');
      phaseToggleBtn.setAttribute('aria-pressed', String(city.phase === 0 || city.phase === 5));
    }

    // 3D 다이오라마 싱크: 현재 단계·도시 타일 상태를 dataset과 3D 엔진에 전달
    const mapWrap = $('#scMapWrap');
    if (mapWrap) {
      mapWrap.dataset.phase = String(city.phase);
      mapWrap.dataset.chips = chips.join(',');
    }
    if (window.HwaseongSim3D && typeof window.HwaseongSim3D.update === 'function') {
      window.HwaseongSim3D.update(city.phase, chips);
    }

    // 토글 상태
    $$('#scToggles .sc-toggle').forEach(function (b) {
      const on = city.toggles.has(b.dataset.chip);
      b.setAttribute('aria-pressed', String(on));
      const mark = b.querySelector('.sc-toggle-mark');
      if (mark) mark.textContent = on ? '✓' : '+';
    });

    // 범례
    const lifestyleOn = city.toggles.has('mall') || city.toggles.has('hotel') || city.toggles.has('hospital') || city.toggles.has('mart');
    const active = {
      rail: city.phase >= 1,
      town: city.phase >= 1,
      airport: city.phase >= 2,
      skyline: city.phase >= 5,
      eco: city.toggles.has('eco'),
      hub: city.toggles.has('hub'),
      culture: city.toggles.has('culture'),
      gtx: city.toggles.has('gtx'),
      lifestyle: lifestyleOn,
      auto: city.toggles.has('auto')
    };
    $$('#scLegend span').forEach(function (el) {
      el.classList.toggle('on', !!active[el.dataset.leg]);
    });

    // 대시보드
    const sc = computeScores();
    const overallEl = $('#scOverall');
    if (overallEl) overallEl.textContent = String(sc.overall);
    const ring = $('#scRingFg');
    if (ring) ring.style.strokeDashoffset = (RING_C * (1 - sc.overall / 100)).toFixed(2);
    const verdict = $('#scVerdict');
    if (verdict) verdict.textContent = verdictFor(sc.overall);
    SC_DIMS.forEach(function (k) {
      const val = $('#scVal' + SC_DIM_IDS[k]);
      if (val) val.textContent = String(sc[k]);
      const bar = $('#scBar' + SC_DIM_IDS[k]);
      if (bar) bar.style.width = sc[k] + '%';
    });

    if (flash) {
      const wrap = $('#scMapWrap');
      if (wrap) {
        wrap.classList.remove('flash');
        // reflow 후 다시 추가해 반짝임 재생
        void wrap.offsetWidth;
        wrap.classList.add('flash');
        window.clearTimeout(renderCity._flashTimer);
        renderCity._flashTimer = window.setTimeout(function () {
          wrap.classList.remove('flash');
        }, 700);
      }
    }
  }

  /* ═══════════════════════════════════════════════════════════════════
     INIT
     ═══════════════════════════════════════════════════════════════════ */
  function init() {
    // Trip
    if ($('#tripSim')) {
      buildTripControls();
      buildTripCities();
      renderTrip();
      startPlaneLoop();
      let resizeTimer = null;
      window.addEventListener('resize', function () {
        window.clearTimeout(resizeTimer);
        resizeTimer = window.setTimeout(function () { renderTimeline(getTripState()); }, 160);
      }, { passive: true });
    }

    // SimCity
    if ($('#citySim')) {
      buildCityControls();
      renderCity(false);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
