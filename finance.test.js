/**
 * finance.test.js — Unit tests for finance.js
 * Run with: node finance.test.js
 * No external test framework required.
 */
'use strict';

const assert = require('assert');
const fc     = require('./finance.js');

let passed = 0, failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ✗  ${name}`);
    console.error(`     ${err.message}`);
    failed++;
  }
}

function approx(a, b, tol = 0.01) {
  if (Math.abs(a - b) > tol) {
    throw new Error(`Expected ~${b} but got ${a} (tolerance ${tol})`);
  }
}

// ─── Helper: build minimal flows manually ────────────────────────────────────
// cashFlows: array of net CF values (one per year starting at t=0)
function makeFlows(cfs) {
  return cfs.map((netCF, year) => ({
    year, netCF,
    totalInflows:  netCF > 0 ? netCF : 0,
    totalOutflows: netCF < 0 ? -netCF : 0,
    incomeAmt: 0, savingsAmt: 0, opexAmt: 0, capexAmt: 0,
    depreciation: 0, preTaxNetCF: netCF, tax: 0
  }));
}

// ─── getFlowAmount ────────────────────────────────────────────────────────────
console.log('\ngetFlowAmount');

test('simple mode: returns 0 before startYear', () => {
  const item = { mode: 'simple', simple: { startYear: 2, baseAmount: 100, growthRate: 0 } };
  assert.strictEqual(fc.getFlowAmount(item, 0), 0);
  assert.strictEqual(fc.getFlowAmount(item, 1), 0);
});

test('simple mode: returns baseAmount at startYear', () => {
  const item = { mode: 'simple', simple: { startYear: 1, baseAmount: 100, growthRate: 0 } };
  assert.strictEqual(fc.getFlowAmount(item, 1), 100);
});

test('simple mode: applies growth correctly', () => {
  const item = { mode: 'simple', simple: { startYear: 1, baseAmount: 100, growthRate: 10 } };
  approx(fc.getFlowAmount(item, 2), 110, 0.01);   // year 2 = 100 * 1.1^1
  approx(fc.getFlowAmount(item, 3), 121, 0.01);   // year 3 = 100 * 1.1^2
});

test('advanced mode: returns explicit year value', () => {
  const item = { mode: 'advanced', advanced: { 1: 200, 3: 450 } };
  assert.strictEqual(fc.getFlowAmount(item, 1), 200);
  assert.strictEqual(fc.getFlowAmount(item, 3), 450);
  assert.strictEqual(fc.getFlowAmount(item, 2), 0);  // not set → 0
});

// ─── calcNPV ──────────────────────────────────────────────────────────────────
console.log('\ncalcNPV');

test('NPV of [−100, 50, 50, 50] at 10%', () => {
  // = −100 + 50/1.1 + 50/1.21 + 50/1.331 ≈ 24.34
  const flows = makeFlows([-100, 50, 50, 50]);
  approx(fc.calcNPV(flows, 10), 24.34, 0.05);
});

test('NPV = 0 when all cash flows are 0', () => {
  assert.strictEqual(fc.calcNPV(makeFlows([0, 0, 0]), 8), 0);
});

test('NPV of [−1, 0, 1.21] at 10% = 0', () => {
  // −1 + 0 + 1.21/1.1^2 = −1 + 1 = 0
  const flows = makeFlows([-1, 0, 1.21]);
  approx(fc.calcNPV(flows, 10), 0, 0.001);
});

// ─── calcIRR ──────────────────────────────────────────────────────────────────
console.log('\ncalcIRR');

test('IRR of [−1, 0, 1.21] = 10%', () => {
  const flows = makeFlows([-1, 0, 1.21]);
  const { value } = fc.calcIRR(flows);
  approx(value, 10, 0.01);
});

test('IRR of [−1000, 400, 400, 400, 400] is between 20% and 25%', () => {
  const flows = makeFlows([-1000, 400, 400, 400, 400]);
  const { value } = fc.calcIRR(flows);
  assert.ok(value > 20 && value < 25, `IRR ${value} not in (20, 25)`);
});

test('IRR returns null when all flows are negative', () => {
  const flows = makeFlows([-100, -50, -20]);
  const { value } = fc.calcIRR(flows);
  assert.strictEqual(value, null);
});

test('IRR returns null when all flows are positive', () => {
  const flows = makeFlows([100, 50, 200]);
  const { value } = fc.calcIRR(flows);
  assert.strictEqual(value, null);
});

// ─── calcSimpleROI ────────────────────────────────────────────────────────────
console.log('\ncalcSimpleROI');

test('simple ROI = 50% when benefits=150 costs=100', () => {
  // total inflows across all years = 150, outflows = 100
  const flows = [
    { totalInflows: 0,   totalOutflows: 100 },
    { totalInflows: 50,  totalOutflows: 0   },
    { totalInflows: 50,  totalOutflows: 0   },
    { totalInflows: 50,  totalOutflows: 0   }
  ];
  approx(fc.calcSimpleROI(flows), 50, 0.001);
});

test('simple ROI returns null when costs are zero', () => {
  const flows = [{ totalInflows: 100, totalOutflows: 0 }];
  assert.strictEqual(fc.calcSimpleROI(flows), null);
});

// ─── calcPayback ──────────────────────────────────────────────────────────────
console.log('\ncalcPayback');

test('payback of [−100, 50, 50, 50] = 2.0 years', () => {
  const flows = makeFlows([-100, 50, 50, 50]);
  approx(fc.calcPayback(flows), 2.0, 0.001);
});

test('payback of [−100, 200, ...] = 0.5 years', () => {
  const flows = makeFlows([-100, 200, 100]);
  approx(fc.calcPayback(flows), 0.5, 0.001);
});

test('payback returns null when project never recovers', () => {
  const flows = makeFlows([-1000, 10, 10, 10]);
  assert.strictEqual(fc.calcPayback(flows), null);
});

// ─── calcDiscountedPayback ────────────────────────────────────────────────────
console.log('\ncalcDiscountedPayback');

test('discounted payback > classic payback for [−100,50,50,50] @ 10%', () => {
  const flows = makeFlows([-100, 50, 50, 50]);
  const pb    = fc.calcPayback(flows);
  const dpb   = fc.calcDiscountedPayback(flows, 10);
  assert.ok(dpb > pb, `discounted payback (${dpb}) should exceed classic (${pb})`);
});

test('discounted payback of [−100,50,50,50] @ 10% ≈ 2.35 years', () => {
  const flows = makeFlows([-100, 50, 50, 50]);
  const dpb   = fc.calcDiscountedPayback(flows, 10);
  approx(dpb, 2.35, 0.05);
});

test('discounted payback returns null when project never recovers', () => {
  const flows = makeFlows([-1000, 10, 10, 10]);
  assert.strictEqual(fc.calcDiscountedPayback(flows, 10), null);
});

// ─── calcPI ───────────────────────────────────────────────────────────────────
console.log('\ncalcPI');

test('PI > 1 when NPV > 0', () => {
  assert.ok(fc.calcPI(50, 100) > 1);
});
test('PI < 1 when NPV < 0', () => {
  assert.ok(fc.calcPI(-50, 100) < 1);
});
test('PI = 1 when NPV = 0', () => {
  assert.strictEqual(fc.calcPI(0, 200), 1);
});
test('PI returns null when capex = 0', () => {
  assert.strictEqual(fc.calcPI(100, 0), null);
});

// ─── buildCashFlows (integration) ────────────────────────────────────────────
console.log('\nbuildCashFlows (integration)');

test('year-0 flow has capexInitial as outflow and netCF = −capexInitial (no income)', () => {
  const inputs = {
    horizon: 3, capexInitial: 1000, additionalCapex: {},
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    taxEnabled: false, taxRate: 0, depreciationPeriod: 5
  };
  const flows = fc.buildCashFlows(inputs);
  assert.strictEqual(flows[0].capexAmt,  1000);
  assert.strictEqual(flows[0].netCF, -1000);
});

test('tax reduces net CF vs pre-tax net CF', () => {
  const inputs = {
    horizon: 1, capexInitial: 0, additionalCapex: {},
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 500, growthRate: 0 } },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    taxEnabled: true, taxRate: 20, depreciationPeriod: 5
  };
  const flows = fc.buildCashFlows(inputs);
  // Year 1: income=500, opex=0, dep=0 → tax = 500*0.2 = 100 → netCF = 400
  assert.strictEqual(flows[1].tax, 100);
  assert.strictEqual(flows[1].netCF, 400);
});

// ─── getResults (smoke test) ──────────────────────────────────────────────────
console.log('\ngetResults (smoke test)');

test('getResults returns all expected keys', () => {
  const inputs = {
    horizon: 5, capexInitial: 100000, additionalCapex: {},
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 10000, growthRate: 0 } },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 50000, growthRate: 5 } },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 5000,  growthRate: 0 } },
    discountRate: 8, taxEnabled: true, taxRate: 20, depreciationPeriod: 5
  };
  const r = fc.getResults(inputs);
  ['flows', 'npv', 'irr', 'irrWarning', 'simpleROI', 'payback', 'discountedPayback', 'pi', 'bcr', 'eab']
    .forEach(k => assert.ok(k in r, `Missing key: ${k}`));
});

test('enriched flows have discFactor, discCF, cumulativeDiscCF', () => {
  const inputs = {
    horizon: 2, capexInitial: 100, additionalCapex: {},
    opex:    { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    income:  { mode: 'simple', simple: { startYear: 1, baseAmount: 80, growthRate: 0 } },
    savings: { mode: 'simple', simple: { startYear: 1, baseAmount: 0, growthRate: 0 } },
    discountRate: 10, taxEnabled: false, taxRate: 0, depreciationPeriod: 5
  };
  const r = fc.getResults(inputs);
  r.flows.forEach(f => {
    assert.ok('discFactor'       in f, 'Missing discFactor');
    assert.ok('discCF'           in f, 'Missing discCF');
    assert.ok('cumulativeDiscCF' in f, 'Missing cumulativeDiscCF');
  });
  // discFactor at year 0 should be 1
  assert.strictEqual(r.flows[0].discFactor, 1);
});

// ─── Summary ─────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(40)}`);
console.log(`  ${passed} passed  |  ${failed} failed`);
console.log(`${'─'.repeat(40)}\n`);

if (failed > 0) process.exit(1);
