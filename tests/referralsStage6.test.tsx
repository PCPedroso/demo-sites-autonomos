// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONTACT_PUBLIC_CONFIG } from '../src/analytics/metrics';
import {
  applyMonthlyConsumption,
  calculateValidationReward,
  DEFAULT_REFERRAL_PARAMS,
  type ReferralLedgerEntry,
  type ReferralProfileRecord,
  type ReferralRecord,
} from '../src/referrals/referralEngine';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

interface SimState {
  profiles: ReferralProfileRecord[];
  referrals: ReferralRecord[];
  ledger: ReferralLedgerEntry[];
}

const simState: SimState = {
  profiles: [],
  referrals: [],
  ledger: [],
};

const mockFns = vi.hoisted(() => ({
  adminValidateReferral: vi.fn(),
  adminCancelReferral: vi.fn(),
  adminApplyMonthlyCycleConsumption: vi.fn(),
  adminApplyMonthlyCycleBatch: vi.fn(),
  adminMarkCommissionPaid: vi.fn(),
  adminSetReferrerSiteStatus: vi.fn(),
  saveContactPublicConfig: vi.fn(),
  getCurrentIdToken: vi.fn(),
}));

vi.mock('../src/firebase/client', () => ({
  ...mockFns,
}));

import { AlertsTab } from '../src/components/admin/AlertsTab';
import { ReferralsTab } from '../src/components/admin/ReferralsTab';

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function mountUi(node: React.ReactElement) {
  if (!container) {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  act(() => {
    root!.render(node);
  });
}

function createInitialSimState(): SimState {
  return {
    profiles: [
      {
        uid: 'uid_marcelo',
        myCode: 'MARCELO1',
        ownerFirstName: 'Marcelo',
        ownerEmail: 'marcelo@eng.com.br',
        tierType: 'cliente',
        hasActiveSite: true,
        freeMonthsBalance: 5,
        freeMonthsEarnedTotal: 5,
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
      },
      {
        uid: 'uid_parceiro_ext',
        myCode: 'JULIANA2',
        ownerFirstName: 'Juliana',
        ownerEmail: 'juliana@parceria.com.br',
        tierType: 'nao_cliente',
        hasActiveSite: false,
        freeMonthsBalance: 0,
        freeMonthsEarnedTotal: 0,
        freeMonthsConsumedTotal: 0,
        lastMonthAppliedPeriod: '',
        commissionPendingCents: 3000,
        commissionPaidCents: 0,
        referredByCode: '',
        referredByUid: '',
        referredByFirstName: '',
        attributedAtMs: 0,
        createdAtMs: 1_700_000_000_000,
        updatedAtMs: 1_700_000_000_000,
      },
    ],
    referrals: [
      {
        referredUid: 'uid_ind_1',
        referredFirstName: 'Rafael',
        referredEmailHint: 'r***l@adv.com.br',
        referrerUid: 'uid_marcelo',
        referrerCode: 'MARCELO1',
        referrerFirstName: 'Marcelo',
        status: 'briefing_enviado',
        linkedProjectId: 'prj_1',
        linkedRequestCode: 'PRJ-1001',
        sameBrowserFlag: false,
        attributionSource: 'url',
        rewardKindGranted: '',
        rewardValueCents: 0,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 0,
        createdAtMs: 1_700_000_100_000,
        updatedAtMs: 1_700_000_200_000,
      },
      {
        referredUid: 'uid_ind_2',
        referredFirstName: 'Patricia',
        referredEmailHint: 'p***a@fisio.com.br',
        referrerUid: 'uid_marcelo',
        referrerCode: 'MARCELO1',
        referrerFirstName: 'Marcelo',
        status: 'briefing_enviado',
        linkedProjectId: 'prj_2',
        linkedRequestCode: 'PRJ-1002',
        sameBrowserFlag: true,
        attributionSource: 'manual',
        rewardKindGranted: '',
        rewardValueCents: 0,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 0,
        createdAtMs: 1_700_000_300_000,
        updatedAtMs: 1_700_000_400_000,
      },
      {
        referredUid: 'uid_ind_3',
        referredFirstName: 'Bruno',
        referredEmailHint: 'b***o@arq.com.br',
        referrerUid: 'uid_marcelo',
        referrerCode: 'MARCELO1',
        referrerFirstName: 'Marcelo',
        status: 'briefing_enviado',
        linkedProjectId: 'prj_3',
        linkedRequestCode: 'PRJ-1003',
        sameBrowserFlag: false,
        attributionSource: 'url',
        rewardKindGranted: '',
        rewardValueCents: 0,
        rewardMonthsGranted: 0,
        adminNote: '',
        validatedAtMs: 0,
        createdAtMs: 1_700_000_500_000,
        updatedAtMs: 1_700_000_600_000,
      },
    ],
    ledger: [],
  };
}

describe('Etapa 6 — Painel Administrativo ("Indicações" & Fechamento Mensal)', () => {
  beforeEach(() => {
    const initial = createInitialSimState();
    simState.profiles = initial.profiles;
    simState.referrals = initial.referrals;
    simState.ledger = initial.ledger;

    mockFns.adminValidateReferral.mockImplementation(
      async ({ referredUid, economicParams, adminNote }) => {
        const ref = simState.referrals.find((r) => r.referredUid === referredUid)!;
        const prof = simState.profiles.find((p) => p.uid === ref.referrerUid)!;
        const reward = calculateValidationReward(prof, economicParams || DEFAULT_REFERRAL_PARAMS);
        ref.status = 'validada';
        ref.rewardKindGranted = reward.rewardKind;
        ref.rewardValueCents = reward.rewardValueCents;
        ref.rewardMonthsGranted = reward.monthsDelta;
        ref.adminNote = adminNote || '';
        ref.validatedAtMs = Date.now();
        prof.freeMonthsBalance = reward.nextFreeMonthsBalance;
        prof.freeMonthsEarnedTotal += reward.monthsDelta;
        prof.commissionPendingCents += reward.commissionAddedCents;
        simState.ledger.unshift({
          id: `led_${simState.ledger.length + 1}`,
          uid: prof.uid,
          type: reward.ledgerType,
          monthsDelta: reward.monthsDelta,
          amountCents: reward.rewardValueCents,
          balanceAfterMonths: prof.freeMonthsBalance,
          cyclePeriod: '',
          referralId: ref.referredUid,
          note: reward.note,
          createdByAdminEmail: 'admin@exemplo.com',
          createdAtMs: Date.now(),
        });
        return reward;
      },
    );

    mockFns.adminCancelReferral.mockImplementation(async ({ referredUid, adminNote }) => {
      const ref = simState.referrals.find((r) => r.referredUid === referredUid)!;
      ref.status = 'cancelada';
      ref.adminNote = adminNote;
    });

    mockFns.adminApplyMonthlyCycleConsumption.mockImplementation(
      async ({ uid, cyclePeriod, economicParams }) => {
        const prof = simState.profiles.find((p) => p.uid === uid)!;
        const res = applyMonthlyConsumption(prof, cyclePeriod, economicParams || DEFAULT_REFERRAL_PARAMS);
        prof.freeMonthsBalance = res.nextFreeMonthsBalance;
        prof.freeMonthsConsumedTotal = res.nextFreeMonthsConsumedTotal;
        prof.lastMonthAppliedPeriod = res.cyclePeriod;
        simState.ledger.unshift({
          id: `led_${simState.ledger.length + 1}`,
          uid: prof.uid,
          type: 'month_consumed',
          monthsDelta: -1,
          amountCents: res.amountCents,
          balanceAfterMonths: prof.freeMonthsBalance,
          cyclePeriod: res.cyclePeriod,
          referralId: '',
          note: res.note,
          createdByAdminEmail: 'admin@exemplo.com',
          createdAtMs: Date.now(),
        });
        return { nextBalance: res.nextFreeMonthsBalance, cyclePeriod: res.cyclePeriod };
      },
    );

    mockFns.adminApplyMonthlyCycleBatch.mockImplementation(
      async ({ uids, cyclePeriod, economicParams }) => {
        let appliedCount = 0;
        for (const uid of uids) {
          await mockFns.adminApplyMonthlyCycleConsumption({ uid, cyclePeriod, economicParams });
          appliedCount += 1;
        }
        return { appliedCount, skippedCount: 0 };
      },
    );

    mockFns.adminMarkCommissionPaid.mockImplementation(async ({ uid }) => {
      const prof = simState.profiles.find((p) => p.uid === uid)!;
      const paidCents = prof.commissionPendingCents;
      prof.commissionPendingCents = 0;
      prof.commissionPaidCents += paidCents;
      return { paidCents, remainingPendingCents: 0 };
    });

    mockFns.adminSetReferrerSiteStatus.mockImplementation(async ({ uid, hasActiveSite }) => {
      const prof = simState.profiles.find((p) => p.uid === uid)!;
      prof.hasActiveSite = hasActiveSite;
      prof.tierType = hasActiveSite ? 'cliente' : 'nao_cliente';
    });

    mockFns.saveContactPublicConfig.mockResolvedValue(undefined);
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    vi.clearAllMocks();
  });

  function renderReferralsTab(configOverrides: Partial<typeof DEFAULT_CONTACT_PUBLIC_CONFIG> = {}) {
    mountUi(
      <ReferralsTab
        referrals={[...simState.referrals]}
        profiles={simState.profiles.map((p) => ({ ...p }))}
        ledger={[...simState.ledger]}
        loading={false}
        loadError={null}
        publicConfig={{ ...DEFAULT_CONTACT_PUBLIC_CONFIG, ...configOverrides }}
      />,
    );
  }

  it('simula ponta a ponta no Admin: 5→6 meses, 10% com tanque cheio, fechamento mensal 6→5 e recarga 5→6', async () => {
    renderReferralsTab();

    // Verifica KPIs iniciais e badge anti-fraude
    expect(container!.textContent).toContain('Mesmo navegador');
    expect(container!.textContent).toContain('5/6 meses grátis');

    // Seleciona PRJ-1001 (Rafael) e valida: 5/6 -> 6/6 (+1 mês)
    const buttons = Array.from(container!.querySelectorAll('button'));
    const validateBtn1 = buttons.find((b) => b.textContent?.includes('Validar Benefício'));
    expect(validateBtn1).toBeTruthy();

    await act(async () => {
      validateBtn1!.click();
    });
    renderReferralsTab();
    expect(simState.profiles[0].freeMonthsBalance).toBe(6);
    expect(simState.profiles[0].commissionPendingCents).toBe(0);
    expect(container!.textContent).toContain('6/6 meses grátis');
    expect(container!.textContent).toContain('Cliente Ativo · 10% destravado');

    // Seleciona PRJ-1002 (Patricia) com tanque cheio 6/6 -> gera comissão de 10% (R$ 60,00)
    const patriciaCard = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Patricia'),
    );
    expect(patriciaCard).toBeTruthy();
    await act(async () => {
      patriciaCard!.click();
    });
    expect(container!.textContent).toContain('Alerta anti-fraude: mesmo navegador detectado');

    const validateBtn2 = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Validar Benefício'),
    );
    await act(async () => {
      validateBtn2!.click();
    });
    renderReferralsTab();
    expect(simState.profiles[0].freeMonthsBalance).toBe(6);
    expect(simState.profiles[0].commissionPendingCents).toBe(6000);

    // Aplica fechamento do ciclo mensal em lote para '2026-12' -> cai de 6 para 5 meses
    const cycleInput = container!.querySelector('#cycle-period-input') as HTMLInputElement;
    expect(cycleInput).not.toBeNull();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(cycleInput, '2026-12');
      cycleInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const batchBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Fechar ciclo mensal em lote'),
    );
    expect(batchBtn).toBeTruthy();
    await act(async () => {
      batchBtn!.click();
    });
    renderReferralsTab();
    expect(simState.profiles[0].freeMonthsBalance).toBe(5);
    expect(simState.profiles[0].lastMonthAppliedPeriod).toBe('2026-12');
    expect(container!.textContent).toContain('5/6 meses grátis');

    // Seleciona PRJ-1003 (Bruno) enquanto está em 5/6 -> TEM QUE RECOMPOR 5 -> 6 (sem gerar 10%)
    const brunoCard = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Bruno'),
    );
    await act(async () => {
      brunoCard!.click();
    });
    const validateBtn3 = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Validar Benefício'),
    );
    await act(async () => {
      validateBtn3!.click();
    });
    renderReferralsTab();

    expect(simState.profiles[0].freeMonthsBalance).toBe(6);
    // Comissão permanece em R$ 60,00 (6000 centavos) porque a validação recompôs o 6º mês!
    expect(simState.profiles[0].commissionPendingCents).toBe(6000);
    expect(container!.textContent).toContain('Livro-razão e extrato recente');
    expect(container!.textContent).toContain('Abatimento mensal do ciclo 2026-12');

    // Baixa comissão pendente (R$ 60,00 do Marcelo ou R$ 30,00 da Juliana)
    const payButtons = Array.from(container!.querySelectorAll('button')).filter((b) =>
      b.textContent?.includes('Marcar comissão paga'),
    );
    expect(payButtons.length).toBeGreaterThan(0);
    await act(async () => {
      payButtons[0].click();
    });
    renderReferralsTab();
    expect(simState.profiles[0].commissionPendingCents).toBe(0);
    expect(simState.profiles[0].commissionPaidCents).toBe(6000);
  });

  it('salva parâmetros comerciais do Programa de Indicação e exibe etiqueta de origem nos alertas em segundo plano', async () => {
    renderReferralsTab();

    const siteBaseInput = container!.querySelector('#ref-site-base') as HTMLInputElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      setter.call(siteBaseInput, '750');
      siteBaseInput.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const form = siteBaseInput.closest('form')!;
    await act(async () => {
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(mockFns.saveContactPublicConfig).toHaveBeenCalledWith(
      expect.objectContaining({
        referralSiteBaseBrl: 750,
        referralMonthlyBaseBrl: 30,
        referralFreeMonthsCap: 6,
      }),
    );

    mountUi(
      <AlertsTab
        browserAlertEnabled={false}
        soundAlertEnabled={true}
        notificationPermission="default"
        onToggleBrowserAlerts={async () => {}}
        onToggleSoundAlerts={() => {}}
        serverAlerts={{
          targetMasked: '(54) *****-9999 · admin@exemplo.com',
          channels: {
            webhook: false,
            whatsappCallMeBot: false,
            whatsappCloud: false,
            telegram: true,
            resendEmail: false,
          },
          anyExternalChannel: true,
          recentDispatches: [
            {
              protocol: 'IND-MARCELO1',
              event: 'new_contact',
              originLabel: 'Painel Admin · Indicações',
              atIso: '2026-12-05T14:00:00.000Z',
              attempted: ['telegram'],
              succeeded: ['telegram'],
              mode: 'external',
            },
          ],
        }}
        loadingServerAlerts={false}
        serverAlertError={null}
        onRefreshServerAlerts={async () => {}}
        publicConfig={DEFAULT_CONTACT_PUBLIC_CONFIG}
      />,
    );

    expect(container!.textContent).toContain('IND-MARCELO1');
    expect(container!.textContent).toContain('Indicação');
  });
});
