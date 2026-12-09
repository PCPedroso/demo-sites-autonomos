// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { User } from 'firebase/auth';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONTACT_PUBLIC_CONFIG } from '../src/analytics/metrics';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const firebaseMocks = vi.hoisted(() => ({
  fetchDashboardVisits: vi.fn().mockResolvedValue([]),
  getCurrentIdToken: vi.fn().mockResolvedValue('mock-token'),
  signOutAdmin: vi.fn().mockResolvedValue(undefined),
  subscribeAllReferralLedger: vi.fn((onData: (rows: unknown[]) => void) => {
    onData([]);
    return () => {};
  }),
  subscribeAllReferralProfiles: vi.fn((onData: (rows: unknown[]) => void) => {
    onData([]);
    return () => {};
  }),
  subscribeAllReferrals: vi.fn((onData: (rows: unknown[]) => void) => {
    onData([]);
    return () => {};
  }),
  subscribeAuthorizedAdmins: vi.fn((onData: (rows: unknown[]) => void) => {
    onData([]);
    return () => {};
  }),
  subscribeContactMessages: vi.fn((onData: (rows: unknown[]) => void) => {
    onData([]);
    return () => {};
  }),
  subscribeContactPublicConfig: vi.fn((onData: (cfg: unknown) => void) => {
    onData({ ...DEFAULT_CONTACT_PUBLIC_CONFIG, updatedAtMs: 0 });
    return () => {};
  }),
  subscribeTelemetryExclusions: vi.fn((onData: (cfg: unknown) => void) => {
    onData({ excludedIps: [], excludedBrowserIds: [] });
    return () => {};
  }),
  subscribeVoiceRuntimeConfig: vi.fn((onData: (cfg: unknown) => void) => {
    onData({
      enabled: true,
      version: 1,
      textReplacements: [],
      customRules: [],
      aiGuideMarkdown: '# Teste',
      updatedBy: 'sistema',
      updatedAtMs: 0,
    });
    return () => {};
  }),
  saveVoiceRuntimeConfig: vi.fn().mockResolvedValue(undefined),
  deleteVisitRecordsByIds: vi.fn().mockResolvedValue(0),
  saveTelemetryExclusions: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../src/firebase/client', () => ({
  ...firebaseMocks,
}));

vi.mock('../src/analytics/telemetry', () => ({
  fetchVisitorOriginMeta: vi.fn().mockResolvedValue({
    ipAddress: '177.20.243.181',
    originLabel: 'Marau/RS · BR',
  }),
  getOrCreateBrowserId: vi.fn().mockReturnValue('brw_test123'),
  isLocalTelemetryPaused: vi.fn().mockReturnValue(false),
  setLocalTelemetryPaused: vi.fn(),
}));

import AdminDashboard from '../src/components/AdminDashboard';

const MOCK_ADMIN = {
  uid: 'admin_1',
  email: 'dev@seusiteprofissional.com.br',
  displayName: 'Dev Admin',
} as unknown as User;

describe('AdminDashboard header, dynamic dev link, wrapped nav & contextual Overview controls', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          ok: true,
          targetMasked: '***',
          channels: {
            webhook: false,
            whatsappCallMeBot: false,
            whatsappCloud: false,
            telegram: false,
            resendEmail: false,
          },
          anyExternalChannel: false,
          recentDispatches: [],
          subscriptions: [],
          charges: [],
          webhookEvents: [],
          auditLogs: [],
        }),
      }),
    );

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
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows dynamic environment link in header, moves period/CSV controls into OverviewTab, and wraps nav without horizontal scroll', async () => {
    await act(async () => {
      root.render(<AdminDashboard user={MOCK_ADMIN} onClose={vi.fn()} />);
    });

    // 1. Dynamic link in top header
    const devOpenLink = container.querySelector('#admin-dev-link-open') as HTMLAnchorElement;
    const devCopyBtn = container.querySelector('#admin-dev-link-copy') as HTMLButtonElement;
    expect(devOpenLink).toBeTruthy();
    expect(devOpenLink.getAttribute('target')).toBe('_blank');
    expect(devOpenLink.getAttribute('href')).toBe(`${window.location.origin}/`);
    expect(devCopyBtn).toBeTruthy();

    await act(async () => {
      devCopyBtn.click();
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(window.location.origin);

    // 2. Desktop left sidebar starts as icon rail (labels hidden), expands real labels on hover
    const sidebar = container.querySelector('#admin-sidebar') as HTMLElement;
    const nav = container.querySelector('#admin-main-nav') as HTMLElement;
    expect(sidebar).toBeTruthy();
    expect(nav.className).toContain('w-[60px]');
    expect(nav.textContent).not.toContain('Pagamentos Pix');

    await act(async () => {
      sidebar.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(nav.textContent).toContain('Pagamentos Pix');
    expect(nav.textContent).toContain('Manuais');
    expect(nav.textContent).toContain('Fixar menu aberto');

    // Pinning keeps menu labels visible even on mouseout
    const pinBtn = container.querySelector('#admin-sidebar-pin-btn') as HTMLButtonElement;
    await act(async () => {
      pinBtn.click();
      sidebar.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    });
    expect(nav.textContent).toContain('Recolher menu');
    expect(nav.textContent).toContain('Pagamentos Pix');

    // 3. Period filter and Export CSV are present inside Visão Geral
    expect(container.querySelector('#admin-overview-toolbar')).toBeTruthy();
    expect(container.querySelector('#admin-overview-export-csv-btn')).toBeTruthy();

    // 4. Switch to Manuais tab -> Overview period/CSV controls disappear, header still has dynamic link
    const manualsBtn = container.querySelector('#admin-tab-manuals') as HTMLButtonElement;
    await act(async () => {
      manualsBtn.click();
    });

    expect(container.querySelector('#admin-overview-toolbar')).toBeNull();
    expect(container.querySelector('#admin-overview-export-csv-btn')).toBeNull();
    expect(container.querySelector('#admin-dev-link-open')).toBeTruthy();
  });
});
