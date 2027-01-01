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

  // 도로 거리·시간: 주요 도로 기준 대략적 추정치 (km / 분)
  const CITIES = [
    { id: 'hw-nam',    name: '화성(향남·봉담)', mapLabel: '향남·봉담', x: 204, y: 168, lx: 204, ly: 192, anchor: 'middle', kmICN: 68, minICN: 72, kmHWA: 32, minHWA: 38 },
    { id: 'hw-dong',   name: '화성(동탄)',      mapLabel: '동탄',      x: 310, y: 156, lx: 320, ly: 152, anchor: 'start',  kmICN: 82, minICN: 88, kmHWA: 46, minHWA: 52 },
    { id: 'suwon',     name: '수원',           mapLabel: '수원',      x: 266, y: 112, lx: 276, ly: 108, anchor: 'start',  kmICN: 72, minICN: 78, kmHWA: 40, minHWA: 46 },
    { id: 'osan',      name: '오산',           mapLabel: '오산',      x: 306, y: 206, lx: 316, ly: 202, anchor: 'start',  kmICN: 78, minICN: 82, kmHWA: 34, minHWA: 40 },
    { id: 'pyeongtaek',name: '평택',           mapLabel: '평택',      x: 382, y: 224, lx: 392, ly: 220, anchor: 'start',  kmICN: 98, minICN: 96, kmHWA: 32, minHWA: 36 },
    { id: 'yongin',    name: '용인',           mapLabel: '용인',      x: 366, y: 112, lx: 376, ly: 108, anchor: 'start',  kmICN: 92, minICN: 94, kmHWA: 54, minHWA: 58 },
    { id: 'seongnam',  name: '성남(판교)',      mapLabel: '판교',      x: 352, y: 60,  lx: 352, ly: 42,  anchor: 'middle', kmICN: 94, minICN: 98, kmHWA: 62, minHWA: 66 },
    { id: 'anyang',    name: '안양',           mapLabel: '안양',      x: 222, y: 46,  lx: 232, ly: 42,  anchor: 'start',  kmICN: 68, minICN: 74, kmHWA: 52, minHWA: 56 },
    { id: 'ansan',     name: '안산',           mapLabel: '안산',      x: 166, y: 108, lx: 176, ly: 104, anchor: 'start',  kmICN: 52, minICN: 54, kmHWA: 34, minHWA: 38 }
  ];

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

  const ICN = { x: 64, y: 86 };
  const HWA = { x: 104, y: 232 };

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
      obs.push({ x: cx, y: c.ly - 5, hw: w / 2 + 4, hh: 10 });
    });
    // 인천국제공항 노드 + 라벨
    obs.push({ x: ICN.x, y: ICN.y, hw: 14, hh: 14 });
    const icnW = textWidthSvg('인천국제공항', 16);
    obs.push({ x: 24 + icnW / 2, y: 45, hw: icnW / 2 + 4, hh: 10 });
    // 화옹지구 노드 + 두 줄 라벨(아래쪽 중앙)
    obs.push({ x: HWA.x, y: HWA.y, hw: 15, hh: 15 });
    const hwW = Math.max(textWidthSvg('화옹지구', 18), textWidthSvg('경기국제공항(가상)', 12.5));
    obs.push({ x: HWA.x, y: 273, hw: hwW / 2 + 4, hh: 21 });
    return obs;
  }

  function boxClearance(b, o) {
    const gx = Math.abs(b.x - o.x) - (b.hw + o.hw);
    const gy = Math.abs(b.y - o.y) - (b.hh + o.hh);
    return Math.max(gx, gy);
  }

  function placeRouteLabelAuto(el, pathEl, len, ctrl, text, obstacles) {
    if (!el) return;
    const halfW = textWidthSvg(text, 16) / 2;
    const halfH = 9;
    const ox0 = ctrl.cx - ctrl.mx, oy0 = ctrl.cy - ctrl.my;
    const ol = Math.hypot(ox0, oy0) || 1;
    const ux = ox0 / ol, uy = oy0 / ol;
    let best = null;
    const sides = [1, -1];
    const dists = [13, 20, 28, 36];
    for (let k = 0; k < sides.length; k++) {
      for (let d = 0; d < dists.length; d++) {
        const off = dists[d] * sides[k];
        for (let t = 0.15; t <= 0.88; t += 0.025) {
          const p = pathEl.getPointAtLength(len * t);
          const cand = { x: p.x + ux * off, y: p.y + uy * off, hw: halfW, hh: halfH };
          let clearance = 999;
          for (let i = 0; i < obstacles.length; i++) {
            const c = boxClearance(cand, obstacles[i]);
            if (c < clearance) clearance = c;
          }
          // 지도 밖으로 나가면 제외
          if (cand.x - halfW < 6 || cand.x + halfW > 434 || cand.y - halfH < 6 || cand.y + halfH > 294) {
            clearance -= 200;
          }
          // 가장자리보다 가운데 부근을 약간 선호
          clearance -= Math.abs(t - 0.5) * 9;
          if (!best || clearance > best.clearance) {
            best = { x: cand.x, y: cand.y, hw: halfW, hh: halfH, clearance: clearance };
          }
        }
      }
    }
    if (!best) return;
    el.setAttribute('x', best.x.toFixed(1));
    el.setAttribute('y', (best.y + 5.5).toFixed(1));
    el.textContent = text;
    obstacles.push({ x: best.x, y: best.y, hw: best.hw + 3, hh: best.hh + 3 });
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

    // 경로 라벨: 도시·공항 라벨과 겹치지 않는 위치를 자동 선택
    if (!trip.obstacles) trip.obstacles = buildTripObstacles();
    placeRouteLabelAuto($('#tripLabelIcn'), pathIcn, lenIcn, dIcn, '약 ' + city.minICN + '분', trip.obstacles);
    placeRouteLabelAuto($('#tripLabelHwa'), pathHwa, lenHwa, dHwa, '약 ' + city.minHWA + '분', trip.obstacles);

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
      id: 0, name: '현재', sub: '2027 · 출발점', pill: '0단계 · 현재 (2027)',
      badge: '현재 (2027)', virtual: false,
      title: '0단계 · 현재의 화성 서부',
      desc: '서해안 화옹지구는 농어촌·간척지 중심의 조용한 지역입니다. 공항이 없어 주민들은 인천국제공항까지 장거리 이동이 필요합니다.',
      points: ['농어촌·간척지 중심', '인천공항까지 장거리 이동', '광역철도·공항 인프라 부족']
    },
    {
      id: 1, name: '광역철도 연결', sub: '봉담 ↔ 화옹', pill: '1단계 · 광역철도 연결 (가상)',
      badge: '가상 시나리오', virtual: true,
      title: '1단계 · 광역철도 연결',
      desc: '봉담역에서 화옹지구로 이어지는 광역철도 축이 열립니다. 서울·수원·봉담 방향 접근성이 좋아지고 역세권이 형성되기 시작합니다.',
      points: ['봉담역(연장) ↔ 화옹지구 철도 축', '역세권 형성·통근 여건 개선', '공항·산업단지의 기반 마련']
    },
    {
      id: 2, name: '공항 개항', sub: '활주로 · 터미널', pill: '2단계 · 공항 개항 (가상)',
      badge: '가상 시나리오', virtual: true,
      title: '2단계 · 공항 개항',
      desc: '활주로·여객터미널·항공화물 물류단지가 문을 엽니다. 화성·수원·오산·평택 주민은 30~60분대에 공항에 닿는 경험을 하게 됩니다.',
      points: ['활주로·여객터미널 가동', '항공화물 물류단지', '서남부 권역 출국 접근성 도약']
    },
    {
      id: 3, name: '통합 경제권', sub: '서울–경기 통합', pill: '3단계 · 통합 경제권 (가상)',
      badge: '가상 시나리오', virtual: true,
      title: '3단계 · 서울–경기 통합 경제권',
      desc: '첨단산업 클러스터, 친환경 배후도시, 소음완충 녹지, 복합문화지구가 어우러진 자족형 도시가 완성됩니다.',
      points: ['첨단산업 클러스터·배후도시', '소음완충 녹지·생태공원', '복합문화지구·해양관광']
    }
  ];

  const SC_CHIPS = [
    { id: 'eco',     icon: '🌳', name: '생태완충공원',       sub: '녹지·소음 완충' },
    { id: 'hub',     icon: '🏭', name: '반도체 물류허브',    sub: '첨단산업·화물' },
    { id: 'culture', icon: '⛵', name: '복합문화·해양관광',  sub: '문화·마리나' },
    { id: 'gtx',     icon: '🚄', name: '광역급행철도 직결',  sub: '서울·봉담 직결' }
  ];

  const SC_PRESETS = {
    0: [],
    1: [],
    2: ['eco'],
    3: ['eco', 'hub', 'culture', 'gtx']
  };

  const SC_BASE = {
    0: { move: 22, econ: 18, eco: 74, link: 24 },
    1: { move: 54, econ: 38, eco: 70, link: 46 },
    2: { move: 72, econ: 66, eco: 58, link: 64 },
    3: { move: 86, econ: 84, eco: 80, link: 84 }
  };

  const SC_DELTAS = {
    eco:     { move: 0,  econ: 2,  eco: 14, link: 0 },
    hub:     { move: 3,  econ: 13, eco: -6, link: 5 },
    culture: { move: 2,  econ: 9,  eco: 3,  link: 4 },
    gtx:     { move: 12, econ: 5,  eco: 4,  link: 14 }
  };

  const SC_DIMS = ['move', 'econ', 'eco', 'link'];
  const SC_DIM_IDS = { move: 'Move', econ: 'Econ', eco: 'Eco', link: 'Link' };
  const RING_C = 2 * Math.PI * 29; // r=29

  const city = {
    phase: 0,
    toggles: new Set(SC_PRESETS[0])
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
    p = Math.max(0, Math.min(3, p || 0));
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
    if (overall <= 59) return '🌿 성장의 씨앗 — 철도·공항 기반이 하나둘 갖춰지는 중이에요.';
    if (overall <= 79) return '🏙️ 균형 성장 — 이동·경제·환경이 함께 자라는 중이에요.';
    return '✨ 통합 경제권 — 서울–경기 서부의 새로운 중심이에요.';
  }

  function renderCity(flash) {
    const p = SC_PHASES[city.phase];
    const chips = Array.from(city.toggles);

    $$('#phaseBtns .sc-phase').forEach(function (b) {
      const on = parseInt(b.dataset.phase, 10) === city.phase;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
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
    const active = {
      rail: city.phase >= 1,
      town: city.phase >= 1,
      airport: city.phase >= 2,
      skyline: city.phase >= 3,
      eco: city.toggles.has('eco'),
      hub: city.toggles.has('hub'),
      culture: city.toggles.has('culture'),
      gtx: city.toggles.has('gtx')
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
