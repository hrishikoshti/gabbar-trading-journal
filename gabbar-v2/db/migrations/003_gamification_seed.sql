-- ============================================================================
-- GABBAR v2.0 — Migration 003: Idempotent Default Settings
-- ============================================================================

INSERT INTO app_settings (key, value)
VALUES
  ('account_capital', '500000'::jsonb),
  ('max_stop_pct', '8'::jsonb),
  ('max_pivot_ext_pct', '5'::jsonb),
  ('max_risk_per_trade_pct', '1.5'::jsonb),
  ('max_portfolio_heat_pct', '6'::jsonb),
  ('active_skin', '"terminal"'::jsonb),
  ('sound_enabled', 'true'::jsonb),
  ('reduced_motion', 'false'::jsonb),
  ('gamification_state', '{"streak":0,"best_streak":0,"total_xp":0}'::jsonb)
ON CONFLICT (key) DO NOTHING;
