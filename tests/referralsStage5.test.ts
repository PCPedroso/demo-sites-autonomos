import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { describe, expect, it, vi } from 'vitest';
import { buildBriefingPreset } from '../src/projects/projectBriefing';
import { buildClientPreviewHtml } from '../src/projects/previewGenerator';
import { hydrateStagingHtmlWithBriefing } from '../src/projects/stagingHydrator';
import { provisionStagingDirectory } from '../src/projects/stagingProvisioner';

const PILOT_HTML_PATH = path.resolve(
  import.meta.dirname,
  '..',
  'clientes',
  'eng-marcelo-tavares',
  'index.html',
);

function bootClientHtml(html: string, mobile = false) {
  const errors: Error[] = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (err: Error) => errors.push(err));

  const dom = new JSDOM(html, {
    url: 'https://dr-exemplo.com.br/',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole,
    beforeParse(win) {
      win.scrollTo = () => {};
      win.matchMedia = ((query: string) => ({
        matches: query.includes('dark'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      })) as unknown as typeof win.matchMedia;
      Object.defineProperty(win.navigator, 'userAgent', {
        configurable: true,
        value: mobile
          ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148'
          : 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      });
      Object.defineProperty(win.navigator, 'clipboard', {
        configurable: true,
        value: { writeText: vi.fn().mockResolvedValue(undefined) },
      });
      win.HTMLCanvasElement.prototype.getContext = (() => ({
        clearRect: () => {},
        setTransform: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
        createLinearGradient: () => ({ addColorStop: () => {} }),
        beginPath: () => {},
        moveTo: () => {},
        lineTo: () => {},
        arc: () => {},
        fill: () => {},
        stroke: () => {},
        fillRect: () => {},
      })) as unknown as typeof win.HTMLCanvasElement.prototype.getContext;
    },
  });

  return { dom, win: dom.window, doc: dom.window.document, errors };
}

describe('Etapa 5 — Embutimento Nativo do Programa de Indicação em Sites de Clientes', () => {
  it('piloto clientes/eng-marcelo-tavares/index.html contém gatilho discreto no rodapé e modal funcional apontando para Aplicação Mestre', () => {
    const rawPilot = fs.readFileSync(PILOT_HTML_PATH, 'utf-8');
    const { doc, win, errors } = bootClientHtml(rawPilot, false);
    expect(errors).toEqual([]);

    const openBtn = doc.getElementById('am-partner-open-btn');
    const backdrop = doc.getElementById('am-partner-backdrop');
    expect(openBtn).not.toBeNull();
    expect(backdrop).not.toBeNull();
    expect(backdrop?.hasAttribute('hidden')).toBe(true);

    openBtn!.click();
    expect(backdrop?.hasAttribute('hidden')).toBe(false);
    expect(backdrop?.classList.contains('is-open')).toBe(true);

    expect(doc.getElementById('am-partner-code-badge')?.textContent).toBe('MARCELO1');
    const shareUrlInput = doc.getElementById('am-partner-share-url') as HTMLInputElement;
    expect(shareUrlInput.value).toBe('https://seusiteprofissional.ai.studio/?ref=MARCELO1');

    const waHref = doc.getElementById('am-partner-wa-btn')?.getAttribute('href') || '';
    const tgHref = doc.getElementById('am-partner-tg-btn')?.getAttribute('href') || '';
    expect(waHref.startsWith('https://web.whatsapp.com/send?text=')).toBe(true);
    expect(tgHref.startsWith('https://t.me/share/url?url=')).toBe(true);
    expect(doc.querySelector('#am-partner-modal a[href^="mailto:"]')).toBeNull();

    const iframe = doc.getElementById('am-partner-portal-iframe') as HTMLIFrameElement;
    expect(iframe.getAttribute('src')).toBeNull();
    doc.getElementById('am-partner-portal-toggle-btn')!.click();
    expect(iframe.getAttribute('src')).toBe(
      'https://seusiteprofissional.ai.studio/parceiro?siteCode=MARCELO1',
    );
    expect(doc.getElementById('am-partner-portal-external')?.getAttribute('href')).toBe(
      'https://seusiteprofissional.ai.studio/parceiro?siteCode=MARCELO1',
    );

    // Garante que não vazam credenciais Firestore nem módulos internos da AM
    expect(rawPilot).not.toContain('firebase-applet-config');
    expect(rawPilot).not.toContain('initializeApp');
    win.close();
  });

  it('hidratação, previewGenerator e provisioner injetam código do titular sem duplicar widget e respeitam mobile WhatsApp', async () => {
    const eng = buildBriefingPreset('engenheiro', {
      ownerUid: 'uid_cliente_teste_5',
      ownerName: 'Camila Andrade',
      displayName: 'Dra. Camila Andrade',
      requestCode: 'PRJ-5510',
    });

    const previewHtml = buildClientPreviewHtml(eng, { partnerReferralCode: 'CAMILAVIP' });
    const hydratedOnce = hydrateStagingHtmlWithBriefing(
      fs.readFileSync(PILOT_HTML_PATH, 'utf-8'),
      eng,
      { partnerReferralCode: 'CAMILAVIP' },
    );
    // Segunda hidratação não pode duplicar gatilhos ou modais
    const hydratedTwice = hydrateStagingHtmlWithBriefing(hydratedOnce, eng, {
      partnerReferralCode: 'CAMILAVIP',
    });

    expect((hydratedTwice.match(/id="am-partner-open-btn"/g) || []).length).toBe(1);
    expect((hydratedTwice.match(/id="am-partner-backdrop"/g) || []).length).toBe(1);

    for (const html of [previewHtml, hydratedTwice]) {
      const { doc, win, errors } = bootClientHtml(html, true);
      expect(errors).toEqual([]);
      expect(doc.getElementById('am-partner-code-badge')?.textContent).toBe('CAMILAVIP');
      const waHref = doc.getElementById('am-partner-wa-btn')?.getAttribute('href') || '';
      expect(waHref.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);
      expect(decodeURIComponent(waHref)).toContain('?ref=CAMILAVIP');
      win.close();
    }

    // Provisionamento real em diretório temporário usando eng-marcelo-tavares como template base
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'am-clientes-'));
    try {
      const pilotCopyDir = path.join(tmpRoot, 'eng-marcelo-tavares');
      fs.mkdirSync(pilotCopyDir, { recursive: true });
      fs.copyFileSync(PILOT_HTML_PATH, path.join(pilotCopyDir, 'index.html'));

      const provisioned = await provisionStagingDirectory({
        clientesRoot: tmpRoot,
        stagingSlug: 'dra-camila-andrade',
        briefing: { ...eng, stagingSlug: 'dra-camila-andrade' },
        partnerReferralCode: 'CAMILAVIP',
      });
      const outHtml = fs.readFileSync(provisioned.indexPath, 'utf-8');
      expect((outHtml.match(/id="am-partner-open-btn"/g) || []).length).toBe(1);
      expect(outHtml).toContain('?ref=CAMILAVIP');
      expect(outHtml).toContain('/parceiro?siteCode=CAMILAVIP');
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
