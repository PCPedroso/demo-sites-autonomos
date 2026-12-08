import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAlertsRouter } from './server/routes/alerts.ts';
import { createGithubSyncRouter } from './server/routes/githubSync.ts';
import { createPixRouter } from './server/routes/pix.ts';
import { createStagingRouter } from './server/routes/staging.ts';
import { createTelemetryRouter } from './server/routes/telemetry.ts';
import { createVoiceRouter } from './server/routes/voice.ts';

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
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
