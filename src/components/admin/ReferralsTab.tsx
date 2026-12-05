import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarMinus,
  CheckCircle2,
  Coins,
  Gift,
  Search,
  SlidersHorizontal,
  UserCheck,
  XCircle,
} from 'lucide-react';
import type { ContactPublicConfig } from '../../analytics/metrics';
import {
  adminApplyMonthlyCycleBatch,
  adminApplyMonthlyCycleConsumption,
  adminCancelReferral,
  adminMarkCommissionPaid,
  adminSetReferrerSiteStatus,
  adminValidateReferral,
  saveContactPublicConfig,
} from '../../firebase/client';
import { formatFirestoreActionError } from '../../firebase/errors';
import {
  calculateValidationReward,
  formatBrlFromCents,
  getCurrentCyclePeriod,
  isValidCyclePeriod,
  REFERRAL_LEDGER_LABELS,
  REFERRAL_STATUS_LABELS,
  sanitizeReferralEconomicParams,
  type ReferralEconomicParams,
  type ReferralLedgerEntry,
  type ReferralProfileRecord,
  type ReferralRecord,
  type ReferralStatus,
} from '../../referrals/referralEngine';
import { formatDateTime } from './adminUtils';

export interface ReferralsTabProps {
  referrals: ReferralRecord[];
  profiles: ReferralProfileRecord[];
  ledger: ReferralLedgerEntry[];
  loading: boolean;
  loadError: string | null;
  publicConfig: Omit<ContactPublicConfig, 'updatedAtMs'>;
}

type ReferralFilter = 'all' | ReferralStatus;

const REFERRAL_FILTERS: ReadonlyArray<readonly [ReferralFilter, string]> = [
  ['all', 'Todas'],
  ['briefing_enviado', 'Briefing enviado'],
  ['vinculada', 'Vinculadas'],
  ['validada', 'Validadas'],
  ['cancelada', 'Canceladas'],
];

function getReferralStatusBadgeClass(status: ReferralStatus): string {
  switch (status) {
    case 'briefing_enviado':
      return 'bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]';
    case 'vinculada':
      return 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#C4E7FF]';
    case 'validada':
      return 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]';
    case 'cancelada':
    default:
      return 'bg-slate-200 text-slate-700 dark:bg-[#1E293B] dark:text-[#94A3B8]';
  }
}

export function ReferralsTab({
  referrals,
  profiles,
  ledger,
  loading,
  loadError,
  publicConfig,
}: ReferralsTabProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<ReferralFilter>('all');
  const [selectedReferredUid, setSelectedReferredUid] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const [participantSearch, setParticipantSearch] = useState('');
  const [cyclePeriod, setCyclePeriod] = useState<string>(() => getCurrentCyclePeriod());

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [paramsDraft, setParamsDraft] = useState({
    referralEnabled: publicConfig.referralEnabled,
    referralSiteBaseBrl: publicConfig.referralSiteBaseBrl,
    referralMonthlyBaseBrl: publicConfig.referralMonthlyBaseBrl,
    referralFreeMonthsCap: publicConfig.referralFreeMonthsCap,
    referralClientOverflowPct: publicConfig.referralClientOverflowPct,
    referralNonClientPct: publicConfig.referralNonClientPct,
    referralReferredBenefitText: publicConfig.referralReferredBenefitText,
  });
  const [savingParams, setSavingParams] = useState(false);
  const [paramsSaved, setParamsSaved] = useState(false);
  const [paramsError, setParamsError] = useState<string | null>(null);

  useEffect(() => {
    setParamsDraft({
      referralEnabled: publicConfig.referralEnabled,
      referralSiteBaseBrl: publicConfig.referralSiteBaseBrl,
      referralMonthlyBaseBrl: publicConfig.referralMonthlyBaseBrl,
      referralFreeMonthsCap: publicConfig.referralFreeMonthsCap,
      referralClientOverflowPct: publicConfig.referralClientOverflowPct,
      referralNonClientPct: publicConfig.referralNonClientPct,
      referralReferredBenefitText: publicConfig.referralReferredBenefitText,
    });
  }, [publicConfig]);

  const economicParams: ReferralEconomicParams = useMemo(
    () =>
      sanitizeReferralEconomicParams({
        referralEnabled: publicConfig.referralEnabled,
        siteBaseBrl: publicConfig.referralSiteBaseBrl,
        monthlyBaseBrl: publicConfig.referralMonthlyBaseBrl,
        freeMonthsCap: publicConfig.referralFreeMonthsCap,
        clientOverflowPct: publicConfig.referralClientOverflowPct,
        nonClientPct: publicConfig.referralNonClientPct,
        referredBenefitText: publicConfig.referralReferredBenefitText,
      }),
    [publicConfig],
  );

  const profileByUid = useMemo(() => {
    const map = new Map<string, ReferralProfileRecord>();
    for (const p of profiles) {
      map.set(p.uid, p);
    }
    return map;
  }, [profiles]);

  const kpis = useMemo(() => {
    let awaitingValidation = 0;
    let validated = 0;
    let flaggedCount = 0;
    for (const ref of referrals) {
      if (ref.status === 'briefing_enviado') awaitingValidation += 1;
      if (ref.status === 'validada') validated += 1;
      if (ref.sameBrowserFlag && ref.status !== 'cancelada') flaggedCount += 1;
    }
    let totalFreeMonths = 0;
    let totalPendingCents = 0;
    let totalPaidCents = 0;
    for (const prof of profiles) {
      totalFreeMonths += prof.freeMonthsBalance;
      totalPendingCents += prof.commissionPendingCents;
      totalPaidCents += prof.commissionPaidCents;
    }
    return {
      totalReferrals: referrals.length,
      awaitingValidation,
      validated,
      flaggedCount,
      totalFreeMonths,
      totalFreeMonthsCents: totalFreeMonths * economicParams.monthlyBaseBrl * 100,
      totalPendingCents,
      totalPaidCents,
    };
  }, [referrals, profiles, economicParams.monthlyBaseBrl]);

  const filteredReferrals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return referrals.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.referredFirstName.toLowerCase().includes(q) ||
        item.referredEmailHint.toLowerCase().includes(q) ||
        item.referrerFirstName.toLowerCase().includes(q) ||
        item.referrerCode.toLowerCase().includes(q) ||
        item.linkedRequestCode.toLowerCase().includes(q)
      );
    });
  }, [referrals, searchTerm, statusFilter]);

  useEffect(() => {
    if (filteredReferrals.length === 0) return;
    if (
      !selectedReferredUid ||
      !filteredReferrals.some((r) => r.referredUid === selectedReferredUid)
    ) {
      setSelectedReferredUid(filteredReferrals[0].referredUid);
    }
  }, [filteredReferrals, selectedReferredUid]);

  const selectedReferral = useMemo(
    () =>
      filteredReferrals.find((r) => r.referredUid === selectedReferredUid) ||
      referrals.find((r) => r.referredUid === selectedReferredUid) ||
      null,
    [filteredReferrals, referrals, selectedReferredUid],
  );

  const selectedReferrerProfile = useMemo(
    () => (selectedReferral ? profileByUid.get(selectedReferral.referrerUid) || null : null),
    [selectedReferral, profileByUid],
  );

  const predictedReward = useMemo(() => {
    if (!selectedReferrerProfile) return null;
    return calculateValidationReward(selectedReferrerProfile, economicParams);
  }, [selectedReferrerProfile, economicParams]);

  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    const sorted = [...profiles].sort((a, b) => {
      const aActive = Number(a.hasActiveSite || a.tierType === 'cliente');
      const bActive = Number(b.hasActiveSite || b.tierType === 'cliente');
      if (bActive !== aActive) return bActive - aActive;
      if (b.freeMonthsBalance !== a.freeMonthsBalance) {
        return b.freeMonthsBalance - a.freeMonthsBalance;
      }
      return b.commissionPendingCents - a.commissionPendingCents;
    });
    if (!q) return sorted;
    return sorted.filter(
      (p) =>
        p.ownerFirstName.toLowerCase().includes(q) ||
        p.ownerEmail.toLowerCase().includes(q) ||
        p.myCode.toLowerCase().includes(q),
    );
  }, [profiles, participantSearch]);

  const batchEligibleUids = useMemo(() => {
    if (!isValidCyclePeriod(cyclePeriod)) return [];
    return profiles
      .filter(
        (p) =>
          (p.hasActiveSite || p.tierType === 'cliente') &&
          p.freeMonthsBalance > 0 &&
          p.lastMonthAppliedPeriod !== cyclePeriod,
      )
      .map((p) => p.uid);
  }, [profiles, cyclePeriod]);

  const handleValidateSelected = async () => {
    if (!selectedReferral) return;
    setBusyAction(`validate:${selectedReferral.referredUid}`);
    setActionFeedback(null);
    setActionError(null);
    try {
      const note =
        noteDrafts[selectedReferral.referredUid] ?? selectedReferral.adminNote ?? '';
      const reward = await adminValidateReferral({
        referredUid: selectedReferral.referredUid,
        economicParams,
        adminNote: note,
      });
      setActionFeedback(`Indicação validada com sucesso: ${reward.note}`);
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível validar esta indicação.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleCancelSelected = async () => {
    if (!selectedReferral) return;
    setBusyAction(`cancel:${selectedReferral.referredUid}`);
    setActionFeedback(null);
    setActionError(null);
    try {
      const note =
        noteDrafts[selectedReferral.referredUid] ?? selectedReferral.adminNote ?? '';
      await adminCancelReferral({
        referredUid: selectedReferral.referredUid,
        adminNote: note || 'Cancelada na triagem administrativa.',
      });
      setActionFeedback('Indicação marcada como cancelada.');
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível cancelar esta indicação.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleToggleClientStatus = async (prof: ReferralProfileRecord) => {
    const nextHasActiveSite = !(prof.hasActiveSite || prof.tierType === 'cliente');
    setBusyAction(`tier:${prof.uid}`);
    setActionFeedback(null);
    setActionError(null);
    try {
      await adminSetReferrerSiteStatus({
        uid: prof.uid,
        hasActiveSite: nextHasActiveSite,
      });
      setActionFeedback(
        `${prof.ownerFirstName} (${prof.myCode}) atualizado para ${
          nextHasActiveSite ? 'Cliente Ativo' : 'Não-Cliente (5%)'
        }.`,
      );
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível alterar o perfil do participante.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleConsumeSingleMonth = async (prof: ReferralProfileRecord) => {
    setBusyAction(`consume:${prof.uid}`);
    setActionFeedback(null);
    setActionError(null);
    try {
      const res = await adminApplyMonthlyCycleConsumption({
        uid: prof.uid,
        cyclePeriod,
        economicParams,
      });
      setActionFeedback(
        `Ciclo ${res.cyclePeriod} abatido para ${prof.ownerFirstName}: saldo atual em ${res.nextBalance}/${economicParams.freeMonthsCap} meses.`,
      );
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Não foi possível aplicar o abatimento mensal.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleApplyMonthlyBatch = async () => {
    if (!isValidCyclePeriod(cyclePeriod)) {
      setActionError('Informe um período válido no formato AAAA-MM (ex.: 2026-12).');
      return;
    }
    if (batchEligibleUids.length === 0) {
      setActionError(
        `Nenhum cliente ativo elegível com saldo de meses grátis pendente para o ciclo ${cyclePeriod}.`,
      );
      return;
    }
    setBusyAction('batch_cycle');
    setActionFeedback(null);
    setActionError(null);
    try {
      const res = await adminApplyMonthlyCycleBatch({
        uids: batchEligibleUids,
        cyclePeriod,
        economicParams,
      });
      setActionFeedback(
        `Fechamento mensal ${cyclePeriod}: ${res.appliedCount} cliente(s) abatido(s) (-1 mês)${
          res.skippedCount > 0 ? `, ${res.skippedCount} ignorado(s)` : ''
        }.`,
      );
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Erro ao executar fechamento mensal em lote.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handlePayCommission = async (prof: ReferralProfileRecord) => {
    setBusyAction(`pay:${prof.uid}`);
    setActionFeedback(null);
    setActionError(null);
    try {
      const res = await adminMarkCommissionPaid({
        uid: prof.uid,
      });
      setActionFeedback(
        `Comissão de ${formatBrlFromCents(res.paidCents)} baixada como paga para ${prof.ownerFirstName}.`,
      );
    } catch (err) {
      setActionError(
        formatFirestoreActionError(err, 'Não foi possível registrar baixa da comissão.'),
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveEconomicParams = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingParams(true);
    setParamsSaved(false);
    setParamsError(null);
    try {
      await saveContactPublicConfig({
        ...publicConfig,
        ...paramsDraft,
      });
      setParamsSaved(true);
      window.setTimeout(() => setParamsSaved(false), 3000);
    } catch (err) {
      setParamsError(
        formatFirestoreActionError(err, 'Não foi possível salvar os parâmetros do programa.'),
      );
    } finally {
      setSavingParams(false);
    }
  };

  return (
    <div className="space-y-5">
      {(loadError || actionError) && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3.5 text-xs sm:text-sm text-red-700 dark:text-red-300"
        >
          {loadError || actionError}
        </div>
      )}

      {actionFeedback && (
        <div
          role="status"
          className="rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50 dark:bg-emerald-950/40 p-3.5 text-xs sm:text-sm font-medium text-emerald-900 dark:text-emerald-200"
        >
          {actionFeedback}
        </div>
      )}

      {/* KPIs */}
      <section aria-label="Resumo do Programa de Indicação" className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Indicações vinculadas
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
            {kpis.totalReferrals}
          </p>
          {kpis.flaggedCount > 0 && (
            <p className="mt-0.5 text-[11px] text-amber-700 dark:text-amber-400 tabular-nums">
              {kpis.flaggedCount} alerta(s) navegador
            </p>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Briefings pendentes
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-amber-700 dark:text-amber-300">
            {kpis.awaitingValidation}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Aguardando validação
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Indicações validadas
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-emerald-700 dark:text-[#10B981]">
            {kpis.validated}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Conversões confirmadas
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Meses grátis no tanque
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
            {kpis.totalFreeMonths}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8] tabular-nums">
            {formatBrlFromCents(kpis.totalFreeMonthsCents)} em créditos
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Comissões pendentes
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-sky-700 dark:text-[#38BDF8]">
            {formatBrlFromCents(kpis.totalPendingCents)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Faixas 10% e 5%
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-3.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-[#94A3B8]">
            Comissões pagas
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900 dark:text-[#F1F5F9]">
            {formatBrlFromCents(kpis.totalPaidCents)}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#94A3B8]">
            Total liquidado
          </p>
        </div>
      </section>

      {/* Triagem de Indicações (Master-Detail) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section
          aria-label="Lista de indicações"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold flex items-center gap-2">
              <Gift className="w-4 h-4 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
              <span>Indicações recebidas</span>
            </h2>
            <span className="text-xs font-semibold text-slate-500 dark:text-[#94A3B8] tabular-nums">
              {filteredReferrals.length} registro(s)
            </span>
          </div>

          <label className="relative block">
            <span className="sr-only">Buscar indicações</span>
            <Search
              className="w-3.5 h-3.5 text-slate-400 dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Indicado, código, indicador ou PRJ..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-[13px] text-slate-900 dark:text-[#F1F5F9] focus:outline-none focus:border-emerald-600 dark:focus:border-[#10B981]"
            />
          </label>

          <div
            role="group"
            aria-label="Filtrar indicações por status"
            className="flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B]"
          >
            {REFERRAL_FILTERS.map(([key, label]) => {
              const active = statusFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  aria-pressed={active}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-[#1A2540] text-emerald-700 dark:text-[#10B981] font-semibold shadow-xs'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F1F5F9]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {loading ? (
            <p className="py-8 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              Carregando indicações...
            </p>
          ) : filteredReferrals.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0F172A] p-6 text-center space-y-1">
              <p className="text-xs font-semibold">Nenhuma indicação nesta filtragem</p>
              <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                Quando novos visitantes entrarem com link de indicação e fizerem login Google, os registros aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-[540px] overflow-y-auto pr-0.5">
              {filteredReferrals.map((ref) => {
                const isSelected = selectedReferral?.referredUid === ref.referredUid;
                return (
                  <button
                    key={ref.referredUid}
                    type="button"
                    onClick={() => {
                      setSelectedReferredUid(ref.referredUid);
                      setActionError(null);
                      setActionFeedback(null);
                    }}
                    className={`text-left p-3 rounded-lg border flex flex-col gap-1 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-emerald-50/70 dark:bg-[#1A2540] border-emerald-600 dark:border-[#10B981]'
                        : 'bg-slate-50/70 dark:bg-[#0F172A] border-slate-200 dark:border-[#1E293B] hover:bg-slate-100 dark:hover:bg-[#1A2540]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold text-emerald-700 dark:text-[#10B981]">
                        {ref.referrerCode}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {ref.sameBrowserFlag && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800 dark:bg-[#472A00] dark:text-[#FFDDB8]">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            <span>Mesmo navegador</span>
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${getReferralStatusBadgeClass(
                            ref.status,
                          )}`}
                        >
                          {REFERRAL_STATUS_LABELS[ref.status]}
                        </span>
                      </div>
                    </div>

                    <p className="text-[13px] font-semibold text-slate-900 dark:text-[#F1F5F9] truncate">
                      Indicado: {ref.referredFirstName}{' '}
                      <span className="font-normal text-xs text-slate-500 dark:text-[#94A3B8]">
                        ({ref.referredEmailHint || 'e-mail protegido'})
                      </span>
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      Por: {ref.referrerFirstName}
                      {ref.linkedRequestCode ? ` · Pedido ${ref.linkedRequestCode}` : ''}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Detalhes e validação da indicação"
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 flex flex-col gap-4"
        >
          {!selectedReferral ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              Selecione uma indicação na lista ao lado para conferir os detalhes e validar o benefício.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#1E293B]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base sm:text-lg font-bold">
                      {selectedReferral.referredFirstName}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${getReferralStatusBadgeClass(
                        selectedReferral.status,
                      )}`}
                    >
                      {REFERRAL_STATUS_LABELS[selectedReferral.status]}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
                    Indicado por <strong>{selectedReferral.referrerFirstName}</strong> · Código{' '}
                    <span className="font-mono font-semibold text-emerald-700 dark:text-[#10B981]">
                      {selectedReferral.referrerCode}
                    </span>
                  </p>
                </div>
                <span className="text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
                  {formatDateTime(selectedReferral.createdAtMs)}
                </span>
              </div>

              {selectedReferral.sameBrowserFlag && (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-[#472A00]/45 p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-[#FFDDB8]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p className="font-bold">Alerta anti-fraude: mesmo navegador detectado</p>
                    <p className="mt-0.5">
                      O aparelho usado para entrar com o código já autenticou o titular anteriormente. Confirme se trata-se de contratação legítima antes de validar.
                    </p>
                  </div>
                </div>
              )}

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs">
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-[#94A3B8]">E-mail mascarado</dt>
                  <dd className="font-mono truncate">{selectedReferral.referredEmailHint || '—'}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Origem do vínculo</dt>
                  <dd className="font-medium">
                    {selectedReferral.attributionSource === 'manual' ? 'Resgate manual' : 'Link (?ref)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Pedido / Briefing</dt>
                  <dd className="font-mono font-semibold text-emerald-700 dark:text-[#10B981]">
                    {selectedReferral.linkedRequestCode || 'Ainda sem briefing'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500 dark:text-[#94A3B8]">Tipo do indicador</dt>
                  <dd className="font-medium">
                    {selectedReferrerProfile
                      ? selectedReferrerProfile.hasActiveSite ||
                        selectedReferrerProfile.tierType === 'cliente'
                        ? `Cliente Ativo (${selectedReferrerProfile.freeMonthsBalance}/${economicParams.freeMonthsCap}m)`
                        : 'Não-Cliente (5%)'
                      : 'Perfil não carregado'}
                  </dd>
                </div>
              </dl>

              {selectedReferral.status !== 'validada' &&
              selectedReferral.status !== 'cancelada' &&
              predictedReward ? (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-[#003824]/45 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-emerald-900 dark:text-[#6FFBBE] flex items-center gap-1.5">
                    <Award className="w-4 h-4" aria-hidden="true" />
                    <span>Simulação exata ao validar agora:</span>
                  </p>
                  <p className="text-emerald-800 dark:text-emerald-100">{predictedReward.note}</p>
                </div>
              ) : selectedReferral.status === 'validada' ? (
                <div className="rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-[#003824]/45 p-3.5 text-xs space-y-1">
                  <p className="font-bold text-emerald-900 dark:text-[#6FFBBE]">
                    Benefício já concedido em {formatDateTime(selectedReferral.validatedAtMs)}
                  </p>
                  <p>
                    {selectedReferral.rewardKindGranted === 'free_month'
                      ? `+${selectedReferral.rewardMonthsGranted || 1} mês grátis (${formatBrlFromCents(selectedReferral.rewardValueCents)})`
                      : `Comissão gerada: ${formatBrlFromCents(selectedReferral.rewardValueCents)} (${selectedReferral.rewardKindGranted})`}
                  </p>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="ref-admin-note"
                  className="block text-xs font-medium text-slate-600 dark:text-[#94A3B8] mb-1"
                >
                  Observação administrativa
                </label>
                <textarea
                  id="ref-admin-note"
                  rows={2}
                  maxLength={500}
                  value={noteDrafts[selectedReferral.referredUid] ?? selectedReferral.adminNote}
                  onChange={(e) =>
                    setNoteDrafts((prev) => ({
                      ...prev,
                      [selectedReferral.referredUid]: e.target.value,
                    }))
                  }
                  placeholder="Ex.: Site contratado e pago via Pix em 05/12..."
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs sm:text-[13px]"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    selectedReferral.status === 'validada' ||
                    selectedReferral.status === 'cancelada'
                  }
                  onClick={() => void handleCancelSelected()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-300 dark:border-red-800 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-45 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === `cancel:${selectedReferral.referredUid}`
                      ? 'Cancelando...'
                      : 'Cancelar indicação'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={
                    busyAction !== null ||
                    selectedReferral.status === 'validada' ||
                    selectedReferral.status === 'cancelada'
                  }
                  onClick={() => void handleValidateSelected()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] text-xs font-bold hover:opacity-90 disabled:opacity-45 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {busyAction === `validate:${selectedReferral.referredUid}`
                      ? 'Validando...'
                      : 'Validar Benefício'}
                  </span>
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {/* Participantes + Fechamento do Ciclo Mensal */}
      <section
        aria-label="Participantes, Tanque de Meses e Fechamento Mensal"
        className="rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#1E293B]">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-600 dark:text-[#10B981]" aria-hidden="true" />
              <span>Participantes, Tanque 0–{economicParams.freeMonthsCap} Meses e Fechamento Mensal</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#94A3B8] mt-0.5">
              Quando o ciclo mensal consome 1 mês de um cliente cheio ({economicParams.freeMonthsCap}/{economicParams.freeMonthsCap} →{' '}
              {Math.max(0, economicParams.freeMonthsCap - 1)}/{economicParams.freeMonthsCap}), a próxima indicação preenche novamente o tanque antes de reativar os{' '}
              {economicParams.clientOverflowPct}%.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="cycle-period-input" className="text-xs font-semibold">
              Ciclo (AAAA-MM):
            </label>
            <input
              id="cycle-period-input"
              type="text"
              value={cyclePeriod}
              onChange={(e) => setCyclePeriod(e.target.value)}
              maxLength={7}
              className="w-24 px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] font-mono text-xs tabular-nums"
            />
            <button
              type="button"
              disabled={busyAction !== null || batchEligibleUids.length === 0}
              onClick={() => void handleApplyMonthlyBatch()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] text-xs font-bold hover:opacity-90 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <CalendarMinus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {busyAction === 'batch_cycle'
                  ? 'Aplicando ciclo...'
                  : `Fechar ciclo mensal em lote (${batchEligibleUids.length})`}
              </span>
            </button>
          </div>
        </div>

        <label className="relative block max-w-sm">
          <span className="sr-only">Buscar participante</span>
          <Search
            className="w-3.5 h-3.5 text-slate-400 dark:text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={participantSearch}
            onChange={(e) => setParticipantSearch(e.target.value)}
            placeholder="Filtrar participante por nome, e-mail ou código..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-[13px]"
          />
        </label>

        {filteredParticipants.length === 0 ? (
          <p className="py-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
            Nenhum participante cadastrado ainda.
          </p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-[#1E293B] rounded-lg border border-slate-200 dark:border-[#1E293B]">
            {filteredParticipants.map((prof) => {
              const isClient = Boolean(prof.hasActiveSite || prof.tierType === 'cliente');
              const isTankFull =
                isClient && prof.freeMonthsBalance >= economicParams.freeMonthsCap;
              const alreadyConsumedCycle = prof.lastMonthAppliedPeriod === cyclePeriod;
              const slots = Array.from({ length: economicParams.freeMonthsCap }, (_, i) => i < prof.freeMonthsBalance);

              return (
                <div
                  key={prof.uid}
                  className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm">{prof.ownerFirstName}</span>
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-emerald-700 dark:text-[#10B981]">
                        {prof.myCode}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          isClient
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-[#003824] dark:text-[#6FFBBE]'
                            : 'bg-sky-100 text-sky-800 dark:bg-[#00354A] dark:text-[#C4E7FF]'
                        }`}
                      >
                        {isClient
                          ? isTankFull
                            ? `Cliente Ativo · ${economicParams.clientOverflowPct}% destravado`
                            : 'Cliente Ativo · Tanque em preenchimento'
                          : `Não-Cliente · ${economicParams.nonClientPct}%`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-[#94A3B8] truncate">
                      {prof.ownerEmail}
                      {prof.referredByCode ? ` · Veio por ${prof.referredByCode}` : ''}
                    </p>

                    {isClient && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <div className="flex items-center gap-1" aria-label={`Tanque ${prof.freeMonthsBalance} de ${economicParams.freeMonthsCap} meses`}>
                          {slots.map((filled, idx) => (
                            <span
                              key={idx}
                              className={`inline-block w-4 h-2.5 rounded-xs ${
                                filled
                                  ? 'bg-emerald-500 dark:bg-[#10B981]'
                                  : 'bg-slate-200 dark:bg-[#1E293B]'
                              }`}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-semibold tabular-nums">
                          {prof.freeMonthsBalance}/{economicParams.freeMonthsCap} meses grátis
                        </span>
                        {prof.lastMonthAppliedPeriod && (
                          <span className="text-[11px] text-slate-500 dark:text-[#94A3B8] tabular-nums">
                            (Último abatimento: {prof.lastMonthAppliedPeriod})
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div className="text-right mr-1">
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Pendente:{' '}
                        <strong className="font-mono text-slate-900 dark:text-[#F1F5F9] tabular-nums">
                          {formatBrlFromCents(prof.commissionPendingCents)}
                        </strong>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-[#94A3B8]">
                        Pago:{' '}
                        <span className="font-mono tabular-nums">
                          {formatBrlFromCents(prof.commissionPaidCents)}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleToggleClientStatus(prof)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-[#1E293B] bg-slate-50 dark:bg-[#0F172A] text-xs font-semibold hover:bg-slate-100 dark:hover:bg-[#1A2540] disabled:opacity-45 cursor-pointer"
                    >
                      {isClient ? 'Mudar p/ Não-Cliente' : 'Promover p/ Cliente'}
                    </button>

                    {isClient && (
                      <button
                        type="button"
                        disabled={
                          busyAction !== null ||
                          prof.freeMonthsBalance <= 0 ||
                          alreadyConsumedCycle ||
                          !isValidCyclePeriod(cyclePeriod)
                        }
                        onClick={() => void handleConsumeSingleMonth(prof)}
                        className="px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700/70 bg-amber-50 dark:bg-[#472A00]/45 text-xs font-semibold text-amber-900 dark:text-[#FFDDB8] disabled:opacity-40 cursor-pointer"
                      >
                        {alreadyConsumedCycle
                          ? `Ciclo ${cyclePeriod} aplicado`
                          : 'Abater 1 mês'}
                      </button>
                    )}

                    {prof.commissionPendingCents > 0 && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handlePayCommission(prof)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-45 cursor-pointer"
                      >
                        <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Marcar comissão paga</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Extrato Auditável + Parâmetros Comerciais */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <section
          aria-label="Extrato auditável de movimentações"
          className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold">Livro-razão e extrato recente</h2>
            <span className="text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
              {ledger.length} lançamento(s)
            </span>
          </div>

          {ledger.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500 dark:text-[#94A3B8]">
              Nenhuma movimentação registrada ainda no livro-razão.
            </p>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E293B] max-h-[380px] overflow-y-auto pr-1">
              {ledger.slice(0, 60).map((entry) => {
                const owner = profileByUid.get(entry.uid);
                return (
                  <div key={entry.id} className="py-2.5 flex flex-col gap-1 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-[#F1F5F9]">
                        {owner ? `${owner.ownerFirstName} (${owner.myCode})` : entry.uid} ·{' '}
                        <span className="text-emerald-700 dark:text-[#10B981]">
                          {REFERRAL_LEDGER_LABELS[entry.type]}
                        </span>
                      </span>
                      <span className="font-mono font-bold tabular-nums">
                        {entry.monthsDelta !== 0
                          ? `${entry.monthsDelta > 0 ? '+' : ''}${entry.monthsDelta} mês`
                          : ''}
                        {entry.monthsDelta !== 0 && entry.amountCents > 0 ? ' · ' : ''}
                        {entry.amountCents > 0 ? formatBrlFromCents(entry.amountCents) : ''}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-[#94A3B8]">{entry.note}</p>
                    <p className="text-[11px] text-slate-400 dark:text-[#94A3B8] tabular-nums">
                      Saldo após lançamento: {entry.balanceAfterMonths}m
                      {entry.cyclePeriod ? ` · Ciclo ${entry.cyclePeriod}` : ''} · Por{' '}
                      {entry.createdByAdminEmail || 'sistema'} · {formatDateTime(entry.createdAtMs)}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Parâmetros comerciais do Programa de Indicação"
          className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-[#1E293B] bg-white dark:bg-[#131C31] p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              className="w-4 h-4 text-emerald-600 dark:text-[#10B981]"
              aria-hidden="true"
            />
            <div>
              <h2 className="text-base font-bold">Parâmetros comerciais da indicação</h2>
              <p className="text-xs text-slate-500 dark:text-[#94A3B8]">
                Valores base usados no cálculo automático e nos textos exibidos ao público.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void handleSaveEconomicParams(e)} className="space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={paramsDraft.referralEnabled}
                onChange={(e) =>
                  setParamsDraft((prev) => ({
                    ...prev,
                    referralEnabled: e.target.checked,
                  }))
                }
              />
              <span>Programa de Indicação ativo para novos compartilhamentos</span>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="ref-site-base" className="block text-[11px] font-semibold mb-1">
                  Valor base site (R$)
                </label>
                <input
                  id="ref-site-base"
                  type="number"
                  min={100}
                  max={50000}
                  value={paramsDraft.referralSiteBaseBrl}
                  onChange={(e) =>
                    setParamsDraft((prev) => ({
                      ...prev,
                      referralSiteBaseBrl: Number(e.target.value) || 600,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ref-monthly-base" className="block text-[11px] font-semibold mb-1">
                  Mensalidade base (R$)
                </label>
                <input
                  id="ref-monthly-base"
                  type="number"
                  min={5}
                  max={5000}
                  value={paramsDraft.referralMonthlyBaseBrl}
                  onChange={(e) =>
                    setParamsDraft((prev) => ({
                      ...prev,
                      referralMonthlyBaseBrl: Number(e.target.value) || 30,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ref-months-cap" className="block text-[11px] font-semibold mb-1">
                  Teto meses grátis
                </label>
                <input
                  id="ref-months-cap"
                  type="number"
                  min={1}
                  max={24}
                  value={paramsDraft.referralFreeMonthsCap}
                  onChange={(e) =>
                    setParamsDraft((prev) => ({
                      ...prev,
                      referralFreeMonthsCap: Number(e.target.value) || 6,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ref-client-pct" className="block text-[11px] font-semibold mb-1">
                  Bônus tanque cheio (%)
                </label>
                <input
                  id="ref-client-pct"
                  type="number"
                  min={1}
                  max={50}
                  value={paramsDraft.referralClientOverflowPct}
                  onChange={(e) =>
                    setParamsDraft((prev) => ({
                      ...prev,
                      referralClientOverflowPct: Number(e.target.value) || 10,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-mono tabular-nums"
                />
              </div>
              <div className="col-span-2">
                <label htmlFor="ref-nonclient-pct" className="block text-[11px] font-semibold mb-1">
                  Comissão não-cliente (%)
                </label>
                <input
                  id="ref-nonclient-pct"
                  type="number"
                  min={1}
                  max={50}
                  value={paramsDraft.referralNonClientPct}
                  onChange={(e) =>
                    setParamsDraft((prev) => ({
                      ...prev,
                      referralNonClientPct: Number(e.target.value) || 5,
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs font-mono tabular-nums"
                />
              </div>
            </div>

            <div>
              <label htmlFor="ref-benefit-text" className="block text-[11px] font-semibold mb-1">
                Texto do benefício bilateral ao indicado
              </label>
              <textarea
                id="ref-benefit-text"
                rows={2}
                minLength={6}
                maxLength={180}
                required
                value={paramsDraft.referralReferredBenefitText}
                onChange={(e) =>
                  setParamsDraft((prev) => ({
                    ...prev,
                    referralReferredBenefitText: e.target.value,
                  }))
                }
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-[#0F172A] border border-slate-200 dark:border-[#1E293B] text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingParams}
                className="px-3.5 py-2 rounded-lg bg-slate-900 text-white dark:bg-[#10B981] dark:text-[#002113] text-xs font-bold hover:opacity-90 disabled:opacity-45 cursor-pointer"
              >
                {savingParams ? 'Salvando...' : 'Salvar parâmetros de indicação'}
              </button>
              {paramsSaved && (
                <span className="text-xs font-semibold text-emerald-700 dark:text-[#10B981]">
                  Parâmetros salvos!
                </span>
              )}
            </div>
            {paramsError && (
              <p className="text-xs text-red-600 dark:text-red-400">{paramsError}</p>
            )}
          </form>
        </section>
      </div>
    </div>
  );
}
