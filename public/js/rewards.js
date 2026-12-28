/**
 * GABBAR v2.0 — SEPA Quest Gamification Engine
 * Ties XP, Combo Multipliers, Ranks, Badges & Weekly Bounties strictly to
 * risk-management discipline (never reckless trading).
 */

export const RANKS = [
  { level: 1, title: 'Scout', minXp: 0, color: '#94a3b8' },
  { level: 2, title: 'Chart Apprentice', minXp: 120, color: '#38bdf8' },
  { level: 3, title: 'Pivot Hunter', minXp: 300, color: '#22d3ee' },
  { level: 4, title: 'VCP Specialist', minXp: 550, color: '#34d399' },
  { level: 5, title: 'Risk Architect', minXp: 900, color: '#a3e635' },
  { level: 6, title: 'Stage 2 Tactician', minXp: 1350, color: '#facc15' },
  { level: 7, title: 'Pyramid Master', minXp: 1900, color: '#fb923c' },
  { level: 8, title: 'Free-Roll Commander', minXp: 2600, color: '#f472b6' },
  { level: 9, title: 'SEPA Warlord', minXp: 3500, color: '#c084fc' },
  { level: 10, title: 'GABBAR', minXp: 4800, color: '#f59e0b' },
];

export const BADGE_DEFINITIONS = {
  FIRST_BLOOD: {
    code: 'FIRST_BLOOD',
    title: 'First Breakout',
    description: 'Logged your first disciplined position in PostgreSQL.',
    icon: '🎯',
    xpBonus: 50,
  },
  FREE_ROLLER: {
    code: 'FREE_ROLLER',
    title: 'House Money',
    description: 'Trailed a stop-loss into a zero-risk Free-Roll position.',
    icon: '🛡️',
    xpBonus: 75,
  },
  PYRAMID_ARCHITECT: {
    code: 'PYRAMID_ARCHITECT',
    title: 'Pyramid Architect',
    description: 'Scaled into a winning position while keeping live risk <= Initial 1R.',
    icon: '🔺',
    xpBonus: 80,
  },
  FIFTY_PERCENT_PRO: {
    code: 'FIFTY_PERCENT_PRO',
    title: '50% Rule Tactician',
    description: 'Booked a profitable partial exit and protected remaining shares.',
    icon: '✂️',
    xpBonus: 75,
  },
  IRON_STOP: {
    code: 'IRON_STOP',
    title: 'Iron Discipline',
    description: 'Honored your stop cleanly on a losing trade (loss <= 1.15R).',
    icon: '🧊',
    xpBonus: 60,
  },
  MONSTER_3R: {
    code: 'MONSTER_3R',
    title: '3R Monster Catcher',
    description: 'Closed a swing campaign at +3.0R or higher.',
    icon: '🔥',
    xpBonus: 150,
  },
  STREAK_SNIPER: {
    code: 'STREAK_SNIPER',
    title: '5-Combo Sniper',
    description: 'Reached a 5x consecutive Discipline Streak with zero rule breaches.',
    icon: '⚡',
    xpBonus: 100,
  },
  HEAT_GUARDIAN: {
    code: 'HEAT_GUARDIAN',
    title: 'Audit Chronicler',
    description: 'Logged 10+ total executions with full risk telemetry.',
    icon: '📘',
    xpBonus: 90,
  },
};

export function getMultiplierForStreak(streak) {
  if (streak >= 10) return 2.0;
  if (streak >= 6) return 1.5;
  if (streak >= 3) return 1.25;
  return 1.0;
}

export function getRankInfo(totalXp) {
  let current = RANKS[0];
  let next = RANKS[1];
  for (let i = 0; i < RANKS.length; i++) {
    if (totalXp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] || null;
    }
  }
  const progressPct = next
    ? Math.min(100, Math.round(((totalXp - current.minXp) / (next.minXp - current.minXp)) * 100))
    : 100;
  return {
    level: current.level,
    title: current.title,
    color: current.color,
    total_xp: totalXp,
    current_level_min_xp: current.minXp,
    next_level_xp: next ? next.minXp : current.minXp,
    next_level_title: next ? next.title : 'MAX RANK',
    xp_to_next: next ? Math.max(0, next.minXp - totalXp) : 0,
    progress_pct: progressPct,
  };
}

// Coach preview only. The server remains authoritative.
export function forecast({ game, positions, rules }, before, after, action, fill) {
  const rewards = [],
    codes = new Set();
  let { streak, best_streak } = game;
  const award = (code, title, base, badge) => {
    streak = base ? streak + 1 : 0;
    best_streak = Math.max(best_streak, streak);
    const multiplier = getMultiplierForStreak(streak);
    rewards.push({
      code,
      title,
      base,
      multiplier,
      xp: Math.round(base * multiplier),
      streak,
      is_rule_breach: !base,
    });
    if (badge) codes.add(badge);
  };
  const unlock = () => {
    if (!before?.is_free_roll && after.is_free_roll)
      award('FREE_ROLL_UNLOCKED', 'Free-Roll unlocked', 50, 'FREE_ROLLER');
  };
  const lower = () => award('STOP_WIDENED_BREACH', 'Lowered stop-loss', 0);
  const change = after.current_stop - before?.current_stop;
  const { realized_r: r, realized_pnl: pnl } = after;
  if (action === 'new') {
    if (fill.pivot_ext_pct > rules.max_pivot_ext_pct || after.stop_distance_pct > rules.max_stop_pct)
      award('ENTRY_RULE_BREACH', 'Entry outside limits', 0);
    else award('CLEAN_BREAKOUT_ENTRY', 'Clean breakout', 25, 'FIRST_BLOOD');
    if (after.thesis?.trim().length >= 12 || after.catalyst_date)
      award('AUDIT_JOURNALIST', 'Thesis / catalyst documented', 15);
  } else if (action === 'add') {
    if (change < 0) lower();
    else if (after.open_risk <= after.initial_risk_amount + 1)
      award('DISCIPLINED_PYRAMID', 'Disciplined pyramid', 35, 'PYRAMID_ARCHITECT');
    else award('POSITION_SCALED', 'Position scaled', 15);
    unlock();
  } else if (action === 'stop') {
    if (Math.abs(change) > 1e-4) {
      if (change < 0) lower();
      else award('TRAILING_STOP_RAISED', 'Trailing stop raised', 15);
    }
    unlock();
  } else if (action === 'exit') {
    if (after.status === 'OPEN') {
      if (Math.round(fill.realized_pnl * 100) > 0) {
        award('PARTIAL_PROFIT_BANKED', 'Partial profit banked', 40, 'FIFTY_PERCENT_PRO');
        unlock();
      }
    } else if (r >= 3) award('MONSTER_WIN_3R', '3R+ Monster', 100, 'MONSTER_3R');
    else if (r >= 2) award('STRONG_WIN_2R', 'Multi-R winner', 60);
    else if (pnl >= 0) award('GREEN_CLOSE', 'Green close', 30);
    else if (r >= -1.15) award('IRON_DISCIPLINE_STOP', 'Disciplined loss', 20, 'IRON_STOP');
    else award('OVERSIZED_LOSS_BREACH', 'Oversized loss', 0);
  }
  if (rewards.length) {
    if (streak >= 5) codes.add('STREAK_SNIPER');
    const count = positions.reduce((n, p) => n + Number(p.buy_count) + Number(p.exit_count), 0);
    if (count + Number(action !== 'stop') >= 10) codes.add('HEAT_GUARDIAN');
  }
  const new_badges = game.badges.filter((b) => !b.unlocked && codes.has(b.code));
  const xp_delta = rewards.reduce((s, x) => s + x.xp, 0) + new_badges.reduce((s, x) => s + x.xpBonus, 0);
  const rank = getRankInfo(game.rank.total_xp + xp_delta);
  return {
    rewards,
    new_badges,
    xp_delta,
    rank,
    streak,
    best_streak,
    multiplier: getMultiplierForStreak(streak),
    leveled_up: rank.level > game.rank.level,
  };
}
