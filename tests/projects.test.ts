import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildBriefingPreset,
  buildProductionPromptText,
  createBlankBriefing,
  getEffectiveProfessionLabel,
  isEthicalRestrictedProfession,
  PILOT_STAGING_SLUGS,
  sanitizeProjectBriefing,
  sanitizeShareToken,
  sanitizeStagingSlug,
} from '../src/projects/projectBriefing';
import { JSDOM } from 'jsdom';
import { buildClientPreviewHtml, prepareSrcDocHtml } from '../src/projects/previewGenerator';
import {
  decodeFirestoreRestFields,
  hydrateStagingHtmlWithBriefing,
} from '../src/projects/stagingHydrator';

describe('Briefing de Projetos, Simulação de Engenheiro e Geradores', () => {
  it('gera o preset completo para Engenheiro no modo simulacao_admin', () => {
    const eng = buildBriefingPreset('engenheiro', {
      originMode: 'simulacao_admin',
    });

    expect(eng.requestCode.startsWith('SIM-')).toBe(true);
    expect(eng.professionKey).toBe('engenheiro');
    expect(eng.accentColorHex).toBe('#0369A1');
    expect(eng.fontStyle).toBe('tecnica_sans');
    expect(eng.councilCode).toContain('CREA');
    expect(eng.emblemOpacity).toBe(50);
    expect(eng.services.length).toBe(6);
    expect(eng.statIndicators.length).toBe(3);
    expect(eng.proofSectionMode).toBe('depoimentos');
    expect(getEffectiveProfessionLabel(eng)).toBe('Engenheiro(a)');
  });

  it('cria briefing em branco para preenchimento manual no Admin preservando padrões', () => {
    const manual = createBlankBriefing({
      ownerUid: 'admin-uid',
      ownerEmail: 'admin@example.com',
      ownerName: 'Paulo Cesar Pedroso',
      originMode: 'manual_admin',
      professionKey: 'engenheiro',
    });

    expect(manual.requestCode.startsWith('ADM-')).toBe(true);
    expect(manual.originMode).toBe('manual_admin');
    expect(manual.displayName).toBe('Paulo Cesar Pedroso');
    expect(manual.heroTitle).toBe('');
    expect(manual.whatsappNumber).toBe('');
    expect(manual.accentColorHex).toBe('#0369A1');
  });

  it('sanitiza limites, cores inválidas, opacidade e arrays com segurança', () => {
    const clean = sanitizeProjectBriefing({
      professionKey: 'engenheiro',
      accentColorHex: 'javascript:alert(1)',
      emblemOpacity: 250,
      extraFeatures: ['blog_artigos', 'invalid_feature', 'agendamento_online'],
      statIndicators: [
        { value: '1', label: 'A' },
        { value: '2', label: 'B' },
        { value: '3', label: 'C' },
        { value: '4', label: 'Excedente' },
      ],
      customProfessionLabel: 'Engenharia Diagnóstica',
    });

    expect(clean.accentColorHex).toBe('#0369A1');
    expect(clean.emblemOpacity).toBe(100);
    expect(clean.extraFeatures).toEqual(['blog_artigos', 'agendamento_online']);
    expect(clean.statIndicators).toHaveLength(3);

    const custom = sanitizeProjectBriefing({
      professionKey: 'outro',
      customProfessionLabel: 'Perito Judicial',
    });
    expect(getEffectiveProfessionLabel(custom)).toBe('Perito Judicial');
  });

  it('identifica corretamente profissões com restrição ética de depoimentos', () => {
    expect(isEthicalRestrictedProfession('advogado')).toBe(true);
    expect(isEthicalRestrictedProfession('psicologo')).toBe(true);
    expect(isEthicalRestrictedProfession('engenheiro')).toBe(false);
  });

  it('gera prompt estruturado de produção incluindo código, escopo e remoção de módulos da AM', () => {
    const eng = buildBriefingPreset('engenheiro', {
      requestCode: 'SIM-4092',
      displayName: 'Eng. Marina Souza',
      whatsappNumber: '(41) 98888-7766',
      needsCopyHelp: {
        about: true,
        services: false,
        steps: false,
        faq: true,
      },
    });

    const prompt = buildProductionPromptText(eng);

    expect(prompt).toContain('Código SIM-4092');
    expect(prompt).toContain('Eng. Marina Souza');
    expect(prompt).toContain('(41) 98888-7766');
    expect(prompt).toContain('about, faq');
    expect(prompt).toContain('#welcome-gate');
    expect(prompt).toContain('#quero-meu-site');
    expect(prompt).toContain('src/projects/');
    expect(prompt).toContain('Desenvolvido por NexusLabs');
  });

  it('gera prévia HTML isolada do cliente sem elementos exclusivos da Aplicação Mestre e com escape XSS', () => {
    const eng = buildBriefingPreset('engenheiro', {
      displayName: 'Eng. Carlos <script>alert(1)</script> Lima',
      whatsappNumber: '(41) 99123-4567',
      initialColorMode: 'light',
      accentColorHex: '#0369A1',
      emblemOpacity: 35,
      acceptFooterCredit: true,
    });

    const html = buildClientPreviewHtml(eng);

    expect(html).toContain('--ac: #0369A1;');
    expect(html).toContain('opacity: 0.35;');
    expect(html).toContain('https://wa.me/5541991234567?text=');
    expect(html).toContain('Desenvolvido por <a href="https://seusiteprofissional.ai.studio/" target="_blank" rel="noopener noreferrer">NexusLabs</a>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');

    // Elementos exclusivos da AM nunca podem vazar na prévia do cliente
    expect(html).not.toContain('welcome-gate');
    expect(html).not.toContain('brand-prof-menu');
    expect(html).not.toContain('quero-meu-site');
    expect(html).not.toContain('js-demo-wa');
    expect(html).not.toContain('Área administrativa');
  });

  it('respeita bloco ético, ocultação de endereço exato e remoção opcional de crédito no rodapé', () => {
    const psi = buildBriefingPreset('psicologo', {
      cityState: 'Porto Alegre/RS',
      fullAddress: 'Rua Confidencial, 500',
      hideExactAddress: true,
      acceptFooterCredit: false,
      showHeroEmblem: false,
    });

    const html = buildClientPreviewHtml(psi);

    expect(html).toContain('id="etica"');
    expect(html).not.toContain('id="depoimentos"');
    expect(html).not.toContain('Rua Confidencial, 500');
    expect(html).toContain('Porto Alegre/RS');
    expect(html).not.toContain('Desenvolvido por');
    expect(html).not.toContain('class="hero-emblem"');
  });

  it('sanitiza slugs de incubação e tokens de compartilhamento contra travessia e entradas curtas', () => {
    expect(sanitizeStagingSlug('  Eng-Marcelo Tavares  ')).toBe('eng-marcelo-tavares');
    expect(sanitizeStagingSlug('../../../etc/passwd')).toBe('etc-passwd');
    expect(sanitizeStagingSlug('a')).toBe('');
    expect(sanitizeStagingSlug('')).toBe('');

    expect(sanitizeShareToken('curto')).toBe('');
    expect(sanitizeShareToken('hmg_AbCdEfGh1234567890IjKlMnOp')).toBe(
      'hmg_AbCdEfGh1234567890IjKlMnOp',
    );
    expect(PILOT_STAGING_SLUGS.some((p) => p.slug === 'eng-marcelo-tavares')).toBe(true);
  });

  it('mantém piloto funcional de Engenheiro em clientes/eng-marcelo-tavares/ sem indexação e sem módulos da AM', () => {
    const pilotDir = path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares');
    const htmlPath = path.join(pilotDir, 'index.html');
    const briefingPath = path.join(pilotDir, 'briefing.json');
    const pkgPath = path.join(pilotDir, 'package.json');

    expect(fs.existsSync(htmlPath)).toBe(true);
    expect(fs.existsSync(briefingPath)).toBe(true);
    expect(fs.existsSync(pkgPath)).toBe(true);

    const html = fs.readFileSync(htmlPath, 'utf8');
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
    expect(html).toContain('Eng. Marcelo Tavares');
    expect(html).toContain('CREA-PR 148.920/D');
    expect(html).toContain('Paulo Cesar Pedroso');
    expect(html).toContain('https://wa.me/5541999990000');

    // Não pode conter elementos exclusivos da Aplicação Mestre
    expect(html).not.toContain('welcome-gate');
    expect(html).not.toContain('brand-prof-menu');
    expect(html).not.toContain('quero-meu-site');
    expect(html).not.toContain('js-demo-wa');
    expect(html).not.toContain('admin-entry-btn');
    expect(html).toContain('e.preventDefault()');
  });

  it('protege documentos srcDoc contra fuga para a aplicação mestre ao clicar em âncoras #', () => {
    expect(prepareSrcDocHtml('')).toBe('');

    const raw = '<!doctype html><html><body><a href="#sobre">Sobre</a></body></html>';
    const guarded = prepareSrcDocHtml(raw);
    expect(guarded).toContain('__srcDocAnchorGuard');
    expect(guarded).toContain('about:srcdoc#');
    expect(guarded).toContain('e.preventDefault()');

    // Não injeta o guard duas vezes
    expect(prepareSrcDocHtml(guarded)).toBe(guarded);
  });

  it('decodifica campos da REST API do Firestore e hidrata a homologação com alterações salvas', () => {
    const decoded = decodeFirestoreRestFields({
      displayName: { stringValue: 'Eng. Kapita Jaguara' },
      emblemOpacity: { integerValue: '75' },
      allowThemeToggle: { booleanValue: false },
      aboutHighlights: {
        arrayValue: {
          values: [{ stringValue: 'Diferencial A' }, { stringValue: 'Diferencial B' }],
        },
      },
      services: {
        arrayValue: {
          values: [
            {
              mapValue: {
                fields: {
                  icon: { stringValue: 'compass' },
                  title: { stringValue: 'Projeto Estrutural' },
                  description: { stringValue: 'Descrição atualizada' },
                },
              },
            },
          ],
        },
      },
    });

    expect(decoded.displayName).toBe('Eng. Kapita Jaguara');
    expect(decoded.emblemOpacity).toBe(75);
    expect(decoded.allowThemeToggle).toBe(false);
    expect(decoded.aboutHighlights).toEqual(['Diferencial A', 'Diferencial B']);

    const pilotHtml = fs.readFileSync(
      path.resolve(process.cwd(), 'clientes', 'eng-marcelo-tavares', 'index.html'),
      'utf8',
    );
    const hydrated = hydrateStagingHtmlWithBriefing(pilotHtml, {
      professionKey: 'engenheiro',
      displayName: 'Eng. Kapita Jaguara',
      shortBrand: 'Eng. Kapita Jaguara',
      specialtyHeadline: 'Engenharia Civil, Projetos',
      councilCode: 'CREA-PR 148.920/D',
      cityState: 'Curitiba/PR',
      heroTitle: 'Eng. Kapita Jaguara — Segurança técnica e precisão para sua obra',
      initialColorMode: 'light',
      acceptFooterCredit: true,
    });

    expect(hydrated).toContain('<html lang="pt-BR" data-color-mode="light"');
    expect(hydrated).toContain('<title>Eng. Kapita Jaguara | Engenharia Civil, Projetos em Curitiba/PR</title>');

    const dom = new JSDOM(hydrated, { runScripts: 'dangerously' });
    const doc = dom.window.document;
    expect(doc.querySelector('.site-brand-name')?.textContent).toBe('Eng. Kapita Jaguara');
    expect(doc.querySelector('h1.hero-title')?.textContent).toBe(
      'Eng. Kapita Jaguara — Segurança técnica e precisão para sua obra',
    );
    expect(doc.querySelector('#contato .section-title')?.textContent).toBe(
      'Fale com Eng. Kapita Jaguara',
    );
    dom.window.close();
  });
});
