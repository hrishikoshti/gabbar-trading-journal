-- ============================================================================
-- GABBAR v2.0 — Migration 001: Normalized 3NF Core Schema & Self-Describing Metadata
-- ============================================================================

CREATE TABLE IF NOT EXISTS positions (
  id                  BIGSERIAL PRIMARY KEY,
  symbol              TEXT NOT NULL CHECK (char_length(trim(symbol)) BETWEEN 1 AND 32),
  exchange            TEXT NOT NULL DEFAULT 'NSE' CHECK (exchange IN ('NSE', 'BSE')),
  status              TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
  setup_tag           TEXT NOT NULL DEFAULT 'VCP',
  market_stage        TEXT NOT NULL DEFAULT 'Stage 2',
  pivot_price         NUMERIC(14,4) NOT NULL CHECK (pivot_price > 0),
  initial_stop        NUMERIC(14,4) NOT NULL CHECK (initial_stop > 0),
  current_stop        NUMERIC(14,4) NOT NULL CHECK (current_stop > 0),
  initial_risk_amount NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (initial_risk_amount >= 0),
  catalyst_date       DATE,
  chart_url           TEXT,
  thesis              TEXT DEFAULT '',
  checklist           JSONB NOT NULL DEFAULT '{}'::jsonb,
  tags                TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  opened_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at           TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_closed_at_consistency CHECK (
    (status = 'OPEN' AND closed_at IS NULL) OR
    (status = 'CLOSED' AND closed_at IS NOT NULL)
  )
);

CREATE TABLE IF NOT EXISTS executions (
  id                BIGSERIAL PRIMARY KEY,
  position_id       BIGINT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
  action            TEXT NOT NULL CHECK (action IN ('INIT_BUY', 'ADD', 'EXIT')),
  tranche_num       INT NOT NULL DEFAULT 1 CHECK (tranche_num >= 1),
  qty               NUMERIC(14,4) NOT NULL CHECK (qty > 0),
  price             NUMERIC(14,4) NOT NULL CHECK (price > 0),
  fees              NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (fees >= 0),
  avg_cost_snapshot NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (avg_cost_snapshot >= 0),
  open_qty_after    NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (open_qty_after >= 0),
  realized_pnl      NUMERIC(14,4) NOT NULL DEFAULT 0,
  pivot_ext_pct     NUMERIC(8,2),
  note              TEXT DEFAULT '',
  broker_order_id   TEXT,
  executed_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS position_events (
  id          BIGSERIAL PRIMARY KEY,
  position_id BIGINT NOT NULL REFERENCES positions(id) ON DELETE CASCADE,
  event_type  TEXT NOT NULL CHECK (
    event_type IN ('OPENED', 'ADDED', 'PARTIAL_EXIT', 'CLOSED', 'STOP_RAISED', 'STOP_LOWERED', 'NOTE', 'RULE_BREACH', 'FREE_ROLL')
  ),
  old_value   TEXT,
  new_value   TEXT,
  note        TEXT DEFAULT '',
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gamification_ledger (
  id             BIGSERIAL PRIMARY KEY,
  position_id    BIGINT REFERENCES positions(id) ON DELETE SET NULL,
  execution_id   BIGINT REFERENCES executions(id) ON DELETE SET NULL,
  event_code     TEXT NOT NULL,
  title          TEXT NOT NULL,
  base_xp        INT NOT NULL,
  multiplier     NUMERIC(4,2) NOT NULL DEFAULT 1.00,
  xp_awarded     INT NOT NULL,
  streak_after   INT NOT NULL DEFAULT 0,
  is_rule_breach BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS badge_unlocks (
  badge_code  TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  icon        TEXT NOT NULL,
  xp_bonus    INT NOT NULL DEFAULT 0,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Performance Indexes (Scalable Querying)
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_positions_status_opened ON positions (status, opened_at DESC);
CREATE INDEX IF NOT EXISTS idx_positions_symbol        ON positions (UPPER(symbol));
CREATE INDEX IF NOT EXISTS idx_positions_checklist_gin ON positions USING GIN (checklist);
CREATE INDEX IF NOT EXISTS idx_positions_tags_gin      ON positions USING GIN (tags);

CREATE INDEX IF NOT EXISTS idx_executions_pos_time     ON executions (position_id, executed_at ASC, id ASC);
CREATE INDEX IF NOT EXISTS idx_executions_action       ON executions (action);
CREATE UNIQUE INDEX IF NOT EXISTS uq_executions_broker_order
  ON executions (broker_order_id) WHERE broker_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_events_pos_time         ON position_events (position_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_gamification_time       ON gamification_ledger (created_at DESC);

-- ============================================================================
-- Automatic updated_at trigger
-- ============================================================================
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_positions_updated_at ON positions;
CREATE TRIGGER trg_positions_updated_at
  BEFORE UPDATE ON positions
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ============================================================================
-- Self-Describing Catalog Metadata (PostgreSQL COMMENT ON)
-- Queryable directly via v_schema_catalog or /api/catalog
-- ============================================================================
COMMENT ON TABLE positions IS 'Parent swing trading campaign from INIT_BUY to final close; locks pivot_price and initial_risk_amount (1R).';
COMMENT ON COLUMN positions.pivot_price IS 'Original SEPA/CAN SLIM breakout pivot price locked at entry for extension discipline.';
COMMENT ON COLUMN positions.initial_stop IS 'Original planned stop-loss price defining locked 1R risk.';
COMMENT ON COLUMN positions.current_stop IS 'Active trailing stop-loss price updated atomically during adds or stop raises.';
COMMENT ON COLUMN positions.initial_risk_amount IS 'Frozen 1R rupee risk = init_qty * max(0, init_price - initial_stop).';
COMMENT ON COLUMN positions.catalyst_date IS 'Optional upcoming earnings/results date for binary overnight gap defense.';

COMMENT ON TABLE executions IS 'Immutable-by-default chronological ledger of INIT_BUY, ADD, and EXIT fills using running weighted-average cost basis.';
COMMENT ON COLUMN executions.avg_cost_snapshot IS 'Running weighted average cost basis per share immediately after this fill.';
COMMENT ON COLUMN executions.realized_pnl IS 'Locked net realized P&L on EXIT fills = qty*(price - avg_cost) - fees.';
COMMENT ON COLUMN executions.broker_order_id IS 'Nullable unique broker execution ID enabling idempotent Zerodha/Dhan API sync.';

COMMENT ON TABLE position_events IS 'Non-fill trade management audit log (trailing stop raises, free-roll milestones, rule breaches, notes).';
COMMENT ON TABLE gamification_ledger IS 'Append-only SEPA Quest XP & Discipline Streak ledger tying points strictly to risk discipline.';
COMMENT ON TABLE badge_unlocks IS 'Persistent unlocked achievements awarded for trading execution mastery.';
COMMENT ON TABLE app_settings IS 'Key-value JSONB configuration store (account capital, risk limits, active UI skin, sound preference).';
