// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ADMIN_MANUALS, AdminManualsTab } from '../src/components/admin/AdminManualsTab';
import {
  extractMarkdownHeadings,
  MarkdownViewer,
} from '../src/components/common/MarkdownViewer';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('MarkdownViewer & AdminManualsTab', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
    });
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('extracts headings safely ignoring fenced code blocks', () => {
    const md = [
      '# Título Principal',
      '```bash',
      '# Comentario dentro do codigo',
      '```',
      '## Seção Mercado Pago',
      '### Subseção Webhook',
    ].join('\n');

    const headings = extractMarkdownHeadings(md);
    expect(headings.map((h) => h.text)).toEqual([
      'Título Principal',
      'Seção Mercado Pago',
      'Subseção Webhook',
    ]);
  });

  it('blocks dangerous link protocols and never injects raw HTML tags', async () => {
    const untrusted = [
      'Texto com <script>alert(1)</script> e <img src=x onerror=alert(2)>',
      '',
      '[Link seguro](https://seusiteprofissional.ai.studio/)',
      '[Link bloqueado](javascript:alert(3))',
      '',
      '| Banco | Suporte |',
      '| --- | --- |',
      '| Efí | API Pix mTLS |',
    ].join('\n');

    await act(async () => {
      root.render(<MarkdownViewer markdown={untrusted} />);
    });

    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<script>alert(1)</script>');

    const anchors = Array.from(container.querySelectorAll('a'));
    expect(anchors).toHaveLength(1);
    expect(anchors[0]?.getAttribute('href')).toBe('https://seusiteprofissional.ai.studio/');
    expect(anchors[0]?.getAttribute('rel')).toContain('noopener');
    expect(container.textContent).toContain('Link bloqueado');

    const cells = Array.from(container.querySelectorAll('td'));
    expect(cells.map((c) => c.textContent)).toEqual(['Efí', 'API Pix mTLS']);
  });

  it('mounts AdminManualsTab with all 4 guides, allows switching, searching and copying', async () => {
    expect(ADMIN_MANUALS).toHaveLength(4);

    await act(async () => {
      root.render(<AdminManualsTab />);
    });

    const reader = container.querySelector('#admin-manual-reader-body');
    expect(reader?.textContent).toContain('MANUAL_TECNICO_PIX_BANCOS.md');
    expect(reader?.textContent).toContain('Mercado Pago');
    expect(reader?.textContent).toContain('Efí');

    // Switch to client manual
    const clientTab = container.querySelector('#admin-manual-tab-pix-usuario') as HTMLButtonElement;
    expect(clientTab).toBeTruthy();

    await act(async () => {
      clientTab.click();
    });

    expect(reader?.textContent).toContain('MANUAL_USUARIO_RECEBA_PIX.md');

    // Switch to developer guide
    const devTab = container.querySelector('#admin-manual-tab-guia-devs') as HTMLButtonElement;
    await act(async () => {
      devTab.click();
    });
    expect(reader?.textContent).toContain('GUIA_DESENVOLVEDORES.md');

    // Switch to commercial client guide
    const commercialTab = container.querySelector('#admin-manual-tab-guia-clientes') as HTMLButtonElement;
    await act(async () => {
      commercialTab.click();
    });
    expect(reader?.textContent).toContain('GUIA_PARA_CLIENTES.md');

    // Search inside technical bank manual
    const bankTab = container.querySelector('#admin-manual-tab-pix-bancos') as HTMLButtonElement;
    await act(async () => {
      bankTab.click();
    });

    const searchInput = container.querySelector('#admin-manual-search-input') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      )?.set;
      setter?.call(searchInput, 'Sicredi');
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.textContent).toContain('ocorrência(s) encontrada(s)');

    // Copy full markdown
    const copyBtn = container.querySelector('#admin-manual-copy-btn') as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1);
  });
});
