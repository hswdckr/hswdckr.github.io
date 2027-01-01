/* ═══════════════════════════════════════════════════════════════════
   HSWDC — Source-verified data charts (Chart.js 4.x)
   Every chart reads real, cited figures only. Each chart card also
   carries a <details> data table, which doubles as a no-JS fallback.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var FONT = "'Noto Sans KR', 'Apple SD Gothic Neo', sans-serif";
  /* Light palette (default) */
  var LIGHT = {
    navy: '#1a3866',
    navyLight: '#4b6a9b',
    gold: '#c8a24a',
    goldDark: '#8a6420',
    blue: '#1e5bb5',
    amber: '#b45309',
    gray: '#64748b',
    pale: '#94a3b8',
    ink: '#1a2332',
    tick: '#475569',
    muted: '#64748b',
    grid: 'rgba(8,27,54,0.07)',
    border: 'rgba(8,27,54,0.14)',
    tooltipBg: 'rgba(8,27,54,0.94)'
  };
  /* Dark palette — deep navy card (#121f38) + gold accent */
  var DARK = {
    navy: '#7aa7e8',
    navyLight: '#a9c1ea',
    gold: '#d9b974',
    goldDark: '#e6c988',
    blue: '#6aa6f0',
    amber: '#f0a35e',
    gray: '#a9b8cf',
    pale: '#7d93b5',
    ink: '#eef2f7',
    tick: '#c3d0e2',
    muted: '#b3c1d6',
    grid: 'rgba(238,242,247,0.11)',
    border: 'rgba(238,242,247,0.24)',
    tooltipBg: 'rgba(11,20,38,0.97)'
  };
  var C = LIGHT;
  function themeMode() {
    return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
  }

  function isSmall() { return window.matchMedia('(max-width: 640px)').matches; }

  function fmtMan(v) {
    if (v === null || v === undefined) return '-';
    return Number(v).toLocaleString('ko-KR') + '만';
  }
  function tickMan(v) {
    var n = Number(v);
    if (n === 0) return '0';
    if (n >= 10000) return (n / 10000).toFixed(1).replace(/\.0$/, '') + '억';
    if (n >= 1000) return (n / 1000).toFixed(1).replace(/\.0$/, '') + '천';
    return String(n);
  }
  function pct(v) { return v + '%'; }
  function min(v) { return v + '분'; }

  function baseOptions(extra) {
    var small = isSmall();
    var o = {
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: Math.min(window.devicePixelRatio || 1, 2),
      interaction: { mode: 'nearest', intersect: false },
      layout: { padding: { top: 4, right: 6, bottom: 0, left: 2 } },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: {
            boxWidth: small ? 9 : 11,
            boxHeight: small ? 9 : 11,
            padding: small ? 7 : 10,
            usePointStyle: true,
            pointStyleWidth: small ? 9 : 11,
            font: { family: FONT, size: small ? 10 : 11.5, weight: '500' },
            color: C.ink
          }
        },
        tooltip: {
          backgroundColor: C.tooltipBg,
          borderColor: C.border,
          borderWidth: 1,
          titleFont: { family: FONT, size: small ? 11 : 12, weight: '700' },
          bodyFont: { family: FONT, size: small ? 11 : 12 },
          padding: 10,
          cornerRadius: 8,
          displayColors: true,
          boxWidth: 9,
          boxHeight: 9
        }
      }
    };
    if (extra) {
      if (extra.scales) {
        Object.keys(extra.scales).forEach(function (k) {
          extra.scales[k].ticks = extra.scales[k].ticks || {};
          extra.scales[k].ticks.font = extra.scales[k].ticks.font || { family: FONT, size: small ? 10 : 11.5 };
          extra.scales[k].ticks.color = extra.scales[k].ticks.color || C.tick;
          extra.scales[k].grid = extra.scales[k].grid || { color: C.grid };
          extra.scales[k].border = extra.scales[k].border || { color: C.border };
        });
        Object.keys(extra.scales).forEach(function (k) {
          if (extra.scales[k].title) {
            extra.scales[k].title.font = { family: FONT, size: small ? 10 : 11, weight: '600' };
            extra.scales[k].title.color = C.muted;
          }
        });
      }
      Object.keys(extra).forEach(function (k) {
        if (k === 'scales' || k === 'plugins') {
          if (k === 'plugins') {
            Object.keys(extra.plugins).forEach(function (p) { o.plugins[p] = extra.plugins[p]; });
          } else {
            o.scales = o.scales || {};
            Object.keys(extra[k]).forEach(function (s) { o.scales[s] = Object.assign(o.scales[s] || {}, extra[k][s]); });
          }
        } else {
          o[k] = extra[k];
        }
      });
    }
    o._small = small;
    return o;
  }

  /* ── Chart definitions ──────────────────────────────────────────── */
  var DEFINITIONS = {

    /* 인천공항 여객 실적·전망 vs 4단계 수용능력 (evidence.html / why.html) */
    'incheon-capacity': function () {
      return {
        type: 'bar',
        data: {
          labels: ['2019', '2023', '2024', '2025', '2026E', '2030', '2033', '2035'],
          datasets: [
            {
              type: 'bar', label: '여객 실적 (2019–2025)',
              data: [7117, 5613, 7116, 7407, null, null, null, null],
              backgroundColor: C.navy, borderRadius: 4, maxBarThickness: 26, order: 4
            },
            {
              type: 'bar', label: '2026E 중간값',
              data: [null, null, null, null, 7705, null, null, null],
              backgroundColor: C.gold, borderRadius: 4, maxBarThickness: 26, order: 4
            },
            {
              type: 'line', label: '제7차 계획 중립 전망',
              data: [null, null, null, null, null, 8914, null, 10181],
              borderColor: C.blue, backgroundColor: C.blue,
              borderWidth: 2.5, pointRadius: 4, pointHoverRadius: 6, tension: 0, spanGaps: true, order: 2
            },
            {
              type: 'line', label: '공사 전망 (2033)',
              data: [null, null, null, null, null, null, 11100, null],
              borderColor: C.amber, backgroundColor: C.amber,
              borderWidth: 0, pointRadius: 5, pointHoverRadius: 7, pointStyle: 'rectRot', showLine: false, order: 1
            },
            {
              type: 'line', label: '4단계 수용능력 1억 600만',
              data: [null, null, null, 10600, 10600, 10600, 10600, 10600],
              borderColor: C.gray, backgroundColor: C.gray,
              borderWidth: 2, borderDash: [6, 4], pointRadius: 0, tension: 0, order: 0
            }
          ]
        },
        options: baseOptions({
          scales: {
            y: { beginAtZero: true, suggestedMax: 12000, ticks: { callback: function (v) { return tickMan(v); } }, title: { display: true, text: '만 명' } },
            x: { ticks: { autoSkip: false, maxRotation: 0, font: { family: FONT, size: 10.5 } } }
          },
          plugins: {
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  if (ctx.raw === null || ctx.raw === undefined) return '';
                  var val = (ctx.dataset.label.indexOf('수용능력') !== -1)
                    ? '1억 600만 명 (상한)'
                    : fmtMan(ctx.raw);
                  return ' ' + ctx.dataset.label + ': ' + val;
                }
              }
            }
          }
        })
      };
    },

    /* 2033년수요 vs 수용능력 vs 5단계 (why.html) */
    'capacity-gap': function () {
      var small = isSmall();
      return {
        type: 'bar',
        data: {
          labels: [['4단계 수용능력', '(2024.12 운영)'], ['2033 수요', '(공사 전망)'], ['2035 수요', '(7차 중립)'], ['5단계 완료 시', '(1억 3,100만)']],
          datasets: [{
            label: '연간 여객 (만 명)',
            data: [10600, 11100, 10181, 13100],
            backgroundColor: [C.navy, C.amber, C.gold, C.pale],
            borderRadius: 6,
            maxBarThickness: 44
          }]
        },
        options: baseOptions({
          indexAxis: 'y',
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (ctx) { return ' ' + fmtMan(ctx.raw); } } } },
          scales: {
            x: { beginAtZero: true, suggestedMax: 14000, ticks: { callback: function (v) { return tickMan(v); } } },
            y: { grid: { display: false }, ticks: { font: { family: FONT, size: small ? 10 : 11.5, weight: '500' }, color: C.ink } }
          }
        })
      };
    },

    /* 인천공항 미니 차트 (index.html) */
    'mini-capacity': function () {
      return {
        type: 'bar',
        data: {
          labels: ['2019', '2024', '2025', '2030', '2035'],
          datasets: [
            { type: 'bar', label: '여객 실적', data: [7117, 7116, 7407, null, null], backgroundColor: C.navy, borderRadius: 5, maxBarThickness: 30, order: 3 },
            { type: 'line', label: '7차 계획 전망', data: [null, null, null, 8914, 10181], borderColor: C.blue, backgroundColor: C.blue, borderWidth: 2.5, pointRadius: 4, tension: 0, spanGaps: true, order: 2 },
            { type: 'line', label: '수용능력 1억 600만', data: [null, 10600, 10600, 10600, 10600], borderColor: C.gray, backgroundColor: C.gray, borderWidth: 2, borderDash: [6, 4], pointRadius: 0, tension: 0, order: 1 }
          ]
        },
        options: baseOptions({
          scales: {
            y: { beginAtZero: true, suggestedMax: 12000, ticks: { callback: function (v) { return tickMan(v); } } },
            x: { ticks: { autoSkip: false, maxRotation: 0 } }
          },
          plugins: { tooltip: { callbacks: { label: function (ctx) { return ctx.raw == null ? '' : ' ' + ctx.dataset.label + ': ' + fmtMan(ctx.raw); } } } }
        })
      };
    },

    /* 인구 감소 vs 항공수요 역설 (2025=100) */
    'paradox-index': function () {
      return {
        type: 'line',
        data: {
          labels: ['2025', '2030', '2035', '2045', '2075'],
          datasets: [
            { label: '한국 총인구', data: [100, 100.2, null, 96.5, 71.2], borderColor: C.navy, backgroundColor: C.navy, borderWidth: 2.5, pointRadius: 4, tension: 0, spanGaps: true },
            { label: '생산연령인구(15–64)', data: [100, null, 89.4, null, 48.1], borderColor: C.gray, backgroundColor: C.gray, borderWidth: 2.5, borderDash: [6, 4], pointRadius: 4, tension: 0, spanGaps: true },
            { label: '인천공항 여객 전망', data: [100, 120.3, 137.5, null, null], borderColor: C.gold, backgroundColor: C.gold, borderWidth: 3.2, pointRadius: 5, tension: 0, spanGaps: true }
          ]
        },
        options: baseOptions({
          scales: {
            y: { min: 40, max: 150, ticks: { stepSize: 20, callback: function (v) { return v; } }, title: { display: true, text: '2025년 = 100' } },
            x: { ticks: { autoSkip: false, maxRotation: 0 } }
          },
          plugins: {
            tooltip: { callbacks: { label: function (ctx) { return ctx.raw == null ? '' : ' ' + ctx.dataset.label + ': ' + Number(ctx.raw).toFixed(1); } } }
          }
        })
      };
    },

    /* 접근시간 비교: 인천공항 vs 화옹지구 (TMAP 자동차) */
    'access-time': function () {
      var small = isSmall();
      return {
        type: 'bar',
        data: {
          labels: ['수원시청', '화성시청', '평택시청', '오산시청', '용인시청', '성남시청', '안산시청'],
          datasets: [
            { label: '인천공항까지', data: [66, 55, 85, 72, 75, 60, 48], backgroundColor: C.navy, borderRadius: 4, maxBarThickness: 14 },
            { label: '화옹지구까지', data: [47, 31, 44, 51, 63, 58, 45], backgroundColor: C.gold, borderRadius: 4, maxBarThickness: 14 }
          ]
        },
        options: baseOptions({
          indexAxis: 'y',
          plugins: { tooltip: { callbacks: { label: function (ctx) { return ' ' + ctx.dataset.label + ': ' + ctx.raw + '분'; } } } },
          scales: {
            x: { beginAtZero: true, suggestedMax: 100, ticks: { callback: function (v) { return v + '분'; } } },
            y: { grid: { display: false }, ticks: { font: { family: FONT, size: small ? 10.5 : 12, weight: '500' }, color: C.ink } }
          }
        })
      };
    },

    /* 국제선 이용객 거주지 비중 */
    'share-region': function () {
      var small = isSmall();
      return {
        type: 'bar',
        data: {
          labels: ['서울', '경기도', '부산', '인천', '경상남도', '대구', '경상북도'],
          datasets: [{
            label: '국제선 이용객 비중 (%)',
            data: [29.4, 26.8, 6.3, 5.6, 4.8, 4.5, 3.5],
            backgroundColor: [C.navy, C.gold, C.pale, C.pale, C.pale, C.pale, C.pale],
            borderRadius: 4, maxBarThickness: 22
          }]
        },
        options: baseOptions({
          indexAxis: 'y',
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (ctx) { return ' ' + ctx.raw + '%'; } } } },
          scales: {
            x: { beginAtZero: true, max: 35, ticks: { callback: function (v) { return v + '%'; } } },
            y: { grid: { display: false }, ticks: { font: { family: FONT, size: small ? 10.5 : 12 }, color: C.ink } }
          }
        })
      };
    },

    /* 경기도민의 국제선 이용 공항 분포 */
    'share-gyeonggi': function () {
      return {
        type: 'bar',
        data: {
          labels: ['김포공항', '인천공항', '청주공항', '양양공항'],
          datasets: [{
            label: '경기도민 이용 비중 (%)',
            data: [34.1, 33.6, 7.0, 6.1],
            backgroundColor: [C.navy, C.gold, C.pale, C.pale],
            borderRadius: 5, maxBarThickness: 40
          }]
        },
        options: baseOptions({
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (ctx) { return ' ' + ctx.raw + '%'; } } } },
          scales: {
            y: { beginAtZero: true, max: 40, ticks: { callback: function (v) { return v + '%'; } } },
            x: { grid: { display: false }, ticks: { font: { family: FONT, size: 10.5 }, color: C.ink } }
          }
        })
      };
    },

    /* 경기국제공항 건설 필요성 동의 (숙의공론조사) */
    'consensus': function () {
      return {
        type: 'bar',
        data: {
          labels: [['1차 조사', '도민 3,000명'], ['2차 조사', '참여단 206명'], ['3차 조사', '숙의토론 후']],
          datasets: [{
            label: '건설 필요성 동의 (%)',
            data: [51, 64, 72],
            backgroundColor: [C.navyLight, C.gold, C.goldDark],
            borderRadius: 6, maxBarThickness: 54
          }]
        },
        options: baseOptions({
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: function (ctx) { return ' ' + ctx.raw + '%'; } } } },
          scales: {
            y: { beginAtZero: true, max: 100, ticks: { callback: function (v) { return v + '%'; } } },
            x: { grid: { display: false }, ticks: { font: { family: FONT, size: 10.5 }, color: C.ink } }
          }
        })
      };
    }
  };

  function init() {
    var nodes = document.querySelectorAll('[data-chart]');
    if (!nodes.length) return;

    if (!window.Chart) {
      nodes.forEach(function (box) {
        box.classList.add('chart-unavailable');
        var fb = box.querySelector('.chart-fallback');
        if (fb) fb.textContent = '차트 라이브러리를 불러오지 못했습니다. 아래 「표로 보기」의 수치를 확인해 주세요.';
      });
      return;
    }

    C = themeMode() === 'dark' ? DARK : LIGHT;
    window.Chart.defaults.font.family = FONT;
    window.Chart.defaults.color = C.ink;
    window.Chart.defaults.borderColor = C.grid;

    nodes.forEach(function (box) {
      var key = box.getAttribute('data-chart');
      var canvas = box.querySelector('canvas');
      var def = DEFINITIONS[key];
      if (!canvas || !def) return;
      if (box._hswChart) { box._hswChart.destroy(); }
      try {
        box._hswChart = new window.Chart(canvas.getContext('2d'), def());
      } catch (e) {
        console.error('[HSWDC chart] ' + key + ': ' + (e && e.message));
        box.classList.add('chart-unavailable');
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Re-render charts when the light/dark theme is toggled
  document.addEventListener('hswdc:themechange', function () { init(); });

  // Re-render only if crossing the small/large breakpoint (tick font sizes)
  var wasSmall = isSmall();
  var resizeTimer;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var nowSmall = isSmall();
      if (nowSmall !== wasSmall) { wasSmall = nowSmall; init(); }
    }, 250);
  }, { passive: true });
})();
