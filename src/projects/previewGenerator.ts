import { HERO_FX_INLINE_SCRIPT, parseHexToRgb } from './heroFxScript';
import {
  getEffectiveProfessionLabel,
  sanitizeProjectBriefing,
  type ProjectBriefingInput,
} from './projectBriefing';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/assets/')) return trimmed;
  return '';
}

function formatWaLink(whatsappNumber: string, prefill: string): string {
  const digits = whatsappNumber.replace(/\D/g, '');
  if (digits.length < 8) return '#contato';
  const withCountry = digits.startsWith('55') ? digits : `55${digits}`;
  const msg = encodeURIComponent(prefill || 'Olá! Vim pelo seu site.');
  return `https://wa.me/${withCountry}?text=${msg}`;
}

export function buildClientPreviewHtml(rawBriefing: ProjectBriefingInput): string {
  const b = sanitizeProjectBriefing(rawBriefing);
  const profLabel = getEffectiveProfessionLabel(b);
  const isDark = b.initialColorMode !== 'light';
  const isSerif = b.fontStyle === 'editorial_serif';

  const bgMain = isDark ? '#0B1120' : '#F8FAFC';
  const bgSurface = isDark ? '#131C31' : '#FFFFFF';
  const bgSubtle = isDark ? '#1A2540' : '#F1F5F9';
  const textMain = isDark ? '#F1F5F9' : '#0F172A';
  const textMuted = isDark ? '#94A3B8' : '#475569';
  const borderCol = isDark ? 'rgba(148,163,184,0.18)' : 'rgba(15,23,42,0.1)';

  const brandName = escapeHtml(b.displayName || profLabel);
  const shortBrand = escapeHtml(b.shortBrand || b.displayName || profLabel);
  const specialty = escapeHtml(b.specialtyHeadline || profLabel);
  const council = escapeHtml(b.councilCode || '');
  const cityState = escapeHtml(b.cityState || 'Atendimento regional');
  const heroTitle = escapeHtml(
    b.heroTitle || `${b.displayName || profLabel} — Atendimento especializado`,
  );
  const heroSubtitle = escapeHtml(
    b.heroSubtitle ||
      'Atendimento técnico e personalizado com transparência, ética e agilidade no contato.',
  );

  const waHref = formatWaLink(b.whatsappNumber, b.whatsappPrefill);
  const safePhotoUrl = sanitizeSafeUrl(b.photoUrl);
  const emblemAsset =
    b.professionKey !== 'outro' ? `/assets/prof/${b.professionKey}.jpg` : '';
  const emblemOpacityDecimal = Math.max(0, Math.min(1, b.emblemOpacity / 100)).toFixed(2);
  const accentRgb = parseHexToRgb(b.accentColorHex, [3, 105, 161]);
  const accentRgbTriplet = accentRgb.join(',');
  const heroHaloColor = `rgba(${accentRgb[0]},${accentRgb[1]},${accentRgb[2]},${isDark ? '0.22' : '0.14'})`;
  const heroGridColor = `rgba(${accentRgb[0]},${accentRgb[1]},${accentRgb[2]},${isDark ? '0.09' : '0.06'})`;
  const fallbackEmblemSvg = `<svg viewBox="0 0 240 240" width="240" height="240" fill="none" xmlns="http://www.w3.org/2000/svg"><circle cx="120" cy="120" r="88" stroke="${b.accentColorHex}" stroke-width="2" stroke-opacity="0.55"/><circle cx="120" cy="120" r="60" stroke="${b.accentColorHex}" stroke-width="1.5" stroke-dasharray="6 6" stroke-opacity="0.65"/><path d="M120 44L178 120L120 196L62 120L120 44Z" stroke="${b.accentColorHex}" stroke-width="2.2" stroke-opacity="0.8"/><circle cx="120" cy="120" r="14" fill="${b.accentColorHex}" fill-opacity="0.45"/></svg>`;

  const statsHtml = (
    b.statIndicators.length > 0
      ? b.statIndicators
      : [
          { value: '100%', label: 'atendimento personalizado' },
          { value: 'Direto', label: 'contato ágil pelo WhatsApp' },
          { value: 'Ético', label: 'compromisso profissional' },
        ]
  )
    .map(
      (s) => `
      <div class="stat">
        <strong>${escapeHtml(s.value)}</strong>
        <span>${escapeHtml(s.label)}</span>
      </div>`,
    )
    .join('');

  const highlightsHtml = (
    b.aboutHighlights.length > 0
      ? b.aboutHighlights
      : ['Atendimento claro e objetivo desde o primeiro contato']
  )
    .map((h) => `<li>${escapeHtml(h)}</li>`)
    .join('');

  const servicesHtml = (
    b.services.length > 0
      ? b.services
      : [
          {
            icon: 'doc',
            title: 'Atendimento Especializado',
            description: 'Soluções sob medida de acordo com sua demanda.',
          },
        ]
  )
    .map(
      (sv, idx) => `
      <article class="card">
        <span class="card-num">0${idx + 1}.</span>
        <h3>${escapeHtml(sv.title || 'Serviço')}</h3>
        <p>${escapeHtml(sv.description || '')}</p>
      </article>`,
    )
    .join('');

  const stepsHtml = (
    b.steps.length > 0
      ? b.steps
      : [
          { title: 'Contato inicial', description: 'Você envia sua demanda pelo canal direto.' },
          { title: 'Alinhamento', description: 'Analisamos o caso e combinamos o próximo passo.' },
          { title: 'Execução', description: 'Acompanhamento transparente até a entrega.' },
        ]
  )
    .map(
      (st, idx) => `
      <div class="step">
        <span class="step-idx">${idx + 1}</span>
        <div>
          <h4>${escapeHtml(st.title || `Etapa ${idx + 1}`)}</h4>
          <p>${escapeHtml(st.description || '')}</p>
        </div>
      </div>`,
    )
    .join('');

  const proofHtml =
    b.proofSectionMode === 'depoimentos' && b.testimonials.length > 0
      ? `
      <section class="section" id="depoimentos">
        <div class="container">
          <p class="eyebrow">Experiência de clientes</p>
          <h2>Relatos de quem já foi atendido</h2>
          <div class="grid-3">
            ${b.testimonials
              .map(
                (t) => `
              <article class="card">
                <p class="quote">"${escapeHtml(t.quote)}"</p>
                <div class="meta-line">
                  <strong>${escapeHtml(t.author)}</strong>
                  <span>· ${escapeHtml(t.context)}</span>
                </div>
              </article>`,
              )
              .join('')}
          </div>
        </div>
      </section>`
      : `
      <section class="section" id="etica">
        <div class="container">
          <p class="eyebrow">Compromisso profissional</p>
          <h2>${escapeHtml(b.ethicalBlockTitle || 'Pilares do Atendimento')}</h2>
          <div class="grid-3">
            ${(b.ethicalItems.length > 0
              ? b.ethicalItems
              : [
                  'Atendimento transparente, sigiloso e alinhado às diretrizes do conselho profissional.',
                ]
            )
              .map(
                (item, idx) => `
              <article class="card">
                <span class="card-num">0${idx + 1}.</span>
                <p>${escapeHtml(item)}</p>
              </article>`,
              )
              .join('')}
          </div>
        </div>
      </section>`;

  const faqHtml = (
    b.faqs.length > 0
      ? b.faqs
      : [
          {
            question: 'Como agendar o primeiro atendimento?',
            answer: 'Clique no botão de contato para enviar sua mensagem diretamente.',
          },
        ]
  )
    .map(
      (f) => `
      <details class="faq-item">
        <summary>${escapeHtml(f.question)}</summary>
        <p>${escapeHtml(f.answer)}</p>
      </details>`,
    )
    .join('');

  const addressDisplay = b.hideExactAddress
    ? cityState
    : escapeHtml(b.fullAddress || b.cityState || 'Atendimento online e presencial');

  return `<!DOCTYPE html>
<html lang="pt-BR" data-color-mode="${isDark ? 'dark' : 'light'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${brandName} — ${specialty}</title>
  <style>
    :root {
      --ac: ${b.accentColorHex};
      --bg: ${bgMain};
      --sf: ${bgSurface};
      --sb: ${bgSubtle};
      --tx: ${textMain};
      --mt: ${textMuted};
      --bd: ${borderCol};
      --hb1: ${heroHaloColor};
      --hb2: ${isDark ? 'rgba(56,189,248,0.12)' : 'rgba(56,189,248,0.08)'};
      --pc: ${heroGridColor};
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--tx);
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
      line-height: 1.6;
      -webkit-font-smoothing: antialiased;
    }
    .container { max-width: 1040px; margin: 0 auto; padding: 0 20px; }
    header {
      position: sticky; top: 0; z-index: 20;
      background: ${isDark ? 'rgba(11,17,32,0.9)' : 'rgba(248,250,252,0.92)'};
      backdrop-filter: blur(8px);
      border-bottom: 1px solid var(--bd);
    }
    .nav {
      display: flex; align-items: center; justify-content: space-between; gap: 20px;
      height: 64px;
    }
    .brand {
      font-family: ${isSerif ? "'Fraunces', Georgia, serif" : "'Plus Jakarta Sans', sans-serif"};
      font-weight: 700; font-size: 1.05rem; color: var(--tx); text-decoration: none;
      white-space: nowrap;
    }
    .nav-links { display: flex; gap: 18px; font-size: 0.875rem; color: var(--mt); }
    .nav-links a { color: inherit; text-decoration: none; white-space: nowrap; }
    .nav-links a:hover { color: var(--tx); }
    .btn {
      display: inline-flex; align-items: center; justify-content: center;
      padding: 10px 18px; border-radius: 10px; font-weight: 600; font-size: 0.875rem;
      text-decoration: none; border: 1px solid transparent; cursor: pointer;
    }
    .btn-primary { background: var(--ac); color: #fff; }
    .btn-secondary { background: var(--sf); color: var(--tx); border-color: var(--bd); }
    .hero {
      position: relative; overflow: hidden; padding: 64px 0 56px;
      border-bottom: 1px solid var(--bd);
    }
    .hero-backdrop {
      position: absolute; inset: -12%; pointer-events: none; z-index: 0;
      background-image:
        radial-gradient(circle at 18% 20%, var(--hb1) 0%, transparent 52%),
        radial-gradient(circle at 82% 76%, var(--hb2) 0%, transparent 54%),
        linear-gradient(to right, var(--pc) 1px, transparent 1px),
        linear-gradient(to bottom, var(--pc) 1px, transparent 1px);
      background-size: 100% 100%, 100% 100%, 36px 36px, 36px 36px;
    }
    .hero[data-fx="aurora"] .hero-backdrop {
      background-image:
        radial-gradient(circle at 20% 25%, var(--hb1) 0%, transparent 55%),
        radial-gradient(circle at 80% 75%, var(--hb2) 0%, transparent 55%);
    }
    .hero[data-fx="grade3d"] .hero-backdrop {
      background-image: radial-gradient(circle at 50% 25%, var(--hb1) 0%, transparent 60%);
    }
    .hero[data-fx="constelacao"] .hero-backdrop { opacity: 0.78; }
    .hero-emblem {
      position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
      width: clamp(260px, 42vw, 440px); aspect-ratio: 1/1;
      display: flex; align-items: center; justify-content: center;
      pointer-events: none; z-index: 1;
      opacity: ${b.showHeroEmblem ? emblemOpacityDecimal : '0'};
    }
    .hero-emblem:before {
      content: ""; position: absolute; inset: -14%; border-radius: 999px;
      background: radial-gradient(circle, var(--hb1) 0%, transparent 68%);
      opacity: 0.85;
    }
    .hero-emblem img, .hero-emblem svg {
      width: 100%; height: 100%; border-radius: 999px; object-fit: cover;
      filter: saturate(1.12) contrast(1.06);
      mask-image: radial-gradient(circle at 50% 50%, #000 38%, rgba(0, 0, 0, 0.72) 58%, transparent 78%);
      -webkit-mask-image: radial-gradient(circle at 50% 50%, #000 38%, rgba(0, 0, 0, 0.72) 58%, transparent 78%);
    }
    html[data-color-mode="dark"] .hero-emblem img,
    html[data-color-mode="dark"] .hero-emblem svg { mix-blend-mode: screen; }
    .hero-fx {
      position: absolute; inset: 0; width: 100%; height: 100%;
      pointer-events: none; z-index: 1;
    }
    .hero-inner { position: relative; z-index: 2; max-width: 720px; }
    .eyebrow {
      margin: 0 0 10px; font-size: 0.78rem; font-weight: 700;
      color: ${isDark ? '#7DD3FC' : 'var(--ac)'}; letter-spacing: 0.04em;
    }
    h1 {
      margin: 0 0 16px;
      font-family: ${isSerif ? "'Fraunces', Georgia, serif" : "'Plus Jakarta Sans', sans-serif"};
      font-size: clamp(1.85rem, 4vw, 2.75rem); line-height: 1.15;
    }
    h2 {
      margin: 0 0 14px;
      font-family: ${isSerif ? "'Fraunces', Georgia, serif" : "'Plus Jakarta Sans', sans-serif"};
      font-size: clamp(1.4rem, 2.6vw, 1.9rem); line-height: 1.25;
    }
    .lead { margin: 0 0 24px; color: var(--mt); font-size: 1.02rem; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 32px; }
    .stats {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px;
    }
    .stat {
      background: var(--sf); border: 1px solid var(--bd); border-radius: 12px; padding: 14px 16px;
    }
    .stat strong { display: block; font-size: 1.15rem; font-variant-numeric: tabular-nums; }
    .stat span { font-size: 0.8rem; color: var(--mt); }
    .section { padding: 52px 0; border-bottom: 1px solid var(--bd); }
    .about-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 28px; align-items: start; }
    .photo-box {
      background: var(--sf); border: 1px solid var(--bd); border-radius: 14px;
      padding: 20px; text-align: center; min-height: 220px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px;
    }
    .photo-box img { width: 100%; max-height: 280px; object-fit: cover; border-radius: 10px; }
    .highlights { margin: 16px 0 0; padding-left: 18px; color: var(--mt); }
    .highlights li { margin-bottom: 6px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; margin-top: 22px; }
    .card {
      background: var(--sf); border: 1px solid var(--bd); border-radius: 12px; padding: 18px;
    }
    .card h3 { margin: 6px 0 8px; font-size: 1rem; }
    .card p { margin: 0; font-size: 0.88rem; color: var(--mt); }
    .card-num { font-size: 0.75rem; font-weight: 700; color: ${isDark ? '#7DD3FC' : 'var(--ac)'}; }
    .steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 16px; margin-top: 22px; }
    .step {
      display: flex; gap: 12px; align-items: flex-start;
      background: var(--sf); border: 1px solid var(--bd); border-radius: 12px; padding: 16px;
    }
    .step-idx {
      width: 28px; height: 28px; border-radius: 8px; flex-shrink: 0;
      background: var(--ac); color: #fff; font-weight: 700; font-size: 0.85rem;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .step h4 { margin: 0 0 4px; font-size: 0.95rem; }
    .step p { margin: 0; font-size: 0.84rem; color: var(--mt); }
    .quote { font-style: italic; color: var(--tx) !important; margin-bottom: 10px !important; }
    .meta-line { font-size: 0.78rem; color: var(--mt); }
    .faq-list { display: grid; gap: 10px; margin-top: 20px; }
    .faq-item {
      background: var(--sf); border: 1px solid var(--bd); border-radius: 12px; padding: 14px 16px;
    }
    .faq-item summary { font-weight: 600; cursor: pointer; font-size: 0.94rem; }
    .faq-item p { margin: 10px 0 0; font-size: 0.88rem; color: var(--mt); }
    .contact-box {
      background: var(--sf); border: 1px solid var(--bd); border-radius: 14px; padding: 24px;
      display: grid; grid-template-columns: 1.2fr 1fr; gap: 20px; align-items: center;
    }
    footer { padding: 28px 0 36px; font-size: 0.8rem; color: var(--mt); }
    .footer-row { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; }
    .credit { font-size: 0.74rem; color: var(--mt); opacity: 0.85; }
    .credit a { color: inherit; }
    @media (max-width: 720px) {
      .nav-links { display: none; }
      .about-grid, .contact-box { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <div class="container nav">
      <a href="#inicio" class="brand">${shortBrand}</a>
      <nav class="nav-links" aria-label="Navegação">
        <a href="#sobre">Sobre</a>
        <a href="#servicos">Serviços</a>
        <a href="#como-funciona">Como funciona</a>
        <a href="#duvidas">Dúvidas</a>
      </nav>
      <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Agendar contato</a>
    </div>
  </header>

  <main>
    <section class="hero" id="inicio" data-fx="${b.heroFxMode}">
      <div class="hero-backdrop" aria-hidden="true"></div>
      ${
        b.showHeroEmblem
          ? emblemAsset
            ? `<div class="hero-emblem" id="hero-emblem" aria-hidden="true"><img src="${emblemAsset}" alt="" /></div>`
            : `<div class="hero-emblem" id="hero-emblem" aria-hidden="true">${fallbackEmblemSvg}</div>`
          : ''
      }
      <canvas class="hero-fx" id="hero-fx" data-fx="${b.heroFxMode}" data-accent-hex="${b.accentColorHex}" data-accent-rgb="${accentRgbTriplet}" aria-hidden="true"></canvas>
      <div class="container hero-inner">
        <p class="eyebrow">${specialty}${council ? ` · ${council}` : ''} · ${cityState}</p>
        <h1>${heroTitle}</h1>
        <p class="lead">${heroSubtitle}</p>
        <div class="hero-actions">
          <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Falar pelo WhatsApp</a>
          <a href="#servicos" class="btn btn-secondary">Ver serviços</a>
        </div>
        <div class="stats">${statsHtml}</div>
      </div>
    </section>

    <section class="section" id="sobre">
      <div class="container about-grid">
        <div>
          <p class="eyebrow">Sobre</p>
          <h2>${escapeHtml(b.aboutTitle || `Sobre ${b.displayName || profLabel}`)}</h2>
          <p style="color:var(--mt)">${escapeHtml(b.aboutBio || '')}</p>
          <ul class="highlights">${highlightsHtml}</ul>
        </div>
        <div class="photo-box">
          ${
            safePhotoUrl
              ? `<img src="${escapeHtml(safePhotoUrl)}" alt="Foto profissional de ${brandName}" />`
              : `<strong>Foto Profissional</strong><span style="font-size:0.82rem;color:var(--mt)">Espaço reservado para foto do profissional ou escritório (${escapeHtml(cityState)}).</span>`
          }
        </div>
      </div>
    </section>

    <section class="section" id="servicos">
      <div class="container">
        <p class="eyebrow">Áreas de atuação</p>
        <h2>Como posso ajudar</h2>
        <p style="color:var(--mt)">${escapeHtml(b.servicesIntro || '')}</p>
        <div class="grid-3">${servicesHtml}</div>
      </div>
    </section>

    <section class="section" id="como-funciona">
      <div class="container">
        <p class="eyebrow">Processo</p>
        <h2>Como funciona o atendimento</h2>
        <div class="steps">${stepsHtml}</div>
      </div>
    </section>

    ${proofHtml}

    <section class="section" id="duvidas">
      <div class="container">
        <p class="eyebrow">Perguntas comuns</p>
        <h2>Dúvidas frequentes</h2>
        <div class="faq-list">${faqHtml}</div>
      </div>
    </section>

    <section class="section" id="contato">
      <div class="container">
        <div class="contact-box">
          <div>
            <p class="eyebrow">Contato direto</p>
            <h2>Vamos conversar sobre a sua demanda</h2>
            <p style="color:var(--mt);margin:0 0 12px">${addressDisplay}</p>
            <p style="color:var(--mt);margin:0;font-size:0.86rem">
              ${escapeHtml(b.serviceHours || 'Horário comercial')}
              ${b.contactEmail ? ` · ${escapeHtml(b.contactEmail)}` : ''}
              ${b.phoneNumber ? ` · ${escapeHtml(b.phoneNumber)}` : ''}
            </p>
          </div>
          <div style="display:flex;flex-direction:column;gap:10px">
            <a href="${waHref}" target="_blank" rel="noopener noreferrer" class="btn btn-primary">Enviar mensagem no WhatsApp</a>
            ${
              b.contactEmail
                ? `<a href="mailto:${escapeHtml(b.contactEmail)}" class="btn btn-secondary">Enviar e-mail</a>`
                : ''
            }
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer>
    <div class="container footer-row">
      <span>${brandName}${council ? ` · ${council}` : ''} · ${cityState}</span>
      ${
        b.acceptFooterCredit
          ? `<span class="credit">Desenvolvido por <a href="https://seusiteprofissional.ai.studio/" target="_blank" rel="noopener noreferrer">Paulo Cesar Pedroso</a></span>`
          : ''
      }
    </div>
  </footer>
  <script>${HERO_FX_INLINE_SCRIPT}</script>
</body>
</html>`;
}

const SRCDOC_ANCHOR_GUARD_SCRIPT = `<script>
(function(){
  if (window.__srcDocAnchorGuard) return;
  window.__srcDocAnchorGuard = true;
  function getHeaderOffset() {
    var hdr = document.querySelector('header, .site-header');
    if (!hdr) return 0;
    var pos = getComputedStyle(hdr).position;
    return (pos === 'sticky' || pos === 'fixed') ? Math.ceil(hdr.getBoundingClientRect().height) : 0;
  }
  function setActiveNav(id) {
    var links = document.querySelectorAll('header nav a[href^="#"], .site-nav a[href^="#"]');
    if (!links.length) return;
    links.forEach(function(a) {
      var href = (a.getAttribute('href') || '').trim();
      a.classList.toggle('is-active', href === '#' + id);
    });
  }
  document.addEventListener('click', function(e) {
    if (e.defaultPrevented) return;
    var target = e.target && e.target.closest ? e.target.closest('a[href]') : null;
    if (!target) return;
    var rawHref = (target.getAttribute('href') || '').trim();
    if (!rawHref) return;
    var hash = '';
    if (rawHref.charAt(0) === '#') {
      hash = rawHref;
    } else if (rawHref.indexOf('about:srcdoc#') === 0) {
      hash = rawHref.slice('about:srcdoc'.length);
    } else {
      return;
    }
    e.preventDefault();
    var id = hash.slice(1);
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!id || id === 'top') {
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      return;
    }
    var el = document.getElementById(id);
    if (!el) return;
    var offset = getHeaderOffset();
    var top = Math.max(0, Math.ceil(el.getBoundingClientRect().top + window.scrollY - offset));
    window.scrollTo({ top: top, behavior: reduced ? 'auto' : 'smooth' });
    setActiveNav(id);
  }, false);
})();
</script>`;

function normalizeSafeBaseOrigin(baseOrigin?: string): string {
  if (!baseOrigin || typeof baseOrigin !== 'string') return '';
  const trimmed = baseOrigin.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(trimmed)) return '';
  return trimmed;
}

export function prepareSrcDocHtml(html: string, baseOrigin?: string): string {
  if (!html || !html.trim()) return '';
  let out = html;
  const safeOrigin = normalizeSafeBaseOrigin(baseOrigin);
  if (safeOrigin) {
    out = out.replace(/(src|href)=(["'])\/assets\//gi, `$1=$2${safeOrigin}/assets/`);
    if (!out.includes('id="am-base-origin-script"')) {
      const originScript = `<script id="am-base-origin-script">window.__amBaseOrigin=${JSON.stringify(safeOrigin)};</script>`;
      if (/<head\b[^>]*>/i.test(out)) {
        out = out.replace(/<head\b[^>]*>/i, (m) => `${m}\n${originScript}`);
      } else {
        out = `${originScript}\n${out}`;
      }
    }
  }
  if (out.includes('__srcDocAnchorGuard')) return out;
  if (/<\/body>/i.test(out)) {
    return out.replace(/<\/body>/i, () => `${SRCDOC_ANCHOR_GUARD_SCRIPT}\n</body>`);
  }
  return `${out}\n${SRCDOC_ANCHOR_GUARD_SCRIPT}`;
}
