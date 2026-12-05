export const VALID_PROFESSIONS = [
  'advogado',
  'engenheiro',
  'fisioterapeuta',
  'personal',
  'nutricionista',
  'psicologo',
  'arquiteto',
  'contador',
] as const;

export const ALL_TRACKED_VIEWS = ['welcome-gate', ...VALID_PROFESSIONS] as const;

export type ProfessionKey = (typeof VALID_PROFESSIONS)[number];
export type TrackedViewKey = (typeof ALL_TRACKED_VIEWS)[number];
export type DeviceType = 'mobile' | 'desktop';
export type VisitEventType = 'pageview' | 'profession_select';
export type ContactStatus = 'novo' | 'em_atendimento' | 'respondido' | 'arquivado';
export type ContactChannel = 'chat_site' | 'ligacao' | 'email';
export type PackageInterest = 'nao_definido' | 'essencial' | 'profissional' | 'completo';
export type BestTimeWindow = 'qualquer' | 'manha' | 'tarde' | 'noite';
export type PeriodFilter = 'today' | '7d' | '30d' | 'all';

export const PROFESSION_LABELS: Record<TrackedViewKey, string> = {
  'welcome-gate': 'Tela inicial',
  advogado: 'Advogado(a)',
  engenheiro: 'Engenheiro(a)',
  fisioterapeuta: 'Fisioterapeuta',
  personal: 'Personal Trainer',
  nutricionista: 'Nutricionista',
  psicologo: 'Psicólogo(a)',
  arquiteto: 'Arquiteto(a)',
  contador: 'Contador(a)',
};

export const CONTACT_CHANNEL_LABELS: Record<ContactChannel, string> = {
  chat_site: 'Retorno aqui no site',
  ligacao: 'Ligação telefônica',
  email: 'E-mail',
};

export const PACKAGE_LABELS: Record<PackageInterest, string> = {
  nao_definido: 'A definir',
  essencial: 'Essencial',
  profissional: 'Profissional',
  completo: 'Completo',
};

export const BEST_TIME_LABELS: Record<BestTimeWindow, string> = {
  qualquer: 'Qualquer horário',
  manha: 'Manhã',
  tarde: 'Tarde',
  noite: 'Noite',
};

export const CONTACT_STATUS_LABELS: Record<ContactStatus, string> = {
  novo: 'Nova',
  em_atendimento: 'Em atendimento',
  respondido: 'Respondida',
  arquivado: 'Arquivada',
};

export interface VisitRecord {
  id: string;
  createdAtMs: number;
  dayIso: string;
  profession: TrackedViewKey;
  eventType: VisitEventType;
  deviceType: DeviceType;
  source: string;
  utmMedium: string;
  utmCampaign: string;
  rawReferrer: string;
  sessionId: string;
  ipAddress?: string;
  originCity?: string;
  originRegion?: string;
  originCountry?: string;
  browserId?: string;
}

export interface TelemetryExclusionConfig {
  excludedIps: string[];
  excludedBrowserIds: string[];
  updatedAtMs: number;
  updatedBy: string;
}

export const DEFAULT_TELEMETRY_EXCLUSIONS: TelemetryExclusionConfig = {
  excludedIps: [],
  excludedBrowserIds: [],
  updatedAtMs: 0,
  updatedBy: '',
};

export interface ContactRecord {
  id: string;
  createdAtMs: number;
  updatedAtMs: number;
  name: string;
  phone: string;
  email: string;
  message: string;
  profession: TrackedViewKey;
  source: string;
  deviceType: DeviceType;
  protocol: string;
  threadToken: string;
  contactChannel: ContactChannel;
  packageInterest: PackageInterest;
  bestTime: BestTimeWindow;
  status: ContactStatus;
  adminNote: string;
}

export interface ThreadMessageItem {
  sender: 'visitante' | 'equipe';
  text: string;
  at: string;
}

export interface DirectThreadRecord {
  token: string;
  protocol: string;
  visitorAlias: string;
  profession: TrackedViewKey;
  topic: string;
  status: ContactStatus;
  messages: ThreadMessageItem[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ContactPublicConfig {
  responseSla: string;
  welcomeHeadline: string;
  welcomeDescription: string;
  serviceHours: string;
  directContactEnabled: boolean;
  deliveryEstimate: string;
  maintenanceSingleRef: string;
  maintenanceMonthlyRef: string;
  referralEnabled: boolean;
  referralSiteBaseBrl: number;
  referralMonthlyBaseBrl: number;
  referralFreeMonthsCap: number;
  referralClientOverflowPct: number;
  referralNonClientPct: number;
  referralReferredBenefitText: string;
  updatedAtMs: number;
}

export const DEFAULT_CONTACT_PUBLIC_CONFIG: ContactPublicConfig = {
  responseSla: 'Retorno rápido no mesmo dia útil',
  welcomeHeadline: 'Fale diretamente pela aplicação',
  welcomeDescription:
    'Envie sua mensagem ou pedido de orçamento sem sair da página. Você acompanha a resposta ao vivo pelo protocolo.',
  serviceHours: 'Segunda a sexta, das 08h30 às 18h00',
  directContactEnabled: true,
  deliveryEstimate:
    'Combinado conforme o escopo (média de 5 a 10 dias úteis após envio dos materiais)',
  maintenanceSingleRef:
    'Sob consulta conforme a demanda (orçamento transparente antes de executar)',
  maintenanceMonthlyRef:
    'Plano mensal opcional para atualizações frequentes e acompanhamento contínuo',
  referralEnabled: true,
  referralSiteBaseBrl: 600,
  referralMonthlyBaseBrl: 30,
  referralFreeMonthsCap: 6,
  referralClientOverflowPct: 10,
  referralNonClientPct: 5,
  referralReferredBenefitText:
    '5% de desconto na criação do seu primeiro site (R$ 30,00 sobre a base de R$ 600,00)',
  updatedAtMs: 0,
};

export interface AuthorizedAdminRecord {
  email: string;
  label: string;
  active: boolean;
  addedBy: string;
  createdAtMs: number;
  updatedAtMs: number;
  isBootstrapped?: boolean;
}

export interface PrePaintVisitMeta {
  search: string;
  referrer: string;
  initialHash: string;
  referralCode?: string;
}

export interface SourceInfo {
  source: string;
  utmMedium: string;
  utmCampaign: string;
  rawReferrer: string;
}

export function isTrackedViewKey(value: string): value is TrackedViewKey {
  return (ALL_TRACKED_VIEWS as readonly string[]).includes(value);
}

export function formatDayIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function sanitizeText(value: string, maxLen: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function detectDeviceType(userAgent: string, viewportWidth: number): DeviceType {
  const ua = (userAgent || '').toLowerCase();
  if (/android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/.test(ua)) {
    return 'mobile';
  }
  if (viewportWidth > 0 && viewportWidth < 768) {
    return 'mobile';
  }
  return 'desktop';
}

function mapSourceToken(rawToken: string): string {
  const token = rawToken.toLowerCase().trim().replace(/[^a-z0-9_.-]/g, '');
  if (!token) return 'direto';
  if (token === 'ig' || token.includes('instagram')) return 'instagram';
  if (token === 'fb' || token === 'meta' || token.includes('facebook')) return 'facebook';
  if (token === 'wa' || token.includes('whatsapp')) return 'whatsapp';
  if (token.includes('google')) return 'google';
  if (token === 'li' || token.includes('linkedin')) return 'linkedin';
  if (token.includes('tiktok')) return 'tiktok';
  if (token.includes('youtube') || token === 'yt') return 'youtube';
  return token.slice(0, 64);
}

export function normalizeTrafficSource(meta: PrePaintVisitMeta, currentHost = ''): SourceInfo {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(meta.search || '');
  } catch {
    params = new URLSearchParams('');
  }

  const utmSource = sanitizeText(params.get('utm_source') || '', 64);
  const utmMedium = sanitizeText(params.get('utm_medium') || '', 64);
  const utmCampaign = sanitizeText(params.get('utm_campaign') || '', 80);

  let rawRefHost = '';
  if (meta.referrer) {
    try {
      const refUrl = new URL(meta.referrer);
      rawRefHost = sanitizeText(refUrl.hostname.replace(/^www\./, ''), 200);
    } catch {
      rawRefHost = sanitizeText(meta.referrer, 200);
    }
  }

  let source = 'direto';
  if (utmSource) {
    source = mapSourceToken(utmSource);
  } else if (params.has('fbclid')) {
    source = 'facebook';
  } else if (params.has('igshid')) {
    source = 'instagram';
  } else if (params.has('gclid')) {
    source = 'google';
  } else if (rawRefHost) {
    const cleanHost = currentHost.replace(/^www\./, '').toLowerCase();
    const lowerRef = rawRefHost.toLowerCase();
    if (cleanHost && lowerRef === cleanHost) {
      source = 'direto';
    } else if (lowerRef.includes('instagram.com') || lowerRef.includes('instagr.am')) {
      source = 'instagram';
    } else if (lowerRef.includes('facebook.com') || lowerRef.includes('fb.com')) {
      source = 'facebook';
    } else if (lowerRef.includes('whatsapp.com') || lowerRef.includes('wa.me')) {
      source = 'whatsapp';
    } else if (lowerRef.includes('google.')) {
      source = 'google';
    } else if (lowerRef.includes('linkedin.com') || lowerRef.includes('lnkd.in')) {
      source = 'linkedin';
    } else {
      source = mapSourceToken(lowerRef) || 'outros';
    }
  }

  return {
    source: source.slice(0, 64) || 'direto',
    utmMedium,
    utmCampaign,
    rawReferrer: rawRefHost,
  };
}

export function formatSourceLabel(source: string): string {
  const s = (source || 'direto').toLowerCase();
  const labels: Record<string, string> = {
    direto: 'Acesso direto',
    instagram: 'Instagram',
    facebook: 'Facebook',
    whatsapp: 'WhatsApp',
    google: 'Google',
    linkedin: 'LinkedIn',
    tiktok: 'TikTok',
    youtube: 'YouTube',
    outros: 'Outros links',
  };
  return labels[s] || source;
}

export function filterVisitsByPeriod(
  visits: VisitRecord[],
  period: PeriodFilter,
  now: Date = new Date(),
): VisitRecord[] {
  if (period === 'all') return visits;
  const todayIso = formatDayIso(now);
  if (period === 'today') {
    return visits.filter((v) => v.dayIso === todayIso);
  }
  const days = period === '7d' ? 7 : 30;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const startIso = formatDayIso(start);
  return visits.filter((v) => v.dayIso >= startIso);
}

export function isVisitExcluded(
  visit: Pick<VisitRecord, 'ipAddress' | 'browserId'>,
  exclusions: Pick<TelemetryExclusionConfig, 'excludedIps' | 'excludedBrowserIds'>,
): boolean {
  const visitIp = (visit.ipAddress || '').trim();
  if (visitIp && exclusions.excludedIps.includes(visitIp)) {
    return true;
  }
  const visitBrowser = (visit.browserId || '').trim();
  if (visitBrowser && exclusions.excludedBrowserIds.includes(visitBrowser)) {
    return true;
  }
  return false;
}

export function splitVisitsByExclusion(
  visits: VisitRecord[],
  exclusions: Pick<TelemetryExclusionConfig, 'excludedIps' | 'excludedBrowserIds'>,
): { externalVisits: VisitRecord[]; excludedVisits: VisitRecord[] } {
  const externalVisits: VisitRecord[] = [];
  const excludedVisits: VisitRecord[] = [];
  for (const visit of visits) {
    if (isVisitExcluded(visit, exclusions)) {
      excludedVisits.push(visit);
    } else {
      externalVisits.push(visit);
    }
  }
  return { externalVisits, excludedVisits };
}

export function formatVisitOriginLabel(
  visit: Pick<VisitRecord, 'originCity' | 'originRegion' | 'originCountry' | 'ipAddress'>,
): string {
  const city = (visit.originCity || '').trim();
  const region = (visit.originRegion || '').trim();
  const country = (visit.originCountry || '').trim();
  const ip = (visit.ipAddress || '').trim();

  const cityPart = city && region ? `${city}/${region}` : city || region;
  if (cityPart && country) return `${cityPart} · ${country}`;
  if (cityPart) return cityPart;
  if (country) return country;
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
    return 'Rede local';
  }
  return ip ? 'Não localizada' : '—';
}

export type MultiSelectFilterMode = 'include' | 'exclude';

export interface MultiSelectColumnRule {
  mode: MultiSelectFilterMode;
  selected: string[];
}

export interface DateRangeColumnRule {
  startDate: string;
  endDate: string;
  mode: MultiSelectFilterMode;
  selectedDates: string[];
}

export interface VisitColumnFilters {
  date: DateRangeColumnRule;
  ip: MultiSelectColumnRule;
  city: MultiSelectColumnRule;
  profession: MultiSelectColumnRule;
  device: MultiSelectColumnRule;
}

export interface VisitColumnOption {
  value: string;
  count: number;
}

export function createDefaultVisitColumnFilters(): VisitColumnFilters {
  return {
    date: { startDate: '', endDate: '', mode: 'include', selectedDates: [] },
    ip: { mode: 'include', selected: [] },
    city: { mode: 'include', selected: [] },
    profession: { mode: 'include', selected: [] },
    device: { mode: 'include', selected: [] },
  };
}

export function formatVisitShortDate(ms: number, fallbackDayIso = ''): string {
  if (ms > 0) {
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const yy = String(d.getFullYear()).slice(-2);
      return `${dd}/${mm}/${yy}`;
    }
  }
  const parts = fallbackDayIso.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0].slice(-2)}`;
  }
  return '—';
}

export function getVisitLocalDayIso(
  visit: Pick<VisitRecord, 'createdAtMs' | 'dayIso'>,
): string {
  if (visit.createdAtMs > 0) {
    const d = new Date(visit.createdAtMs);
    if (!Number.isNaN(d.getTime())) {
      return formatDayIso(d);
    }
  }
  if (visit.dayIso && /^\d{4}-\d{2}-\d{2}$/.test(visit.dayIso)) {
    return visit.dayIso;
  }
  return '';
}

export function formatVisitCityOnly(
  visit: Pick<VisitRecord, 'originCity' | 'originRegion' | 'originCountry' | 'ipAddress'>,
): string {
  const city = (visit.originCity || '').trim();
  if (city) return city;
  const region = (visit.originRegion || '').trim();
  if (region) return region;
  const country = (visit.originCountry || '').trim();
  if (country) return country;
  const ip = (visit.ipAddress || '').trim();
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('192.168.') || ip.startsWith('10.')) {
    return 'Rede local';
  }
  return ip ? 'Não localizada' : '—';
}

export function getVisitFilterDimensions(visit: VisitRecord): {
  dayIso: string;
  dateLabel: string;
  ip: string;
  city: string;
  profession: string;
  device: string;
} {
  return {
    dayIso: getVisitLocalDayIso(visit),
    dateLabel: formatVisitShortDate(visit.createdAtMs, visit.dayIso),
    ip: (visit.ipAddress || '').trim() || 'Anterior à atualização',
    city: formatVisitCityOnly(visit),
    profession: PROFESSION_LABELS[visit.profession] || visit.profession,
    device: visit.deviceType === 'mobile' ? 'Celular' : 'Computador',
  };
}

export function matchesMultiSelectRule(
  value: string,
  rule: MultiSelectColumnRule,
): boolean {
  if (!rule.selected.length) return true;
  const hasMatch = rule.selected.includes(value);
  return rule.mode === 'exclude' ? !hasMatch : hasMatch;
}

export function matchesDateColumnRule(
  visitDayIso: string,
  visitDateLabel: string,
  rule: DateRangeColumnRule,
): boolean {
  const rawStart = rule.startDate.trim();
  const rawEnd = rule.endDate.trim();
  const [minDate, maxDate] =
    rawStart && rawEnd && rawStart > rawEnd ? [rawEnd, rawStart] : [rawStart, rawEnd];

  if (minDate && (!visitDayIso || visitDayIso < minDate)) {
    return false;
  }
  if (maxDate && (!visitDayIso || visitDayIso > maxDate)) {
    return false;
  }
  if (rule.selectedDates.length > 0) {
    const hasMatch = rule.selectedDates.includes(visitDateLabel);
    if (rule.mode === 'exclude' ? hasMatch : !hasMatch) {
      return false;
    }
  }
  return true;
}

export function filterVisitsByDateColumn(
  visits: VisitRecord[],
  dateRule: DateRangeColumnRule,
): VisitRecord[] {
  if (
    !dateRule.startDate.trim() &&
    !dateRule.endDate.trim() &&
    dateRule.selectedDates.length === 0
  ) {
    return visits;
  }
  return visits.filter((visit) => {
    const dims = getVisitFilterDimensions(visit);
    return matchesDateColumnRule(dims.dayIso, dims.dateLabel, dateRule);
  });
}

export function countActiveVisitColumnFilters(filters: VisitColumnFilters): number {
  let count = 0;
  if (
    filters.date.startDate.trim() ||
    filters.date.endDate.trim() ||
    filters.date.selectedDates.length > 0
  ) {
    count += 1;
  }
  if (filters.ip.selected.length > 0) count += 1;
  if (filters.city.selected.length > 0) count += 1;
  if (filters.profession.selected.length > 0) count += 1;
  if (filters.device.selected.length > 0) count += 1;
  return count;
}

export function filterVisitsByColumns(
  visits: VisitRecord[],
  filters: VisitColumnFilters,
): VisitRecord[] {
  if (countActiveVisitColumnFilters(filters) === 0) return visits;

  return visits.filter((visit) => {
    const dims = getVisitFilterDimensions(visit);
    return (
      matchesDateColumnRule(dims.dayIso, dims.dateLabel, filters.date) &&
      matchesMultiSelectRule(dims.ip, filters.ip) &&
      matchesMultiSelectRule(dims.city, filters.city) &&
      matchesMultiSelectRule(dims.profession, filters.profession) &&
      matchesMultiSelectRule(dims.device, filters.device)
    );
  });
}

export function buildVisitColumnOptions(visits: VisitRecord[]): {
  dates: VisitColumnOption[];
  ips: VisitColumnOption[];
  cities: VisitColumnOption[];
  professions: VisitColumnOption[];
  devices: VisitColumnOption[];
} {
  const dateMap = new Map<string, { dayIso: string; count: number }>();
  const ipMap = new Map<string, number>();
  const cityMap = new Map<string, number>();
  const professionMap = new Map<string, number>();
  const deviceMap = new Map<string, number>();

  for (const visit of visits) {
    const dims = getVisitFilterDimensions(visit);
    if (dims.dateLabel) {
      const existing = dateMap.get(dims.dateLabel);
      if (existing) {
        existing.count += 1;
        if (dims.dayIso > existing.dayIso) existing.dayIso = dims.dayIso;
      } else {
        dateMap.set(dims.dateLabel, { dayIso: dims.dayIso, count: 1 });
      }
    }
    ipMap.set(dims.ip, (ipMap.get(dims.ip) || 0) + 1);
    cityMap.set(dims.city, (cityMap.get(dims.city) || 0) + 1);
    professionMap.set(dims.profession, (professionMap.get(dims.profession) || 0) + 1);
    deviceMap.set(dims.device, (deviceMap.get(dims.device) || 0) + 1);
  }

  const dates: VisitColumnOption[] = Array.from(dateMap.entries())
    .sort((a, b) => b[1].dayIso.localeCompare(a[1].dayIso))
    .map(([value, info]) => ({ value, count: info.count }));

  const sortOptions = (map: Map<string, number>): VisitColumnOption[] =>
    Array.from(map.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'pt-BR'));

  return {
    dates,
    ips: sortOptions(ipMap),
    cities: sortOptions(cityMap),
    professions: sortOptions(professionMap),
    devices: sortOptions(deviceMap),
  };
}

export function filterMessagesByPeriod(
  messages: ContactRecord[],
  period: PeriodFilter,
  now: Date = new Date(),
): ContactRecord[] {
  if (period === 'all') return messages;
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  if (period === '7d') {
    start.setDate(start.getDate() - 6);
  } else if (period === '30d') {
    start.setDate(start.getDate() - 29);
  }
  const minMs = start.getTime();
  return messages.filter((m) => m.createdAtMs >= minMs);
}

export interface DailyMetric {
  dayIso: string;
  label: string;
  count: number;
}

export interface BreakdownMetric {
  key: string;
  label: string;
  count: number;
  percentage: number;
}

export interface ProfessionConversionMetric {
  key: ProfessionKey;
  label: string;
  visits: number;
  contacts: number;
  ratePct: number;
}

export interface AggregatedAnalytics {
  totalVisits: number;
  uniqueSessions: number;
  visitsToday: number;
  mobileCount: number;
  desktopCount: number;
  mobilePct: number;
  desktopPct: number;
  dailySeries: DailyMetric[];
  professionStats: BreakdownMetric[];
  sourceStats: BreakdownMetric[];
  unreadMessagesCount: number;
  periodMessagesCount: number;
  conversionRatePct: number;
  conversionByProfession: ProfessionConversionMetric[];
}

function formatShortDayLabel(dayIso: string): string {
  const parts = dayIso.split('-');
  if (parts.length !== 3) return dayIso;
  return `${parts[2]}/${parts[1]}`;
}

export function aggregateMetrics(
  allVisits: VisitRecord[],
  messages: ContactRecord[],
  period: PeriodFilter,
  now: Date = new Date(),
): AggregatedAnalytics {
  const filtered = filterVisitsByPeriod(allVisits, period, now);
  const filteredMsgs = filterMessagesByPeriod(messages, period, now);
  const todayIso = formatDayIso(now);

  const totalVisits = filtered.length;
  const sessionSet = new Set<string>();
  let mobileCount = 0;
  let desktopCount = 0;

  const dayCounts = new Map<string, number>();
  const profCounts = new Map<ProfessionKey, number>();
  const profContacts = new Map<ProfessionKey, number>();
  for (const prof of VALID_PROFESSIONS) {
    profCounts.set(prof, 0);
    profContacts.set(prof, 0);
  }
  const sourceCounts = new Map<string, number>();

  for (const visit of filtered) {
    if (visit.sessionId) sessionSet.add(visit.sessionId);
    if (visit.deviceType === 'mobile') mobileCount += 1;
    else desktopCount += 1;

    dayCounts.set(visit.dayIso, (dayCounts.get(visit.dayIso) || 0) + 1);

    if ((VALID_PROFESSIONS as readonly string[]).includes(visit.profession)) {
      const pk = visit.profession as ProfessionKey;
      profCounts.set(pk, (profCounts.get(pk) || 0) + 1);
    }

    const srcKey = visit.source || 'direto';
    sourceCounts.set(srcKey, (sourceCounts.get(srcKey) || 0) + 1);
  }

  for (const msg of filteredMsgs) {
    if ((VALID_PROFESSIONS as readonly string[]).includes(msg.profession)) {
      const pk = msg.profession as ProfessionKey;
      profContacts.set(pk, (profContacts.get(pk) || 0) + 1);
    }
  }

  const visitsToday = allVisits.filter((v) => v.dayIso === todayIso).length;
  const mobilePct = totalVisits > 0 ? Math.round((mobileCount / totalVisits) * 100) : 0;
  const desktopPct = totalVisits > 0 ? 100 - mobilePct : 0;

  const dailySeries: DailyMetric[] = [];
  if (period === 'today') {
    dailySeries.push({
      dayIso: todayIso,
      label: formatShortDayLabel(todayIso),
      count: dayCounts.get(todayIso) || 0,
    });
  } else if (period === '7d' || period === '30d') {
    const span = period === '7d' ? 7 : 30;
    for (let i = span - 1; i >= 0; i -= 1) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const iso = formatDayIso(d);
      dailySeries.push({
        dayIso: iso,
        label: formatShortDayLabel(iso),
        count: dayCounts.get(iso) || 0,
      });
    }
  } else {
    const sortedDays = Array.from(dayCounts.keys()).sort();
    for (const iso of sortedDays.slice(-30)) {
      dailySeries.push({
        dayIso: iso,
        label: formatShortDayLabel(iso),
        count: dayCounts.get(iso) || 0,
      });
    }
  }

  const totalProfViews = Array.from(profCounts.values()).reduce((sum, n) => sum + n, 0);
  const professionStats: BreakdownMetric[] = VALID_PROFESSIONS.map((key) => {
    const count = profCounts.get(key) || 0;
    return {
      key,
      label: PROFESSION_LABELS[key],
      count,
      percentage: totalProfViews > 0 ? Math.round((count / totalProfViews) * 100) : 0,
    };
  }).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  const sourceStats: BreakdownMetric[] = Array.from(sourceCounts.entries())
    .map(([key, count]) => ({
      key,
      label: formatSourceLabel(key),
      count,
      percentage: totalVisits > 0 ? Math.round((count / totalVisits) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));

  const conversionByProfession: ProfessionConversionMetric[] = VALID_PROFESSIONS.map((key) => {
    const visits = profCounts.get(key) || 0;
    const contacts = profContacts.get(key) || 0;
    const ratePct = visits > 0 ? Math.min(100, Math.round((contacts / visits) * 100)) : 0;
    return {
      key,
      label: PROFESSION_LABELS[key],
      visits,
      contacts,
      ratePct,
    };
  }).sort((a, b) => b.contacts - a.contacts || b.visits - a.visits);

  const unreadMessagesCount = messages.filter(
    (m) => m.status === 'novo' || m.status === 'em_atendimento',
  ).length;
  const periodMessagesCount = filteredMsgs.length;
  const uniqueSessions = sessionSet.size;
  const conversionRatePct =
    uniqueSessions > 0
      ? Math.min(100, Math.round((periodMessagesCount / uniqueSessions) * 1000) / 10)
      : 0;

  return {
    totalVisits,
    uniqueSessions,
    visitsToday,
    mobileCount,
    desktopCount,
    mobilePct,
    desktopPct,
    dailySeries,
    professionStats,
    sourceStats,
    unreadMessagesCount,
    periodMessagesCount,
    conversionRatePct,
    conversionByProfession,
  };
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  if (/[",\n\r;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildVisitsCsv(visits: VisitRecord[]): string {
  const headers = [
    'Data',
    'Hora',
    'Profissão',
    'Tipo de Evento',
    'Dispositivo',
    'Origem do Link',
    'UTM Medium',
    'UTM Campaign',
    'Referência',
    'Sessão',
    'IP de Origem',
    'Cidade / Origem',
    'Navegador',
  ];

  const rows = visits.map((v) => {
    const dt = new Date(v.createdAtMs || Date.now());
    const dateStr = v.dayIso || formatDayIso(dt);
    const timeStr = dt.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    const profLabel = PROFESSION_LABELS[v.profession] || v.profession;
    const eventLabel = v.eventType === 'profession_select' ? 'Seleção de profissão' : 'Abertura da página';
    const deviceLabel = v.deviceType === 'mobile' ? 'Celular' : 'Computador';

    return [
      escapeCsvCell(dateStr),
      escapeCsvCell(timeStr),
      escapeCsvCell(profLabel),
      escapeCsvCell(eventLabel),
      escapeCsvCell(deviceLabel),
      escapeCsvCell(formatSourceLabel(v.source)),
      escapeCsvCell(v.utmMedium),
      escapeCsvCell(v.utmCampaign),
      escapeCsvCell(v.rawReferrer),
      escapeCsvCell(v.sessionId),
      escapeCsvCell(v.ipAddress || ''),
      escapeCsvCell(formatVisitOriginLabel(v)),
      escapeCsvCell(v.browserId || ''),
    ].join(',');
  });

  return `\uFEFF${headers.map(escapeCsvCell).join(',')}\r\n${rows.join('\r\n')}`;
}

export function buildMessagesCsv(messages: ContactRecord[]): string {
  const headers = [
    'Protocolo',
    'Data',
    'Hora',
    'Nome',
    'Telefone',
    'E-mail',
    'Profissão',
    'Pacote',
    'Canal Preferido',
    'Melhor Horário',
    'Origem',
    'Dispositivo',
    'Status',
    'Mensagem',
    'Nota Interna',
  ];

  const rows = messages.map((m) => {
    const dt = new Date(m.createdAtMs || Date.now());
    const dateStr = formatDayIso(dt);
    const timeStr = dt.toLocaleTimeString('pt-BR', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return [
      escapeCsvCell(m.protocol),
      escapeCsvCell(dateStr),
      escapeCsvCell(timeStr),
      escapeCsvCell(m.name),
      escapeCsvCell(m.phone),
      escapeCsvCell(m.email),
      escapeCsvCell(PROFESSION_LABELS[m.profession] || m.profession),
      escapeCsvCell(PACKAGE_LABELS[m.packageInterest] || m.packageInterest),
      escapeCsvCell(CONTACT_CHANNEL_LABELS[m.contactChannel] || m.contactChannel),
      escapeCsvCell(BEST_TIME_LABELS[m.bestTime] || m.bestTime),
      escapeCsvCell(formatSourceLabel(m.source)),
      escapeCsvCell(m.deviceType === 'mobile' ? 'Celular' : 'Computador'),
      escapeCsvCell(CONTACT_STATUS_LABELS[m.status] || m.status),
      escapeCsvCell(m.message),
      escapeCsvCell(m.adminNote),
    ].join(',');
  });

  return `\uFEFF${headers.map(escapeCsvCell).join(',')}\r\n${rows.join('\r\n')}`;
}
