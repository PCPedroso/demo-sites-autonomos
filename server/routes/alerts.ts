import { Router, type Request, type Response } from 'express';
import {
  diagnoseAlertChannelsFromEnv,
  type AlertChannelKey,
} from '../../src/analytics/alertConfig.ts';
import { sanitizeLine, sanitizeMultiline } from '../firebaseConfig.ts';
import {
  getAdminEmail,
  getSignedUser,
  requireAdmin,
  requireSignedInUser,
} from '../middleware/auth.ts';
import {
  checkAlertRateLimit,
  dispatchBackgroundAlert,
  getRecentDispatches,
  maskEmail,
  maskPhone,
} from '../services/alertsDispatcher.ts';

export function createAlertsRouter(): Router {
  const router = Router();

  router.post('/api/alerts/contact', async (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    if (!checkAlertRateLimit(ip)) {
      res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const name = sanitizeLine(body.name, 120);
    const phone = sanitizeLine(body.phone, 40);
    const protocol = sanitizeLine(body.protocol, 24) || 'ATD-SITE';
    const isFollowUp = body.isFollowUp === true;

    if (!isFollowUp && (name.length < 2 || phone.length < 6)) {
      res.status(400).json({ ok: false, error: 'Dados mínimos de contato ausentes.' });
      return;
    }

    const entry = await dispatchBackgroundAlert({
      protocol,
      name: name || 'Visitante',
      phone,
      email: sanitizeLine(body.email, 140),
      profession: sanitizeLine(body.profession, 64) || 'advogado',
      topic: sanitizeLine(body.topic, 80),
      preferredChannel: sanitizeLine(body.preferredChannel, 40) || 'Chat no site',
      bestTime: sanitizeLine(body.bestTime, 30) || 'Qualquer horário',
      message: sanitizeMultiline(body.message, 1000),
      isFollowUp,
    });

    res.json({
      ok: true,
      mode: entry.mode,
      attempted: entry.attempted,
      succeeded: entry.succeeded,
      atIso: entry.atIso,
    });
  });

  router.post(
    '/api/alerts/project-request',
    requireSignedInUser,
    async (req: Request, res: Response) => {
      const ip = req.ip || 'unknown';
      if (!checkAlertRateLimit(ip)) {
        res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
        return;
      }

      const signedUser = getSignedUser(res);
      const body = (req.body || {}) as Record<string, unknown>;
      const requestCode = sanitizeLine(body.requestCode, 20) || 'PRJ-SITE';
      const rawEvent = sanitizeLine(body.event, 30);
      const eventLabel =
        rawEvent === 'approved'
          ? 'Cliente aprovou o conteúdo para produção'
          : rawEvent === 'revision_requested'
            ? 'Cliente pediu ajustes na revisão'
            : 'Nova solicitação de projeto recebida';

      const professionLabel = sanitizeLine(body.professionLabel, 80) || 'Profissional Autônomo';
      const displayName = sanitizeLine(body.displayName, 120) || signedUser.name;
      const cityState = sanitizeLine(body.cityState, 80) || 'Não informada';
      const packageInterest = sanitizeLine(body.packageInterest, 30) || 'profissional';
      const note = sanitizeMultiline(body.note, 600);

      const entry = await dispatchBackgroundAlert({
        protocol: requestCode,
        name: displayName,
        phone: cityState,
        email: signedUser.email,
        profession: professionLabel,
        topic: `${eventLabel} (${packageInterest})`,
        preferredChannel: 'Painel Admin · Projetos',
        bestTime: 'Fluxo sincronizado',
        message: note || `${eventLabel} para ${professionLabel} (${cityState}).`,
        isFollowUp: rawEvent !== 'submitted',
      });

      res.json({
        ok: true,
        mode: entry.mode,
        attempted: entry.attempted,
        succeeded: entry.succeeded,
        atIso: entry.atIso,
      });
    },
  );

  router.post(
    '/api/alerts/referral',
    requireSignedInUser,
    async (req: Request, res: Response) => {
      const ip = req.ip || 'unknown';
      if (!checkAlertRateLimit(ip)) {
        res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
        return;
      }

      const signedUser = getSignedUser(res);
      const body = (req.body || {}) as Record<string, unknown>;
      const rawEvent = sanitizeLine(body.event, 30);
      const referrerCode = sanitizeLine(body.referrerCode, 20) || 'INDICACAO';
      const referrerName = sanitizeLine(body.referrerName, 60) || 'Parceiro';
      const referredName = sanitizeLine(body.referredName, 60) || signedUser.name;
      const requestCode = sanitizeLine(body.requestCode, 20);
      const rewardSummary = sanitizeMultiline(body.rewardSummary, 240);
      const sameBrowserFlag = body.sameBrowserFlag === true;

      const eventTitle =
        rawEvent === 'validated'
          ? 'Indicação validada no Painel'
          : rawEvent === 'briefing_submitted'
            ? 'Indicado enviou o briefing do site'
            : 'Novo usuário vinculado via link de indicação';

      const flagNote = sameBrowserFlag
        ? ' [Alerta anti-fraude: mesmo navegador detectado]'
        : '';

      const message =
        rewardSummary ||
        `${eventTitle}. Indicado: ${referredName} · Indicador: ${referrerName} (${referrerCode})${requestCode ? ` · Pedido: ${requestCode}` : ''}.${flagNote}`;

      const entry = await dispatchBackgroundAlert({
        protocol: requestCode || `IND-${referrerCode.slice(0, 8)}`,
        name: referredName,
        phone: `Indicador: ${referrerName} (${referrerCode})`,
        email: signedUser.email,
        profession: 'Programa de Indicação',
        topic: `${eventTitle}${flagNote}`,
        preferredChannel: 'Painel Admin · Indicações',
        bestTime: 'Tempo real',
        message,
        isFollowUp: rawEvent !== 'attributed',
      });

      res.json({
        ok: true,
        mode: entry.mode,
        attempted: entry.attempted,
        succeeded: entry.succeeded,
        atIso: entry.atIso,
      });
    },
  );

  router.get(
    '/api/alerts/admin-status',
    requireAdmin(),
    async (_req: Request, res: Response) => {
      const { config: cfg, webhookProvider, diagnostics } = diagnoseAlertChannelsFromEnv(process.env);
      res.json({
        targetMasked: `${maskPhone(cfg.targetPhone)} · ${maskEmail(cfg.targetEmail)}`,
        channels: cfg.channels,
        webhookProvider,
        diagnostics,
        anyExternalChannel: Object.values(cfg.channels).some(Boolean),
        recentDispatches: getRecentDispatches(10),
      });
    },
  );

  router.post(
    '/api/alerts/test',
    requireAdmin(),
    async (req: Request, res: Response) => {
      const adminEmail = getAdminEmail(res);
      const allowedChannels = new Set<AlertChannelKey>([
        'webhook',
        'telegram',
        'resendEmail',
        'whatsappCallMeBot',
        'whatsappCloud',
      ]);
      const rawChannel =
        req.body && typeof (req.body as Record<string, unknown>).channel === 'string'
          ? ((req.body as Record<string, unknown>).channel as string)
          : undefined;
      const requestedChannel =
        rawChannel && allowedChannels.has(rawChannel as AlertChannelKey)
          ? (rawChannel as AlertChannelKey)
          : undefined;

      const { diagnostics } = diagnoseAlertChannelsFromEnv(process.env);
      const onlyChannels = requestedChannel ? [requestedChannel] : undefined;

      const entry = await dispatchBackgroundAlert(
        {
          protocol: requestedChannel ? `TESTE-${requestedChannel.slice(0, 4).toUpperCase()}` : 'TESTE-ADM',
          name: 'Teste do Painel Administrativo',
          phone: '(00) 00000-0000',
          email: adminEmail,
          profession: 'geral',
          topic: 'Verificação das chaves em segundo plano',
          preferredChannel: 'Alerta interno',
          bestTime: 'Agora',
          message: 'Disparo de teste solicitado no painel administrativo.',
          isFollowUp: false,
        },
        onlyChannels,
      );

      res.json({ ok: true, requestedChannel: requestedChannel || 'all', entry, diagnostics });
    },
  );

  return router;
}
