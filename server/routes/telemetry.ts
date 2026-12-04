import { Router, type Request, type Response } from 'express';
import { resolveVisitorOriginContext } from '../../src/analytics/originGeo.ts';

export function createTelemetryRouter(): Router {
  const router = Router();

  router.get('/api/telemetry/context', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    const context = await resolveVisitorOriginContext(
      req.headers as Record<string, string | string[] | undefined>,
      req.ip || req.socket?.remoteAddress,
    );
    res.json(context);
  });

  return router;
}
