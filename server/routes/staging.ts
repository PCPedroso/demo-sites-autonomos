import { Router, type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import type { ProjectBriefingInput } from '../../src/projects/projectBriefing.ts';
import { hydrateStagingHtmlWithBriefing } from '../../src/projects/stagingHydrator.ts';
import { provisionStagingDirectory } from '../../src/projects/stagingProvisioner.ts';
import { CLIENTES_ROOT, SHARE_TOKEN_RE } from '../firebaseConfig.ts';
import {
  getSignedUser,
  requireAdmin,
  requireSignedInUser,
} from '../middleware/auth.ts';
import {
  buildUnavailableStagingPage,
  fetchShareLinkDoc,
  fetchStagingSlugForRequest,
  getStagingAssetMimeType,
  resolveSafeStagingFile,
  rewriteRelativeStagingAssets,
  setStagingSecurityHeaders,
} from '../services/stagingFiles.ts';

function applyStagingHeaders(_req: Request, res: Response, next: NextFunction): void {
  setStagingSecurityHeaders(res);
  next();
}

export function createStagingRouter(): Router {
  const router = Router();

  router.post(
    '/api/staging/provision',
    applyStagingHeaders,
    requireAdmin('Acesso administrativo obrigatório para criar ou atualizar pastas de homologação.'),
    async (req: Request, res: Response) => {
      const body = (req.body || {}) as {
        stagingSlug?: unknown;
        partnerReferralCode?: unknown;
        briefing?: Partial<ProjectBriefingInput>;
      };
      const rawSlug =
        typeof body.stagingSlug === 'string'
          ? body.stagingSlug
          : typeof body.briefing?.stagingSlug === 'string'
            ? body.briefing.stagingSlug
            : '';

      try {
        const result = await provisionStagingDirectory({
          clientesRoot: CLIENTES_ROOT,
          stagingSlug: rawSlug,
          briefing: body.briefing || null,
          partnerReferralCode:
            typeof body.partnerReferralCode === 'string' ? body.partnerReferralCode : undefined,
        });
        res.json({
          ok: true,
          slug: result.slug,
          created: result.created,
          updatedFiles: result.updatedFiles,
        });
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Não foi possível criar a pasta de homologação em clientes/.';
        res.status(400).json({ ok: false, error: message });
      }
    },
  );

  router.get(
    '/api/staging/:requestId/html',
    applyStagingHeaders,
    requireSignedInUser,
    async (req: Request, res: Response) => {
      const requestId = String(req.params.requestId || '');
      const signedUser = getSignedUser(res);

      const lookup = await fetchStagingSlugForRequest(requestId, signedUser.idToken, true);
      if (lookup.status !== 200 || !lookup.stagingSlug) {
        res.status(lookup.status === 403 ? 403 : 404).json({
          error:
            lookup.status === 403
              ? 'Acesso negado à homologação deste projeto.'
              : 'Homologação não vinculada para este projeto.',
        });
        return;
      }

      let indexPath = resolveSafeStagingFile(lookup.stagingSlug, 'index.html');
      if (!indexPath) {
        res.status(400).json({ error: 'Slug de homologação inválido.' });
        return;
      }
      if (!fs.existsSync(indexPath)) {
        try {
          const provisioned = await provisionStagingDirectory({
            clientesRoot: CLIENTES_ROOT,
            stagingSlug: lookup.stagingSlug,
            briefing: lookup.briefing,
            partnerReferralCode: lookup.partnerReferralCode || undefined,
          });
          indexPath = provisioned.indexPath;
        } catch {
          res.status(404).json({ error: 'Arquivos de homologação não encontrados na pasta do cliente.' });
          return;
        }
      }

      try {
        const rawHtml = await fs.promises.readFile(indexPath, 'utf-8');
        const outputHtml = lookup.briefing
          ? hydrateStagingHtmlWithBriefing(rawHtml, lookup.briefing, {
              partnerReferralCode: lookup.partnerReferralCode || undefined,
            })
          : rawHtml;
        res.type('text/html; charset=utf-8').send(outputHtml);
      } catch {
        res.status(500).json({ error: 'Falha ao ler a página de homologação.' });
      }
    },
  );

  router.get(
    '/api/staging/:requestId/assets/*',
    applyStagingHeaders,
    requireSignedInUser,
    async (req: Request, res: Response) => {
      const requestId = String(req.params.requestId || '');
      const signedUser = getSignedUser(res);

      const lookup = await fetchStagingSlugForRequest(requestId, signedUser.idToken);
      if (lookup.status !== 200 || !lookup.stagingSlug) {
        res.status(lookup.status === 403 ? 403 : 404).end();
        return;
      }

      const wildcardRel = String((req.params as Record<string, string>)[0] || '');
      const assetPath = resolveSafeStagingFile(lookup.stagingSlug, `assets/${wildcardRel}`);
      if (!assetPath || !fs.existsSync(assetPath)) {
        res.status(404).end();
        return;
      }
      try {
        const content = await fs.promises.readFile(assetPath);
        res.type(getStagingAssetMimeType(assetPath)).send(content);
      } catch {
        res.status(500).end();
      }
    },
  );

  router.get('/homologacao/:shareToken', applyStagingHeaders, async (req: Request, res: Response) => {
    const shareToken = String(req.params.shareToken || '');
    if (!SHARE_TOKEN_RE.test(shareToken)) {
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Link de homologação inválido',
            'Verifique o endereço recebido ou solicite um novo link ao titular do projeto.',
          ),
        );
      return;
    }

    const shareDoc = await fetchShareLinkDoc(shareToken);
    if (!shareDoc) {
      res
        .status(404)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Homologação não encontrada',
            'Este link pode ter sido revogado ou substituído por um endereço mais recente.',
          ),
        );
      return;
    }

    if (!shareDoc.active) {
      res
        .status(410)
        .type('text/html; charset=utf-8')
        .send(
          buildUnavailableStagingPage(
            'Visualização temporariamente pausada',
            'O titular ou a equipe pausou este link de homologação para terceiros.',
          ),
        );
      return;
    }

    let indexPath = resolveSafeStagingFile(shareDoc.stagingSlug, 'index.html');
    if (!indexPath) {
      res.status(404).end();
      return;
    }
    if (!fs.existsSync(indexPath)) {
      try {
        const provisioned = await provisionStagingDirectory({
          clientesRoot: CLIENTES_ROOT,
          stagingSlug: shareDoc.stagingSlug,
        });
        indexPath = provisioned.indexPath;
      } catch {
        res
          .status(404)
          .type('text/html; charset=utf-8')
          .send(
            buildUnavailableStagingPage(
              'Ambiente em preparação',
              'A pasta de homologação deste projeto ainda está sendo preparada.',
            ),
          );
        return;
      }
    }

    try {
      const rawHtml = await fs.promises.readFile(indexPath, 'utf-8');
      const outputHtml = rewriteRelativeStagingAssets(
        rawHtml,
        `/homologacao/${encodeURIComponent(shareToken)}`,
      );
      res.type('text/html; charset=utf-8').send(outputHtml);
    } catch {
      res.status(500).end();
    }
  });

  router.get(
    '/homologacao/:shareToken/assets/*',
    applyStagingHeaders,
    async (req: Request, res: Response) => {
      const shareToken = String(req.params.shareToken || '');
      const shareDoc = await fetchShareLinkDoc(shareToken);
      if (!shareDoc || !shareDoc.active) {
        res.status(404).end();
        return;
      }
      const wildcardRel = String((req.params as Record<string, string>)[0] || '');
      const assetPath = resolveSafeStagingFile(shareDoc.stagingSlug, `assets/${wildcardRel}`);
      if (!assetPath || !fs.existsSync(assetPath)) {
        res.status(404).end();
        return;
      }
      try {
        const content = await fs.promises.readFile(assetPath);
        res.type(getStagingAssetMimeType(assetPath)).send(content);
      } catch {
        res.status(500).end();
      }
    },
  );

  return router;
}
