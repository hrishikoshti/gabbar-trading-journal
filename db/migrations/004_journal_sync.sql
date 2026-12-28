-- Additive upgrade for the existing single-journal installation.
-- Do not re-seed settings or infer entry limits for historical trades.
CREATE TABLE journal_profile (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  journal_id uuid NOT NULL DEFAULT gen_random_uuid(),
  revision bigint NOT NULL DEFAULT 0,
  goals text[] CHECK (cardinality(goals) = 3)
);
INSERT INTO journal_profile DEFAULT VALUES;

CREATE TABLE campaign_reviews (
  review_id bigserial PRIMARY KEY,
  position_id bigint REFERENCES positions(id) ON DELETE SET NULL,
  -- Preserve the original identity and earned progress after a campaign is removed.
  campaign_id bigint NOT NULL,
  symbol text NOT NULL,
  review_day date NOT NULL,
  axis smallint NOT NULL CHECK (axis BETWEEN 0 AND 2),
  level smallint NOT NULL CHECK (level BETWEEN 1 AND 100),
  prompt text NOT NULL,
  note text NOT NULL CHECK (char_length(note) BETWEEN 1 AND 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, axis, review_day)
);
CREATE INDEX campaign_reviews_position_idx ON campaign_reviews(position_id);

CREATE TABLE battle_plans (
  position_id bigint PRIMARY KEY REFERENCES positions(id) ON DELETE CASCADE,
  trigger_text text NOT NULL,
  response text NOT NULL,
  bias text NOT NULL DEFAULT '',
  plan_day date NOT NULL
);

CREATE TABLE entry_sizing (
  position_id bigint PRIMARY KEY REFERENCES positions(id) ON DELETE CASCADE,
  checked_count smallint NOT NULL,
  check_count smallint NOT NULL CHECK (check_count > 0),
  tier_pct numeric NOT NULL,
  account_capital numeric NOT NULL,
  trade_cap_pct numeric NOT NULL,
  heat_cap_pct numeric NOT NULL,
  open_risk numeric NOT NULL,
  deployed_capital numeric NOT NULL,
  risk_budget numeric NOT NULL,
  recommended_qty bigint NOT NULL,
  actual_qty numeric(14,4) NOT NULL,
  actual_risk numeric NOT NULL,
  fill_price numeric(14,4) NOT NULL,
  initial_stop numeric(14,4) NOT NULL,
  fees numeric(14,4) NOT NULL,
  limiting_factor text NOT NULL,
  calculator jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CHECK (checked_count BETWEEN 0 AND check_count)
);

DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'gabbar_app') THEN GRANT SELECT, INSERT, UPDATE, DELETE ON journal_profile, campaign_reviews, battle_plans, entry_sizing TO gabbar_app; GRANT USAGE, SELECT ON SEQUENCE campaign_reviews_review_id_seq TO gabbar_app; END IF; END $$;
