import net from 'node:net';

export interface VisitorOriginContext {
  ipAddress: string;
  originCity: string;
  originRegion: string;
  originCountry: string;
  originLabel: string;
  isLocalNetwork: boolean;
}

interface GeoCacheEntry {
  city: string;
  region: string;
  country: string;
  expiresAt: number;
}

const GEO_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const GEO_CACHE_MAX_ENTRIES = 500;
const geoCache = new Map<string, GeoCacheEntry>();

function cleanGeoText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

export function normalizeIpCandidate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let candidate = raw.trim();
  if (!candidate) return '';

  if (candidate.startsWith('[') && candidate.includes(']')) {
    const endBracket = candidate.indexOf(']');
    candidate = candidate.slice(1, endBracket);
  } else if (candidate.includes('.') && candidate.includes(':') && !candidate.startsWith('::')) {
    const lastColon = candidate.lastIndexOf(':');
    const maybeHost = candidate.slice(0, lastColon);
    const maybePort = candidate.slice(lastColon + 1);
    if (/^\d{1,5}$/.test(maybePort) && net.isIPv4(maybeHost)) {
      candidate = maybeHost;
    }
  }

  if (candidate.toLowerCase().startsWith('::ffff:')) {
    const mappedV4 = candidate.slice(7);
    if (net.isIPv4(mappedV4)) {
      candidate = mappedV4;
    }
  }

  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx > 0) {
    candidate = candidate.slice(0, zoneIdx);
  }

  if (net.isIP(candidate) === 0) {
    return '';
  }
  return candidate.slice(0, 45);
}

export function isPrivateOrLocalIp(ip: string): boolean {
  const clean = normalizeIpCandidate(ip);
  if (!clean) return true;

  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  const lower = clean.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }
  return false;
}

export function extractClientIpFromHeaders(
  headers: Record<string, string | string[] | undefined>,
  fallbackRemoteIp?: string,
): string {
  const readHeader = (name: string): string => {
    const val = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || '';
    return typeof val === 'string' ? val : '';
  };

  const xff = readHeader('x-forwarded-for');
  if (xff) {
    const candidates = xff.split(',').map((part) => normalizeIpCandidate(part)).filter(Boolean);
    const firstPublic = candidates.find((ip) => !isPrivateOrLocalIp(ip));
    if (firstPublic) return firstPublic;
    if (candidates[0]) return candidates[0];
  }

  const singleHeaders = ['cf-connecting-ip', 'x-real-ip', 'x-client-ip'];
  for (const h of singleHeaders) {
    const normalized = normalizeIpCandidate(readHeader(h));
    if (normalized) return normalized;
  }

  return normalizeIpCandidate(fallbackRemoteIp || '');
}

export function extractProxyGeoFromHeaders(
  headers: Record<string, string | string[] | undefined>,
): { city: string; region: string; country: string } {
  const readHeader = (name: string): string => {
    const val = headers[name] ?? headers[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || '';
    return typeof val === 'string' ? val : '';
  };

  const decodeHeader = (raw: string, maxLen: number): string => {
    if (!raw) return '';
    try {
      return cleanGeoText(decodeURIComponent(raw), maxLen);
    } catch {
      return cleanGeoText(raw, maxLen);
    }
  };

  const city =
    decodeHeader(readHeader('x-appengine-city'), 80) ||
    decodeHeader(readHeader('cf-ipcity'), 80) ||
    decodeHeader(readHeader('x-vercel-ip-city'), 80);

  const region =
    decodeHeader(readHeader('x-appengine-region'), 40) ||
    decodeHeader(readHeader('cf-region-code'), 40) ||
    decodeHeader(readHeader('x-vercel-ip-country-region'), 40);

  const country =
    decodeHeader(readHeader('x-appengine-country'), 16).toUpperCase() ||
    decodeHeader(readHeader('cf-ipcountry'), 16).toUpperCase() ||
    decodeHeader(readHeader('x-vercel-ip-country'), 16).toUpperCase();

  return { city, region, country };
}

export function formatOriginLocationLabel(
  city: string,
  region: string,
  country: string,
  isLocalNetwork = false,
): string {
  if (isLocalNetwork) {
    return 'Rede local / interna';
  }
  const cleanCity = cleanGeoText(city, 80);
  const cleanRegion = cleanGeoText(region, 40);
  const cleanCountry = cleanGeoText(country, 16);

  const cityPart =
    cleanCity && cleanRegion
      ? `${cleanCity}/${cleanRegion}`
      : cleanCity || cleanRegion;

  if (cityPart && cleanCountry) {
    return `${cityPart} · ${cleanCountry}`;
  }
  if (cityPart) return cityPart;
  if (cleanCountry) return cleanCountry;
  return 'Origem não identificada';
}

function readGeoCache(ip: string): GeoCacheEntry | null {
  const entry = geoCache.get(ip);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    geoCache.delete(ip);
    return null;
  }
  return entry;
}

function writeGeoCache(ip: string, entry: Omit<GeoCacheEntry, 'expiresAt'>): void {
  if (geoCache.size >= GEO_CACHE_MAX_ENTRIES) {
    const oldestKey = geoCache.keys().next().value;
    if (oldestKey) geoCache.delete(oldestKey);
  }
  geoCache.set(ip, {
    ...entry,
    expiresAt: Date.now() + GEO_CACHE_TTL_MS,
  });
}

async function lookupGeoIpPublic(
  ip: string,
): Promise<{ city: string; region: string; country: string }> {
  if (!ip || net.isIP(ip) === 0 || isPrivateOrLocalIp(ip)) {
    return { city: '', region: '', country: '' };
  }

  const cached = readGeoCache(ip);
  if (cached) {
    return { city: cached.city, region: cached.region, country: cached.country };
  }

  try {
    const res = await fetch(
      `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region_code,region,country_code`,
      { signal: AbortSignal.timeout(1800) },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        success?: boolean;
        city?: string;
        region_code?: string;
        region?: string;
        country_code?: string;
      };
      if (data?.success) {
        const result = {
          city: cleanGeoText(data.city, 80),
          region: cleanGeoText(data.region_code || data.region, 40),
          country: cleanGeoText(data.country_code, 16).toUpperCase(),
        };
        if (result.city || result.region || result.country) {
          writeGeoCache(ip, result);
          return result;
        }
      }
    }
  } catch {
    // Best-effort lookup; fall through silently
  }

  try {
    const fallbackRes = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
      headers: { 'User-Agent': 'SitesAutonomosTelemetry/1.0' },
      signal: AbortSignal.timeout(1800),
    });
    if (fallbackRes.ok) {
      const data = (await fallbackRes.json()) as {
        error?: boolean;
        city?: string;
        region_code?: string;
        region?: string;
        country_code?: string;
      };
      if (!data?.error) {
        const result = {
          city: cleanGeoText(data.city, 80),
          region: cleanGeoText(data.region_code || data.region, 40),
          country: cleanGeoText(data.country_code, 16).toUpperCase(),
        };
        if (result.city || result.region || result.country) {
          writeGeoCache(ip, result);
          return result;
        }
      }
    }
  } catch {
    // Ignore secondary fallback failures
  }

  return { city: '', region: '', country: '' };
}

export async function resolveVisitorOriginContext(
  headers: Record<string, string | string[] | undefined>,
  fallbackRemoteIp?: string,
): Promise<VisitorOriginContext> {
  const ipAddress = extractClientIpFromHeaders(headers, fallbackRemoteIp);
  const isLocal = !ipAddress || isPrivateOrLocalIp(ipAddress);

  if (isLocal) {
    return {
      ipAddress: ipAddress || '127.0.0.1',
      originCity: '',
      originRegion: '',
      originCountry: '',
      originLabel: formatOriginLocationLabel('', '', '', true),
      isLocalNetwork: true,
    };
  }

  const proxyGeo = extractProxyGeoFromHeaders(headers);
  let city = proxyGeo.city;
  let region = proxyGeo.region;
  let country = proxyGeo.country;

  if (!city) {
    const geo = await lookupGeoIpPublic(ipAddress);
    city = geo.city || city;
    region = geo.region || region;
    country = geo.country || country;
  }

  return {
    ipAddress,
    originCity: city,
    originRegion: region,
    originCountry: country,
    originLabel: formatOriginLocationLabel(city, region, country, false),
    isLocalNetwork: false,
  };
}
