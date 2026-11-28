import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { runTravelAgent } from './src/server/agent.ts';
import {
  fetchDrivingRoute,
  fetchProxiedImageBuffer,
  fetchWikipediaImages,
} from './src/server/liveServices.ts';
import {
  fetchWeatherForCoords,
  processExploreQuotes,
  processPlanPayload,
} from './src/server/planner.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const LOCAL_ASSETS_DIR = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
const DEFAULT_FALLBACK_PHOTO = path.join(LOCAL_ASSETS_DIR, 'hero_ba63b1b7.jpg');

// Security headers (preserve iframe embedding compatibility in AI Studio preview)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'geolocation=(), microphone=(), camera=()'
  );
  next();
});

app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY),
  });
});

app.post('/api/plan', async (req, res) => {
  const result = await processPlanPayload(req.body, process.env.GEMINI_API_KEY);
  res.status(result.status).json(result.body);
});

app.post('/api/explore-quotes', async (req, res) => {
  const result = await processExploreQuotes(req.body, process.env.GEMINI_API_KEY);
  res.status(result.status).json(result.body);
});

app.post('/api/agent', async (req, res) => {
  const result = await runTravelAgent(req.body, process.env.GEMINI_API_KEY);
  res.status(result.status).json(result.body);
});

app.get('/api/images', async (req, res) => {
  try {
    const raw = String(req.query.places || '');
    const places = raw
      .split('|')
      .map((s) => s.trim())
      .filter((s) => s.length >= 2 && s.length <= 80)
      .slice(0, 80);
    if (!places.length) {
      res.json({ images: {} });
      return;
    }
    const images = await fetchWikipediaImages(places);
    res.json({ images });
  } catch {
    res.status(502).json({ error: 'Unable to fetch live location images.' });
  }
});

app.get('/api/photo', async (req, res) => {
  const targetUrl = String(req.query.url || '').trim();
  const fbQuery = String(req.query.fb || '').trim();

  if (targetUrl) {
    const img = await fetchProxiedImageBuffer(targetUrl);
    if (img) {
      res.setHeader('Content-Type', img.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(img.buf);
      return;
    }
  }

  const requestedBase = path.basename(fbQuery);
  const candidatePath = requestedBase
    ? path.join(LOCAL_ASSETS_DIR, requestedBase)
    : '';
  const fallbackFile =
    candidatePath &&
    candidatePath.endsWith('.jpg') &&
    fs.existsSync(candidatePath)
      ? candidatePath
      : DEFAULT_FALLBACK_PHOTO;

  if (fs.existsSync(fallbackFile)) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(fallbackFile);
    return;
  }

  res.status(404).end();
});

app.get('/api/route', async (req, res) => {
  try {
    const coords = String(req.query.coords || '');
    const route = await fetchDrivingRoute(coords);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json(route);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Route lookup failed.';
    res.status(400).json({ error: message });
  }
});

app.get('/api/weather', async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lon = Number(req.query.lon);
    const weather = await fetchWeatherForCoords(lat, lon);
    res.json(weather);
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Weather lookup failed.';
    res.status(400).json({ error: message });
  }
});

// Handle malformed JSON payloads cleanly
app.use(
  (
    err: Error & { status?: number; type?: string },
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (err?.type === 'entity.parse.failed' || err?.status === 400) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    if (err?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Request payload exceeds 32 KB limit.' });
      return;
    }
    next(err);
  }
);

async function startServer() {
  const httpServer = http.createServer(app);

  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`HumsafarAI server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer();
}

export default app;
