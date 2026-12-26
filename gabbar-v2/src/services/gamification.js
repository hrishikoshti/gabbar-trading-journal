/**
 * GABBAR v2.0 — SEPA Quest Gamification Engine
 * Ties XP, Combo Multipliers, Ranks, Badges & Weekly Bounties strictly to
 * risk-management discipline (never reckless trading).
 */

export const RANKS = [
  { level: 1,  title: 'Scout',               minXp: 0,    color: '#94a3b8' },
  { level: 2,  title: 'Chart Apprentice',    minXp: 120,  color: '#38bdf8' },
  { level: 3,  title: 'Pivot Hunter',        minXp: 300,  color: '#22d3ee' },
  { level: 4,  title: 'VCP Specialist',      minXp: 550,  color: '#34d399' },
  { level: 5,  title: 'Risk Architect',      minXp: 900,  color: '#a3e635' },
  { level: 6,  title: 'Stage 2 Tactician',   minXp: 1350, color: '#facc15' },
  { level: 7,  title: 'Pyramid Master',      minXp: 1900, color: '#fb923c' },
  { level: 8,  title: 'Free-Roll Commander', minXp: 2600, color: '#f472b6' },
  { level: 9,  title: 'SEPA Warlord',        minXp: 3500, color: '#c084fc' },
  { level: 10, title: 'GABBAR',              minXp: 4800, color: '#f59e0b' }
];

export const BADGE_DEFINITIONS = {
  FIRST_BLOOD: {
    code: 'FIRST_BLOOD',
    title: 'First Breakout',
    description: 'Logged your first disciplined position in PostgreSQL.',
    icon: '🎯',
    xpBonus: 50
  },
  FREE_ROLLER: {
    code: 'FREE_ROLLER',
    title: 'House Money',
    description: 'Trailed a stop-loss into a zero-risk Free-Roll position.',
    icon: '🛡️',
    xpBonus: 75
  },
  PYRAMID_ARCHITECT: {
    code: 'PYRAMID_ARCHITECT',
    title: 'Pyramid Architect',
    description: 'Scaled into a winning position while keeping live risk <= Initial 1R.',
    icon: '🔺',
    xpBonus: 80
  },
  FIFTY_PERCENT_PRO: {
    code: 'FIFTY_PERCENT_PRO',
    title: '50% Rule Tactician',
    description: 'Booked a profitable partial exit and protected remaining shares.',
    icon: '✂️',
    xpBonus: 75
  },
  IRON_STOP: {
    code: 'IRON_STOP',
    title: 'Iron Discipline',
    description: 'Honored your stop cleanly on a losing trade (loss <= 1.15R).',
    icon: '🧊',
    xpBonus: 60
  },
  MONSTER_3R: {
    code: 'MONSTER_3R',
    title: '3R Monster Catcher',
    description: 'Closed a swing campaign at +3.0R or higher.',
    icon: '🔥',
    xpBonus: 150
  },
  STREAK_SNIPER: {
    code: 'STREAK_SNIPER',
    title: '5-Combo Sniper',
    description: 'Reached a 5x consecutive Discipline Streak with zero rule breaches.',
    icon: '⚡',
    xpBonus: 100
  },
  HEAT_GUARDIAN: {
    code: 'HEAT_GUARDIAN',
    title: 'Audit Chronicler',
    description: 'Logged 10+ total executions with full risk telemetry.',
    icon: '📘',
    xpBonus: 90
  }
};

export function getMultiplierForStreak(streak) {
  if (streak >= 10) return 2.0;
  if (streak >= 6)  return 1.5;
  if (streak >= 3)  return 1.25;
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
    progress_pct: progressPct
  };
}

/**
 * Awards XP (or records a streak-breaking breach) inside an active DB transaction.
 * Returns feedback payload so the frontend can immediately fire floating +XP animations,
 * level-up fanfares, and badge unlock notifications.
 */
export async function recordGamificationEvents(client, events = []) {
  if (!events.length) return { xp_delta: 0, rewards: [], new_badges: [], leveled_up: false };

  // Lock gamification_state row to keep streak & total_xp strictly consistent under ACID
  const { rows: stateRows } = await client.query(
    `SELECT value FROM app_settings WHERE key = 'gamification_state' FOR UPDATE`
  );
  const state = stateRows[0]?.value || { streak: 0, best_streak: 0, total_xp: 0 };
  const prevRank = getRankInfo(state.total_xp || 0);

  let xpDelta = 0;
  const rewards = [];

  for (const ev of events) {
    if (ev.isRuleBreach) {
      state.streak = 0;
      await client.query(
        `INSERT INTO gamification_ledger
          (position_id, execution_id, event_code, title, base_xp, multiplier, xp_awarded, streak_after, is_rule_breach)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,TRUE)`,
        [ev.positionId || null, ev.executionId || null, ev.code, ev.title, 0, 1.0, 0, 0]
      );
      rewards.push({ code: ev.code, title: ev.title, xp: 0, is_rule_breach: true, streak: 0 });
    } else {
      state.streak = (state.streak || 0) + 1;
      state.best_streak = Math.max(state.best_streak || 0, state.streak);
      const mult = getMultiplierForStreak(state.streak);
      const awarded = Math.round(ev.baseXp * mult);
      state.total_xp = (state.total_xp || 0) + awarded;
      xpDelta += awarded;

      await client.query(
        `INSERT INTO gamification_ledger
          (position_id, execution_id, event_code, title, base_xp, multiplier, xp_awarded, streak_after, is_rule_breach)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE)`,
        [ev.positionId || null, ev.executionId || null, ev.code, ev.title, ev.baseXp, mult, awarded, state.streak]
      );
      rewards.push({
        code: ev.code,
        title: ev.title,
        xp: awarded,
        multiplier: mult,
        streak: state.streak,
        is_rule_breach: false
      });
    }
  }

  // Check and unlock any newly earned badges
  const newBadges = [];
  const candidateCodes = new Set(events.flatMap((e) => e.unlockBadges || []));
  if (state.streak >= 5) candidateCodes.add('STREAK_SNIPER');

  const { rows: execCountRows } = await client.query('SELECT COUNT(*)::int AS cnt FROM executions');
  if ((execCountRows[0]?.cnt || 0) >= 10) candidateCodes.add('HEAT_GUARDIAN');

  for (const code of candidateCodes) {
    const def = BADGE_DEFINITIONS[code];
    if (!def) continue;
    const { rowCount } = await client.query(
      `INSERT INTO badge_unlocks (badge_code, title, description, icon, xp_bonus)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (badge_code) DO NOTHING`,
      [def.code, def.title, def.description, def.icon, def.xpBonus]
    );
    if (rowCount > 0) {
      state.total_xp += def.xpBonus;
      xpDelta += def.xpBonus;
      await client.query(
        `INSERT INTO gamification_ledger
          (event_code, title, base_xp, multiplier, xp_awarded, streak_after, is_rule_breach)
         VALUES ($1,$2,$3,1.00,$4,$5,FALSE)`,
        [`BADGE_${def.code}`, `Badge Unlocked: ${def.title}`, def.xpBonus, def.xpBonus, state.streak]
      );
      newBadges.push(def);
    }
  }

  await client.query(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ('gamification_state', $1::jsonb, NOW())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [JSON.stringify(state)]
  );

  const nextRank = getRankInfo(state.total_xp);
  return {
    xp_delta: xpDelta,
    rewards,
    new_badges: newBadges,
    leveled_up: nextRank.level > prevRank.level,
    rank: nextRank,
    streak: state.streak,
    best_streak: state.best_streak,
    multiplier: getMultiplierForStreak(state.streak)
  };
}

/**
 * Computes full HUD profile including rolling 7-day Weekly Quests / Bounties.
 */
export async function getGamificationProfile(clientOrPool) {
  const [{ rows: stateRows }, { rows: badges }, { rows: recent }, { rows: weekStats }] =
    await Promise.all([
      clientOrPool.query(`SELECT value FROM app_settings WHERE key = 'gamification_state'`),
      clientOrPool.query(`SELECT * FROM badge_unlocks ORDER BY unlocked_at DESC`),
      clientOrPool.query(`SELECT * FROM gamification_ledger ORDER BY created_at DESC LIMIT 20`),
      clientOrPool.query(`
        SELECT
          COUNT(*) FILTER (WHERE NOT is_rule_breach)::int AS clean_actions,
          COUNT(*) FILTER (WHERE is_rule_breach)::int     AS breaches,
          COUNT(*) FILTER (WHERE event_code = 'FREE_ROLL_UNLOCKED')::int AS free_rolls,
          COUNT(*) FILTER (WHERE event_code = 'DISCIPLINED_PYRAMID')::int AS clean_adds,
          COALESCE(SUM(xp_awarded), 0)::int AS weekly_xp
        FROM gamification_ledger
        WHERE created_at >= NOW() - INTERVAL '7 days'
      `)
    ]);

  const state = stateRows[0]?.value || { streak: 0, best_streak: 0, total_xp: 0 };
  const w = weekStats[0] || { clean_actions: 0, breaches: 0, free_rolls: 0, clean_adds: 0, weekly_xp: 0 };
  const unlockedSet = new Set(badges.map((b) => b.badge_code));

  const quests = [
    {
      id: 'weekly_clean_5',
      title: 'Sniper Execution',
      subtitle: 'Log 5 disciplined actions this week',
      current: Math.min(5, w.clean_actions),
      target: 5,
      reward_label: 'Streak Boost'
    },
    {
      id: 'weekly_freeroll_1',
      title: 'Zero-Risk Guardian',
      subtitle: 'Unlock 1 Free-Roll trailing stop this week',
      current: Math.min(1, w.free_rolls),
      target: 1,
      reward_label: '+50 XP'
    },
    {
      id: 'weekly_pyramid_1',
      title: 'Disciplined Scale-In',
      subtitle: 'Complete 1 Pyramid Add within 1R cap',
      current: Math.min(1, w.clean_adds),
      target: 1,
      reward_label: '+35 XP'
    }
  ];

  return {
    rank: getRankInfo(state.total_xp || 0),
    streak: state.streak || 0,
    best_streak: state.best_streak || 0,
    multiplier: getMultiplierForStreak(state.streak || 0),
    weekly_xp: w.weekly_xp,
    weekly_breaches: w.breaches,
    quests,
    badges: Object.values(BADGE_DEFINITIONS).map((def) => ({
      ...def,
      unlocked: unlockedSet.has(def.code),
      unlocked_at: badges.find((b) => b.badge_code === def.code)?.unlocked_at || null
    })),
    recent_ledger: recent
  };
}
