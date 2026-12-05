import { buildDeterministicReferralCode } from '../referrals/referralEngine.ts';
import {
  buildMasterReferralUrl,
  buildTelegramReferralHref,
  buildWhatsappReferralHref,
  CANONICAL_MASTER_ORIGIN,
  normalizeReferralCode,
} from '../referrals/referralStorage.ts';
import { escapeHtml, escapeScriptJson } from './htmlUtils.ts';

export interface ResolveSiteReferralCodeInput {
  partnerReferralCode?: unknown;
  ownerUid?: unknown;
  ownerName?: unknown;
  displayName?: unknown;
  shortBrand?: unknown;
  requestCode?: unknown;
  stagingSlug?: unknown;
}

export function resolveSiteReferralCode(
  briefing: ResolveSiteReferralCodeInput | null | undefined,
  explicitCode?: unknown,
): string {
  const explicit = normalizeReferralCode(explicitCode);
  if (explicit) return explicit;

  const stored = normalizeReferralCode(briefing?.partnerReferralCode);
  if (stored) return stored;

  const ownerUid = typeof briefing?.ownerUid === 'string' ? briefing.ownerUid.trim() : '';
  const nameSeed =
    (typeof briefing?.ownerName === 'string' && briefing.ownerName.trim()) ||
    (typeof briefing?.displayName === 'string' && briefing.displayName.trim()) ||
    (typeof briefing?.shortBrand === 'string' && briefing.shortBrand.trim()) ||
    'PARCEIRO';

  if (ownerUid) {
    return buildDeterministicReferralCode(nameSeed, ownerUid, 0);
  }

  const fromReq = normalizeReferralCode(briefing?.requestCode);
  if (fromReq) return fromReq;

  const fromSlug = normalizeReferralCode(
    typeof briefing?.stagingSlug === 'string' ? briefing.stagingSlug.replace(/-/g, '') : '',
  );
  if (fromSlug) return fromSlug.slice(0, 12);

  return 'MARCELO1';
}

export interface ClientPartnerWidgetOptions {
  referralCode: string;
  ownerDisplayName?: string;
  masterOrigin?: string;
}

function normalizeMasterOrigin(rawOrigin?: string): string {
  const clean = (rawOrigin || CANONICAL_MASTER_ORIGIN).trim().replace(/\/+$/, '');
  if (/^https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?$/.test(clean)) {
    return clean;
  }
  return CANONICAL_MASTER_ORIGIN;
}

export function buildClientPartnerTriggerMarkup(): string {
  return `<!-- am-partner-trigger:start --><div id="am-partner-footer-bar" class="am-partner-footer-bar"><button type="button" id="am-partner-open-btn" class="am-partner-trigger">Programa de Indicação · Indique e ganhe</button></div><!-- am-partner-trigger:end -->`;
}

export function buildClientPartnerWidgetMarkup(options: ClientPartnerWidgetOptions): string {
  const referralCode = normalizeReferralCode(options.referralCode) || 'MARCELO1';
  const ownerDisplayName = (options.ownerDisplayName || '').trim() || 'Parceiro';
  const masterOrigin = normalizeMasterOrigin(options.masterOrigin);

  const shareUrl = buildMasterReferralUrl(referralCode, masterOrigin);
  const waDesktopHref = buildWhatsappReferralHref(referralCode, ownerDisplayName, masterOrigin, false);
  const waMobileHref = buildWhatsappReferralHref(referralCode, ownerDisplayName, masterOrigin, true);
  const telegramHref = buildTelegramReferralHref(referralCode, ownerDisplayName, masterOrigin);
  const portalUrl = `${masterOrigin}/parceiro?siteCode=${encodeURIComponent(referralCode)}`;

  const runtimeConfig = {
    code: referralCode,
    ownerDisplayName,
    masterOrigin,
    shareUrl,
    waDesktopHref,
    waMobileHref,
    telegramHref,
    portalUrl,
  };

  return `<!-- am-partner-widget:start -->
<style id="am-partner-widget-style">
  .am-partner-footer-bar {
    margin-top: .55rem;
    display: flex;
    justify-content: center;
    align-items: center;
    gap: .5rem;
    flex-wrap: wrap;
  }
  .am-partner-trigger {
    appearance: none;
    background: transparent;
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.25));
    color: var(--tm, var(--mt, #94a3b8));
    font-size: .74rem;
    font-weight: 600;
    padding: .3rem .68rem;
    border-radius: 999px;
    cursor: pointer;
    transition: border-color .2s, color .2s, background-color .2s;
  }
  .am-partner-trigger:hover {
    border-color: var(--ac, #38bdf8);
    color: var(--text, var(--tx, #f8fafc));
    background: var(--as, rgba(56, 189, 248, 0.1));
  }
  #am-partner-backdrop {
    position: fixed;
    inset: 0;
    z-index: 120;
    background: rgba(2, 6, 23, 0.78);
    backdrop-filter: blur(4px);
    display: none;
    align-items: flex-end;
    justify-content: center;
    padding: 0;
  }
  #am-partner-backdrop.is-open {
    display: flex;
  }
  @media (min-width: 640px) {
    #am-partner-backdrop {
      align-items: center;
      padding: 1rem;
    }
  }
  #am-partner-modal {
    width: 100%;
    max-width: 44rem;
    max-height: 92svh;
    overflow-y: auto;
    background: var(--sf, #131c31);
    color: var(--text, var(--tx, #f1f5f9));
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.22));
    border-radius: 1rem 1rem 0 0;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    padding: 1.15rem;
    display: grid;
    gap: .9rem;
    text-align: left;
  }
  @media (min-width: 640px) {
    #am-partner-modal {
      border-radius: 1rem;
      padding: 1.35rem;
    }
  }
  .am-partner-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: .75rem;
    border-bottom: 1px solid var(--bd, rgba(148, 163, 184, 0.18));
    padding-bottom: .75rem;
  }
  .am-partner-eyebrow {
    font-size: .7rem;
    font-weight: 700;
    letter-spacing: .06em;
    text-transform: uppercase;
    color: #10b981;
    margin: 0 0 .2rem;
  }
  .am-partner-title {
    margin: 0;
    font-size: 1.02rem;
    font-weight: 700;
    line-height: 1.25;
  }
  .am-partner-close {
    appearance: none;
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.25));
    background: transparent;
    color: inherit;
    border-radius: .5rem;
    min-width: 34px;
    min-height: 34px;
    font-size: 1rem;
    font-weight: 700;
    cursor: pointer;
  }
  .am-partner-box {
    border: 1px solid rgba(16, 185, 129, 0.35);
    background: rgba(16, 185, 129, 0.08);
    border-radius: .75rem;
    padding: .9rem;
    display: grid;
    gap: .65rem;
  }
  .am-partner-code-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
    font-size: .8rem;
  }
  .am-partner-code-pill {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-weight: 700;
    font-size: .76rem;
    padding: .2rem .55rem;
    border-radius: .4rem;
    border: 1px solid rgba(16, 185, 129, 0.45);
    background: var(--bg, #0b1120);
    color: #34d399;
  }
  .am-partner-url-row {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
  }
  #am-partner-share-url {
    flex: 1 1 13rem;
    min-width: 0;
    padding: .5rem .7rem;
    border-radius: .5rem;
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.25));
    background: var(--bg, #0b1120);
    color: inherit;
    font-size: .76rem;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  .am-partner-actions {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
  }
  .am-pbtn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: .4rem;
    padding: .56rem .88rem;
    border-radius: .55rem;
    font-size: .78rem;
    font-weight: 700;
    text-decoration: none;
    border: 1px solid transparent;
    cursor: pointer;
  }
  .am-pbtn-wa { background: #128c7e; color: #ffffff; }
  .am-pbtn-tg { background: #0284c7; color: #ffffff; }
  .am-pbtn-copy {
    background: var(--bg, #0b1120);
    color: inherit;
    border-color: var(--bd, rgba(148, 163, 184, 0.3));
  }
  .am-pbtn-copy.is-copied {
    background: #059669;
    color: #ffffff;
    border-color: #10b981;
  }
  .am-partner-portal-box {
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.22));
    background: var(--bg, #0b1120);
    border-radius: .75rem;
    padding: .85rem;
    display: grid;
    gap: .65rem;
  }
  .am-partner-portal-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
  }
  #am-partner-portal-iframe {
    width: 100%;
    height: 430px;
    border: 1px solid var(--bd, rgba(148, 163, 184, 0.2));
    border-radius: .6rem;
    background: #020617;
    display: none;
  }
  #am-partner-portal-iframe.is-loaded {
    display: block;
  }
  .am-partner-note {
    margin: 0;
    font-size: .76rem;
    line-height: 1.45;
    color: var(--tm, var(--mt, #94a3b8));
  }
</style>
<div id="am-partner-backdrop" role="dialog" aria-modal="true" aria-labelledby="am-partner-modal-title" hidden>
  <div id="am-partner-modal">
    <div class="am-partner-head">
      <div>
        <p class="am-partner-eyebrow">Aplicação Mestre · Área do Titular</p>
        <h2 id="am-partner-modal-title" class="am-partner-title">Programa de Indicação</h2>
      </div>
      <button type="button" id="am-partner-close-btn" class="am-partner-close" aria-label="Fechar painel de indicações">✕</button>
    </div>

    <div class="am-partner-box">
      <div class="am-partner-code-row">
        <strong>Indique colegas e acumule até 6 meses grátis + 10% com o tanque cheio</strong>
        <span id="am-partner-code-badge" class="am-partner-code-pill">${escapeHtml(referralCode)}</span>
      </div>
      <div class="am-partner-url-row">
        <input id="am-partner-share-url" type="text" readonly value="${escapeHtml(shareUrl)}" aria-label="Link exclusivo de indicação na Aplicação Mestre" />
        <button type="button" id="am-partner-copy-btn" class="am-pbtn am-pbtn-copy">Copiar link</button>
      </div>
      <div class="am-partner-actions">
        <a id="am-partner-wa-btn" href="${escapeHtml(waDesktopHref)}" target="_blank" rel="noopener noreferrer" class="am-pbtn am-pbtn-wa">Indicar pelo WhatsApp</a>
        <a id="am-partner-tg-btn" href="${escapeHtml(telegramHref)}" target="_blank" rel="noopener noreferrer" class="am-pbtn am-pbtn-tg">Indicar pelo Telegram</a>
        <button type="button" id="am-partner-native-btn" class="am-pbtn am-pbtn-copy" style="display:none">Outros apps</button>
      </div>
      <p class="am-partner-note">Seu indicado recebe condição especial no primeiro site, o código é salvo automaticamente e o controle permanece 100% centralizado na Aplicação Mestre.</p>
    </div>

    <div class="am-partner-portal-box">
      <div class="am-partner-portal-head">
        <div>
          <strong style="font-size:.84rem;display:block">Acompanhar seus meses grátis e indicados ao vivo</strong>
          <span class="am-partner-note">Consulta segura conectada à Aplicação Mestre sem sair do seu site.</span>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:.45rem">
          <button type="button" id="am-partner-portal-toggle-btn" class="am-pbtn am-pbtn-copy">Abrir medidor ao vivo</button>
          <a id="am-partner-portal-external" href="${escapeHtml(portalUrl)}" target="_blank" rel="noopener noreferrer" class="am-pbtn am-pbtn-copy">Abrir em nova aba</a>
        </div>
      </div>
      <iframe id="am-partner-portal-iframe" title="Portal de Indicações — Aplicação Mestre" loading="lazy"></iframe>
    </div>
  </div>
</div>
<script>
(function(){
  var cfg = ${escapeScriptJson(runtimeConfig)};
  if (!cfg || !cfg.code) return;

  var backdrop = document.getElementById('am-partner-backdrop');
  var openBtn = document.getElementById('am-partner-open-btn');
  var closeBtn = document.getElementById('am-partner-close-btn');
  var urlInput = document.getElementById('am-partner-share-url');
  var copyBtn = document.getElementById('am-partner-copy-btn');
  var waBtn = document.getElementById('am-partner-wa-btn');
  var tgBtn = document.getElementById('am-partner-tg-btn');
  var nativeBtn = document.getElementById('am-partner-native-btn');
  var portalToggleBtn = document.getElementById('am-partner-portal-toggle-btn');
  var portalIframe = document.getElementById('am-partner-portal-iframe');
  var portalExt = document.getElementById('am-partner-portal-external');

  if (!openBtn) {
    var footerTarget = document.querySelector('.site-footer .container, footer .container, footer');
    if (footerTarget) {
      var bar = document.createElement('div');
      bar.id = 'am-partner-footer-bar';
      bar.className = 'am-partner-footer-bar';
      openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.id = 'am-partner-open-btn';
      openBtn.className = 'am-partner-trigger';
      openBtn.textContent = 'Programa de Indicação · Indique e ganhe';
      bar.appendChild(openBtn);
      footerTarget.appendChild(bar);
    }
  }

  var isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || '');
  if (waBtn) waBtn.setAttribute('href', isMobile ? cfg.waMobileHref : cfg.waDesktopHref);
  if (tgBtn && cfg.telegramHref) tgBtn.setAttribute('href', cfg.telegramHref);
  if (portalExt && cfg.portalUrl) portalExt.setAttribute('href', cfg.portalUrl);
  if (urlInput && cfg.shareUrl) urlInput.value = cfg.shareUrl;
  if (nativeBtn && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    nativeBtn.style.display = 'inline-flex';
    nativeBtn.addEventListener('click', function(){
      try {
        navigator.share({
          title: 'Indicação de Site Profissional',
          url: cfg.shareUrl
        });
      } catch (e) {}
    });
  }

  function loadPortalFrame() {
    if (!portalIframe || !cfg.portalUrl) return;
    if (portalIframe.getAttribute('src') !== cfg.portalUrl) {
      portalIframe.setAttribute('src', cfg.portalUrl);
    }
    portalIframe.classList.add('is-loaded');
    if (portalToggleBtn) portalToggleBtn.textContent = 'Ocultar medidor ao vivo';
  }

  function openModal() {
    if (!backdrop) return;
    backdrop.removeAttribute('hidden');
    backdrop.classList.add('is-open');
  }

  function closeModal() {
    if (!backdrop) return;
    backdrop.classList.remove('is-open');
    backdrop.setAttribute('hidden', '');
  }

  if (openBtn) {
    openBtn.addEventListener('click', openModal);
  }
  if (closeBtn) {
    closeBtn.addEventListener('click', closeModal);
  }
  if (backdrop) {
    backdrop.addEventListener('click', function(e){
      if (e.target === backdrop) closeModal();
    });
  }
  document.addEventListener('keydown', function(e){
    if (e.key === 'Escape' && backdrop && backdrop.classList.contains('is-open')) {
      closeModal();
    }
  });

  if (copyBtn && urlInput) {
    copyBtn.addEventListener('click', function(){
      var val = cfg.shareUrl || urlInput.value;
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(val).then(function(){
          copyBtn.classList.add('is-copied');
          copyBtn.textContent = 'Link copiado!';
          setTimeout(function(){
            copyBtn.classList.remove('is-copied');
            copyBtn.textContent = 'Copiar link';
          }, 2200);
        }).catch(function(){
          urlInput.focus();
          urlInput.select();
        });
      } else {
        urlInput.focus();
        urlInput.select();
      }
    });
  }

  if (portalToggleBtn && portalIframe) {
    portalToggleBtn.addEventListener('click', function(){
      if (portalIframe.classList.contains('is-loaded')) {
        portalIframe.classList.remove('is-loaded');
        portalToggleBtn.textContent = 'Abrir medidor ao vivo';
      } else {
        loadPortalFrame();
      }
    });
  }
})();
</script>
<!-- am-partner-widget:end -->`;
}

export function injectClientPartnerWidget(
  rawHtml: string,
  options: ClientPartnerWidgetOptions,
): string {
  if (!rawHtml) return rawHtml;

  let html = rawHtml
    .replace(/<!-- am-partner-trigger:start -->[\s\S]*?<!-- am-partner-trigger:end -->\s*/gi, '')
    .replace(/<!-- am-partner-widget:start -->[\s\S]*?<!-- am-partner-widget:end -->\s*/gi, '');

  const triggerMarkup = buildClientPartnerTriggerMarkup();
  const widgetMarkup = buildClientPartnerWidgetMarkup(options);

  if (/<\/footer>/i.test(html)) {
    html = html.replace(/<\/footer>/i, () => `  ${triggerMarkup}\n  </footer>`);
  }

  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `${widgetMarkup}\n</body>`);
  }
  return `${html}\n${widgetMarkup}`;
}
