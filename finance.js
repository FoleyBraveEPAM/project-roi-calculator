/**
 * finance.js — Pure financial calculation module.
 * No DOM dependencies. Works in browser (global) and Node.js (require).
 */

// ─── Cash-flow helpers ────────────────────────────────────────────────────────

/**
 * Return the cash-flow amount for a benefit/cost item at year t.
 * item: { mode: 'simple'|'advanced',
 *         simple: { startYear, baseAmount, growthRate },
 *         advanced: { [year]: amount } }
 */
function getFlowAmount(item, t) {
  if (item.mode === 'advanced') {
    return Number(item.advanced[t]) || 0;
  }
  const { startYear, baseAmount, growthRate } = item.simple;
  if (t < startYear || t === 0) return 0;
  const yearsActive = t - startYear;
  return baseAmount * Math.pow(1 + growthRate / 100, yearsActive);
}

/**
 * Straight-line depreciation for year t.
 * Depreciation begins the year *after* capex is incurred and runs for depPeriod years.
 * capexByYear: { [year]: amount }
 */
function calcDepreciationForYear(capexByYear, depPeriod, t) {
  if (!depPeriod || depPeriod <= 0) return 0;
  let dep = 0;
  for (const [year, amount] of Object.entries(capexByYear)) {
    const y = parseInt(year, 10);
    // Depreciation in years y+1 … y+depPeriod
    if (t > y && t <= y + depPeriod) {
      dep += amount / depPeriod;
    }
  }
  return dep;
}

// ─── Core table builder ───────────────────────────────────────────────────────

/**
 * Build the full year-by-year cash-flow table from inputs.
 * Returns array of flow objects for t = 0 … horizon.
 */
function buildCashFlows(inputs) {
  const {
    horizon, capexInitial, additionalCapex,
    opex, income, savings,
    taxEnabled, taxRate, depreciationPeriod
  } = inputs;

  // Aggregate all capex by year (for depreciation schedule)
  const capexByYear = { 0: capexInitial || 0 };
  for (const [yr, amt] of Object.entries(additionalCapex || {})) {
    const y = parseInt(yr, 10);
    capexByYear[y] = (capexByYear[y] || 0) + (Number(amt) || 0);
  }

  const flows = [];
  for (let t = 0; t <= horizon; t++) {
    const incomeAmt   = getFlowAmount(income,   t);
    const savingsAmt  = getFlowAmount(savings,  t);
    const totalInflows = incomeAmt + savingsAmt;

    const capexAmt = Number(capexByYear[t]) || 0;
    const opexAmt  = getFlowAmount(opex, t);
    const totalOutflows = capexAmt + opexAmt;

    const preTaxNetCF = totalInflows - totalOutflows;

    let depreciation = 0;
    let tax = 0;
    if (taxEnabled) {
      depreciation = calcDepreciationForYear(capexByYear, depreciationPeriod, t);
      // Taxable income = inflows – opex – depreciation (capex is capitalised, not expensed)
      const taxableIncome = totalInflows - opexAmt - depreciation;
      tax = taxableIncome > 0 ? taxableIncome * (taxRate / 100) : 0;
    }

    const netCF = preTaxNetCF - tax;

    flows.push({
      year: t,
      incomeAmt,
      savingsAmt,
      totalInflows,
      capexAmt,
      opexAmt,
      totalOutflows,
      depreciation,
      preTaxNetCF,
      tax,
      netCF
    });
  }
  return flows;
}

// ─── Financial metrics ────────────────────────────────────────────────────────

/** Net Present Value */
function calcNPV(flows, discountRate) {
  const r = discountRate / 100;
  return flows.reduce((sum, f) => sum + f.netCF / Math.pow(1 + r, f.year), 0);
}

/**
 * Internal Rate of Return via bisection.
 * Returns { value: number|null, warning: string|null }.
 */
function calcIRR(flows) {
  const cfs = flows.map(f => f.netCF);
  const hasPositive = cfs.some(cf => cf > 0);
  const hasNegative = cfs.some(cf => cf < 0);

  if (!hasPositive || !hasNegative) {
    return {
      value: null,
      warning: 'Cash flows are all in one direction — IRR does not exist.'
    };
  }

  // Count sign changes (warn if more than one — multiple IRRs may exist)
  let signChanges = 0;
  for (let i = 1; i < cfs.length; i++) {
    if (cfs[i - 1] !== 0 && (cfs[i] > 0) !== (cfs[i - 1] > 0)) signChanges++;
  }

  const npvAt = r => cfs.reduce((s, cf, t) => s + cf / Math.pow(1 + r, t), 0);

  // Search bracket: -99 % to 500 %
  let lo = -0.999, hi = 5.0;
  let npvLo = npvAt(lo);
  let npvHi = npvAt(hi);

  if (npvLo * npvHi > 0) {
    // Expand bracket
    hi = 20.0;
    npvHi = npvAt(hi);
    if (npvLo * npvHi > 0) {
      return {
        value: null,
        warning: 'IRR could not be found in the range −99 % to 2 000 %. The project may have unusual cash flows.'
      };
    }
  }

  let a = lo, b = hi, npvA = npvLo;
  for (let i = 0; i < 300; i++) {
    const mid = (a + b) / 2;
    const npvMid = npvAt(mid);
    if (Math.abs(npvMid) < 1e-8 || (b - a) < 1e-10) {
      return {
        value: mid * 100,
        warning: signChanges > 1
          ? 'Multiple sign changes in cash flows — there may be more than one IRR. Interpret with caution.'
          : null
      };
    }
    if (npvA * npvMid < 0) { b = mid; }
    else { a = mid; npvA = npvMid; }
  }

  return {
    value: ((a + b) / 2) * 100,
    warning: signChanges > 1 ? 'Multiple sign changes — interpret IRR with caution.' : null
  };
}

/**
 * Simple ROI (non-discounted).
 * = (total benefits − total costs) / total costs × 100
 */
function calcSimpleROI(flows) {
  const totalBenefits = flows.reduce((s, f) => s + f.totalInflows, 0);
  const totalCosts    = flows.reduce((s, f) => s + f.totalOutflows, 0);
  if (totalCosts === 0) return null;
  return (totalBenefits - totalCosts) / totalCosts * 100;
}

/**
 * Payback period (undiscounted), fractional years.
 * Returns null if cumulative net CF never reaches zero within horizon.
 */
function calcPayback(flows) {
  let cum = 0;
  for (const f of flows) {
    const prev = cum;
    cum += f.netCF;
    if (f.year === 0) continue; // Year 0 is the investment period
    if (cum >= 0) {
      if (prev < 0 && f.netCF !== 0) {
        return (f.year - 1) + (-prev / f.netCF);
      }
      return f.year;
    }
  }
  return null;
}

/**
 * Discounted payback period, fractional years.
 * Same as payback but using discounted cash flows.
 */
function calcDiscountedPayback(flows, discountRate) {
  const r = discountRate / 100;
  let cum = 0;
  for (const f of flows) {
    const discCF = f.netCF / Math.pow(1 + r, f.year);
    const prev = cum;
    cum += discCF;
    if (f.year === 0) continue;
    if (cum >= 0) {
      if (prev < 0 && discCF !== 0) {
        return (f.year - 1) + (-prev / discCF);
      }
      return f.year;
    }
  }
  return null;
}

/**
 * Profitability Index = 1 + NPV / |initial capex|
 * PI > 1 indicates value creation.
 */
function calcPI(npv, capexInitial) {
  if (!capexInitial || capexInitial === 0) return null;
  return 1 + npv / Math.abs(capexInitial);
}

/**
 * Benefit–Cost Ratio (discounted).
 * BCR = Σ(discounted inflows) / Σ(discounted outflows)
 */
function calcBCR(flows, discountRate) {
  const r = discountRate / 100;
  let discBen = 0, discCost = 0;
  for (const f of flows) {
    const factor = Math.pow(1 + r, f.year);
    discBen  += f.totalInflows  / factor;
    discCost += f.totalOutflows / factor;
  }
  if (discCost === 0) return null;
  return discBen / discCost;
}

/**
 * Equivalent Annual Benefit — spreads NPV as an equal annual annuity over N years.
 */
function calcEquivalentAnnualBenefit(npv, discountRate, horizon) {
  const r = discountRate / 100;
  if (horizon === 0) return 0;
  if (r === 0) return npv / horizon;
  const annuityFactor = (r * Math.pow(1 + r, horizon)) / (Math.pow(1 + r, horizon) - 1);
  return npv * annuityFactor;
}

// ─── Master aggregator ────────────────────────────────────────────────────────

/**
 * Build all results from inputs.
 * Returns: { flows (enriched), npv, irr, irrWarning, simpleROI,
 *            payback, discountedPayback, pi, bcr, eab }
 */
function getResults(inputs) {
  const flows = buildCashFlows(inputs);
  const r = inputs.discountRate / 100;

  // Enrich flows with discount factor, discounted CF, and running cumulative totals
  let cumNet = 0, cumDisc = 0;
  const enriched = flows.map(f => {
    const discFactor = 1 / Math.pow(1 + r, f.year);
    const discCF     = f.netCF * discFactor;
    cumNet  += f.netCF;
    cumDisc += discCF;
    return { ...f, discFactor, discCF, cumulativeNetCF: cumNet, cumulativeDiscCF: cumDisc };
  });

  const npv             = cumDisc; // identical to calcNPV
  const irrResult       = calcIRR(flows);
  const simpleROI       = calcSimpleROI(flows);
  const payback         = calcPayback(flows);
  const discountedPayback = calcDiscountedPayback(flows, inputs.discountRate);
  const pi              = calcPI(npv, inputs.capexInitial);
  const bcr             = calcBCR(flows, inputs.discountRate);
  const eab             = calcEquivalentAnnualBenefit(npv, inputs.discountRate, inputs.horizon);

  return {
    flows: enriched,
    npv,
    irr: irrResult.value,
    irrWarning: irrResult.warning,
    simpleROI,
    payback,
    discountedPayback,
    pi,
    bcr,
    eab
  };
}

// ─── Export (browser global + Node.js module) ─────────────────────────────────

const FinanceCalc = {
  buildCashFlows,
  calcNPV,
  calcIRR,
  calcSimpleROI,
  calcPayback,
  calcDiscountedPayback,
  calcPI,
  calcBCR,
  calcEquivalentAnnualBenefit,
  getFlowAmount,
  getResults
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = FinanceCalc;
}
