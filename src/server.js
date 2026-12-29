import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { pool, runMigrations } from './config/db.js';
import healthRoutes from './routes/health.js';
import positionRoutes from './routes/positions.js';
import analyticsRoutes from './routes/analytics.js';
import gamificationRoutes from './routes/gamification.js';
import settingsRoutes from './routes/settings.js';
import catalogRoutes from './routes/catalog.js';
import journalRoutes from './routes/journal.js';
import { mountAuth } from './routes/auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');
const CHART_JS_DIR = path.resolve(__dirname, '../node_modules/chart.js/dist');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Basic security headers (zero extra dependency)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

mountAuth(app);
app.use('/api/journal', journalRoutes);
app.use(express.json({ limit: '512kb' }));

// Local Chart.js bundle (offline-capable, no CDN fragility)
app.get('/vendor/chart.umd.js', (_req, res) => res.sendFile('chart.umd.js', { root: CHART_JS_DIR }));

// API routes
app.use('/health', healthRoutes);
app.use('/api/positions', positionRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/gamification', gamificationRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/catalog', catalogRoutes);

// Static frontend
app.use(express.static(PUBLIC_DIR));
app.use('/assets', (_req, res) => res.sendStatus(404));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route' }));

// Central API error handler
app.use((err, _req, res, next) => {
  if (_req.aborted) return;
  if (res.headersSent) return next(err);
  const status = err.status || (err.code === '23505' ? 409 : err.code === '23514' ? 400 : 500);
  if (status >= 500) console.error('[API Error]', err);
  res.status(status).json({ error: err.message || 'Internal Server Error' });
});

// SPA fallback
app.use((_req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

const PORT = Number(process.env.PORT || 3000);

async function boot() {
  await runMigrations();
  const server = app.listen(PORT, process.env.GABBAR_BIND_HOST || '0.0.0.0', () => {
    console.log(`[GABBAR v2.0] Listening on port ${PORT} (PostgreSQL ready)`);
  });

  const shutdown = async (signal) => {
    console.log(`[GABBAR] ${signal} received — graceful shutdown...`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

boot().catch((err) => {
  console.error('[GABBAR] Boot failed:', err);
  process.exit(1);
});
