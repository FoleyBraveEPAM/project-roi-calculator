'use strict';
/**
 * app.js — UI state management, event binding, and rendering.
 * Depends on: finance.js (FinanceCalc global), Chart.js global.
 */

// ── Currency helpers ──────────────────────────────────────────────────────────
const CURRENCY_SYMBOLS = { GBP: '£', USD: '$', EUR: '€' };

function formatCurrency(value, currency, compact = false) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency,
    notation: compact && Math.abs(value) >= 1e6 ? 'compact' : 'standard',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(value);
}

function formatPct(value, decimals = 1) {
  if (value === null || value === undefined || isNaN(value)) return '—';
  return value.toFixed(decimals) + '%';
}

function formatYears(value) {
  if (value === null || value === undefined) return 'Beyond horizon';
  return value.toFixed(1) + ' yrs';
}

// ── Presets ───────────────────────────────────────────────────────────────────
const PRESETS = {
  saas: {
    currency: 'GBP', horizon: 7, startYear: 2025,
    capexInitial: 400000, additionalCapexRows: [],
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 60000,  growthRate: 5  }, advanced: {} },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 150000, growthRate: 20 }, advanced: {} },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 0,      growthRate: 0  }, advanced: {} },
    discountRate: 10, taxEnabled: true, taxRate: 20, depreciationPeriod: 5
  },
  costsaving: {
    currency: 'GBP', horizon: 7, startYear: 2025,
    capexInitial: 250000, additionalCapexRows: [],
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 30000,  growthRate: 3  }, advanced: {} },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 0,      growthRate: 0  }, advanced: {} },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 120000, growthRate: 3  }, advanced: {} },
    discountRate: 8, taxEnabled: true, taxRate: 20, depreciationPeriod: 5
  }
};

// ── Default state factory ─────────────────────────────────────────────────────
function defaultState() {
  return {
    currency: 'GBP', horizon: 7, startYear: 2025,
    capexInitial: 500000, additionalCapexRows: [],   // [{ id, year, amount }]
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 50000,  growthRate: 3  }, advanced: {} },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 200000, growthRate: 10 }, advanced: {} },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 30000,  growthRate: 5  }, advanced: {} },
    discountRate: 8, taxEnabled: true, taxRate: 20, depreciationPeriod: 5
  };
}

// ── App state ─────────────────────────────────────────────────────────────────
let state = defaultState();
let nextRowId = 1;
let lineChart = null;
let barChart  = null;

// ── Shorthand helpers ─────────────────────────────────────────────────────────
function el(id) { return document.getElementById(id); }
function on(id, evt, fn) { const e = el(id); if (e) e.addEventListener(evt, fn); }

// ── Tooltip engine (fixed-position — escapes all overflow clipping) ───────────
function initTooltips() {
  const popup = document.createElement('div');
  popup.id = 'tooltip-popup';
  document.body.appendChild(popup);

  function show(icon) {
    popup.textContent = icon.getAttribute('data-tooltip');
    popup.classList.add('visible');
    position(icon);
  }
  function hide() { popup.classList.remove('visible'); }

  function position(icon) {
    const r   = icon.getBoundingClientRect();
    const pw  = 230;
    const ph  = popup.offsetHeight || 70;
    const gap = 10;
    const hdrH = 56; // sticky header height

    // Prefer: right of icon
    let left = r.right + gap;
    let top  = r.top + r.height / 2 - ph / 2;

    // Flip left if off right edge
    if (left + pw > window.innerWidth - 8) {
      left = r.left - pw - gap;
    }
    // If still off left edge, go below the icon instead
    if (left < 8) {
      left = Math.min(r.left, window.innerWidth - pw - 8);
      top  = r.bottom + gap;
    }

    // Clamp vertically: never under header, never off bottom
    top = Math.max(hdrH + 4, Math.min(top, window.innerHeight - ph - 8));

    popup.style.left = left + 'px';
    popup.style.top  = top  + 'px';
  }

  // Use capture-phase delegation so it works even inside scrollable containers
  document.addEventListener('mouseenter', e => {
    const icon = e.target.closest('[data-tooltip]');
    if (icon) show(icon);
  }, true);
  document.addEventListener('mouseleave', e => {
    if (e.target.closest('[data-tooltip]')) hide();
  }, true);
  document.addEventListener('scroll', hide, true);
}

// ── Boot ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  initTooltips();
  loadStateToUI();
  bindStaticEvents();
  calculate();
});

// ── Load state → DOM ──────────────────────────────────────────────────────────
function loadStateToUI() {
  el('inp-currency').value    = state.currency;
  el('inp-start-year').value  = state.startYear;
  el('inp-horizon').value     = state.horizon;
  el('inp-capex-initial').value = state.capexInitial;

  renderAdditionalCapexRows();

  ['opex', 'income', 'savings'].forEach(s => {
    loadSimpleFields(s);
    applyMode(s, state[s].mode);
  });

  el('inp-discount-rate').value = state.discountRate;
  el('inp-tax-enabled').checked = state.taxEnabled;
  el('inp-tax-rate').value      = state.taxRate;
  el('inp-dep-period').value    = state.depreciationPeriod;
  el('tax-fields').classList.toggle('hidden', !state.taxEnabled);
  updateAllCurrencySymbols();
}

function loadSimpleFields(section) {
  const s = state[section].simple;
  el(`inp-${section}-start`).value  = s.startYear;
  el(`inp-${section}-base`).value   = s.baseAmount;
  el(`inp-${section}-growth`).value = s.growthRate;
}

// ── Mode toggle (simple ↔ year-by-year) ───────────────────────────────────────
function applyMode(section, mode) {
  state[section].mode = mode;

  document.querySelectorAll(`.mode-btn[data-section="${section}"]`).forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  el(`${section}-simple`).classList.toggle('hidden',   mode !== 'simple');
  el(`${section}-advanced`).classList.toggle('hidden', mode !== 'advanced');

  if (mode === 'advanced') {
    fillAdvancedFromSimple(section);
    renderYearTable(section);
  }
}

function fillAdvancedFromSimple(section) {
  const item = state[section];
  for (let t = 1; t <= state.horizon; t++) {
    if (!(t in item.advanced)) {
      item.advanced[t] = FinanceCalc.getFlowAmount({ mode: 'simple', simple: item.simple }, t);
    }
  }
}

function renderYearTable(section) {
  const tbody = el(`${section}-year-rows`);
  tbody.innerHTML = '';
  const sym = CURRENCY_SYMBOLS[state.currency] || '£';

  for (let t = 1; t <= state.horizon; t++) {
    const val = state[section].advanced[t] ?? 0;
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>Year ${t} <span class="year-label">(${state.startYear + t})</span></td>
      <td>
        <div class="input-prefix">
          <span class="prefix-symbol">${sym}</span>
          <input type="number" min="0"
            class="year-input"
            data-section="${section}"
            data-year="${t}"
            value="${Math.round(val)}">
        </div>
      </td>`;
    tbody.appendChild(tr);
  }
}

// ── Additional capex rows ─────────────────────────────────────────────────────
function renderAdditionalCapexRows() {
  const tbody = el('add-capex-body');
  tbody.innerHTML = '';
  state.additionalCapexRows.forEach(row => appendCapexRowDOM(tbody, row));
  bindCapexRowEvents();
}

function appendCapexRowDOM(tbody, row) {
  const tr = document.createElement('tr');
  tr.dataset.rowId = row.id;

  let opts = '';
  for (let y = 1; y <= state.horizon; y++) {
    opts += `<option value="${y}" ${row.year === y ? 'selected' : ''}>Year ${y} (${state.startYear + y})</option>`;
  }

  const sym = CURRENCY_SYMBOLS[state.currency] || '£';
  tr.innerHTML = `
    <td>
      <select class="capex-yr-sel" data-row-id="${row.id}">${opts}</select>
    </td>
    <td>
      <div class="input-prefix">
        <span class="prefix-symbol">${sym}</span>
        <input type="number" min="0" class="capex-amt-inp" data-row-id="${row.id}" value="${row.amount}">
      </div>
    </td>
    <td><button class="btn-remove-row capex-del" data-row-id="${row.id}">×</button></td>`;
  tbody.appendChild(tr);
}

function bindCapexRowEvents() {
  document.querySelectorAll('.capex-yr-sel').forEach(sel => {
    sel.onchange = () => {
      const row = state.additionalCapexRows.find(r => r.id === Number(sel.dataset.rowId));
      if (row) { row.year = parseInt(sel.value); calculate(); }
    };
  });
  document.querySelectorAll('.capex-amt-inp').forEach(inp => {
    inp.oninput = () => {
      const row = state.additionalCapexRows.find(r => r.id === Number(inp.dataset.rowId));
      if (row) { row.amount = parseFloat(inp.value) || 0; calculate(); }
    };
  });
  document.querySelectorAll('.capex-del').forEach(btn => {
    btn.onclick = () => {
      state.additionalCapexRows = state.additionalCapexRows.filter(r => r.id !== Number(btn.dataset.rowId));
      btn.closest('tr').remove();
      calculate();
    };
  });
}

// ── Static event binding ──────────────────────────────────────────────────────
function bindStaticEvents() {
  // Presets
  document.querySelectorAll('.btn-preset').forEach(btn => {
    btn.addEventListener('click', () => {
      state = JSON.parse(JSON.stringify(PRESETS[btn.dataset.preset]));
      nextRowId = 1;
      loadStateToUI();
      calculate();
    });
  });
  document.querySelector('.btn-reset').addEventListener('click', () => {
    state = defaultState();
    nextRowId = 1;
    loadStateToUI();
    calculate();
  });

  // Project basics
  on('inp-currency', 'change', () => {
    state.currency = el('inp-currency').value;
    updateAllCurrencySymbols();
    ['opex', 'income', 'savings'].forEach(s => {
      if (state[s].mode === 'advanced') renderYearTable(s);
    });
    renderAdditionalCapexRows();
    calculate();
  });
  on('inp-horizon', 'change', () => {
    state.horizon = Math.max(1, parseInt(el('inp-horizon').value) || 7);
    ['opex', 'income', 'savings'].forEach(s => {
      if (state[s].mode === 'advanced') {
        fillAdvancedFromSimple(s);
        renderYearTable(s);
      }
    });
    renderAdditionalCapexRows();
    calculate();
  });
  on('inp-start-year', 'change', () => {
    state.startYear = parseInt(el('inp-start-year').value) || 2025;
    ['opex', 'income', 'savings'].forEach(s => {
      if (state[s].mode === 'advanced') renderYearTable(s);
    });
    renderAdditionalCapexRows();
    calculate();
  });

  // Capex
  on('inp-capex-initial', 'input', () => {
    state.capexInitial = parseFloat(el('inp-capex-initial').value) || 0;
    calculate();
  });
  on('btn-add-capex', 'click', () => {
    const row = { id: nextRowId++, year: 1, amount: 0 };
    state.additionalCapexRows.push(row);
    const tbody = el('add-capex-body');
    appendCapexRowDOM(tbody, row);
    bindCapexRowEvents();
    calculate();
  });

  // Mode toggles
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      applyMode(btn.dataset.section, btn.dataset.mode);
      calculate();
    });
  });

  // Simple inputs
  ['opex', 'income', 'savings'].forEach(section => {
    on(`inp-${section}-start`, 'input', () => {
      state[section].simple.startYear = parseInt(el(`inp-${section}-start`).value) || 1;
      calculate();
    });
    on(`inp-${section}-base`, 'input', () => {
      state[section].simple.baseAmount = parseFloat(el(`inp-${section}-base`).value) || 0;
      calculate();
    });
    on(`inp-${section}-growth`, 'input', () => {
      state[section].simple.growthRate = parseFloat(el(`inp-${section}-growth`).value) || 0;
      calculate();
    });
  });

  // Year-table inputs (delegated)
  document.addEventListener('input', e => {
    if (e.target.classList.contains('year-input')) {
      const { section, year } = e.target.dataset;
      state[section].advanced[parseInt(year)] = parseFloat(e.target.value) || 0;
      calculate();
    }
  });

  // Discount & tax
  on('inp-discount-rate', 'input', () => {
    state.discountRate = parseFloat(el('inp-discount-rate').value) || 0;
    calculate();
  });
  on('inp-tax-enabled', 'change', () => {
    state.taxEnabled = el('inp-tax-enabled').checked;
    el('tax-fields').classList.toggle('hidden', !state.taxEnabled);
    calculate();
  });
  on('inp-tax-rate', 'input', () => {
    state.taxRate = parseFloat(el('inp-tax-rate').value) || 0;
    calculate();
  });
  on('inp-dep-period', 'input', () => {
    state.depreciationPeriod = parseInt(el('inp-dep-period').value) || 5;
    calculate();
  });
}

// ── Currency symbol sync ──────────────────────────────────────────────────────
function updateAllCurrencySymbols() {
  const sym = CURRENCY_SYMBOLS[state.currency] || '£';
  document.querySelectorAll('.prefix-symbol').forEach(s => s.textContent = sym);
}

// ── Build inputs object for finance module ────────────────────────────────────
function buildInputs() {
  const additionalCapex = {};
  state.additionalCapexRows.forEach(row => {
    additionalCapex[row.year] = (additionalCapex[row.year] || 0) + row.amount;
  });
  return {
    horizon: state.horizon,
    capexInitial: state.capexInitial,
    additionalCapex,
    opex: state.opex,
    income: state.income,
    savings: state.savings,
    discountRate: state.discountRate,
    taxEnabled: state.taxEnabled,
    taxRate: state.taxRate,
    depreciationPeriod: state.depreciationPeriod
  };
}

// ── Validate ──────────────────────────────────────────────────────────────────
function getWarnings(inputs) {
  const warnings = [];
  if (!inputs.capexInitial || inputs.capexInitial === 0) {
    warnings.push('Initial investment is £0 — is this intentional? ROI metrics may be less meaningful without upfront costs.');
  }
  if (!inputs.discountRate || inputs.discountRate === 0) {
    warnings.push('Discount rate is 0% — this means the time value of money is ignored. Consider setting a rate (e.g. 8–10%).');
  }
  const totalBenefits = (inputs.horizon + 1) > 0
    ? Array.from({ length: inputs.horizon + 1 }, (_, t) =>
        FinanceCalc.getFlowAmount(inputs.income, t) + FinanceCalc.getFlowAmount(inputs.savings, t)
      ).reduce((a, b) => a + b, 0)
    : 0;
  if (totalBenefits === 0) {
    warnings.push('No income or cost savings have been entered. The project will only show costs.');
  }
  return warnings;
}

// ── Main calculate pipeline ───────────────────────────────────────────────────
function calculate() {
  const inputs  = buildInputs();
  const warnings = getWarnings(inputs);

  // Show/hide validation banner
  const banner = el('validation-banner');
  if (warnings.length > 0) {
    el('validation-text').innerHTML =
      '<strong>Check your inputs:</strong><ul>' +
      warnings.map(w => `<li>${w}</li>`).join('') +
      '</ul>';
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  const results = FinanceCalc.getResults(inputs);
  renderResults(results, inputs);
}

// ── Render results ────────────────────────────────────────────────────────────
function renderResults(results, inputs) {
  const c = state.currency;

  // NPV
  const npvEl = el('out-npv');
  npvEl.textContent = formatCurrency(results.npv, c, true);
  npvEl.className   = 'card-value ' + (results.npv > 0 ? 'positive' : results.npv < 0 ? 'negative' : '');

  // IRR
  el('out-irr').textContent = results.irr !== null ? formatPct(results.irr) : 'N/A';
  const irrSub = el('out-irr-sub');
  if (results.irrWarning) {
    irrSub.textContent = results.irrWarning;
    irrSub.className   = 'card-sub warning-text';
  } else {
    irrSub.textContent = results.irr !== null
      ? (results.irr > inputs.discountRate ? '▲ Above discount rate' : '▼ Below discount rate')
      : 'Annual return rate';
    irrSub.className = 'card-sub' +
      (results.irr !== null
        ? (results.irr > inputs.discountRate ? ' positive' : ' negative')
        : '');
  }

  // Simple ROI
  el('out-roi').textContent = results.simpleROI !== null ? formatPct(results.simpleROI) : '—';

  // Payback
  el('out-payback').textContent      = formatYears(results.payback);
  el('out-disc-payback').textContent = formatYears(results.discountedPayback);

  // Traffic light
  renderTrafficLight(results.npv, inputs.capexInitial);

  // Additional metrics
  el('out-pi').textContent  = results.pi  !== null ? results.pi.toFixed(2)  : '—';
  el('out-bcr').textContent = results.bcr !== null ? results.bcr.toFixed(2) : '—';
  el('out-eab').textContent = formatCurrency(results.eab, c, true);

  // Table & charts
  renderCFTable(results.flows, c, inputs.taxEnabled);
  renderCharts(results.flows, c);
}

function renderTrafficLight(npv, capexInitial) {
  const dot  = el('tl-dot');
  const text = el('tl-text');
  const threshold = Math.abs(capexInitial || 0) * 0.03;

  if (npv > threshold) {
    dot.className  = 'tl-dot green';
    text.textContent = `At this discount rate, this project creates value (NPV is positive).`;
  } else if (npv < -threshold) {
    dot.className  = 'tl-dot red';
    text.textContent = `At this discount rate, this project destroys value (NPV is negative). Try lowering the discount rate or increasing benefits.`;
  } else {
    dot.className  = 'tl-dot amber';
    text.textContent = `At this discount rate, this project roughly breaks even. Small changes in assumptions could tip it either way.`;
  }
}

// ── Cash flow table ───────────────────────────────────────────────────────────
function renderCFTable(flows, currency, taxEnabled) {
  const table = el('cf-table');
  const sy = state.startYear;

  const cols = [
    { label: 'Year',          key: 'year_label' },
    { label: 'Income',        key: 'incomeAmt' },
    { label: 'Cost Savings',  key: 'savingsAmt' },
    { label: 'Opex',          key: 'opexAmt' },
    { label: 'Capex',         key: 'capexAmt' },
    ...(taxEnabled ? [{ label: 'Depreciation', key: 'depreciation' }] : []),
    { label: 'Pre-tax Net CF', key: 'preTaxNetCF' },
    ...(taxEnabled ? [{ label: 'Tax', key: 'tax' }] : []),
    { label: 'Net CF',            key: 'netCF',             cls: 'net-cf-cell' },
    { label: 'Disc. Factor',      key: 'discFactor' },
    { label: 'Disc. CF',          key: 'discCF' },
    { label: 'Cumul. Disc. CF',   key: 'cumulativeDiscCF',  cls: 'cumul-cell' }
  ];

  let html = `<thead><tr>${cols.map(c => `<th>${c.label}</th>`).join('')}</tr></thead><tbody>`;

  flows.forEach(f => {
    const isYr0 = f.year === 0;
    const rowClass = isYr0 ? 'year-zero' : f.netCF >= 0 ? 'row-positive' : 'row-negative';

    const cells = cols.map(c => {
      let val;
      if (c.key === 'year_label') {
        val = isYr0 ? `Year 0 &mdash; ${sy}` : `Year ${f.year} &mdash; ${sy + f.year}`;
      } else if (c.key === 'discFactor') {
        val = f.discFactor.toFixed(4);
      } else {
        val = formatCurrency(f[c.key], currency);
      }

      let tdClass = c.cls || '';
      if (c.key === 'cumulativeDiscCF') {
        tdClass += f.cumulativeDiscCF >= 0 ? ' cumul-positive' : ' cumul-negative';
      }
      return `<td class="${tdClass}">${val}</td>`;
    });

    html += `<tr class="${rowClass}">${cells.join('')}</tr>`;
  });

  html += '</tbody>';
  table.innerHTML = html;
}

// ── Charts ────────────────────────────────────────────────────────────────────
function renderCharts(flows, currency) {
  const labels   = flows.map(f => f.year === 0 ? 'Y0' : `Y${f.year}`);
  const cumDisc  = flows.map(f => Math.round(f.cumulativeDiscCF));
  const inflows  = flows.map(f => Math.round(f.totalInflows));
  const outflows = flows.map(f => -Math.round(f.totalOutflows)); // negative for stacked bar

  // ── Line chart: cumulative discounted CF ──
  if (lineChart) lineChart.destroy();
  lineChart = new Chart(el('chart-line'), {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'Cumulative Discounted CF',
        data: cumDisc,
        borderColor: '#2563eb',
        backgroundColor: 'rgba(37,99,235,0.08)',
        fill: true,
        tension: 0.3,
        pointRadius: 4,
        pointBackgroundColor: cumDisc.map(v => v >= 0 ? '#16a34a' : '#dc2626')
      }]
    },
    options: {
      responsive: true,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: ctx => formatCurrency(ctx.raw, currency) }
        }
      },
      scales: {
        y: {
          ticks: { callback: v => formatCurrency(v, currency, true) },
          grid: { color: 'rgba(0,0,0,0.04)' }
        },
        x: { grid: { display: false } }
      }
    }
  });

  // ── Bar chart: inflows / outflows stacked ──
  if (barChart) barChart.destroy();
  barChart = new Chart(el('chart-bar'), {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Inflows (income + savings)',
          data: inflows,
          backgroundColor: 'rgba(34,197,94,0.7)',
          stack: 'stack'
        },
        {
          label: 'Outflows (opex + capex)',
          data: outflows,
          backgroundColor: 'rgba(239,68,68,0.7)',
          stack: 'stack'
        }
      ]
    },
    options: {
      responsive: true,
      plugins: {
        tooltip: {
          callbacks: {
            label: ctx => `${ctx.dataset.label}: ${formatCurrency(Math.abs(ctx.raw), currency)}`
          }
        }
      },
      scales: {
        y: {
          ticks: { callback: v => formatCurrency(Math.abs(v), currency, true) },
          grid: { color: 'rgba(0,0,0,0.04)' }
        },
        x: { stacked: true, grid: { display: false } }
      }
    }
  });
}
