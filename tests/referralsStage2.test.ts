import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  applyMonthlyConsumption,
  buildDeterministicReferralCode,
  calculateValidationReward,
  DEFAULT_REFERRAL_PARAMS,
  extractFirstName,
  formatBrlFromCents,
  isValidCyclePeriod,
  maskEmailHint,
  sanitizeReferralEconomicParams,
} from '../src/referrals/referralEngine';

describe('Programa de Indicação — Etapa 2 (Motor Econômico e Regras)', () => {
  it('regras de cliente preenchem o tanque de 0 até 6 meses grátis (R$ 30/mês) antes de liberar 10%', () => {
    let balance = 0;

    for (let step = 1; step <= 6; step += 1) {
      const reward = calculateValidationReward({
        hasActiveSite: true,
        tierType: 'cliente',
        freeMonthsBalance: balance,
      });

      expect(reward.tierApplied).toBe('cliente');
      expect(reward.rewardKind).toBe('free_month');
      expect(reward.ledgerType).toBe('month_earned');
      expect(reward.monthsDelta).toBe(1);
      expect(reward.rewardValueCents).toBe(3000);
      expect(reward.commissionAddedCents).toBe(0);
      expect(reward.nextFreeMonthsBalance).toBe(step);
      balance = reward.nextFreeMonthsBalance;
    }

    expect(balance).toBe(6);

    const overflowReward = calculateValidationReward({
      hasActiveSite: true,
      tierType: 'cliente',
      freeMonthsBalance: balance,
    });
    expect(overflowReward.tierApplied).toBe('cliente');
    expect(overflowReward.rewardKind).toBe('commission_10pct');
    expect(overflowReward.ledgerType).toBe('commission_10pct');
    expect(overflowReward.monthsDelta).toBe(0);
    expect(overflowReward.nextFreeMonthsBalance).toBe(6);
    expect(overflowReward.rewardValueCents).toBe(6000);
    expect(overflowReward.commissionAddedCents).toBe(6000);
  });

  it('quando um mês é consumido no ciclo mensal (6 -> 5), a próxima indicação recompõe 6/6 antes de reativar 10%', () => {
    const consumed = applyMonthlyConsumption(
      {
        hasActiveSite: true,
        tierType: 'cliente',
        freeMonthsBalance: 6,
        freeMonthsConsumedTotal: 0,
        lastMonthAppliedPeriod: '',
      },
      '2026-12',
    );
    expect(consumed.nextFreeMonthsBalance).toBe(5);
    expect(consumed.nextFreeMonthsConsumedTotal).toBe(1);
    expect(consumed.amountCents).toBe(3000);

    // Tentar abater o mesmo ciclo 2026-12 novamente deve bloquear
    expect(() =>
      applyMonthlyConsumption(
        {
          hasActiveSite: true,
          tierType: 'cliente',
          freeMonthsBalance: consumed.nextFreeMonthsBalance,
          freeMonthsConsumedTotal: consumed.nextFreeMonthsConsumedTotal,
          lastMonthAppliedPeriod: consumed.cyclePeriod,
        },
        '2026-12',
      ),
    ).toThrow(/já foi abatido/i);

    // Próxima validação preenche 5 -> 6 (NÃO gera 10%)
    const refillReward = calculateValidationReward({
      hasActiveSite: true,
      tierType: 'cliente',
      freeMonthsBalance: consumed.nextFreeMonthsBalance,
    });
    expect(refillReward.rewardKind).toBe('free_month');
    expect(refillReward.monthsDelta).toBe(1);
    expect(refillReward.nextFreeMonthsBalance).toBe(6);
    expect(refillReward.commissionAddedCents).toBe(0);

    // Validação seguinte, agora com tanque 6/6 novamente cheio, volta a gerar 10% (R$ 60)
    const reactivated10pct = calculateValidationReward({
      hasActiveSite: true,
      tierType: 'cliente',
      freeMonthsBalance: refillReward.nextFreeMonthsBalance,
    });
    expect(reactivated10pct.rewardKind).toBe('commission_10pct');
    expect(reactivated10pct.rewardValueCents).toBe(6000);
    expect(reactivated10pct.commissionAddedCents).toBe(6000);
  });

  it('indicador não-cliente recebe 5% sobre o valor base configurado (R$ 30,00 sobre R$ 600,00)', () => {
    const reward = calculateValidationReward({
      hasActiveSite: false,
      tierType: 'nao_cliente',
      freeMonthsBalance: 0,
    });
    expect(reward.tierApplied).toBe('nao_cliente');
    expect(reward.rewardKind).toBe('commission_5pct');
    expect(reward.ledgerType).toBe('commission_5pct');
    expect(reward.monthsDelta).toBe(0);
    expect(reward.nextFreeMonthsBalance).toBe(0);
    expect(reward.rewardValueCents).toBe(3000);
    expect(reward.commissionAddedCents).toBe(3000);
  });

  it('recusa abatimento mensal para não-cliente, saldo zero ou ciclo inválido', () => {
    expect(() =>
      applyMonthlyConsumption(
        {
          hasActiveSite: false,
          tierType: 'nao_cliente',
          freeMonthsBalance: 0,
          freeMonthsConsumedTotal: 0,
          lastMonthAppliedPeriod: '',
        },
        '2026-12',
      ),
    ).toThrow(/apenas clientes/i);

    expect(() =>
      applyMonthlyConsumption(
        {
          hasActiveSite: true,
          tierType: 'cliente',
          freeMonthsBalance: 0,
          freeMonthsConsumedTotal: 0,
          lastMonthAppliedPeriod: '',
        },
        '2026-12',
      ),
    ).toThrow(/não possui saldo/i);

    expect(() =>
      applyMonthlyConsumption(
        {
          hasActiveSite: true,
          tierType: 'cliente',
          freeMonthsBalance: 3,
          freeMonthsConsumedTotal: 0,
          lastMonthAppliedPeriod: '',
        },
        '12-2026',
      ),
    ).toThrow(/AAAA-MM/i);
  });

  it('sanitiza parâmetros econômicos customizados e gera códigos determinísticos válidos', () => {
    const custom = sanitizeReferralEconomicParams({
      ...DEFAULT_REFERRAL_PARAMS,
      siteBaseBrl: 800,
      monthlyBaseBrl: 40,
      freeMonthsCap: 4,
      clientOverflowPct: 12,
      nonClientPct: 8,
    });
    expect(custom.siteBaseBrl).toBe(800);
    expect(custom.freeMonthsCap).toBe(4);

    const clientOverflow = calculateValidationReward(
      { hasActiveSite: true, tierType: 'cliente', freeMonthsBalance: 4 },
      custom,
    );
    expect(clientOverflow.rewardKind).toBe('commission_10pct');
    expect(clientOverflow.rewardValueCents).toBe(9600);

    const code0 = buildDeterministicReferralCode('José da Silva', 'uid_abc_123', 0);
    const code1 = buildDeterministicReferralCode('José da Silva', 'uid_abc_123', 1);
    expect(code0).toMatch(/^[A-Z0-9]{7,14}$/);
    expect(code1).not.toBe(code0);
    expect(extractFirstName('  Dra. Camila   Souza  ')).toBe('Dra.');
    expect(maskEmailHint('carlos.mendes@gmail.com')).toBe('c***s@gmail.com');
    expect(formatBrlFromCents(6000)).toContain('60,00');
    expect(isValidCyclePeriod('2026-12')).toBe(true);
    expect(isValidCyclePeriod('2026-13')).toBe(false);
  });

  it('firebase-blueprint.json e firestore.rules mantêm todas as coleções do programa protegidas', () => {
    const rootDir = process.cwd();
    const blueprint = JSON.parse(
      fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf-8'),
    ) as { firestore: Record<string, unknown>; entities: Record<string, unknown> };
    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf-8');

    expect(blueprint.entities).toHaveProperty('ReferralCode');
    expect(blueprint.entities).toHaveProperty('ReferralProfile');
    expect(blueprint.entities).toHaveProperty('ReferralRecord');
    expect(blueprint.entities).toHaveProperty('ReferralLedgerEntry');
    expect(blueprint.firestore).toHaveProperty('/codigos_indicacao/{codigo}');
    expect(blueprint.firestore).toHaveProperty('/perfis_indicacao/{uid}');
    expect(blueprint.firestore).toHaveProperty('/indicacoes/{referredUid}');
    expect(blueprint.firestore).toHaveProperty('/extrato_indicacoes/{entryId}');

    expect(rules).toContain('match /codigos_indicacao/{codigo}');
    expect(rules).toContain('match /perfis_indicacao/{uid}');
    expect(rules).toContain('match /indicacoes/{referredUid}');
    expect(rules).toContain('match /extrato_indicacoes/{entryId}');
    expect(rules).toContain('incoming().referrerUid != request.auth.uid');
    expect(rules).toContain('allow list: if isAdmin();');
  });
});
