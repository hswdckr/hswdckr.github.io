/* ═══════════════════════════════════════════════════════════════
   HSWDC — 만세구 비전 대시보드 (manse-vision.js)
   · 4개 구 비교: 공식 통계 바 탭 + 시나리오 토글 + Chart.js 레이더
     (Chart.js CDN 실패 시 자체 SVG 레이더 폴백)
   · 기아 × 동북아 물류 시너지 다이어그램 (노드·모드 인터랙션)
   · 근거 자료 분류 필터
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var REDUCE_MOTION = false;
  try {
    REDUCE_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch (e) { /* noop */ }

  /* ───────────────────────── 데이터 ───────────────────────── */

  var REGIONS = [
    { key: 'manse',      name: '만세구', color: '#e3c57a' },
    { key: 'hyohaeng',   name: '효행구', color: '#34d399' },
    { key: 'byeongjeom', name: '병점구', color: '#60a5fa' },
    { key: 'dongtan',    name: '동탄구', color: '#a78bfa' }
  ];

  var AXES = [
    { key: 'traffic',   label: '교통 접근성' },
    { key: 'jobs',      label: '일자리·산단' },
    { key: 'edu',       label: '국제 교육' },
    { key: 'medical',   label: '의료·생활' },
    { key: 'logistics', label: '글로벌 물류' },
    { key: 'balance',   label: '균형지수' }
  ];

  /* 개념 지수(0~100) — 공식 통계 아님. 편집부 시나리오. */
  var SCORES = {
    now: {
      manse:      [34, 46, 18, 36, 30, 32],
      hyohaeng:   [58, 44, 70, 44, 34, 56],
      byeongjeom: [66, 52, 38, 52, 38, 52],
      dongtan:    [92, 95, 62, 88, 44, 86]
    },
    future: {
      manse:      [86, 84, 82, 82, 90, 88],
      hyohaeng:   [72, 58, 78, 66, 55, 68],
      byeongjeom: [78, 64, 52, 64, 58, 64],
      dongtan:    [95, 97, 76, 96, 68, 90]
    }
  };

  /* 공식·검증 통계: 2025.12 행안부 주민등록 / 연합뉴스 2026.01.20 */
  var METRICS = {
    pop: {
      values: { manse: 235486, hyohaeng: 159021, byeongjeom: 172909, dongtan: 422553 },
      fmt: function (v) { return Math.round(v).toLocaleString('ko-KR') + '명'; }
    },
    area: {
      values: { manse: 465.58, hyohaeng: 153.48, byeongjeom: 24.30, dongtan: 56.32 },
      fmt: function (v) { return v.toFixed(2) + '㎢'; }
    },
    density: {
      /* 인구 ÷ 면적 단순 계산 (명/㎢) */
      values: { manse: 506, hyohaeng: 1036, byeongjeom: 7116, dongtan: 7503 },
      fmt: function (v) { return Math.round(v).toLocaleString('ko-KR') + '명/㎢'; }
    }
  };

  /* 시너지 다이어그램 */
  var EDGES = {
    kia_hub: ['kia', 'hub'],
    hub_china: ['hub', 'china'],
    hub_incheon: ['hub', 'incheon'],
    kia_port: ['kia', 'port'],
    port_hub: ['port', 'hub'],
    rail_hub: ['rail', 'hub'],
    rail_port: ['rail', 'port']
  };

  var DETAILS = {
    hub: {
      icon: '✈️',
      title: '화옹지구 항공물류 허브 (구상)',
      short: '경기국제공항 예비 후보지 · 화옹지구',
      desc: '경기도가 검토 중인 경기국제공항의 3개 예비 후보지 중 하나가 화성시 화성호 간척지(화옹지구)입니다. 부지 약 270만㎡, 활주로 3,200m 1본이 기본 전제입니다.',
      bullets: [
        '<b>2026.12.28</b> 국토교통부 제7차 공항개발 종합계획에 ‘경기국제공항’이 단독 건의 사업으로 명시 — 장래 수도권 항공수요·공역·지역 간 협의·주민 수용성을 <b>종합 검토</b>',
        '경기도 자체 연구용역(2024.11): 후보지 3곳 모두 <b>B/C 1.0 이상</b>. 경기도시공사 용역(통합 전제)에서는 B/C 2.36·취업유발 4만 8,453명',
        '경기도 ‘후보지 분석 및 배후지 개발전략’ 용역은 <b>2027년 2월</b> 마무리 예정',
        '개항 시점·총사업비는 <b>아직 확정되지 않음</b> — 국가 사전타당성 조사와 지역 협의가 남아 있음'
      ],
      ref: '출처 · 국토교통부 제7차 공항개발 종합계획(2026.12.28) · 경기도(2024.11) · 데일리안 2026.12.30 · 이코노미세계 2026.12.14'
    },
    kia: {
      icon: '🚗',
      title: '기아 오토랜드 화성',
      short: '만세구 우정읍 · EV·PBV 거점',
      desc: '1989년 준공, 약 100만평(여의도 1.3배)의 기아 최대 생산공장. 2025년 PBV 전용 EVO Plant East를 준공하며 전동화 시대의 거점이 되었습니다.',
      bullets: [
        'EVO Plant East: PV5 <b>연 10만 대</b> 생산 (2025.11.14 준공)',
        'EVO Plant West: PV7·PV9 <b>연 15만 대</b>, 2027년 가동 예정 — 합산 목표 <b>연 25만 대</b>, 투자 약 4조 원',
        '2026.9.8 ‘PBV 생산 허브 테크데이’: EVO Plant <b>연간 20만 대</b> 생산 역량 발표',
        'AutoLand 화성 연간 생산능력 <b>53만 대</b>(2024 기아 지속가능경영보고서) · 국민연금 가입 근로자 11,423명(2026.11)'
      ],
      ref: '출처 · 현대자동차그룹 뉴스룸 2025.11.14 · 경기도 2025.11.14 · 연합뉴스 2026.09.09 · 기아 지속가능경영보고서 2024'
    },
    china: {
      icon: '🌏',
      title: '동북아 시장 (중국·일본·동남아)',
      short: '항공화물·여객 수요',
      desc: '경기도는 화성 후보지의 배후산업을 모빌리티 중심으로 특화하는 구상을 제시했습니다. 항공화물은 화성·평택·이천 등 경기남부 첨단산업의 수출 경쟁력과 직결됩니다.',
      bullets: [
        '2023년 경기도 항공화물: 전국 <b>중량의 28%, 금액의 36%</b>',
        '경기도민 평균 국제공항 접근시간 <b>1시간 22분</b> (서울 40분, 인천 38분)',
        '경기도 연구용역 수요예측: 2065년 여객 약 <b>1,700만 명대</b>, 화물 35만 t 이상 (2035년 개항 전제)'
      ],
      ref: '출처 · 이코노미세계 2026.12.14 · 경기도 연구용역 2024'
    },
    incheon: {
      icon: '✈️',
      title: '인천국제공항 쌍허브 연계 (구상)',
      short: '투트랙 운영 구상 · 중복투자 우려도',
      desc: '경기도는 인천공항의 장래 수요 포화에 대비해 경기국제공항과 투트랙으로 운영하는 ‘쌍허브’ 구상을 제시했습니다. 다만 인천공항 5단계 확장과의 중복 투자 우려도 함께 제기됩니다.',
      bullets: [
        '경기도는 인천공항 장래 여객 수요가 처리능력을 웃돌 수 있다는 전망을 근거로 제시',
        '국토부는 제7차 종합계획에서 ‘수도권 항공수요·공역 상황’을 종합 검토 과제로 명시 — <b>아직 승인·예산 배정이 아님</b>',
        '반대 측 우려: 인천공항 5단계 사업과의 중복 투자 가능성'
      ],
      ref: '출처 · OBC 더원방송 2026.10.21 · 인천투데이 2024.06.08 · 데일리안 2026.12.30'
    },
    port: {
      icon: '🚢',
      title: '평택·당진항',
      short: '기아 화성공장 직수출 항만',
      desc: '기아 오토랜드 화성은 평택항을 통해 완성차를 전 세계로 직수출합니다. 항공과 해상이 함께 갖춰지면 ‘해공 복합물류’가 가능해집니다.',
      bullets: [
        '기아 화성공장: <b>평택항을 통한 직수출 체계</b> 운영 (디지털화성시문화대전)',
        '서해선·평택~포승 철도 등 서해안 산업벨트 물류 인프라와 연계',
        '항만+공항+철도·도로 결합을 ‘트라이포트’로 부르는 구상 (화서협 비전·개념)'
      ],
      ref: '출처 · 디지털화성시문화대전 · 화서협 비전(개념)'
    },
    rail: {
      icon: '🚆',
      title: '철도·도로 교통망',
      short: '서해선 개통(2024.11) · 고속도로',
      desc: '2024년 11월 2일 서해선 복선전철(홍성~송산)이 개통하며 철도가 없던 화성 서부에 향남·화성시청·서화성 3개 역이 생겼습니다.',
      bullets: [
        '서해선: 향남·화성시청·서화성역 (화성 구간 <b>28km</b>), <b>2024.11.2 개통</b>',
        '신안산선 향남 연장: <b>2028년 목표</b>, 중앙투자심사 완료',
        '평택파주고속도로·서해안고속도로, 서해선 KTX 연결 추진'
      ],
      ref: '출처 · 경기신문 2024.09.30 · 화성특례시 철도사업 추진현황 2024.10'
    }
  };

  /* ───────────────────────── 유틸 ───────────────────────── */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function rgba(hex, a) {
    var h = String(hex).replace('#', '');
    var r = parseInt(h.substring(0, 2), 16);
    var g = parseInt(h.substring(2, 4), 16);
    var b = parseInt(h.substring(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }

  function tweenNumber(el, from, to, suffix, duration) {
    if (!el) return;
    if (REDUCE_MOTION || duration === 0 || from === to) {
      el.textContent = to + suffix;
      return;
    }
    var start = null;
    function step(ts) {
      if (start === null) start = ts;
      var p = Math.min((ts - start) / duration, 1);
      var e = 1 - Math.pow(1 - p, 4);
      el.textContent = Math.round(from + (to - from) * e) + suffix;
      if (p < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  function mean(arr) {
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i];
    return s / arr.length;
  }

  /* ───────────────────── 1) 공식 통계 바 탭 ───────────────────── */

  function initMetricTabs() {
    var tabs = $all('.mv-tab[data-metric]');
    var bars = $('#mvBars');
    if (!tabs.length || !bars) return;

    function render(metricKey) {
      var m = METRICS[metricKey];
      if (!m) return;
      var max = 0;
      Object.keys(m.values).forEach(function (k) { if (m.values[k] > max) max = m.values[k]; });
      $all('.mv-bar-row', bars).forEach(function (row) {
        var key = row.getAttribute('data-key');
        var v = m.values[key];
        if (v === undefined) return;
        var fill = $('.mv-bar-fill', row);
        var val = $('.mv-bar-val', row);
        var pct = Math.max(3, (v / max) * 100);
        if (fill) fill.style.width = pct.toFixed(1) + '%';
        if (val) val.textContent = m.fmt(v);
      });
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) { t.setAttribute('aria-selected', t === tab ? 'true' : 'false'); });
        render(tab.getAttribute('data-metric'));
      });
    });
  }

  /* ───────────────────── 2) 시나리오 토글 + 레이더 ───────────────────── */

  var scenario = 'now';
  var focusKey = null;
  var chart = null;
  var briefCurrent = { avg: null, gap: null, tra: null, log: null };
  var BRIEF_IDS = {
    avg: 'mvBriefAvgTo',
    gap: 'mvBriefGapTo',
    tra: 'mvBriefTraTo',
    log: 'mvBriefLogTo'
  };
  var BRIEF_FROM_IDS = {
    avg: 'mvBriefAvgFrom',
    gap: 'mvBriefGapFrom',
    tra: 'mvBriefTraFrom',
    log: 'mvBriefLogFrom'
  };

  function scenarioStats(state) {
    var s = SCORES[state];
    return {
      avg: Math.round(mean(s.manse)),
      gap: Math.round(mean(s.dongtan) - mean(s.manse)),
      tra: s.manse[0],
      log: s.manse[4]
    };
  }

  function buildDatasets(state, focus) {
    return REGIONS.map(function (r) {
      var isManse = r.key === 'manse';
      var isFocus = !focus || focus === r.key;
      var vals = SCORES[state][r.key];
      var emphasize = isManse || focus === r.key;
      var alpha = isFocus ? 1 : 0.24;
      return {
        label: r.name,
        data: vals.slice(),
        borderColor: rgba(r.color, alpha),
        backgroundColor: rgba(r.color, emphasize && isFocus ? 0.20 : 0.05),
        borderWidth: emphasize ? 3 : (isFocus ? 2 : 1.4),
        pointBackgroundColor: rgba(r.color, alpha),
        pointBorderColor: '#06142a',
        pointBorderWidth: 1.5,
        pointRadius: emphasize ? 4.5 : (isFocus ? 3.2 : 2),
        pointHoverRadius: 6,
        fill: emphasize && isFocus
      };
    });
  }

  function renderFallbackRadar(state, focus) {
    var host = document.getElementById('mvRadarFallback');
    if (!host) return;
    var W = 560, H = 470, cx = 280, cy = 228, R = 148;
    var n = AXES.length;

    function pt(i, v) {
      var a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      return [cx + R * (v / 100) * Math.cos(a), cy + R * (v / 100) * Math.sin(a)];
    }

    var out = '<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="개념 지수 레이더 차트(폴백)">';
    [20, 40, 60, 80, 100].forEach(function (ring) {
      var p = [];
      for (var i = 0; i < n; i++) { var q = pt(i, ring); p.push(q[0].toFixed(1) + ',' + q[1].toFixed(1)); }
      out += '<polygon points="' + p.join(' ') + '" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1"></polygon>';
    });
    for (var i = 0; i < n; i++) {
      var q2 = pt(i, 100);
      out += '<line x1="' + cx + '" y1="' + cy + '" x2="' + q2[0].toFixed(1) + '" y2="' + q2[1].toFixed(1) + '" stroke="rgba(255,255,255,0.10)" stroke-width="1"></line>';
      var lp = pt(i, 124);
      var dx = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n);
      var anchor = dx > 0.3 ? 'start' : (dx < -0.3 ? 'end' : 'middle');
      out += '<text x="' + lp[0].toFixed(1) + '" y="' + (lp[1] + 4).toFixed(1) + '" fill="rgba(234,241,251,0.84)" font-size="12.5" font-weight="600" font-family="Noto Sans KR, sans-serif" text-anchor="' + anchor + '">' + AXES[i].label + '</text>';
    }
    REGIONS.forEach(function (r) {
      var vals = SCORES[state][r.key];
      var isFocus = !focus || focus === r.key;
      var emphasize = r.key === 'manse' || focus === r.key;
      var op = isFocus ? 1 : 0.28;
      var p = [];
      for (var j = 0; j < n; j++) { var a = pt(j, vals[j]); p.push(a[0].toFixed(1) + ',' + a[1].toFixed(1)); }
      out += '<polygon points="' + p.join(' ') + '" fill="' + rgba(r.color, emphasize && isFocus ? 0.20 : 0.04) + '" stroke="' + rgba(r.color, op) + '" stroke-width="' + (emphasize ? 3 : 2) + '"></polygon>';
      for (var k = 0; k < n; k++) {
        var d = pt(k, vals[k]);
        out += '<circle cx="' + d[0].toFixed(1) + '" cy="' + d[1].toFixed(1) + '" r="' + (emphasize ? 3.6 : 2.4) + '" fill="' + rgba(r.color, op) + '"></circle>';
      }
    });
    /* 범례 */
    REGIONS.forEach(function (r, idx) {
      var lx = 20 + idx * 132;
      out += '<circle cx="' + (lx + 8) + '" cy="452" r="5" fill="' + r.color + '"></circle>';
      out += '<text x="' + (lx + 20) + '" y="456" fill="rgba(234,241,251,0.86)" font-size="12.5" font-weight="600" font-family="Noto Sans KR, sans-serif">' + r.name + '</text>';
    });
    out += '</svg>';
    host.innerHTML = out;
  }

  function initRadar() {
    var canvas = document.getElementById('mvRadar');
    var card = document.getElementById('mvRadarCard');
    if (!canvas || !card) return;

    var hasChart = typeof window.Chart === 'function';

    if (!hasChart) {
      card.classList.add('is-fallback');
      renderFallbackRadar(scenario, focusKey);
      return;
    }

    try {
      var ctx = canvas.getContext('2d');
      var small = window.innerWidth < 600;
      chart = new window.Chart(ctx, {
        type: 'radar',
        data: {
          labels: AXES.map(function (a) { return a.label; }),
          datasets: buildDatasets(scenario, focusKey)
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          animation: REDUCE_MOTION ? false : { duration: 750, easing: 'easeOutQuart' },
          scales: {
            r: {
              min: 0,
              max: 100,
              beginAtZero: true,
              angleLines: { color: 'rgba(255,255,255,0.10)' },
              grid: { color: 'rgba(255,255,255,0.10)', circular: false },
              pointLabels: {
                color: 'rgba(234,241,251,0.84)',
                font: { size: small ? 10.5 : 12.5, family: "'Noto Sans KR', sans-serif", weight: '600' }
              },
              ticks: {
                stepSize: 20,
                color: 'rgba(234,241,251,0.36)',
                backdropColor: 'transparent',
                font: { size: 10 }
              }
            }
          },
          interaction: { mode: 'nearest', intersect: false },
          plugins: {
            legend: {
              position: 'bottom',
              onClick: function (evt, item) {
                var found = null;
                REGIONS.forEach(function (r) { if (r.name === item.text) found = r.key; });
                if (found) setFocus(focusKey === found ? null : found);
              },
              onHover: function (evt, item) {
                evt.native.target.style.cursor = item ? 'pointer' : 'default';
              },
              labels: {
                color: 'rgba(234,241,251,0.86)',
                usePointStyle: true,
                pointStyle: 'circle',
                boxWidth: 8,
                boxHeight: 8,
                padding: 14,
                font: { size: small ? 11.5 : 12.5, family: "'Noto Sans KR', sans-serif", weight: '600' }
              }
            },
            tooltip: {
              backgroundColor: 'rgba(6,20,42,0.96)',
              borderColor: 'rgba(227,197,122,0.55)',
              borderWidth: 1,
              padding: 10,
              titleFont: { family: "'Noto Sans KR', sans-serif", size: 12.5 },
              bodyFont: { family: "'Noto Sans KR', sans-serif", size: 12.5 },
              callbacks: {
                label: function (c) {
                  return c.dataset.label + ': ' + c.parsed.r + '점 (개념 지수)';
                }
              }
            }
          }
        }
      });
    } catch (err) {
      chart = null;
      card.classList.add('is-fallback');
      renderFallbackRadar(scenario, focusKey);
    }
  }

  function updateRadar() {
    if (chart) {
      chart.data.datasets = buildDatasets(scenario, focusKey);
      chart.update();
    } else {
      renderFallbackRadar(scenario, focusKey);
    }
  }

  function setFocus(key) {
    focusKey = key;
    $all('.mv-region').forEach(function (c) {
      var on = c.getAttribute('data-region') === focusKey;
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    updateRadar();
  }

  function applyScenario(state, animate) {
    scenario = state === 'future' ? 'future' : 'now';
    var section = document.getElementById('compare');
    var toggle = document.getElementById('mvToggle');
    var status = document.getElementById('mvScenarioStatus');
    if (section) section.setAttribute('data-scenario', scenario);
    if (toggle) toggle.setAttribute('data-state', scenario);

    $all('button[data-scenario]', toggle || document).forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-scenario') === scenario ? 'true' : 'false');
    });

    if (status) {
      status.classList.toggle('is-future', scenario === 'future');
      var txt = status.querySelector('span');
      if (txt) {
        txt.textContent = scenario === 'future'
          ? '표시 중: 공항·인프라 완성 시나리오(2045) 개념 지수'
          : '표시 중: 현재(2027) 개념 지수';
      }
    }

    var statsNow = scenarioStats('now');
    var statsFuture = scenarioStats('future');
    var target = scenario === 'future' ? statsFuture : statsNow;
    Object.keys(BRIEF_IDS).forEach(function (k) {
      var el = document.getElementById(BRIEF_IDS[k]);
      var fromEl = document.getElementById(BRIEF_FROM_IDS[k]);
      if (fromEl) fromEl.textContent = statsNow[k] + '점';
      if (!el) return;
      var prev = briefCurrent[k];
      if (prev === null) prev = statsNow[k];
      tweenNumber(el, prev, target[k], '점', animate ? 650 : 0);
      briefCurrent[k] = target[k];
    });

    updateRadar();
  }

  function initScenario() {
    var section = document.getElementById('compare');
    var toggle = document.getElementById('mvToggle');
    if (!section || !toggle) return;

    $all('button[data-scenario]', toggle).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var st = btn.getAttribute('data-scenario');
        if (st === scenario) return;
        applyScenario(st, true);
      });
    });

    $all('.mv-region').forEach(function (card) {
      card.addEventListener('click', function () {
        var key = card.getAttribute('data-region');
        setFocus(focusKey === key ? null : key);
      });
    });

    /* 초기 브리핑 값 */
    briefCurrent.avg = null; briefCurrent.gap = null; briefCurrent.tra = null; briefCurrent.log = null;
    applyScenario('now', false);
  }

  /* ───────────────────── 3) 시너지 다이어그램 ───────────────────── */

  function initDiagram() {
    var svg = $('.mv-diagram');
    var detailHost = document.getElementById('mvDiagramDetail');
    if (!svg || !detailHost) return;

    var nodes = $all('.mv-node', svg);
    var edges = $all('.mv-edge', svg);
    var labels = $all('.mv-edge-label', svg);
    var chips = $all('.mv-chip[data-mode]');

    function incident(nodeId) {
      var list = [];
      Object.keys(EDGES).forEach(function (e) {
        if (EDGES[e].indexOf(nodeId) !== -1) list.push(e);
      });
      return list;
    }

    function neighbors(nodeId) {
      var set = [nodeId];
      incident(nodeId).forEach(function (e) {
        EDGES[e].forEach(function (n) { if (set.indexOf(n) === -1) set.push(n); });
      });
      return set;
    }

    function showDetail(nodeId) {
      var d = DETAILS[nodeId];
      if (!d) return;
      var title = $('#mvDetailTitle', detailHost);
      var desc = $('#mvDetailDesc', detailHost);
      var list = $('#mvDetailList', detailHost);
      var ref = $('#mvDetailRef', detailHost);
      if (title) title.innerHTML = d.icon + ' ' + d.title;
      if (desc) desc.textContent = d.desc;
      if (list) {
        list.innerHTML = '';
        d.bullets.forEach(function (b) {
          var li = document.createElement('li');
          li.innerHTML = b;
          list.appendChild(li);
        });
      }
      if (ref) ref.textContent = d.ref;
    }

    function applyFocus(nodeId) {
      var hot = null, hotEdges = null;
      if (nodeId) {
        hot = neighbors(nodeId);
        hotEdges = incident(nodeId);
      }
      nodes.forEach(function (g) {
        var id = g.getAttribute('data-node');
        g.classList.toggle('is-hot', !!nodeId && id === nodeId);
        g.classList.toggle('is-dim', !!nodeId && hot.indexOf(id) === -1);
      });
      function mark(el) {
        var e = el.getAttribute('data-edge');
        if (!nodeId) { el.classList.remove('is-hot', 'is-dim'); return; }
        var isHot = hotEdges.indexOf(e) !== -1;
        el.classList.toggle('is-hot', isHot);
        el.classList.toggle('is-dim', !isHot);
      }
      edges.forEach(mark);
      labels.forEach(mark);
    }

    function setChip(mode) {
      chips.forEach(function (c) {
        var on = c.getAttribute('data-mode') === mode;
        c.classList.toggle('is-active', on);
        c.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }

    function selectNode(nodeId, mode, keepFocus) {
      if (!keepFocus) applyFocus(nodeId);
      showDetail(nodeId);
      setChip(mode || '');
    }

    nodes.forEach(function (g) {
      var id = g.getAttribute('data-node');
      g.addEventListener('click', function () { selectNode(id, ''); });
      g.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
          e.preventDefault();
          selectNode(id, '');
        }
      });
    });

    chips.forEach(function (chip) {
      chip.addEventListener('click', function () {
        var mode = chip.getAttribute('data-mode');
        if (mode === 'all') {
          applyFocus(null);
          showDetail('hub');
          setChip('all');
        } else if (mode === 'kia') {
          selectNode('kia', 'kia');
        } else if (mode === 'air') {
          selectNode('hub', 'air');
        } else if (mode === 'port') {
          selectNode('port', 'port');
        }
      });
    });

    /* 초기 상태: 전체 흐름 + 허브 상세 */
    applyFocus(null);
    showDetail('hub');
    setChip('all');
  }

  /* ───────────────────── 4) 근거 자료 필터 ───────────────────── */

  function initSourceFilter() {
    var filters = $all('.mv-chip[data-filter]');
    var grid = document.getElementById('mvSrcGrid');
    if (!filters.length || !grid) return;
    var cards = $all('.mv-src-card', grid);
    var empty = document.getElementById('mvSrcEmpty');

    filters.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var f = btn.getAttribute('data-filter');
        filters.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        var visible = 0;
        cards.forEach(function (c) {
          var show = f === 'all' || c.getAttribute('data-cat') === f;
          c.classList.toggle('is-hidden', !show);
          if (show) visible++;
        });
        if (empty) empty.classList.toggle('is-visible', visible === 0);
      });
    });
  }

  /* ───────────────────── 초기화 ───────────────────── */

  function init() {
    initMetricTabs();
    initRadar();
    initScenario();
    initDiagram();
    initSourceFilter();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
