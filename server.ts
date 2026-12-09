import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAlertsRouter } from './server/routes/alerts.ts';
import { createGithubSyncRouter } from './server/routes/githubSync.ts';
import { createPixRouter } from './server/routes/pix.ts';
import { createStagingRouter } from './server/routes/staging.ts';
import { createTelemetryRouter } from './server/routes/telemetry.ts';
import { createVoiceRouter } from './server/routes/voice.ts';
import {
  hasReferralQuery,
  injectSocialPreviewMeta,
  resolveReferralPreviewMeta,
} from './server/services/socialPreview.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use('/api/voice', express.json({ limit: '4mb' }));
  app.use('/api/staging/provision', express.json({ limit: '64kb' }));
  app.use('/api/github-sync', express.json({ limit: '64kb' }));
  app.use('/api/pix/pro/connect/bacen', express.json({ limit: '64kb' }));
  app.use(express.json({ limit: '16kb' }));

  app.use(createTelemetryRouter());
  app.use(createAlertsRouter());
  app.use(createStagingRouter());
  app.use(createGithubSyncRouter());
  app.use(createPixRouter());
  app.use(createVoiceRouter());

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(async (req: Request, res: Response, next: NextFunction) => {
      if (
        req.method !== 'GET' ||
        (req.path !== '/' && req.path !== '/index.html') ||
        !hasReferralQuery(req.query as Record<string, unknown>)
      ) {
        next();
        return;
      }
      try {
        const template = await fs.promises.readFile(path.join(__dirname, 'index.html'), 'utf-8');
        const meta = await resolveReferralPreviewMeta(req.query as Record<string, unknown>);
        const rewritten = injectSocialPreviewMeta(template, meta);
        const html = await vite.transformIndexHtml(req.originalUrl, rewritten);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').end(html);
      } catch {
        next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    let cachedProdHtml: string | null = null;
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (/\.(?:jpg|jpeg|png|webp|svg|ico)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          } else if (path.basename(filePath) === 'robots.txt') {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      }),
    );
    app.get('*', async (req: Request, res: Response) => {
      try {
        if (hasReferralQuery(req.query as Record<string, unknown>)) {
          const meta = await resolveReferralPreviewMeta(req.query as Record<string, unknown>);
          if (meta) {
            if (!cachedProdHtml) {
              cachedProdHtml = await fs.promises.readFile(distIndexPath, 'utf-8');
            }
            const html = injectSocialPreviewMeta(cachedProdHtml, meta);
            res.setHeader('Cache-Control', 'public, max-age=60');
            res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
            return;
          }
        }
      } catch {
        // Fallback to static index.html on transient errors
      }
      res.sendFile(distIndexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
