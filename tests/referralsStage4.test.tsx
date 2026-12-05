// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONTACT_PUBLIC_CONFIG } from '../src/analytics/metrics';
import { DEFAULT_VISITOR_PREFERENCES } from '../src/preferences/visitorPreferences';
import type {
  ReferralLedgerEntry,
  ReferralProfileRecord,
  ReferralRecord,
} from '../src/referrals/referralEngine';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockFns = vi.hoisted(() => ({
  signInWithGoogle: vi.fn(),
  signOutVisitor: vi.fn(),
  ensureUserReferralProfile: vi.fn(),
  redeemManualReferralCodeForUser: vi.fn(),
  subscribeContactPublicConfig: vi.fn(),
  subscribeMyReferralProfile: vi.fn(),
  subscribeMyReceivedReferral: vi.fn(),
  subscribeReferralsByReferrer: vi.fn(),
  subscribeMyReferralLedger: vi.fn(),
  subscribeUserProjectRequests: vi.fn(),
  subscribeStagingShareLink: vi.fn(),
  loadProjectBriefingDetails: vi.fn(),
  saveClientProjectDraft: vi.fn(),
  submitClientProjectRequest: vi.fn(),
  submitClientProjectReview: vi.fn(),
  deleteProjectBriefing: vi.fn(),
  createOrToggleProjectShareLink: vi.fn(),
  fetchAuthenticatedStagingHtml: vi.fn(),
}));

vi.mock('../src/firebase/client', () => ({
  ...mockFns,
  formatGoogleSignInError: () => 'Erro Google mock',
}));

import { PartnerPortalEmbed } from '../src/components/PartnerPortalEmbed';
import { ProjectRequestModal } from '../src/components/ProjectRequestModal';
import { ReferralDashboardPanel } from '../src/components/referrals/ReferralDashboardPanel';
import { VisitorSettingsModal } from '../src/components/VisitorSettingsModal';

const MOCK_USER = {
  uid: 'uid_indicador_1',
  displayName: 'Dra. Camila Souza',
  email: 'camila@exemplo.com.br',
  photoURL: null,
} as unknown as User;

function buildProfile(overrides: Partial<ReferralProfileRecord> = {}): ReferralProfileRecord {
  return {
    uid: 'uid_indicador_1',
    myCode: 'CAMILA7A',
    ownerFirstName: 'Camila',
    ownerEmail: 'camila@exemplo.com.br',
    tierType: 'cliente',
    hasActiveSite: true,
    freeMonthsBalance: 4,
    freeMonthsEarnedTotal: 4,
    freeMonthsConsumedTotal: 0,
    lastMonthAppliedPeriod: '',
    commissionPendingCents: 0,
    commissionPaidCents: 0,
    referredByCode: '',
    referredByUid: '',
    referredByFirstName: '',
    attributedAtMs: 0,
    createdAtMs: 1_700_000_000_000,
    updatedAtMs: 1_700_000_000_000,
    ...overrides,
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mount(element: React.ReactElement) {
  if (!container) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(element);
  });
  return container;
}

function clickEl(el: Element | null) {
  expect(el).not.toBeNull();
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
}

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockFns.subscribeContactPublicConfig.mockImplementation((cb: (cfg: typeof DEFAULT_CONTACT_PUBLIC_CONFIG) => void) => {
    cb({ ...DEFAULT_CONTACT_PUBLIC_CONFIG });
    return () => {};
  });
  mockFns.subscribeMyReferralProfile.mockImplementation((_uid: string, cb: (p: ReferralProfileRecord | null) => void) => {
    cb(buildProfile());
    return () => {};
  });
  mockFns.subscribeMyReceivedReferral.mockImplementation((_uid: string, cb: (r: ReferralRecord | null) => void) => {
    cb(null);
    return () => {};
  });
  mockFns.subscribeReferralsByReferrer.mockImplementation((_uid: string, cb: (r: ReferralRecord[]) => void) => {
    cb([]);
    return () => {};
  });
  mockFns.subscribeMyReferralLedger.mockImplementation((_uid: string, cb: (e: ReferralLedgerEntry[]) => void) => {
    cb([]);
    return () => {};
  });
  mockFns.subscribeUserProjectRequests.mockImplementation((_uid: string, cb: (items: unknown[]) => void) => {
    cb([]);
    return () => {};
  });
  mockFns.subscribeStagingShareLink.mockImplementation(() => () => {});
  mockFns.ensureUserReferralProfile.mockResolvedValue(buildProfile());
  mockFns.redeemManualReferralCodeForUser.mockResolvedValue({
    bound: true,
    referrerCode: 'MARCELO9',
    referrerUid: 'uid_marcelo',
    referrerFirstName: 'Marcelo',
  });

  Object.defineProperty(navigator, 'userAgent', {
    configurable: true,
    value: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: vi.fn().mockResolvedValue(undefined),
    },
  });
});

afterEach(() => {
  if (root) {
    act(() => {
      root!.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
});

describe('Etapa 4 — Central de Indicação em Preferências e Conta Google & Briefing', () => {
  it('abre VisitorSettingsModal diretamente na aba Conta & Indicações e alterna para Preferências preservando controles', () => {
    const host = mount(
      <VisitorSettingsModal
        isOpen
        initialTab="referral"
        user={MOCK_USER}
        authChecking={false}
        preferences={DEFAULT_VISITOR_PREFERENCES}
        onUpdatePreferences={vi.fn()}
        onResetPreferences={vi.fn()}
        onOpenProjectRequest={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const referralTab = host.querySelector('#settings-tab-referral') as HTMLButtonElement;
    const prefsTab = host.querySelector('#settings-tab-preferences') as HTMLButtonElement;
    expect(referralTab.getAttribute('aria-selected')).toBe('true');
    expect(prefsTab.getAttribute('aria-selected')).toBe('false');
    expect(host.querySelector('#referral-dashboard-panel')).not.toBeNull();
    expect(host.querySelector('#pref-emblem-opacity')).toBeNull();

    clickEl(prefsTab);
    expect(prefsTab.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('#referral-dashboard-panel')).toBeNull();
    expect(host.querySelector('#pref-emblem-opacity')).not.toBeNull();
    expect(host.querySelector('#pref-reset-btn')).not.toBeNull();
  });

  it('exibe tanque 4/6 e aviso de preenchimento vs tanque cheio 6/6 com 10% ativo, sem canal de e-mail', async () => {
    const sentItems: ReferralRecord[] = [
      {
        referredUid: 'uid_ind_1',
        referredFirstName: 'Rafael',
        referredEmailHint: 'r***l@gmail.com',
        referrerUid: 'uid_indicador_1',
        referrerCode: 'CAMILA7A',
        referrerFirstName: 'Camila',
        status: 'validada',
        linkedProjectId: 'proj_1',
        linkedRequestCode: 'SOL-101',
        sameBrowserFlag: false,
        attributionSource: 'url',
        rewardKindGranted: 'commission_10pct',
        rewardValueCents: 6000,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 1_700_002_000_000,
        createdAtMs: 1_700_001_000_000,
        updatedAtMs: 1_700_002_000_000,
      },
    ];
    const ledgerItems: ReferralLedgerEntry[] = [
      {
        id: 'led_1',
        uid: 'uid_indicador_1',
        type: 'commission_10pct',
        monthsDelta: 0,
        amountCents: 6000,
        balanceAfterMonths: 6,
        cyclePeriod: '',
        referralId: 'uid_ind_1',
        note: 'Tanque cheio 6/6 — comissão 10%',
        createdByAdminEmail: 'admin@seusite.com',
        createdAtMs: 1_700_002_000_000,
      },
    ];

    mockFns.subscribeReferralsByReferrer.mockImplementation((_uid: string, cb: (r: ReferralRecord[]) => void) => {
      cb(sentItems);
      return () => {};
    });
    mockFns.subscribeMyReferralLedger.mockImplementation((_uid: string, cb: (e: ReferralLedgerEntry[]) => void) => {
      cb(ledgerItems);
      return () => {};
    });

    // Primeiro com 4/6
    const host = mount(<ReferralDashboardPanel user={MOCK_USER} mode="modal" />);
    expect(host.querySelector('#ref-tank-fraction')?.textContent).toBe('4/6 meses');
    const segs4 = Array.from(host.querySelectorAll('#ref-tank-segments [data-filled]'));
    expect(segs4).toHaveLength(6);
    expect(segs4.filter((el) => el.getAttribute('data-filled') === 'true')).toHaveLength(4);
    expect(host.querySelector('#ref-tank-refill-note')?.textContent).toContain('2 indicações validadas');
    expect(host.querySelector('#ref-overflow-active-banner')).toBeNull();

    // Links WhatsApp desktop + Telegram + cópia + sem mailto
    const waHref = host.querySelector('#ref-share-whatsapp-btn')?.getAttribute('href') || '';
    const tgHref = host.querySelector('#ref-share-telegram-btn')?.getAttribute('href') || '';
    expect(waHref.startsWith('https://web.whatsapp.com/send?text=')).toBe(true);
    expect(decodeURIComponent(waHref)).toContain('?ref=CAMILA7A');
    expect(tgHref.startsWith('https://t.me/share/url?url=')).toBe(true);
    expect(decodeURIComponent(tgHref)).toContain('?ref=CAMILA7A');
    expect(host.querySelector('a[href^="mailto:"]')).toBeNull();

    const copyBtn = host.querySelector('#ref-copy-link-btn') as HTMLButtonElement;
    await act(async () => {
      copyBtn.click();
      await Promise.resolve();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(
      `${window.location.origin}/?ref=CAMILA7A`,
    );
    expect(copyBtn.textContent).toContain('Link copiado!');

    // Agora tanque cheio 6/6 com R$ 60,00 pendente
    mockFns.subscribeMyReferralProfile.mockImplementation((_uid: string, cb: (p: ReferralProfileRecord | null) => void) => {
      cb(
        buildProfile({
          freeMonthsBalance: 6,
          freeMonthsEarnedTotal: 6,
          commissionPendingCents: 6000,
          commissionPaidCents: 3000,
        }),
      );
      return () => {};
    });

    mount(<ReferralDashboardPanel user={MOCK_USER} mode="modal" key="full" />);
    expect(host.querySelector('#ref-tank-fraction')?.textContent).toBe('6/6 meses');
    expect(host.querySelector('#ref-overflow-active-banner')?.textContent).toContain(
      'Nível Máximo Ativo: 10%',
    );
    expect(host.querySelector('#ref-pending-commission')?.textContent).toContain('60,00');
    expect(host.querySelector('#ref-paid-commission')?.textContent).toContain('30,00');
    expect(host.textContent).toContain('Rafael');
    expect(host.textContent).toContain('Comissão 10% (tanque cheio)');
  });

  it('exibe cartão 5% para não-cliente e usa api.whatsapp.com no mobile + resgate manual antes do briefing', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148',
    });

    mockFns.subscribeMyReferralProfile.mockImplementation((_uid: string, cb: (p: ReferralProfileRecord | null) => void) => {
      cb(
        buildProfile({
          tierType: 'nao_cliente',
          hasActiveSite: false,
          freeMonthsBalance: 0,
          freeMonthsEarnedTotal: 0,
        }),
      );
      return () => {};
    });

    const host = mount(<ReferralDashboardPanel user={MOCK_USER} mode="modal" />);
    expect(host.querySelector('#ref-tier-badge')?.textContent).toContain('Parceiro Externo (5%');
    expect(host.querySelector('#ref-tank-segments')).toBeNull();
    expect(host.querySelector('#ref-tier-card')?.textContent).toContain('5%');

    const mobileWa = host.querySelector('#ref-share-whatsapp-btn')?.getAttribute('href') || '';
    expect(mobileWa.startsWith('https://api.whatsapp.com/send?text=')).toBe(true);

    clickEl(host.querySelector('#ref-manual-toggle-btn'));
    const input = host.querySelector('#manual-referral-code-input') as HTMLInputElement;
    const form = input.closest('form') as HTMLFormElement;
    setInputValue(input, 'marcelo9');

    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await Promise.resolve();
    });

    expect(mockFns.redeemManualReferralCodeForUser).toHaveBeenCalledWith({
      user: MOCK_USER,
      rawCode: 'MARCELO9',
    });
    expect(host.textContent).toContain('Código MARCELO9 vinculado');
  });

  it('PartnerPortalEmbed oferece compartilhamento imediato pré-login com siteReferralCode e painel completo quando logado', () => {
    const host = mount(
      <PartnerPortalEmbed user={null} authChecking={false} siteReferralCode="engmarcelo1" />,
    );
    expect(host.querySelector('#partner-embed-google-signin-btn')).not.toBeNull();
    expect(host.querySelector('#ref-my-code-badge')?.textContent).toBe('ENGMARCELO1');
    const tgHref = host.querySelector('#ref-share-telegram-btn')?.getAttribute('href') || '';
    expect(decodeURIComponent(tgHref)).toContain('?ref=ENGMARCELO1');

    mount(
      <PartnerPortalEmbed user={MOCK_USER} authChecking={false} siteReferralCode="engmarcelo1" />,
    );
    expect(host.querySelector('#ref-tier-card')).not.toBeNull();
    expect(host.querySelector('#ref-my-code-badge')?.textContent).toBe('CAMILA7A');
  });

  it('ProjectRequestModal exibe selo de benefício bilateral ao detectar indicação vinculada', () => {
    mockFns.subscribeMyReceivedReferral.mockImplementation((_uid: string, cb: (r: ReferralRecord | null) => void) => {
      cb({
        referredUid: 'uid_indicador_1',
        referredFirstName: 'Camila',
        referredEmailHint: 'c***a@exemplo.com.br',
        referrerUid: 'uid_marcelo',
        referrerCode: 'MARCELO9',
        referrerFirstName: 'Marcelo',
        status: 'vinculada',
        linkedProjectId: '',
        linkedRequestCode: '',
        sameBrowserFlag: false,
        attributionSource: 'url',
        rewardKindGranted: '',
        rewardValueCents: 0,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 0,
        createdAtMs: 1_700_000_000_000,
        updatedAtMs: 1_700_000_000_000,
      });
      return () => {};
    });

    const host = mount(
      <ProjectRequestModal
        isOpen
        user={MOCK_USER}
        authChecking={false}
        onClose={vi.fn()}
      />,
    );

    const banner = host.querySelector('#project-referral-benefit-banner');
    expect(banner).not.toBeNull();
    expect(banner?.textContent).toContain('Indicado por Marcelo (MARCELO9)');
    expect(banner?.textContent).toContain('Benefício bilateral reservado');
    expect(host.querySelector('#briefing-manual-ref-toggle')).toBeNull();
  });
});
