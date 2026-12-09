import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildReferralPreviewMeta,
  CANONICAL_SITE_ORIGIN,
  clearSocialPreviewCacheForTests,
  extractReferralQueryParam,
  hasReferralQuery,
  injectSocialPreviewMeta,
  REFERRAL_OG_IMAGE_URL,
  resolveReferralPreviewMeta,
} from '../server/services/socialPreview.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const rawIndexHtml = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf-8');

describe('Social Preview para links de indicação (?ref=)', () => {
  afterEach(() => {
    clearSocialPreviewCacheForTests();
    vi.restoreAllMocks();
  });

  it('detecta parâmetros de indicação com código, vazio (?ref=) e ignora queries comuns', () => {
    expect(hasReferralQuery({ utm_source: 'x' })).toBe(false);
    expect(extractReferralQueryParam({ ref: 'marcelo1' })).toEqual({
      hasParam: true,
      paramName: 'ref',
      code: 'MARCELO1',
    });
    expect(extractReferralQueryParam({ ref: '' })).toEqual({
      hasParam: true,
      paramName: 'ref',
      code: '',
    });
    expect(extractReferralQueryParam({ ind: 'ana_2026' })).toEqual({
      hasParam: true,
      paramName: 'ind',
      code: 'ANA_2026',
    });
    expect(extractReferralQueryParam({ ref: 'ab' })).toEqual({
      hasParam: true,
      paramName: 'ref',
      code: '',
    });
  });

  it('gera metadados de prévia para código com indicador, código genérico e ?ref= vazio', () => {
    const named = buildReferralPreviewMeta({
      paramName: 'ref',
      code: 'PAULO12',
      referrerFirstName: 'Paulo',
      benefitText: 'Condição especial de lançamento no seu site',
    });
    expect(named.title).toContain('Indicação de Paulo');
    expect(named.description).toContain('Paulo indicou você!');
    expect(named.description.length).toBeLessThanOrEqual(160);
    expect(named.url).toBe(`${CANONICAL_SITE_ORIGIN}/?ref=PAULO12`);
    expect(named.imageUrl).toBe(REFERRAL_OG_IMAGE_URL);

    const codeOnly = buildReferralPreviewMeta({
      paramName: 'ref',
      code: 'DEMO2026',
    });
    expect(codeOnly.title).toContain('Convite de Indicação (DEMO2026)');
    expect(codeOnly.url).toBe(`${CANONICAL_SITE_ORIGIN}/?ref=DEMO2026`);

    const emptyRef = buildReferralPreviewMeta({
      paramName: 'ref',
      code: '',
    });
    expect(emptyRef.title).toBe('Convite de Indicação — Sites para Profissionais Autônomos');
    expect(emptyRef.url).toBe(`${CANONICAL_SITE_ORIGIN}/?ref=`);
    expect(emptyRef.imageUrl).toBe(REFERRAL_OG_IMAGE_URL);
  });

  it('consulta Firestore REST público e retorna fallback seguro se offline ou desativado', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('config_atendimento/publico')) {
        return new Response(
          JSON.stringify({
            fields: {
              referralEnabled: { booleanValue: true },
              referralReferredBenefitText: {
                stringValue: 'Ajuste inicial incluso na contratação',
              },
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('codigos_indicacao/PAULO1')) {
        return new Response(
          JSON.stringify({
            fields: {
              active: { booleanValue: true },
              ownerFirstName: { stringValue: 'Paulo' },
            },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    const resolved = await resolveReferralPreviewMeta({ ref: 'paulo1' });
    expect(resolved).not.toBeNull();
    expect(resolved?.title).toBe('Indicação de Paulo — Sites para Profissionais Autônomos');
    expect(resolved?.description).toContain('Ajuste inicial incluso na contratação');
    expect(resolved?.url).toBe(`${CANONICAL_SITE_ORIGIN}/?ref=PAULO1`);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Fallback se a rede falhar em código novo
    clearSocialPreviewCacheForTests();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network timeout'));
    const fallbackMeta = await resolveReferralPreviewMeta({ ref: 'MARCELO9' });
    expect(fallbackMeta?.title).toContain('MARCELO9');
    expect(fallbackMeta?.imageUrl).toBe(REFERRAL_OG_IMAGE_URL);

    // Programa desativado no config público -> null (usa prévia padrão do site)
    clearSocialPreviewCacheForTests();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      if (String(input).includes('config_atendimento/publico')) {
        return new Response(
          JSON.stringify({
            fields: { referralEnabled: { booleanValue: false } },
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });
    const disabled = await resolveReferralPreviewMeta({ ref: 'PAULO1' });
    expect(disabled).toBeNull();
  });

  it('injeta tags OpenGraph, Twitter Card e JSON-LD no index.html escapando caracteres especiais', () => {
    const meta = buildReferralPreviewMeta({
      paramName: 'ref',
      code: 'PAULO1',
      referrerFirstName: 'Ana "Clara" <VIP>',
      benefitText: 'Desconto especial na primeira publicação',
    });
    const rewritten = injectSocialPreviewMeta(rawIndexHtml, meta);
    const head = rewritten.slice(0, rewritten.indexOf('</head>'));

    expect(head).toContain('<title>Indicação de Ana Clara VIP — Sites para Profissionais Autônomos</title>');
    expect(head).toContain(
      `<meta property="og:url" content="${CANONICAL_SITE_ORIGIN}/?ref=PAULO1">`,
    );
    expect(head).toContain(
      `<meta name="twitter:url" content="${CANONICAL_SITE_ORIGIN}/?ref=PAULO1">`,
    );
    expect(head).toContain(`<meta property="og:image" content="${REFERRAL_OG_IMAGE_URL}">`);
    expect(head).toContain(`<meta name="twitter:image" content="${REFERRAL_OG_IMAGE_URL}">`);
    expect(head).toContain(`<meta name="twitter:image:src" content="${REFERRAL_OG_IMAGE_URL}">`);
    expect(head).toContain('<link rel="canonical" href="https://seusiteprofissional.ai.studio/">');
    expect(head.indexOf('og:image')).toBeLessThan(head.indexOf('<script>!'));

    const ldMatch = head.match(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/i,
    );
    expect(ldMatch).not.toBeNull();
    const parsedLd = JSON.parse(ldMatch![1]) as { url: string; image: string; name: string };
    expect(parsedLd.url).toBe(`${CANONICAL_SITE_ORIGIN}/?ref=PAULO1`);
    expect(parsedLd.image).toBe(REFERRAL_OG_IMAGE_URL);
    expect(parsedLd.name).toContain('Indicação de Ana');
  });
});
