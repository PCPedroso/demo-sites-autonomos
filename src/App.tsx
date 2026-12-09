import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { PackageInterest } from './analytics/metrics';
import {
  initTelemetryBridge,
  type DirectContactOpenOptions,
  type ProjectRequestOpenOptions,
  type SettingsOpenOptions,
  type SettingsTabKey,
} from './analytics/telemetry';
import { AdminPortal } from './components/AdminPortal';
import { DirectContactWidget } from './components/DirectContactWidget';
import { PartnerPortalEmbed } from './components/PartnerPortalEmbed';
import { ProjectRequestModal } from './components/ProjectRequestModal';
import { VisitorSettingsModal } from './components/VisitorSettingsModal';
import { VoiceCommandButton } from './components/voice/VoiceCommandButton';
import { normalizeVoiceText, type VoiceAction } from './voice/voiceCommands';
import {
  DEFAULT_VOICE_RUNTIME_CONFIG,
  type VoiceRuntimeConfig,
} from './voice/voiceRuntimeConfig';
import {
  bindReferralAttributionForUser,
  ensureUserReferralProfile,
  subscribeAuthState,
  subscribeVoiceRuntimeConfig,
  verifyAdminAuthorization,
} from './firebase/client';
import {
  captureReferralAttribution,
  extractReferralCodeFromSearch,
  isPartnerEmbedLocation,
  normalizeReferralCode,
  readStoredReferralAttribution,
} from './referrals/referralStorage';
import {
  applyVisitorPreferencesToSite,
  clearVisitorPreferences,
  DEFAULT_VISITOR_PREFERENCES,
  getActiveSiteColorMode,
  loadVisitorPreferences,
  normalizeVisitorPreferences,
  saveVisitorPreferences,
  syncAdminAccessBadge,
  syncVisitorAuthBadge,
  type ColorModePreference,
  type HeroFxMode,
  type VisitorPreferences,
} from './preferences/visitorPreferences';

function restorePublicUrl() {
  if (!window.history?.replaceState) return;
  const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
  const isGated = document.documentElement.classList.contains('is-gated');
  const activeProf = document.documentElement.getAttribute('data-theme');
  const targetHash = !isGated && activeProf ? `#${activeProf}` : '';
  window.history.replaceState(null, '', `${cleanPath}${targetHash}`);
}

function getHashKey(): string {
  return (window.location.hash || '').replace('#', '').toLowerCase();
}

function isReferralHash(hashKey: string): boolean {
  return hashKey === 'indicacao' || hashKey === 'indique' || hashKey === 'indicar';
}

function isPixHash(hashKey: string): boolean {
  return hashKey === 'pix' || hashKey === 'receber-pix' || hashKey === 'receber-por-pix';
}

function getInitialEmbedSiteCode(): string {
  const search = window.__visitMeta?.search || window.location.search || '';
  if (!search) return '';
  try {
    const params = new URLSearchParams(search);
    return normalizeReferralCode(params.get('siteCode') || params.get('ref') || '');
  } catch {
    return '';
  }
}

export default function App() {
  const [partnerEmbedMode, setPartnerEmbedMode] = useState<boolean>(() => isPartnerEmbedLocation());
  const [embedSiteCode] = useState<string>(() => getInitialEmbedSiteCode());
  const [adminOpen, setAdminOpen] = useState<boolean>(() => getHashKey() === 'admin');
  const [settingsInitialTab, setSettingsInitialTab] = useState<SettingsTabKey>(() => {
    const h = getHashKey();
    if (isReferralHash(h)) return 'referral';
    if (isPixHash(h)) return 'pix';
    return 'preferences';
  });
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() => {
    const h = getHashKey();
    return h === 'preferencias' || h === 'config' || isReferralHash(h) || isPixHash(h);
  });
  const [projectRequestOpen, setProjectRequestOpen] = useState<boolean>(() => {
    const h = getHashKey();
    return h === 'solicitar-site' || h === 'meu-projeto';
  });
  const [projectRequestOptions, setProjectRequestOptions] = useState<ProjectRequestOpenOptions>({});
  const [directContactOpen, setDirectContactOpen] = useState<boolean>(false);
  const [directContactOptions, setDirectContactOptions] = useState<DirectContactOpenOptions>({});

  const [visitorUser, setVisitorUser] = useState<User | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [preferences, setPreferences] = useState<VisitorPreferences>(() => ({
    ...DEFAULT_VISITOR_PREFERENCES,
    colorMode: getActiveSiteColorMode(),
  }));
  const [voiceRuntimeConfig, setVoiceRuntimeConfig] = useState<VoiceRuntimeConfig>(
    DEFAULT_VOICE_RUNTIME_CONFIG,
  );

  useEffect(() => {
    const unsubVoiceConfig = subscribeVoiceRuntimeConfig((cfg) => {
      setVoiceRuntimeConfig(cfg);
    });
    return () => {
      unsubVoiceConfig();
    };
  }, []);

  useEffect(() => {
    const metaCode = normalizeReferralCode(window.__visitMeta?.referralCode);
    const searchCode = metaCode || extractReferralCodeFromSearch(window.__visitMeta?.search || window.location.search || '');
    if (searchCode) {
      captureReferralAttribution(searchCode, { sourcePath: window.location.pathname });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let checkSeq = 0;

    const unsub = subscribeAuthState((nextUser) => {
      setVisitorUser(nextUser);
      setAuthChecking(false);
      checkSeq += 1;
      const currentSeq = checkSeq;

      if (nextUser) {
        const cached = loadVisitorPreferences(nextUser.uid);
        setPreferences(cached);
        applyVisitorPreferencesToSite(cached, {
          applyProfession: cached.defaultProfession !== 'ask',
          syncColor: true,
        });
        syncVisitorAuthBadge(true, nextUser.displayName || nextUser.email || undefined);
        syncAdminAccessBadge(false);
        void verifyAdminAuthorization(nextUser)
          .then((allowed) => {
            if (!cancelled && currentSeq === checkSeq) {
              syncAdminAccessBadge(allowed);
            }
          })
          .catch(() => {
            if (!cancelled && currentSeq === checkSeq) {
              syncAdminAccessBadge(false);
            }
          });
        const storedAttribution = readStoredReferralAttribution();
        void ensureUserReferralProfile(nextUser)
          .then(() => {
            if (!cancelled && currentSeq === checkSeq && storedAttribution?.code) {
              return bindReferralAttributionForUser({
                user: nextUser,
                rawCode: storedAttribution.code,
                source: 'url',
              });
            }
            return undefined;
          })
          .catch(() => {
            // Non-blocking background referral attribution sync
          });
      } else {
        const fallback = normalizeVisitorPreferences(null, getActiveSiteColorMode());
        setPreferences(fallback);
        applyVisitorPreferencesToSite(fallback, {
          applyProfession: false,
          syncColor: false,
        });
        syncVisitorAuthBadge(false);
        syncAdminAccessBadge(false);
      }
    });
    return () => {
      cancelled = true;
      unsub();
    };
  }, []);

  useEffect(() => {
    const onColorChanged = (event: Event) => {
      const detail = (event as CustomEvent<ColorModePreference>).detail;
      if (detail !== 'dark' && detail !== 'light') return;
      setPreferences((prev) => {
        if (prev.colorMode === detail) return prev;
        const next = { ...prev, colorMode: detail };
        if (visitorUser) {
          return saveVisitorPreferences(visitorUser.uid, next);
        }
        return next;
      });
    };

    const onHeroFxChanged = (event: Event) => {
      const detail = (event as CustomEvent<HeroFxMode>).detail;
      if (
        detail !== 'hibrido' &&
        detail !== 'constelacao' &&
        detail !== 'grade3d' &&
        detail !== 'aurora'
      ) {
        return;
      }
      setPreferences((prev) => {
        if (prev.heroFxMode === detail) return prev;
        const next = { ...prev, heroFxMode: detail };
        if (visitorUser) {
          return saveVisitorPreferences(visitorUser.uid, next);
        }
        return next;
      });
    };

    window.addEventListener('site-color-mode-changed', onColorChanged);
    window.addEventListener('site-hero-fx-changed', onHeroFxChanged);
    return () => {
      window.removeEventListener('site-color-mode-changed', onColorChanged);
      window.removeEventListener('site-hero-fx-changed', onHeroFxChanged);
    };
  }, [visitorUser]);

  const openAdmin = useCallback(() => {
    setDirectContactOpen(false);
    setSettingsOpen(false);
    setProjectRequestOpen(false);
    setAdminOpen(true);
    if (window.history?.replaceState) {
      const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      window.history.replaceState(null, '', `${cleanPath}#admin`);
    }
  }, []);

  const closeAdmin = useCallback(() => {
    setAdminOpen(false);
    restorePublicUrl();
  }, []);

  const openSettings = useCallback((options: SettingsOpenOptions = {}) => {
    const targetTab: SettingsTabKey =
      options.tab === 'referral' ? 'referral' : options.tab === 'pix' ? 'pix' : 'preferences';
    setDirectContactOpen(false);
    setAdminOpen(false);
    setProjectRequestOpen(false);
    setSettingsInitialTab(targetTab);
    setSettingsOpen(true);
    if (window.history?.replaceState) {
      const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      const hashTarget =
        targetTab === 'referral' ? '#indicacao' : targetTab === 'pix' ? '#pix' : '#preferencias';
      window.history.replaceState(null, '', `${cleanPath}${hashTarget}`);
    }
  }, []);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    restorePublicUrl();
  }, []);

  const openProjectRequest = useCallback((options: ProjectRequestOpenOptions = {}) => {
    const activeTheme = document.documentElement.getAttribute('data-theme') || undefined;
    setDirectContactOpen(false);
    setAdminOpen(false);
    setSettingsOpen(false);
    setProjectRequestOptions({
      profession: options.profession ?? activeTheme,
      packageInterest: options.packageInterest,
    });
    setProjectRequestOpen(true);
    if (window.history?.replaceState) {
      const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      window.history.replaceState(null, '', `${cleanPath}#solicitar-site`);
    }
  }, []);

  const closeProjectRequest = useCallback(() => {
    setProjectRequestOpen(false);
    restorePublicUrl();
  }, []);

  const openDirectContact = useCallback((options: DirectContactOpenOptions = {}) => {
    setSettingsOpen(false);
    setProjectRequestOpen(false);
    setDirectContactOptions({ ...options });
    setDirectContactOpen(true);
  }, []);

  const closeDirectContact = useCallback(() => {
    setDirectContactOpen(false);
  }, []);

  const handleUpdatePreferences = useCallback(
    (patch: Partial<VisitorPreferences>) => {
      setPreferences((prev) => {
        const merged = normalizeVisitorPreferences({ ...prev, ...patch });
        const saved = visitorUser ? saveVisitorPreferences(visitorUser.uid, merged) : merged;
        applyVisitorPreferencesToSite(saved, {
          applyProfession: patch.defaultProfession !== undefined,
          syncColor: patch.colorMode !== undefined,
        });
        return saved;
      });
    },
    [visitorUser],
  );

  const handleResetPreferences = useCallback(() => {
    const resetValues = normalizeVisitorPreferences(
      DEFAULT_VISITOR_PREFERENCES,
      DEFAULT_VISITOR_PREFERENCES.colorMode,
    );
    if (visitorUser) {
      clearVisitorPreferences(visitorUser.uid);
    }
    setPreferences(resetValues);
    applyVisitorPreferencesToSite(resetValues, {
      applyProfession: false,
      syncColor: true,
    });
  }, [visitorUser]);

  useEffect(() => {
    initTelemetryBridge(openAdmin, openDirectContact, openSettings, openProjectRequest);

    const onHashChange = () => {
      const hash = getHashKey();
      setPartnerEmbedMode(isPartnerEmbedLocation());
      setAdminOpen(hash === 'admin');
      if (isReferralHash(hash)) {
        setSettingsInitialTab('referral');
        setSettingsOpen(true);
      } else if (isPixHash(hash)) {
        setSettingsInitialTab('pix');
        setSettingsOpen(true);
      } else {
        if (hash === 'preferencias' || hash === 'config') {
          setSettingsInitialTab('preferences');
        }
        setSettingsOpen(hash === 'preferencias' || hash === 'config');
      }
      setProjectRequestOpen(hash === 'solicitar-site' || hash === 'meu-projeto');
    };

    const onDocClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const adminTrigger = target?.closest('.js-open-admin');
      if (adminTrigger) {
        event.preventDefault();
        openAdmin();
        return;
      }

      const referralTrigger = target?.closest('.js-open-referral');
      if (referralTrigger) {
        event.preventDefault();
        openSettings({ tab: 'referral' });
        return;
      }

      const pixTrigger = target?.closest('.js-open-pix');
      if (pixTrigger) {
        event.preventDefault();
        openSettings({ tab: 'pix' });
        return;
      }

      const settingsTrigger = target?.closest('.js-open-settings');
      if (settingsTrigger) {
        event.preventDefault();
        const attrTab = settingsTrigger.getAttribute('data-tab');
        const requestedTab: SettingsTabKey =
          attrTab === 'referral' ? 'referral' : attrTab === 'pix' ? 'pix' : 'preferences';
        openSettings({ tab: requestedTab });
        return;
      }

      const projectRequestTrigger = target?.closest('.js-open-project-request');
      if (projectRequestTrigger) {
        event.preventDefault();
        const prof = projectRequestTrigger.getAttribute('data-prof') || undefined;
        const pkg = projectRequestTrigger.getAttribute('data-pkg') as PackageInterest | null;
        openProjectRequest({
          profession: prof,
          packageInterest: pkg || undefined,
        });
        return;
      }

      const trackTrigger = target?.closest('.js-track-direct-contact');
      if (trackTrigger) {
        event.preventDefault();
        openDirectContact({ mode: 'track' });
        return;
      }

      const scheduleTrigger = target?.closest('.js-open-schedule');
      if (scheduleTrigger) {
        event.preventDefault();
        openDirectContact({
          mode: 'compose',
          topic: 'Agendar conversa inicial',
          requireAuth: true,
        });
        return;
      }

      const directTrigger = target?.closest('.js-open-direct-contact');
      if (directTrigger) {
        event.preventDefault();
        const pkg = directTrigger.getAttribute('data-pkg') as PackageInterest | null;
        const topic = directTrigger.getAttribute('data-topic') || undefined;
        const prefillMessage = directTrigger.getAttribute('data-message') || undefined;
        const prof = directTrigger.getAttribute('data-prof') || undefined;
        openDirectContact({
          mode: 'compose',
          profession: prof,
          packageInterest: pkg || undefined,
          topic,
          prefillMessage,
        });
      }
    };

    window.addEventListener('hashchange', onHashChange);
    document.addEventListener('click', onDocClick);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      document.removeEventListener('click', onDocClick);
    };
  }, [openAdmin, openDirectContact, openProjectRequest, openSettings]);

  const getVoiceAuthToken = useCallback(
    async () =>
      visitorUser && typeof visitorUser.getIdToken === 'function'
        ? visitorUser.getIdToken()
        : null,
    [visitorUser],
  );

  const handleShowcaseVoiceActions = useCallback(
    (actions: VoiceAction[]) => {
      const highlightAndScroll = (el: HTMLElement | null, isCard: boolean) => {
        if (!el) return;
        if (typeof el.scrollIntoView === 'function') {
          el.scrollIntoView({ behavior: 'smooth', block: isCard ? 'center' : 'start' });
        }
        const ringClasses = [
          'ring-2',
          'ring-sky-400',
          'ring-offset-2',
          'ring-offset-transparent',
          'transition-shadow',
          'duration-500',
        ];
        el.classList.add(...ringClasses);
        window.setTimeout(() => {
          el.classList.remove(...ringClasses);
        }, 2600);
      };

      const ensureShowcaseBooted = () => {
        if (document.documentElement.classList.contains('is-gated')) {
          const activeAttr = document.documentElement.getAttribute('data-theme');
          window.__sitePrefs?.setDefaultProfession?.(
            (activeAttr as VisitorPreferences['defaultProfession']) || 'advogado',
          );
        }
        document.getElementById('mobile-drawer')?.classList.remove('is-open');
        document.getElementById('desktop-prof-menu')?.classList.remove('is-open');
      };

      const isElementVisible = (el: HTMLElement | null): el is HTMLElement => {
        if (!el) return false;
        if (typeof window.getComputedStyle === 'function') {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') {
            return false;
          }
        }
        return true;
      };

      for (const action of actions) {
        if (action.type === 'navigate_section') {
          ensureShowcaseBooted();
          const el =
            document.getElementById(action.sectionId) ||
            (action.sectionId === 'own-developer-card'
              ? (document.querySelector('#quero-meu-site .owner-card') as HTMLElement | null)
              : null);
          if (action.sectionId === 'own-referral-card' && !isElementVisible(el)) {
            openSettings({ tab: 'referral' });
            continue;
          }
          highlightAndScroll(el, action.sectionId.startsWith('own-'));
        } else if (action.type === 'find_on_page') {
          ensureShowcaseBooted();
          const queryTokens = normalizeVoiceText(action.query)
            .split(/\s+/)
            .filter((t) => t.length >= 2);
          if (queryTokens.length === 0) continue;

          const candidates = Array.from(
            document.querySelectorAll<HTMLElement>(
              '#own-developer-card, #own-referral-card, #own-commercial-params, #quero-meu-site .owner-card, #quero-meu-site .proof-box, #quero-meu-site .pkg-card, #quero-meu-site .own-subcard, #duvidas .faq-item, #depoimentos, #demo-site section[id], #quero-meu-site',
            ),
          );

          let bestEl: HTMLElement | null = null;
          let bestScore = 0;
          let bestLen = Number.POSITIVE_INFINITY;

          for (const candidate of candidates) {
            if (!isElementVisible(candidate)) continue;
            const text = normalizeVoiceText(candidate.textContent || '');
            if (!text) continue;
            let matchedCount = 0;
            for (const token of queryTokens) {
              if (text.includes(token)) matchedCount += 1;
            }
            if (matchedCount === 0) continue;
            const len = text.length;
            if (
              matchedCount > bestScore ||
              (matchedCount === bestScore && len < bestLen)
            ) {
              bestScore = matchedCount;
              bestLen = len;
              bestEl = candidate;
            }
          }

          if (bestEl) {
            const isSection = bestEl.tagName.toLowerCase() === 'section';
            highlightAndScroll(bestEl, !isSection);
          } else if (
            queryTokens.some((t) => t.startsWith('indicac') || t.startsWith('indiqu'))
          ) {
            openSettings({ tab: 'referral' });
          }
        } else if (action.type === 'switch_profession') {
          window.__sitePrefs?.setDefaultProfession?.(action.profession);
        } else if (action.type === 'set_color_mode') {
          handleUpdatePreferences({ colorMode: action.mode });
        } else if (action.type === 'open_welcome_gate') {
          window.__sitePrefs?.openWelcomeGate?.();
        } else if (action.type === 'open_modal') {
          if (action.modal === 'project_request') {
            openProjectRequest();
          } else if (action.modal === 'settings') {
            openSettings({ tab: 'preferences' });
          } else if (action.modal === 'referral') {
            openSettings({ tab: 'referral' });
          } else if (action.modal === 'pix') {
            openSettings({ tab: 'pix' });
          } else if (action.modal === 'contact') {
            openDirectContact({ mode: 'compose' });
          }
        }
      }
    },
    [handleUpdatePreferences, openDirectContact, openProjectRequest, openSettings],
  );

  if (partnerEmbedMode) {
    return (
      <PartnerPortalEmbed
        user={visitorUser}
        authChecking={authChecking}
        siteReferralCode={embedSiteCode}
      />
    );
  }

  const showcaseVoiceActive =
    !adminOpen && !directContactOpen && !settingsOpen && !projectRequestOpen;

  return (
    <>
      <DirectContactWidget
        isOpen={directContactOpen}
        initialOptions={directContactOptions}
        visitorUser={visitorUser}
        authChecking={authChecking}
        autofillContact={preferences.autofillContact}
        onClose={closeDirectContact}
      />
      <VisitorSettingsModal
        isOpen={settingsOpen}
        initialTab={settingsInitialTab}
        user={visitorUser}
        authChecking={authChecking}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        onResetPreferences={handleResetPreferences}
        onOpenProjectRequest={() => openProjectRequest()}
        onOpenSupport={() =>
          openDirectContact({
            mode: 'compose',
            topic: 'Ajuda com Pagamentos Pix',
            requireAuth: true,
          })
        }
        onClose={closeSettings}
      />
      <ProjectRequestModal
        isOpen={projectRequestOpen}
        user={visitorUser}
        authChecking={authChecking}
        initialProfession={projectRequestOptions.profession}
        initialPackage={projectRequestOptions.packageInterest}
        voiceRuntimeConfig={voiceRuntimeConfig}
        onClose={closeProjectRequest}
      />
      <AdminPortal isOpen={adminOpen} onClose={closeAdmin} />
      {showcaseVoiceActive && (
        <VoiceCommandButton
          context="showcase"
          variant="floating"
          triggerId="voice-showcase-trigger"
          active={showcaseVoiceActive}
          runtimeConfig={voiceRuntimeConfig}
          getAuthToken={getVoiceAuthToken}
          onExecuteActions={handleShowcaseVoiceActions}
        />
      )}
    </>
  );
}
