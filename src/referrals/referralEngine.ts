export type ReferralTierType = 'cliente' | 'nao_cliente';
export type ReferralStatus = 'vinculada' | 'briefing_enviado' | 'validada' | 'cancelada';
export type ReferralRewardKind = 'free_month' | 'commission_10pct' | 'commission_5pct' | null;
export type ReferralLedgerType =
  | 'month_earned'
  | 'month_consumed'
  | 'commission_10pct'
  | 'commission_5pct'
  | 'commission_paid'
  | 'adjustment';

export interface ReferralEconomicParams {
  referralEnabled: boolean;
  siteBaseBrl: number;
  monthlyBaseBrl: number;
  freeMonthsCap: number;
  clientOverflowPct: number;
  nonClientPct: number;
  referredBenefitText: string;
}

export const DEFAULT_REFERRAL_PARAMS: ReferralEconomicParams = {
  referralEnabled: true,
  siteBaseBrl: 600,
  monthlyBaseBrl: 30,
  freeMonthsCap: 6,
  clientOverflowPct: 10,
  nonClientPct: 5,
  referredBenefitText:
    '5% de desconto na criação do seu primeiro site (R$ 30,00 sobre a base de R$ 600,00)',
};

export interface ReferralCodeRecord {
  code: string;
  ownerUid: string;
  ownerFirstName: string;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReferralProfileRecord {
  uid: string;
  myCode: string;
  ownerFirstName: string;
  ownerEmail: string;
  tierType: ReferralTierType;
  hasActiveSite: boolean;
  freeMonthsBalance: number;
  freeMonthsEarnedTotal: number;
  freeMonthsConsumedTotal: number;
  lastMonthAppliedPeriod: string;
  commissionPendingCents: number;
  commissionPaidCents: number;
  referredByCode: string;
  referredByUid: string;
  referredByFirstName: string;
  attributedAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReferralRecord {
  referredUid: string;
  referredFirstName: string;
  referredEmailHint: string;
  referrerUid: string;
  referrerCode: string;
  referrerFirstName: string;
  status: ReferralStatus;
  linkedProjectId: string;
  linkedRequestCode: string;
  sameBrowserFlag: boolean;
  attributionSource: 'url' | 'manual';
  rewardKindGranted: Exclude<ReferralRewardKind, null> | '';
  rewardValueCents: number;
  rewardMonthsGranted: number;
  adminNote: string;
  validatedAtMs: number;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ReferralLedgerEntry {
  id: string;
  uid: string;
  type: ReferralLedgerType;
  monthsDelta: number;
  amountCents: number;
  balanceAfterMonths: number;
  cyclePeriod: string;
  referralId: string;
  note: string;
  createdByAdminEmail: string;
  createdAtMs: number;
}

export interface CalculatedReferralReward {
  tierApplied: ReferralTierType;
  rewardKind: Exclude<ReferralRewardKind, null>;
  ledgerType: 'month_earned' | 'commission_10pct' | 'commission_5pct';
  monthsDelta: number;
  nextFreeMonthsBalance: number;
  rewardValueCents: number;
  commissionAddedCents: number;
  note: string;
}

export interface MonthlyConsumptionResult {
  nextFreeMonthsBalance: number;
  nextFreeMonthsConsumedTotal: number;
  amountCents: number;
  cyclePeriod: string;
  note: string;
}

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeReferralEconomicParams(
  raw?: Partial<ReferralEconomicParams> | null,
): ReferralEconomicParams {
  const src = raw || {};
  const referredBenefitTextRaw =
    typeof src.referredBenefitText === 'string'
      ? src.referredBenefitText.replace(/\s+/g, ' ').trim().slice(0, 180)
      : '';
  return {
    referralEnabled:
      typeof src.referralEnabled === 'boolean'
        ? src.referralEnabled
        : DEFAULT_REFERRAL_PARAMS.referralEnabled,
    siteBaseBrl: Math.round(clampNumber(src.siteBaseBrl, 100, 50000, DEFAULT_REFERRAL_PARAMS.siteBaseBrl)),
    monthlyBaseBrl: Math.round(
      clampNumber(src.monthlyBaseBrl, 5, 5000, DEFAULT_REFERRAL_PARAMS.monthlyBaseBrl),
    ),
    freeMonthsCap: Math.round(
      clampNumber(src.freeMonthsCap, 1, 24, DEFAULT_REFERRAL_PARAMS.freeMonthsCap),
    ),
    clientOverflowPct: clampNumber(
      src.clientOverflowPct,
      1,
      50,
      DEFAULT_REFERRAL_PARAMS.clientOverflowPct,
    ),
    nonClientPct: clampNumber(src.nonClientPct, 1, 50, DEFAULT_REFERRAL_PARAMS.nonClientPct),
    referredBenefitText:
      referredBenefitTextRaw.length >= 6
        ? referredBenefitTextRaw
        : DEFAULT_REFERRAL_PARAMS.referredBenefitText,
  };
}

export function extractFirstName(fullName?: string | null, fallback = 'Profissional'): string {
  const cleaned = String(fullName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return fallback;
  const first = cleaned.split(' ')[0] || cleaned;
  return first.slice(0, 40) || fallback;
}

export function maskEmailHint(email?: string | null): string {
  const clean = String(email || '').trim().toLowerCase();
  const at = clean.indexOf('@');
  if (at <= 0) return '';
  const local = clean.slice(0, at);
  const domain = clean.slice(at + 1);
  if (!domain) return '';
  const maskedLocal =
    local.length <= 2 ? `${local[0] || '*'}*` : `${local[0]}***${local[local.length - 1]}`;
  return `${maskedLocal}@${domain}`.slice(0, 80);
}

export function buildDeterministicReferralCode(
  displayName: string,
  uid: string,
  attempt = 0,
): string {
  const firstAscii = (displayName || 'SITE')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .split(/\s+/)[0]
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const prefix = firstAscii.length >= 3 ? firstAscii : `PARC${firstAscii}`.slice(0, 6);

  let hash = 2166136261;
  const seed = `${uid}:${attempt}`;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffixLen = attempt > 0 ? 5 : 4;
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  let suffix = '';
  let val = hash >>> 0;
  for (let i = 0; i < suffixLen; i += 1) {
    suffix += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length) || ((hash >>> (i + 1)) ^ (i * 13));
  }
  return `${prefix}${suffix}`.slice(0, 14);
}

export function formatBrlFromCents(cents: number): string {
  const value = (Number(cents) || 0) / 100;
  return value.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function isValidCyclePeriod(period: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(period);
}

export function getCurrentCyclePeriod(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function calculateValidationReward(
  profile: Pick<ReferralProfileRecord, 'hasActiveSite' | 'tierType' | 'freeMonthsBalance'>,
  rawParams: ReferralEconomicParams = DEFAULT_REFERRAL_PARAMS,
): CalculatedReferralReward {
  const params = sanitizeReferralEconomicParams(rawParams);
  const isClient = Boolean(profile.hasActiveSite || profile.tierType === 'cliente');
  const currentMonths = Math.max(
    0,
    Math.min(params.freeMonthsCap, Math.floor(Number(profile.freeMonthsBalance) || 0)),
  );

  if (!isClient) {
    const commissionCents = Math.round(params.siteBaseBrl * (params.nonClientPct / 100) * 100);
    return {
      tierApplied: 'nao_cliente',
      rewardKind: 'commission_5pct',
      ledgerType: 'commission_5pct',
      monthsDelta: 0,
      nextFreeMonthsBalance: currentMonths,
      rewardValueCents: commissionCents,
      commissionAddedCents: commissionCents,
      note: `Comissão de ${params.nonClientPct}% sobre base de ${formatBrlFromCents(params.siteBaseBrl * 100)} (${formatBrlFromCents(commissionCents)}) para indicador não-cliente.`,
    };
  }

  if (currentMonths < params.freeMonthsCap) {
    const nextBalance = currentMonths + 1;
    const monthValueCents = Math.round(params.monthlyBaseBrl * 100);
    return {
      tierApplied: 'cliente',
      rewardKind: 'free_month',
      ledgerType: 'month_earned',
      monthsDelta: 1,
      nextFreeMonthsBalance: nextBalance,
      rewardValueCents: monthValueCents,
      commissionAddedCents: 0,
      note:
        nextBalance >= params.freeMonthsCap
          ? `+1 mês grátis (${formatBrlFromCents(monthValueCents)}). Tanque completo em ${nextBalance}/${params.freeMonthsCap} meses: próximas conversões destravam ${params.clientOverflowPct}%!`
          : `+1 mês grátis de assinatura (${formatBrlFromCents(monthValueCents)}). Tanque em ${nextBalance}/${params.freeMonthsCap} meses.`,
    };
  }

  const commissionCents = Math.round(params.siteBaseBrl * (params.clientOverflowPct / 100) * 100);
  return {
    tierApplied: 'cliente',
    rewardKind: 'commission_10pct',
    ledgerType: 'commission_10pct',
    monthsDelta: 0,
    nextFreeMonthsBalance: params.freeMonthsCap,
    rewardValueCents: commissionCents,
    commissionAddedCents: commissionCents,
    note: `Bônus de ${params.clientOverflowPct}% sobre base de ${formatBrlFromCents(params.siteBaseBrl * 100)} (${formatBrlFromCents(commissionCents)}) — tanque completo ${params.freeMonthsCap}/${params.freeMonthsCap} meses mantido.`,
  };
}

export function applyMonthlyConsumption(
  profile: Pick<
    ReferralProfileRecord,
    'hasActiveSite' | 'tierType' | 'freeMonthsBalance' | 'freeMonthsConsumedTotal' | 'lastMonthAppliedPeriod'
  >,
  cyclePeriod: string,
  rawParams: ReferralEconomicParams = DEFAULT_REFERRAL_PARAMS,
): MonthlyConsumptionResult {
  const params = sanitizeReferralEconomicParams(rawParams);
  if (!isValidCyclePeriod(cyclePeriod)) {
    throw new Error('Período mensal inválido. Use o formato AAAA-MM.');
  }
  const isClient = Boolean(profile.hasActiveSite || profile.tierType === 'cliente');
  if (!isClient) {
    throw new Error('Apenas clientes com site ativo consomem meses grátis da assinatura.');
  }
  const currentMonths = Math.max(0, Math.floor(Number(profile.freeMonthsBalance) || 0));
  if (currentMonths <= 0) {
    throw new Error('Este cliente não possui saldo de meses grátis para abater.');
  }
  if (profile.lastMonthAppliedPeriod === cyclePeriod) {
    throw new Error(`O ciclo ${cyclePeriod} já foi abatido para este cliente.`);
  }
  const nextFreeMonthsBalance = Math.max(0, currentMonths - 1);
  const nextFreeMonthsConsumedTotal =
    Math.max(0, Math.floor(Number(profile.freeMonthsConsumedTotal) || 0)) + 1;
  const amountCents = Math.round(params.monthlyBaseBrl * 100);

  return {
    nextFreeMonthsBalance,
    nextFreeMonthsConsumedTotal,
    amountCents,
    cyclePeriod,
    note: `Abatimento mensal do ciclo ${cyclePeriod} (${formatBrlFromCents(amountCents)}). Saldo atualizado para ${nextFreeMonthsBalance}/${params.freeMonthsCap} meses.`,
  };
}

export const REFERRAL_STATUS_LABELS: Record<ReferralStatus, string> = {
  vinculada: 'Vinculada no login',
  briefing_enviado: 'Briefing enviado',
  validada: 'Validada · Benefício liberado',
  cancelada: 'Cancelada',
};

export const REFERRAL_LEDGER_LABELS: Record<ReferralLedgerType, string> = {
  month_earned: '+1 mês grátis ganho',
  month_consumed: 'Mês aplicado na assinatura',
  commission_10pct: 'Comissão 10% (tanque cheio)',
  commission_5pct: 'Comissão 5% (parceiro)',
  commission_paid: 'Comissão liquidada / paga',
  adjustment: 'Ajuste administrativo',
};
