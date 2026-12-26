import { Router } from 'express';
import {
  listPositions,
  getPositionDetail,
  createPosition,
  addToPosition,
  exitPosition,
  updateTrailingStop,
  deletePosition,
  updateExecution
} from '../services/positionService.js';

const router = Router();

router.get('/', async (req, res) => {
  const data = await listPositions({ status: req.query.status, search: req.query.q });
  res.json(data);
});

router.get('/:id', async (req, res) => {
  const detail = await getPositionDetail(Number(req.params.id));
  if (!detail) return res.status(404).json({ error: 'Position not found' });
  res.json(detail);
});

router.post('/', async (req, res) => {
  const result = await createPosition(req.body);
  res.status(201).json(result);
});

router.post('/:id/add', async (req, res) => {
  const result = await addToPosition(Number(req.params.id), req.body);
  res.status(201).json(result);
});

router.post('/:id/exit', async (req, res) => {
  const result = await exitPosition(Number(req.params.id), req.body);
  res.status(201).json(result);
});

router.patch('/:id/stop', async (req, res) => {
  const result = await updateTrailingStop(Number(req.params.id), req.body);
  res.json(result);
});

router.patch('/executions/:execId', async (req, res) => {
  const detail = await updateExecution(Number(req.params.execId), req.body);
  res.json(detail);
});

router.delete('/:id', async (req, res) => {
  const ok = await deletePosition(Number(req.params.id));
  if (!ok) return res.status(404).json({ error: 'Position not found' });
  res.json({ deleted: true });
});

export default router;
