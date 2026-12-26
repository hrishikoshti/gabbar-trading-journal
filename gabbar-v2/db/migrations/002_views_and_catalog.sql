-- ============================================================================
-- GABBAR v2.0 — Migration 002: Reusable Analytical & Self-Describing Views
-- ============================================================================

CREATE OR REPLACE VIEW v_position_summary AS
WITH exec_agg AS (
  SELECT
    e.position_id,
    COUNT(*) FILTER (WHERE e.action IN ('INIT_BUY', 'ADD')) AS buy_count,
    COUNT(*) FILTER (WHERE e.action = 'ADD')                AS add_count,
    COUNT(*) FILTER (WHERE e.action = 'EXIT')               AS exit_count,
    COALESCE(SUM(e.qty) FILTER (WHERE e.action IN ('INIT_BUY', 'ADD')), 0) AS total_bought_qty,
    COALESCE(SUM(e.qty) FILTER (WHERE e.action = 'EXIT'), 0)               AS total_sold_qty,
    COALESCE(SUM(e.qty * e.price) FILTER (WHERE e.action IN ('INIT_BUY', 'ADD')), 0) AS total_buy_value,
    COALESCE(SUM(e.qty * e.price) FILTER (WHERE e.action = 'EXIT'), 0)               AS total_sell_value,
    COALESCE(SUM(e.fees), 0)                                               AS total_fees,
    COALESCE(SUM(e.realized_pnl), 0)                                       AS realized_pnl
  FROM executions e
  GROUP BY e.position_id
),
latest_exec AS (
  SELECT DISTINCT ON (position_id)
    position_id,
    avg_cost_snapshot AS current_avg_cost,
    open_qty_after    AS open_qty,
    executed_at       AS last_execution_at
  FROM executions
  ORDER BY position_id, executed_at DESC, id DESC
)
SELECT
  p.*,
  COALESCE(le.open_qty, 0)::NUMERIC(14,4)          AS open_qty,
  COALESCE(le.current_avg_cost, 0)::NUMERIC(14,4)  AS avg_cost,
  COALESCE(ea.buy_count, 0)                        AS buy_count,
  COALESCE(ea.add_count, 0)                        AS add_count,
  COALESCE(ea.exit_count, 0)                       AS exit_count,
  COALESCE(ea.total_bought_qty, 0)::NUMERIC(14,4)  AS total_bought_qty,
  COALESCE(ea.total_sold_qty, 0)::NUMERIC(14,4)    AS total_sold_qty,
  COALESCE(ea.total_buy_value, 0)::NUMERIC(14,4)   AS total_buy_value,
  COALESCE(ea.total_sell_value, 0)::NUMERIC(14,4)  AS total_sell_value,
  COALESCE(ea.total_fees, 0)::NUMERIC(14,4)        AS total_fees,
  COALESCE(ea.realized_pnl, 0)::NUMERIC(14,4)      AS realized_pnl,
  -- Live Open Risk (0 once stop >= avg_cost)
  CASE
    WHEN p.status = 'OPEN' AND COALESCE(le.open_qty, 0) > 0
      THEN GREATEST(0, COALESCE(le.open_qty, 0) * (COALESCE(le.current_avg_cost, 0) - p.current_stop))
    ELSE 0
  END::NUMERIC(14,4) AS open_risk,
  -- Worst-case campaign net P&L if current stop is hit right now
  CASE
    WHEN p.status = 'OPEN' AND COALESCE(le.open_qty, 0) > 0
      THEN COALESCE(ea.realized_pnl, 0) + COALESCE(le.open_qty, 0) * (p.current_stop - COALESCE(le.current_avg_cost, 0))
    ELSE COALESCE(ea.realized_pnl, 0)
  END::NUMERIC(14,4) AS worst_case_pnl,
  -- True Campaign Breakeven Stop (accounts for already-banked partial profits)
  CASE
    WHEN p.status = 'OPEN' AND COALESCE(le.open_qty, 0) > 0
      THEN GREATEST(0, COALESCE(le.current_avg_cost, 0) - (COALESCE(ea.realized_pnl, 0) / le.open_qty))
    ELSE NULL
  END::NUMERIC(14,4) AS campaign_breakeven_stop,
  -- Open Market Cost Exposure (for Position Weight %)
  CASE
    WHEN p.status = 'OPEN' AND COALESCE(le.open_qty, 0) > 0
      THEN COALESCE(le.open_qty, 0) * COALESCE(le.current_avg_cost, 0)
    ELSE 0
  END::NUMERIC(14,4) AS open_exposure,
  -- R-Multiple against locked original 1R
  CASE
    WHEN p.initial_risk_amount > 0
      THEN ROUND((COALESCE(ea.realized_pnl, 0) / p.initial_risk_amount)::numeric, 2)
    ELSE 0
  END AS realized_r,
  -- Days Held
  GREATEST(0, EXTRACT(DAY FROM (COALESCE(p.closed_at, NOW()) - p.opened_at))::INT) AS days_held,
  -- Days until Catalyst
  CASE
    WHEN p.catalyst_date IS NOT NULL
      THEN (p.catalyst_date - CURRENT_DATE)
    ELSE NULL
  END AS catalyst_days_left
FROM positions p
LEFT JOIN exec_agg ea ON ea.position_id = p.id
LEFT JOIN latest_exec le ON le.position_id = p.id;

COMMENT ON VIEW v_position_summary IS 'Real-time denormalized projection of every position with running weighted average, live open risk, worst-case P&L, campaign breakeven stop, R-multiple, and days held.';

-- Self-describing database dictionary view
CREATE OR REPLACE VIEW v_schema_catalog AS
SELECT
  c.table_name,
  obj_description((quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass, 'pg_class') AS table_description,
  c.ordinal_position,
  c.column_name,
  c.data_type,
  c.is_nullable,
  c.column_default,
  col_description((quote_ident(c.table_schema) || '.' || quote_ident(c.table_name))::regclass, c.ordinal_position) AS column_description
FROM information_schema.columns c
WHERE c.table_schema = 'public'
ORDER BY c.table_name, c.ordinal_position;

COMMENT ON VIEW v_schema_catalog IS 'Self-describing PostgreSQL metadata catalog exposing table/column types, defaults, and business definitions.';
