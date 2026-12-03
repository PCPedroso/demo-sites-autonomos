import { describe, expect, it } from 'vitest';
import {
  aggregateMetrics,
  buildMessagesCsv,
  buildVisitsCsv,
  DEFAULT_CONTACT_PUBLIC_CONFIG,
  detectDeviceType,
  filterMessagesByPeriod,
  filterVisitsByPeriod,
  normalizeTrafficSource,
  type ContactRecord,
  type VisitRecord,
} from '../src/analytics/metrics';
import {
  buildWebhookRequestBody,
  detectWebhookProvider,
  diagnoseAlertChannelsFromEnv,
  isSafeWebhookUrl,
  readConfiguredSecret,
  resolveAlertConfigFromEnv,
  resolveResendFromAddress,
} from '../src/analytics/alertConfig';

function makeVisit(overrides: Partial<VisitRecord> = {}): VisitRecord {
  return {
    id: 'v1',
    createdAtMs: new Date('2026-12-02T14:30:00Z').getTime(),
    dayIso: '2026-12-02',
    profession: 'advogado',
    eventType: 'profession_select',
    deviceType: 'mobile',
    source: 'instagram',
    utmMedium: 'social',
    utmCampaign: 'bio',
    rawReferrer: 'l.instagram.com',
    sessionId: 's_abc123',
    ...overrides,
  };
}

function makeContact(overrides: Partial<ContactRecord> = {}): ContactRecord {
  return {
    id: 'c1',
    createdAtMs: new Date('2026-12-02T15:00:00Z').getTime(),
    updatedAtMs: new Date('2026-12-02T15:00:00Z').getTime(),
    name: 'João Silva',
    phone: '(54) 99999-1111',
    email: 'joao@exemplo.com',
    message: 'Gostaria de um orçamento.',
    profession: 'psicologo',
    source: 'instagram',
    deviceType: 'mobile',
    protocol: 'ATD-X1Y2',
    threadToken: 'thr_abcdefghijklmnopqrstuvwx12',
    contactChannel: 'chat_site',
    packageInterest: 'profissional',
    bestTime: 'tarde',
    status: 'novo',
    adminNote: '',
    ...overrides,
  };
}

describe('Analytics & Admin Metrics Engine', () => {
  it('normaliza corretamente a origem do link via UTM, click IDs, referrer e acesso direto', () => {
    expect(
      normalizeTrafficSource({
        search: '?v=2&utm_source=IG&utm_medium=stories&utm_campaign=lancamento',
        referrer: '',
        initialHash: '',
      }),
    ).toEqual({
      source: 'instagram',
      utmMedium: 'stories',
      utmCampaign: 'lancamento',
      rawReferrer: '',
    });

    expect(
      normalizeTrafficSource({
        search: '?fbclid=IwAR12345',
        referrer: '',
        initialHash: '',
      }).source,
    ).toBe('facebook');

    expect(
      normalizeTrafficSource({
        search: '',
        referrer: 'https://l.instagram.com/?u=https%3A%2F%2Fseusite.com',
        initialHash: '',
      }).source,
    ).toBe('instagram');

    expect(
      normalizeTrafficSource({
        search: '',
        referrer: 'https://www.google.com.br/',
        initialHash: '',
      }).source,
    ).toBe('google');

    expect(
      normalizeTrafficSource({
        search: '?v=2',
        referrer: 'https://seusiteprofissional.ai.studio/',
        initialHash: '',
      }, 'seusiteprofissional.ai.studio').source,
    ).toBe('direto');
  });

  it('detecta dispositivo móvel ou computador corretamente', () => {
    expect(detectDeviceType('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', 390)).toBe('mobile');
    expect(detectDeviceType('Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 1440)).toBe('desktop');
    expect(detectDeviceType('Mozilla/5.0 (X11; Linux x86_64)', 640)).toBe('mobile');
  });

  it('filtra e agrega visitas, conversão por profissão, dispositivos, origens e atendimentos pendentes', () => {
    const now = new Date('2026-12-02T18:00:00');
    const visits: VisitRecord[] = [
      makeVisit({ id: 'v1', dayIso: '2026-12-02', profession: 'psicologo', deviceType: 'mobile', source: 'instagram', sessionId: 's_1' }),
      makeVisit({ id: 'v2', dayIso: '2026-12-02', profession: 'psicologo', deviceType: 'mobile', source: 'whatsapp', sessionId: 's_2' }),
      makeVisit({ id: 'v3', dayIso: '2026-12-01', profession: 'advogado', deviceType: 'desktop', source: 'google', sessionId: 's_3' }),
      makeVisit({ id: 'v4', dayIso: '2026-11-15', profession: 'contador', deviceType: 'desktop', source: 'direto', sessionId: 's_4' }),
    ];
    const messages: ContactRecord[] = [
      makeContact({
        id: 'm1',
        profession: 'psicologo',
        status: 'novo',
        createdAtMs: new Date('2026-12-02T12:00:00').getTime(),
      }),
      makeContact({
        id: 'm2',
        profession: 'advogado',
        status: 'em_atendimento',
        createdAtMs: new Date('2026-12-01T10:00:00').getTime(),
      }),
      makeContact({
        id: 'm3',
        profession: 'contador',
        status: 'respondido',
        createdAtMs: new Date('2026-11-10T10:00:00').getTime(),
      }),
    ];

    expect(filterVisitsByPeriod(visits, 'today', now).length).toBe(2);
    expect(filterVisitsByPeriod(visits, '7d', now).length).toBe(3);
    expect(filterVisitsByPeriod(visits, '30d', now).length).toBe(4);
    expect(filterMessagesByPeriod(messages, 'today', now).length).toBe(1);
    expect(filterMessagesByPeriod(messages, '7d', now).length).toBe(2);

    const agg7d = aggregateMetrics(visits, messages, '7d', now);
    expect(agg7d.totalVisits).toBe(3);
    expect(agg7d.uniqueSessions).toBe(3);
    expect(agg7d.visitsToday).toBe(2);
    expect(agg7d.mobileCount).toBe(2);
    expect(agg7d.desktopCount).toBe(1);
    expect(agg7d.mobilePct).toBe(67);
    expect(agg7d.desktopPct).toBe(33);
    expect(agg7d.dailySeries.length).toBe(7);
    expect(agg7d.dailySeries[6].count).toBe(2);
    expect(agg7d.dailySeries[5].count).toBe(1);
    expect(agg7d.professionStats[0].key).toBe('psicologo');
    expect(agg7d.professionStats[0].count).toBe(2);
    expect(agg7d.unreadMessagesCount).toBe(2);
    expect(agg7d.periodMessagesCount).toBe(2);
    expect(agg7d.conversionRatePct).toBe(66.7);
    expect(agg7d.conversionByProfession[0]).toMatchObject({
      key: 'psicologo',
      visits: 2,
      contacts: 1,
      ratePct: 50,
    });
    expect(agg7d.sourceStats.map((s) => s.key)).toEqual(
      expect.arrayContaining(['instagram', 'whatsapp', 'google']),
    );
  });

  it('gera relatórios CSV válidos de visitas e contatos com BOM UTF-8 e escape correto', () => {
    const visitsCsv = buildVisitsCsv([
      makeVisit({
        dayIso: '2026-12-02',
        profession: 'advogado',
        source: 'instagram',
        utmCampaign: 'campanha, "teste"',
      }),
    ]);

    expect(visitsCsv.startsWith('\uFEFF')).toBe(true);
    expect(visitsCsv).toContain('Data,Hora,Profissão,Tipo de Evento,Dispositivo,Origem do Link');
    expect(visitsCsv).toContain('2026-12-02');
    expect(visitsCsv).toContain('Advogado(a)');
    expect(visitsCsv).toContain('Instagram');
    expect(visitsCsv).toContain('"campanha, ""teste"""');

    const messagesCsv = buildMessagesCsv([
      makeContact({
        protocol: 'ATD-9K2M',
        name: 'Maria "Teste"',
        packageInterest: 'completo',
        contactChannel: 'chat_site',
        status: 'em_atendimento',
      }),
    ]);

    expect(messagesCsv.startsWith('\uFEFF')).toBe(true);
    expect(messagesCsv).toContain('Protocolo,Data,Hora,Nome,Telefone,E-mail,Profissão,Pacote');
    expect(messagesCsv).toContain('ATD-9K2M');
    expect(messagesCsv).toContain('"Maria ""Teste"""');
    expect(messagesCsv).toContain('Completo');
    expect(messagesCsv).toContain('Em atendimento');
  });

  it('mantém os parâmetros comerciais padrão dentro dos limites do blueprint', () => {
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate.length).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.deliveryEstimate.length).toBeLessThanOrEqual(140);
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef.length).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceSingleRef.length).toBeLessThanOrEqual(140);
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef.length).toBeGreaterThanOrEqual(4);
    expect(DEFAULT_CONTACT_PUBLIC_CONFIG.maintenanceMonthlyRef.length).toBeLessThanOrEqual(140);
  });
});

describe('Alert Config & Safe Sentinels', () => {
  it('trata valores sentinela e placeholders como desativados sem quebrar a aplicação', () => {
    for (const sentinel of [
      '',
      '  ',
      'disabled',
      'DISABLED',
      '"off"',
      'desativado',
      'nao',
      'não',
      'none',
      '-',
      'MY_CALLMEBOT_KEY',
      'SEU_TOKEN',
      '<coloque-aqui>',
    ]) {
      expect(readConfiguredSecret(sentinel)).toBe('');
    }

    const config = resolveAlertConfigFromEnv({
      CALLMEBOT_API_KEY: 'disabled',
      WHATSAPP_CLOUD_TOKEN: 'off',
      WHATSAPP_PHONE_NUMBER_ID: 'desativado',
      TELEGRAM_BOT_TOKEN: 'nao',
      TELEGRAM_CHAT_ID: '-',
      RESEND_API_KEY: 'none',
      ALERT_WEBHOOK_URL: 'disabled',
      ALERT_FROM_EMAIL: 'disabled',
    });

    expect(config.channels).toEqual({
      webhook: false,
      whatsappCallMeBot: false,
      whatsappCloud: false,
      telegram: false,
      resendEmail: false,
    });
    expect(config.resendFrom).toBe('Alertas do Site <onboarding@resend.dev>');
    expect(config.targetPhone).toBe('5554992637981');
    expect(config.targetEmail).toBe('pclpedroso@gmail.com');
  });

  it('ignora tokens com formato inválido e ativa somente canais válidos', () => {
    const malformed = resolveAlertConfigFromEnv({
      CALLMEBOT_API_KEY: 'ab',
      WHATSAPP_CLOUD_TOKEN: 'short',
      WHATSAPP_PHONE_NUMBER_ID: 'abc123',
      TELEGRAM_BOT_TOKEN: 'qualquer-texto-invalido',
      TELEGRAM_CHAT_ID: 'nao_numerico',
      RESEND_API_KEY: 'chave_sem_prefixo',
      ALERT_WEBHOOK_URL: 'not-a-url',
    });

    expect(malformed.channels).toEqual({
      webhook: false,
      whatsappCallMeBot: false,
      whatsappCloud: false,
      telegram: false,
      resendEmail: false,
    });

    const valid = resolveAlertConfigFromEnv({
      CALLMEBOT_API_KEY: 'disabled',
      WHATSAPP_CLOUD_TOKEN: 'disabled',
      WHATSAPP_PHONE_NUMBER_ID: 'disabled',
      TELEGRAM_BOT_TOKEN: '123456789:AAH_abcdefghijklmnopqrstuvwxyz12345',
      TELEGRAM_CHAT_ID: '987654321',
      RESEND_API_KEY: 're_AbCdEfGh_123456789',
      ALERT_FROM_EMAIL: 'contato@gmail.com',
      ALERT_WEBHOOK_URL: 'https://hook.us1.make.com/abc123xyz',
    });

    expect(valid.channels).toEqual({
      webhook: true,
      whatsappCallMeBot: false,
      whatsappCloud: false,
      telegram: true,
      resendEmail: true,
    });
    expect(valid.resendFrom).toBe('Alertas do Site <onboarding@resend.dev>');
  });

  it('faz fallback seguro para Gmail/freemail no ALERT_FROM_EMAIL e preserva domínio próprio verificado', () => {
    expect(resolveResendFromAddress(undefined)).toBe('Alertas do Site <onboarding@resend.dev>');
    expect(resolveResendFromAddress('disabled')).toBe('Alertas do Site <onboarding@resend.dev>');
    expect(resolveResendFromAddress('pclpmarketing@gmail.com')).toBe(
      'Alertas do Site <onboarding@resend.dev>',
    );
    expect(resolveResendFromAddress('Meu Nome <meu@hotmail.com>')).toBe(
      'Alertas do Site <onboarding@resend.dev>',
    );
    expect(resolveResendFromAddress('Atendimento <alertas@escritorio.com.br>')).toBe(
      'Atendimento <alertas@escritorio.com.br>',
    );
  });

  it('bloqueia URLs internas/inseguras de webhook e formata payload automático para Discord e Slack', () => {
    expect(isSafeWebhookUrl('http://localhost:3000/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://127.0.0.1/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://192.168.1.10/hook')).toBe(false);
    expect(isSafeWebhookUrl('http://169.254.169.254/latest')).toBe(false);
    expect(isSafeWebhookUrl('ftp://exemplo.com/hook')).toBe(false);
    expect(isSafeWebhookUrl('https://hook.us1.make.com/teste123')).toBe(true);

    const sampleInput = {
      event: 'new_contact' as const,
      protocol: 'ATD-7K9P',
      targetPhone: '5554992637981',
      targetEmail: 'pclpedroso@gmail.com',
      visitor: { name: 'Ana Costa', phone: '(54) 99999-0000', email: 'ana@exemplo.com' },
      profession: 'Advogado(a)',
      topic: 'Profissional',
      preferredChannel: 'E-mail',
      bestTime: 'Tarde',
      message: 'Preciso de um site.',
      plainText: 'Novo contato ATD-7K9P de Ana Costa',
      createdAtIso: '2026-12-03T12:00:00.000Z',
    };

    const discordBody = buildWebhookRequestBody(
      'https://discord.com/api/webhooks/12345/abcdef',
      sampleInput,
    );
    expect(discordBody.content).toBe('Novo contato ATD-7K9P de Ana Costa');
    expect(discordBody.protocol).toBe('ATD-7K9P');

    const slackBody = buildWebhookRequestBody(
      'https://hooks.slack.com/services/T000/B000/XXXX',
      sampleInput,
    );
    expect(slackBody.text).toBe('Novo contato ATD-7K9P de Ana Costa');

    const genericBody = buildWebhookRequestBody(
      'https://hook.us1.make.com/xyz987',
      sampleInput,
    );
    expect(genericBody.content).toBeUndefined();
    expect(genericBody.text).toBeUndefined();
    expect(genericBody.protocol).toBe('ATD-7K9P');
  });

  it('diagnostica corretamente estado ativo, incompleto, inválido e provedor do webhook sem expor segredos', () => {
    expect(detectWebhookProvider('https://discord.com/api/webhooks/1/a')).toBe('Discord');
    expect(detectWebhookProvider('https://hooks.slack.com/services/T/B/X')).toBe('Slack');
    expect(detectWebhookProvider('https://hook.us1.make.com/abc')).toBe('Webhook');

    const diag = diagnoseAlertChannelsFromEnv({
      ALERT_WEBHOOK_URL: 'https://discord.com/api/webhooks/12345/secret_token_here',
      TELEGRAM_BOT_TOKEN: '123456789:AAH_abcdefghijklmnopqrstuvwxyz12345',
      TELEGRAM_CHAT_ID: 'disabled',
      RESEND_API_KEY: 'chave_invalida',
      CALLMEBOT_API_KEY: 'disabled',
    });

    expect(diag.webhookProvider).toBe('Discord');
    expect(diag.diagnostics.find((d) => d.key === 'webhook')?.state).toBe('active');
    expect(diag.diagnostics.find((d) => d.key === 'telegram')?.state).toBe('incomplete');
    expect(diag.diagnostics.find((d) => d.key === 'resendEmail')?.state).toBe('invalid_format');
    expect(diag.diagnostics.find((d) => d.key === 'whatsappCallMeBot')?.state).toBe('disabled');
    expect(JSON.stringify(diag.diagnostics)).not.toContain('secret_token_here');
  });
});
