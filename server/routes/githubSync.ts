import { Router, type Request, type Response } from 'express';
import { getAdminEmail, requireAdmin } from '../middleware/auth.ts';
import {
  computeGithubWorkspaceDiff,
  createGithubSyncPullRequest,
  getGithubSyncConfig,
  getGithubSyncStatusSummary,
  GithubApiError,
} from '../services/githubSync.ts';

export function createGithubSyncRouter(): Router {
  const router = Router();

  router.get(
    '/api/github-sync/status',
    requireAdmin('Acesso administrativo obrigatório para consultar a sincronização GitHub.'),
    async (_req: Request, res: Response) => {
      const status = await getGithubSyncStatusSummary();
      res.json({ ok: true, ...status });
    },
  );

  router.get(
    '/api/github-sync/diff',
    requireAdmin('Acesso administrativo obrigatório para comparar alterações com o GitHub.'),
    async (_req: Request, res: Response) => {
      try {
        const diff = await computeGithubWorkspaceDiff();
        res.json({ ok: true, ...diff });
      } catch (err) {
        if (err instanceof GithubApiError) {
          res.status(err.status).json({ ok: false, error: err.message });
          return;
        }
        res.status(500).json({
          ok: false,
          error: 'Não foi possível comparar os arquivos locais com o GitHub.',
        });
      }
    },
  );

  router.post(
    '/api/github-sync/create-pr',
    requireAdmin('Acesso administrativo obrigatório para abrir Pull Requests no GitHub.'),
    async (req: Request, res: Response) => {
      const cfg = getGithubSyncConfig();
      if (!cfg.availableInThisEnv) {
        res.status(403).json({
          ok: false,
          error:
            'Abertura de Pull Request bloqueada em produção. Utilize o ambiente Dev Preview do AI Studio.',
        });
        return;
      }

      const body = (req.body || {}) as {
        commitMessage?: unknown;
        prTitle?: unknown;
        prDescription?: unknown;
        branchName?: unknown;
        selectedPaths?: unknown;
      };

      const selectedPaths = Array.isArray(body.selectedPaths)
        ? body.selectedPaths.filter((p): p is string => typeof p === 'string')
        : [];

      try {
        const result = await createGithubSyncPullRequest({
          adminEmail: getAdminEmail(res),
          commitMessage: typeof body.commitMessage === 'string' ? body.commitMessage : '',
          prTitle: typeof body.prTitle === 'string' ? body.prTitle : '',
          prDescription: typeof body.prDescription === 'string' ? body.prDescription : '',
          branchName: typeof body.branchName === 'string' ? body.branchName : '',
          selectedPaths,
        });
        res.json({ ok: true, ...result });
      } catch (err) {
        if (err instanceof GithubApiError) {
          res.status(err.status).json({ ok: false, error: err.message });
          return;
        }
        res.status(500).json({
          ok: false,
          error: 'Falha inesperada ao enviar alterações e abrir o Pull Request no GitHub.',
        });
      }
    },
  );

  return router;
}
