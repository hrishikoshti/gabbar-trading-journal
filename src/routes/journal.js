import express, { Router } from 'express';
import { withTransaction } from '../config/db.js';
import { reviewProgress } from '../../public/js/levels.js';

const router = Router();
const day = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata' }).format(new Date());
function check(ok, message = 'Invalid journal record.', status = 400) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function text(value, max, min = 0) {
  check(typeof value === 'string' && value.trim().length >= min && value.length <= max && !value.includes('\0'));
  return value.trim();
}
function date(value) {
  check(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value && value <= day());
  return value;
}
function goals(values) {
  check(Array.isArray(values) && values.length === 3);
  return values.map(v => text(v, 128));
}
function plan(p) {
  return [text(p?.trigger, 500, 1), text(p?.response, 500, 1), text(p?.bias ?? '', 180)];
}
function review(e) {
  check(Number.isSafeInteger(e?.id) && e.id > 0 && [0, 1, 2].includes(e.axis) &&
    Number.isInteger(e.level) && e.level >= 1 && e.level <= 100);
  return { id: e.id, symbol: text(e.symbol, 32, 1), day: date(e.day), level: e.level,
    axis: e.axis, note: text(e.note, 1000, 12), prompt: text(e.prompt, 128, 1) };
}

async function read(client, write = false) {
  // Hold the profile lock across all reads so no response mixes two revisions.
  const { rows: [profile] } = await client.query(
    'SELECT journal_id, revision, goals FROM journal_profile WHERE singleton FOR ' + (write ? 'UPDATE' : 'SHARE'));
  const { rows: entries } = await client.query(`SELECT campaign_id AS id,symbol,review_day::text AS day,
    axis,level,note,prompt FROM campaign_reviews ORDER BY review_day DESC, review_id DESC`);
  const { rows } = await client.query(`SELECT p.id,p.exchange,p.symbol,b.trigger_text,b.response,b.bias,b.plan_day::text AS day
    FROM battle_plans b JOIN positions p ON p.id=b.position_id`);
  const plans = Object.fromEntries(rows.map(p => [[p.id,p.exchange,p.symbol].join('/'),
    { trigger: p.trigger_text, response: p.response, bias: p.bias, date: p.day }]));
  return { journalId: profile.journal_id, revision: profile.revision, custom: profile.goals ?? [], entries, plans };
}

async function importHistory(client, input, current) {
  check(Array.isArray(input?.entries) && input.entries.length <= 5000 && Array.isArray(input.custom));
  const entries = input.entries.map(review).reverse();
  if (!current.custom.length && input.custom.length)
    await client.query('UPDATE journal_profile SET goals=$1 WHERE singleton', [goals(input.custom)]);
  // Missing campaigns may have been deleted. Keep their review history detached.
  const added = await client.query(`INSERT INTO campaign_reviews
      (position_id,campaign_id,symbol,review_day,axis,level,note,prompt)
    SELECT p.id,r.id,r.symbol,r.day,r.axis,r.level,r.note,r.prompt
    FROM jsonb_to_recordset($1::jsonb) AS r(id bigint,symbol text,day date,axis smallint,level smallint,note text,prompt text)
    LEFT JOIN positions p ON p.id=r.id
    WHERE p.id IS NULL OR p.symbol=r.symbol
    ON CONFLICT (campaign_id,axis,review_day) DO NOTHING`, [JSON.stringify(entries)]);
  let skipped = entries.length - added.rowCount;
  for (const [key, value] of Object.entries(input.plans ?? {})) {
    const result = await client.query(`INSERT INTO battle_plans (position_id,trigger_text,response,bias,plan_day)
      SELECT id,$2,$3,$4,$5 FROM positions WHERE concat_ws('/',id,exchange,symbol)=$1
      ON CONFLICT (position_id) DO NOTHING`, [key, ...plan(value), date(value.date)]);
    if (!result.rowCount) skipped++;
  }
  const audio = input.audio ?? {};
  for (const key of ['ambience_volume', 'effects_volume', 'hover_sounds']) {
    const v = audio[key];
    if (key === 'hover_sounds' ? typeof v === 'boolean' : Number.isInteger(v) && v >= 0 && v <= 100)
      await client.query(`INSERT INTO app_settings(key,value) VALUES ($1,$2::jsonb) ON CONFLICT DO NOTHING`,
        [key, JSON.stringify(v)]);
  }
  return skipped;
}

router.get('/', async (_req, res) => res.json(await withTransaction(client => read(client))));
router.post('/', express.json({ limit: '2mb' }), async (req, res) => {
  const data = req.body;
  check(data && typeof data === 'object');
  const result = await withTransaction(async client => {
    const current = await read(client, true);
    check(current.journalId === data.journalId && current.revision === data.revision,
      'Another session changed this journal. Refresh before saving again.', 409);
    let skipped = 0;
    if (data.kind === 'import') {
      skipped = await importHistory(client, data.value, current);
    } else if (data.kind === 'goals') {
      await client.query('UPDATE journal_profile SET goals=$1 WHERE singleton', [goals(data.value)]);
    } else if (data.kind === 'plan') {
      check(Number.isSafeInteger(data.id) && data.id > 0);
      const inserted = await client.query(`INSERT INTO battle_plans (position_id,trigger_text,response,bias,plan_day)
        SELECT id,$2,$3,$4,$5 FROM positions WHERE id=$1
        ON CONFLICT (position_id) DO UPDATE SET trigger_text=excluded.trigger_text,
          response=excluded.response,bias=excluded.bias,plan_day=excluded.plan_day`,
        [data.id, ...plan(data.value), day()]);
      check(inserted.rowCount, 'Campaign unavailable.', 404);
    } else if (data.kind === 'review') {
      const entry = review(data.value), progress = reviewProgress(current.entries);
      check(entry.day === day() && entry.level === progress.number && progress.counts[entry.axis] < progress.target,
        'This task or review day has changed. Refresh the journal.', 409);
      const inserted = await client.query(`INSERT INTO campaign_reviews
        (position_id,campaign_id,symbol,review_day,axis,level,note,prompt)
        SELECT id,id,symbol,$3,$4,$5,$6,$7 FROM positions WHERE id=$1 AND symbol=$2
        ON CONFLICT (campaign_id,axis,review_day) DO NOTHING`,
        [entry.id, entry.symbol, entry.day, entry.axis, entry.level, entry.note, entry.prompt]);
      check(inserted.rowCount, 'Campaign unavailable or review already recorded today.', 409);
    } else check(false);
    await client.query('UPDATE journal_profile SET revision=revision+1 WHERE singleton');
    return { ...await read(client), skipped };
  });
  res.json(result);
});
export default router;
