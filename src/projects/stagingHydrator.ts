import { HERO_FX_INLINE_SCRIPT } from './heroFxScript.ts';
import {
  getEffectiveProfessionLabel,
  sanitizeProjectBriefing,
  type ProjectBriefingInput,
} from './projectBriefing.ts';

interface FirestoreRestValue {
  stringValue?: string;
  booleanValue?: boolean;
  integerValue?: string;
  doubleValue?: number;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

export function decodeFirestoreRestValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue ?? '';
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('nullValue' in val) return null;
  if ('timestampValue' in val) return val.timestampValue ?? '';
  if ('arrayValue' in val) {
    const arr = val.arrayValue?.values;
    return Array.isArray(arr) ? arr.map((item) => decodeFirestoreRestValue(item)) : [];
  }
  if ('mapValue' in val) {
    return decodeFirestoreRestFields(val.mapValue?.fields);
  }
  return undefined;
}

export function decodeFirestoreRestFields(
  fields: Record<string, FirestoreRestValue> | undefined,
): Record<string, unknown> {
  if (!fields || typeof fields !== 'object') return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    const decoded = decodeFirestoreRestValue(value);
    if (decoded !== undefined) {
      out[key] = decoded;
    }
  }
  return out;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeSafePhotoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/assets/')) return trimmed;
  return '';
}

function formatWaDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return '';
  return digits.startsWith('55') ? digits : `55${digits}`;
}

function formatPhoneHref(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 8) return '';
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  return `tel:+${withCountry}`;
}

function getContrastTextHex(hexColor: string): string {
  const clean = hexColor.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return '#FFFFFF';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62 ? '#0F172A' : '#FFFFFF';
}

function computeInitials(name: string): string {
  const parts = name
    .replace(/^(Dr\.?|Dra\.?|Eng\.?|Arq\.?|Prof\.?)\s+/i, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'PR';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

const STAGING_HYDRATE_RUNTIME_SCRIPT = `<script>
(function(){
  if (window.__amStagingHydrated) return;
  window.__amStagingHydrated = true;
  var dataEl = document.getElementById('am-staging-briefing');
  if (!dataEl) return;
  var data;
  try {
    data = JSON.parse(dataEl.textContent || '{}');
  } catch (e) {
    return;
  }
  if (!data || typeof data !== 'object') return;

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var ICON_MAP = {
    doc: '#ico-doc',
    compass: '#ico-compass',
    shield: '#ico-shield',
    brief: '#ico-brief',
    activity: '#ico-activity',
    users: '#ico-users',
    check: '#ico-check',
    heart: '#ico-activity',
    scale: '#ico-shield'
  };

  function makeSvgUse(href, w, h) {
    var svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    if (w) svg.setAttribute('width', String(w));
    if (h) svg.setAttribute('height', String(h));
    var use = document.createElementNS(SVG_NS, 'use');
    use.setAttribute('href', href);
    svg.appendChild(use);
    return svg;
  }

  function setText(selector, value) {
    if (!value) return;
    var el = document.querySelector(selector);
    if (el) el.textContent = value;
  }

  if (data.initialColorMode === 'light' || data.initialColorMode === 'dark') {
    document.documentElement.setAttribute('data-color-mode', data.initialColorMode);
    var tt = document.getElementById('theme-toggle');
    if (tt) tt.setAttribute('aria-pressed', data.initialColorMode === 'dark' ? 'true' : 'false');
  }

  if (data.allowThemeToggle === false) {
    var toggleBtn = document.getElementById('theme-toggle');
    if (toggleBtn) toggleBtn.style.display = 'none';
  }

  if (data.accentColorHex && /^#[0-9A-Fa-f]{6}$/.test(data.accentColorHex)) {
    var styleId = 'am-staging-accent-style';
    var styleEl = document.getElementById(styleId);
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = styleId;
      document.head.appendChild(styleEl);
    }
    var hex = data.accentColorHex;
    var at = data.accentTextHex || '#FFFFFF';
    styleEl.textContent =
      ':root, html[data-color-mode="dark"], html[data-color-mode="light"] {' +
      '--ac: ' + hex + ';' +
      '--at: ' + at + ';' +
      '--as: ' + hex + '1a;' +
      '--hb1: ' + hex + '24;' +
      '--pc: ' + hex + '12;' +
      '}';
  }

  if (data.fontStyle === 'editorial_serif') {
    if (!document.getElementById('am-staging-serif-font')) {
      var fontLink = document.createElement('link');
      fontLink.id = 'am-staging-serif-font';
      fontLink.rel = 'stylesheet';
      fontLink.href = 'https://fonts.googleapis.com/css2?family=Fraunces:wght@600;700&display=swap';
      document.head.appendChild(fontLink);
    }
    document.documentElement.style.setProperty('--fd', '"Fraunces", Georgia, serif');
  } else {
    document.documentElement.style.removeProperty('--fd');
  }

  var baseOrigin = '';
  if (typeof window.__amBaseOrigin === 'string') {
    var rawOrigin = window.__amBaseOrigin.trim();
    if (rawOrigin.indexOf('https://') === 0 || rawOrigin.indexOf('http://') === 0) {
      while (rawOrigin.charAt(rawOrigin.length - 1) === '/') rawOrigin = rawOrigin.slice(0, -1);
      baseOrigin = rawOrigin;
    }
  } else if (window.location && (window.location.protocol === 'https:' || window.location.protocol === 'http:') && window.location.origin) {
    baseOrigin = window.location.origin;
  }

  var heroEl = document.querySelector('.hero');
  var fxMode = data.heroFxMode || 'hibrido';
  if (heroEl) {
    heroEl.setAttribute('data-fx', fxMode);
  }

  var emblemWrap = document.querySelector('.hero-emblem');
  if (!emblemWrap && heroEl && data.showHeroEmblem !== false) {
    emblemWrap = document.createElement('div');
    emblemWrap.className = 'hero-emblem';
    emblemWrap.id = 'hero-emblem';
    emblemWrap.setAttribute('aria-hidden', 'true');
    heroEl.insertBefore(emblemWrap, heroEl.querySelector('.hero-inner') || null);
  }
  if (emblemWrap) {
    if (data.showHeroEmblem === false) {
      emblemWrap.style.display = 'none';
    } else {
      emblemWrap.style.display = 'flex';
      emblemWrap.style.zIndex = '1';
      if (typeof data.emblemOpacity === 'number') {
        emblemWrap.style.setProperty('--emblem-op', Math.max(0, Math.min(1, data.emblemOpacity / 100)).toFixed(2));
      }
      if (data.professionKey && data.professionKey !== 'outro') {
        var relEmblemSrc = '/assets/prof/' + encodeURIComponent(data.professionKey) + '.jpg';
        var resolvedEmblemSrc = baseOrigin ? baseOrigin + relEmblemSrc : relEmblemSrc;
        var embImg = emblemWrap.querySelector('img');
        if (!embImg) {
          emblemWrap.textContent = '';
          embImg = document.createElement('img');
          embImg.alt = '';
          emblemWrap.appendChild(embImg);
        }
        var currentSrc = (embImg.getAttribute('src') || '').trim();
        if (currentSrc !== resolvedEmblemSrc) {
          embImg.setAttribute('src', resolvedEmblemSrc);
        }
      } else if (data.professionKey === 'outro') {
        emblemWrap.textContent = '';
        var fallbackSvg = document.createElementNS(SVG_NS, 'svg');
        fallbackSvg.setAttribute('viewBox', '0 0 240 240');
        fallbackSvg.setAttribute('aria-hidden', 'true');
        var acHex = (data.accentColorHex && /^#[0-9A-Fa-f]{6}$/.test(data.accentColorHex)) ? data.accentColorHex : '#38BDF8';
        var c1 = document.createElementNS(SVG_NS, 'circle');
        c1.setAttribute('cx', '120'); c1.setAttribute('cy', '120'); c1.setAttribute('r', '88');
        c1.setAttribute('fill', 'none'); c1.setAttribute('stroke', acHex); c1.setAttribute('stroke-width', '2'); c1.setAttribute('stroke-opacity', '0.55');
        var c2 = document.createElementNS(SVG_NS, 'circle');
        c2.setAttribute('cx', '120'); c2.setAttribute('cy', '120'); c2.setAttribute('r', '58');
        c2.setAttribute('fill', 'none'); c2.setAttribute('stroke', acHex); c2.setAttribute('stroke-width', '1.5'); c2.setAttribute('stroke-dasharray', '6 6'); c2.setAttribute('stroke-opacity', '0.65');
        var poly = document.createElementNS(SVG_NS, 'path');
        poly.setAttribute('d', 'M120 44L178 120L120 196L62 120Z');
        poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', acHex); poly.setAttribute('stroke-width', '2.2'); poly.setAttribute('stroke-opacity', '0.8');
        fallbackSvg.appendChild(c1);
        fallbackSvg.appendChild(c2);
        fallbackSvg.appendChild(poly);
        emblemWrap.appendChild(fallbackSvg);
      }
    }
  }

  var fxCanvas = document.getElementById('hero-fx');
  if (fxCanvas) {
    fxCanvas.setAttribute('data-fx', fxMode);
    if (data.accentColorHex && /^#[0-9A-Fa-f]{6}$/.test(data.accentColorHex)) {
      fxCanvas.setAttribute('data-accent-hex', data.accentColorHex);
    }
    if (typeof window.__amUpdateHeroFx === 'function') {
      window.__amUpdateHeroFx(fxMode, data.accentColorHex || '');
    } else if (fxMode === 'estatico') {
      fxCanvas.style.display = 'none';
    } else {
      fxCanvas.style.display = '';
    }
  }

  setText('.brand-link .site-brand-name', data.shortBrand || data.displayName);
  var brandSub = [data.councilCode, data.cityState].filter(Boolean).join(' · ');
  if (brandSub) {
    setText('.brand-link .site-brand-sub', brandSub);
  }

  var kicker = document.querySelector('.hero-kicker');
  if (kicker && (data.specialtyHeadline || data.professionLabel || data.cityState)) {
    kicker.textContent = '';
    var sp1 = document.createElement('span');
    sp1.textContent = data.specialtyHeadline || data.professionLabel || '';
    kicker.appendChild(sp1);
    if (data.cityState) {
      var dot = document.createElement('span');
      dot.setAttribute('aria-hidden', 'true');
      dot.textContent = '·';
      var sp2 = document.createElement('span');
      sp2.textContent = data.cityState;
      kicker.appendChild(dot);
      kicker.appendChild(sp2);
    }
  }

  setText('h1.hero-title', data.heroTitle);
  setText('p.hero-sub', data.heroSubtitle);

  var phoneTop = document.querySelector('.phone-topbar');
  if (phoneTop && (data.shortBrand || data.displayName)) {
    var spans = phoneTop.querySelectorAll('span');
    if (spans[0]) spans[0].textContent = data.shortBrand || data.displayName;
    if (spans[1]) spans[1].textContent = data.councilCode || data.cityState || '';
  }

  if (Array.isArray(data.statIndicators) && data.statIndicators.length > 0) {
    var statsWrap = document.querySelector('.hero-stats');
    if (statsWrap) {
      statsWrap.textContent = '';
      data.statIndicators.forEach(function(st) {
        var box = document.createElement('div');
        var num = document.createElement('div');
        num.className = 'stat-num tabular';
        num.textContent = st.value || '';
        var lbl = document.createElement('div');
        lbl.className = 'stat-label';
        lbl.textContent = st.label || '';
        box.appendChild(num);
        box.appendChild(lbl);
        statsWrap.appendChild(box);
      });
    }
  }

  var photoSlot = document.querySelector('#sobre .photo-slot');
  if (photoSlot) {
    if (data.photoUrl) {
      photoSlot.textContent = '';
      photoSlot.style.padding = '0.5rem';
      var img = document.createElement('img');
      img.src = data.photoUrl;
      img.alt = 'Foto profissional de ' + (data.displayName || '');
      img.style.width = '100%';
      img.style.maxHeight = '20rem';
      img.style.objectFit = 'cover';
      img.style.borderRadius = 'var(--rb)';
      photoSlot.appendChild(img);
    } else if (data.displayName) {
      setText('#sobre .photo-avatar', data.initials || '');
      setText('#sobre .photo-slot-title', data.displayName);
      photoSlot.setAttribute('aria-label', 'Área para foto profissional de ' + data.displayName);
    }
  }

  setText('#sobre .section-title', data.aboutTitle);
  var aboutMeta = [data.councilCode, data.specialtyHeadline || data.professionLabel].filter(Boolean).join(' · ');
  if (aboutMeta) setText('#sobre .about-meta', aboutMeta);
  setText('#sobre .section-desc', data.aboutBio);

  if (Array.isArray(data.aboutHighlights) && data.aboutHighlights.length > 0) {
    var aboutList = document.querySelector('#sobre .about-list');
    if (aboutList) {
      aboutList.textContent = '';
      data.aboutHighlights.forEach(function(item) {
        var li = document.createElement('li');
        li.appendChild(makeSvgUse('#ico-check', 18, 18));
        var sp = document.createElement('span');
        sp.textContent = item;
        li.appendChild(sp);
        aboutList.appendChild(li);
      });
    }
  }

  if (data.professionLabel) {
    setText('#servicos .section-title', 'Serviços — ' + data.professionLabel);
  }
  setText('#servicos .section-desc', data.servicesIntro);

  if (Array.isArray(data.services) && data.services.length > 0) {
    var svcGrid = document.querySelector('#servicos .cards-grid');
    if (svcGrid) {
      svcGrid.textContent = '';
      data.services.forEach(function(sv) {
        var art = document.createElement('article');
        art.className = 'card';
        var icoWrap = document.createElement('div');
        icoWrap.className = 'card-icon';
        icoWrap.setAttribute('aria-hidden', 'true');
        icoWrap.appendChild(makeSvgUse(ICON_MAP[sv.icon] || '#ico-doc', 20, 20));
        var h3 = document.createElement('h3');
        h3.className = 'card-title';
        h3.textContent = sv.title || '';
        var p = document.createElement('p');
        p.className = 'card-text';
        p.textContent = sv.description || '';
        art.appendChild(icoWrap);
        art.appendChild(h3);
        art.appendChild(p);
        svcGrid.appendChild(art);
      });
    }
  }

  if (Array.isArray(data.steps) && data.steps.length > 0) {
    var stepsGrid = document.querySelector('#como-funciona .steps-grid');
    if (stepsGrid) {
      stepsGrid.textContent = '';
      data.steps.forEach(function(st, idx) {
        var art = document.createElement('article');
        art.className = 'step-card';
        var num = document.createElement('div');
        num.className = 'step-num tabular';
        num.textContent = (idx + 1 < 10 ? '0' : '') + (idx + 1);
        var h3 = document.createElement('h3');
        h3.className = 'card-title';
        h3.textContent = st.title || '';
        var p = document.createElement('p');
        p.className = 'card-text';
        p.textContent = st.description || '';
        art.appendChild(num);
        art.appendChild(h3);
        art.appendChild(p);
        stepsGrid.appendChild(art);
      });
    }
  }

  var proofSec = document.getElementById('depoimentos');
  if (proofSec) {
    var proofGrid = proofSec.querySelector('.cards-grid');
    if (data.proofSectionMode === 'bloco_etico') {
      setText('#depoimentos .section-eyebrow', 'Compromisso profissional');
      setText('#depoimentos .section-title', data.ethicalBlockTitle || 'Pilares do Atendimento');
      if (proofGrid && Array.isArray(data.ethicalItems) && data.ethicalItems.length > 0) {
        proofGrid.textContent = '';
        data.ethicalItems.forEach(function(item, idx) {
          var art = document.createElement('article');
          art.className = 'card';
          var num = document.createElement('div');
          num.className = 'step-num tabular';
          num.textContent = (idx + 1 < 10 ? '0' : '') + (idx + 1);
          var p = document.createElement('p');
          p.className = 'card-text';
          p.textContent = item;
          art.appendChild(num);
          art.appendChild(p);
          proofGrid.appendChild(art);
        });
      }
    } else if (proofGrid && Array.isArray(data.testimonials) && data.testimonials.length > 0) {
      proofGrid.textContent = '';
      data.testimonials.forEach(function(tm) {
        var art = document.createElement('article');
        art.className = 'card';
        var head = document.createElement('div');
        head.className = 'quote-head';
        var ini = document.createElement('div');
        ini.className = 'initials';
        ini.setAttribute('aria-hidden', 'true');
        ini.textContent = tm.initials || 'CL';
        var meta = document.createElement('div');
        var auth = document.createElement('div');
        auth.className = 'quote-author';
        auth.textContent = tm.author || '';
        var ctx = document.createElement('div');
        ctx.className = 'quote-context';
        ctx.textContent = tm.context || '';
        meta.appendChild(auth);
        meta.appendChild(ctx);
        head.appendChild(ini);
        head.appendChild(meta);
        var p = document.createElement('p');
        p.className = 'card-text';
        p.textContent = '"' + (tm.quote || '').replace(/^"+|"+$/g, '') + '"';
        art.appendChild(head);
        art.appendChild(p);
        proofGrid.appendChild(art);
      });
    }
  }

  if (Array.isArray(data.faqs) && data.faqs.length > 0) {
    var faqList = document.querySelector('#duvidas .faq-list');
    if (faqList) {
      faqList.textContent = '';
      data.faqs.forEach(function(fq, idx) {
        var det = document.createElement('details');
        det.className = 'faq-item';
        if (idx === 0) det.setAttribute('open', '');
        var sum = document.createElement('summary');
        sum.textContent = fq.question || '';
        var ans = document.createElement('p');
        ans.className = 'faq-answer';
        ans.textContent = fq.answer || '';
        det.appendChild(sum);
        det.appendChild(ans);
        faqList.appendChild(det);
      });
    }
  }

  if (data.displayName) {
    setText('#contato .section-title', 'Fale com ' + data.displayName);
  }

  var infoRows = document.querySelectorAll('#contato .info-row');
  infoRows.forEach(function(row) {
    var strong = row.querySelector('strong');
    var span = row.querySelector('span');
    if (!strong || !span) return;
    var label = (strong.textContent || '').toLowerCase();
    if (label.indexOf('horário') !== -1 && data.serviceHours) {
      span.textContent = data.serviceHours;
    } else if (label.indexOf('endereço') !== -1 && data.displayAddress) {
      span.textContent = data.displayAddress;
    } else if (label.indexOf('e-mail') !== -1 && data.contactEmail) {
      span.textContent = data.contactEmail;
    }
  });

  if (data.cityState) {
    setText('#contato .css-map-pin', data.cityState);
  }

  if (data.waHref) {
    var waLinks = document.querySelectorAll('.header-cta, .hero-actions a.btn-primary, .info-card a.btn-primary, .sticky-cta-btn');
    waLinks.forEach(function(a) {
      a.setAttribute('href', data.waHref);
    });
  }

  var telLink = document.querySelector('#contato .contact-quick-actions a[href^="tel:"]');
  if (telLink && data.phoneHref) {
    telLink.setAttribute('href', data.phoneHref);
  }

  var mapsLink = document.querySelector('#contato .contact-quick-actions a[href*="google.com/maps"]');
  if (mapsLink && data.mapsHref) {
    mapsLink.setAttribute('href', data.mapsHref);
  }

  var footerLine = document.querySelector('.site-footer .container > div:first-child');
  if (footerLine) {
    var parts = [data.displayName, data.councilCode, data.cityState, 'Conformidade com a LGPD (Lei 13.709/2018)'].filter(Boolean);
    if (parts.length > 1) footerLine.textContent = parts.join(' · ');
  }

  var footerCredit = document.querySelector('.site-footer .footer-credit');
  if (footerCredit) {
    footerCredit.style.display = data.acceptFooterCredit === false ? 'none' : '';
  }

  var form = document.getElementById('client-contact-form');
  var feedback = document.getElementById('form-feedback');
  if (form && feedback && data.waDigits) {
    form.addEventListener('submit', function(e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var nome = ((document.getElementById('c-nome') || {}).value || '').trim();
      var tel = ((document.getElementById('c-tel') || {}).value || '').trim();
      var msg = ((document.getElementById('c-msg') || {}).value || '').trim();
      if (nome.length < 2 || tel.length < 6) {
        feedback.textContent = 'Informe seu nome e telefone para gerar o atendimento no WhatsApp.';
        feedback.classList.add('is-shown');
        return;
      }
      var who = data.shortBrand || data.displayName || 'Atendimento';
      var text = 'Olá ' + who + '! Meu nome é ' + nome + ' (' + tel + '). ' + (msg || data.whatsappPrefill || 'Gostaria de solicitar um orçamento.');
      var waHref = 'https://wa.me/' + data.waDigits + '?text=' + encodeURIComponent(text);
      feedback.textContent = '';
      var span = document.createElement('span');
      span.textContent = 'Mensagem preparada!';
      var link = document.createElement('a');
      link.className = 'btn btn-primary';
      link.href = waHref;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Abrir conversa no WhatsApp';
      feedback.appendChild(span);
      feedback.appendChild(link);
      feedback.classList.add('is-shown');
    }, true);
  }
})();
</script>`;

export function hydrateStagingHtmlWithBriefing(
  rawHtml: string,
  rawBriefing: Partial<ProjectBriefingInput> | null | undefined,
): string {
  if (!rawHtml || !rawBriefing) return rawHtml;
  const b = sanitizeProjectBriefing(rawBriefing);
  const professionLabel = getEffectiveProfessionLabel(b);
  const waDigits = formatWaDigits(b.whatsappNumber);
  const waHref = waDigits
    ? `https://wa.me/${waDigits}?text=${encodeURIComponent(b.whatsappPrefill || 'Olá! Vim pelo seu site.')}`
    : '';
  const displayAddress = b.hideExactAddress
    ? b.cityState
    : b.fullAddress || b.cityState;
  const mapsHref = displayAddress
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(displayAddress)}`
    : '';

  let html = rawHtml
    .replace(/<!-- am-staging-hydration:start -->[\s\S]*?<!-- am-staging-hydration:end -->\s*/gi, '')
    .replace(
      /(<html\b[^>]*\bdata-color-mode=)(["'])(?:dark|light)\2/i,
      `$1$2${b.initialColorMode}$2`,
    );

  if (b.displayName) {
    const newTitle = escapeHtmlText(
      `${b.displayName} | ${b.specialtyHeadline || professionLabel}${b.cityState ? ` em ${b.cityState}` : ''}`,
    );
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${newTitle}</title>`);
  }

  const payload = {
    professionKey: b.professionKey,
    professionLabel,
    serviceModality: b.serviceModality,
    cityState: b.cityState,
    displayName: b.displayName,
    shortBrand: b.shortBrand || b.displayName,
    initials: computeInitials(b.displayName || professionLabel),
    specialtyHeadline: b.specialtyHeadline,
    councilCode: b.councilCode,
    heroTitle: b.heroTitle,
    heroSubtitle: b.heroSubtitle,
    statIndicators: b.statIndicators,
    aboutTitle: b.aboutTitle,
    aboutBio: b.aboutBio,
    aboutHighlights: b.aboutHighlights,
    waDigits,
    waHref,
    whatsappPrefill: b.whatsappPrefill,
    phoneHref: formatPhoneHref(b.phoneNumber),
    contactEmail: b.contactEmail,
    displayAddress,
    serviceHours: b.serviceHours,
    mapsHref,
    servicesIntro: b.servicesIntro,
    services: b.services,
    steps: b.steps,
    proofSectionMode: b.proofSectionMode,
    testimonials: b.testimonials,
    ethicalBlockTitle: b.ethicalBlockTitle,
    ethicalItems: b.ethicalItems,
    faqs: b.faqs,
    initialColorMode: b.initialColorMode,
    allowThemeToggle: b.allowThemeToggle,
    accentColorHex: b.accentColorHex,
    accentTextHex: getContrastTextHex(b.accentColorHex),
    fontStyle: b.fontStyle,
    heroFxMode: b.heroFxMode,
    showHeroEmblem: b.showHeroEmblem,
    emblemOpacity: b.emblemOpacity,
    photoUrl: sanitizeSafePhotoUrl(b.photoUrl),
    acceptFooterCredit: b.acceptFooterCredit,
  };

  const payloadTag = `<!-- am-staging-hydration:start -->\n<script id="am-staging-briefing" type="application/json">${escapeScriptJson(payload)}</script>\n<script>${HERO_FX_INLINE_SCRIPT}</script>\n${STAGING_HYDRATE_RUNTIME_SCRIPT}\n<!-- am-staging-hydration:end -->`;

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `${payloadTag}\n</body>`);
  }
  return `${html}\n${payloadTag}`;
}
