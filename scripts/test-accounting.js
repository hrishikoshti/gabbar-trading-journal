import assert from 'node:assert/strict';
import { replayPosition, simulateAddPreview } from '../src/services/accounting.js';

// Test 1: Exact 5-stage KPITTECH swing campaign (Buy -> Add -> Partial Exit -> Add -> Final Close)
const kpitExecutions = [
  { id: 1, action: 'INIT_BUY', qty: 100, price: 1000, fees: 0, executed_at: '2026-11-01T09:30:00Z' },
  { id: 2, action: 'ADD',      qty: 50,  price: 1040, fees: 0, executed_at: '2026-11-08T10:15:00Z' },
  { id: 3, action: 'EXIT',     qty: 75,  price: 1200, fees: 0, executed_at: '2026-11-19T14:00:00Z' },
  { id: 4, action: 'ADD',      qty: 25,  price: 1240, fees: 0, executed_at: '2026-12-01T11:00:00Z' },
  { id: 5, action: 'EXIT',     qty: 100, price: 1320, fees: 0, executed_at: '2026-12-14T15:10:00Z' }
];

// Verify intermediate state after Stage 3 (Partial Exit)
const stage3 = replayPosition({
  executions: kpitExecutions.slice(0, 3),
  pivotPrice: 1000,
  initialStop: 930,
  currentStop: 1015,
  accountCapital: 500000
});
assert.equal(stage3.status, 'OPEN');
assert.equal(stage3.open_qty, 75);
assert.equal(Math.round(stage3.avg_cost * 100) / 100, 1013.33);
assert.equal(stage3.realized_pnl, 14000);
assert.equal(stage3.open_risk, 0);
assert.equal(stage3.is_free_roll, true);
assert.equal(stage3.campaign_breakeven_stop, 826.67);

// Verify intermediate state after Stage 4 (Add #2 preserves Exit #1 profit!)
const stage4 = replayPosition({
  executions: kpitExecutions.slice(0, 4),
  pivotPrice: 1000,
  initialStop: 930,
  currentStop: 1150,
  accountCapital: 500000
});
assert.equal(stage4.open_qty, 100);
assert.equal(stage4.avg_cost, 1070);
assert.equal(stage4.realized_pnl, 14000);
assert.equal(stage4.locked_open_profit, 8000);
assert.equal(stage4.worst_case_pnl, 22000);

// Verify Stage 5 (Closed campaign reconciles to exact cash flow: 222000 - 183000 = 39000)
const stage5 = replayPosition({
  executions: kpitExecutions,
  pivotPrice: 1000,
  initialStop: 930,
  currentStop: 1150,
  accountCapital: 500000
});
assert.equal(stage5.status, 'CLOSED');
assert.equal(stage5.open_qty, 0);
assert.equal(stage5.total_buy_value, 183000);
assert.equal(stage5.total_sell_value, 222000);
assert.equal(stage5.realized_pnl, 39000);
assert.equal(stage5.realized_r, 5.57);

// Test 2: Fees deduction accuracy
const withFees = replayPosition({
  executions: [
    { id: 1, action: 'INIT_BUY', qty: 10, price: 100, fees: 15, executed_at: '2026-12-01T10:00:00Z' },
    { id: 2, action: 'EXIT',     qty: 10, price: 120, fees: 25, executed_at: '2026-12-05T10:00:00Z' }
  ],
  pivotPrice: 100,
  initialStop: 92,
  currentStop: 92
});
assert.equal(withFees.realized_pnl, 160); // 200 gross - 15 - 25 = 160
assert.equal(withFees.total_fees, 40);

// Test 3: Over-exit rejection guardrail
assert.throws(() => {
  replayPosition({
    executions: [
      { id: 1, action: 'INIT_BUY', qty: 50, price: 100, executed_at: '2026-12-01T10:00:00Z' },
      { id: 2, action: 'EXIT',     qty: 60, price: 110, executed_at: '2026-12-02T10:00:00Z' }
    ],
    pivotPrice: 100,
    initialStop: 95,
    currentStop: 95
  });
}, /Cannot exit 60 shares/);

// Test 4: Add-Modal live risk preview (Trailing SL vs Initial 1R)
const preview = simulateAddPreview({
  currentOpenQty: 100,
  currentAvgCost: 1000,
  currentRealizedPnl: 0,
  currentStop: 930,
  pivotPrice: 1000,
  initialRiskAmount: 7000,
  addQty: 50,
  addPrice: 1040,
  addFees: 0,
  newStop: 980,
  accountCapital: 500000
});
assert.equal(preview.new_open_qty, 150);
assert.equal(preview.new_avg_cost, 1013.33);
assert.equal(preview.live_open_risk, 5000);
assert.equal(preview.risk_vs_initial_delta, -2000);
assert.equal(preview.pivot_ext_pct, 4);

console.log('✅ All GABBAR v2.0 accounting, fee, guardrail & live-risk tests passed!');
