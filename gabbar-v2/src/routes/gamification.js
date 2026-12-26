import { Router } from 'express';
import { pool } from '../config/db.js';
import { getGamificationProfile } from '../services/gamification.js';

const router = Router();

router.get('/', async (_req, res) => {
  const profile = await getGamificationProfile(pool);
  res.json(profile);
});

export default router;
