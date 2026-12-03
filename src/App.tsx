import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { PackageInterest } from './analytics/metrics';
import {
  initTelemetryBridge,
  type DirectContactOpenOptions,
  type ProjectRequestOpenOptions,
} from './analytics/telemetry';
import { AdminPortal } from './components/AdminPortal';
import { DirectContactWidget } from './components/DirectContactWidget';
import { ProjectRequestModal } from './components/ProjectRequestModal';
import { VisitorSettingsModal } from './components/VisitorSettingsModal';
import { subscribeAuthState, verifyAdminAuthorization } from './firebase/client';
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

export default function App() {
  const [adminOpen, setAdminOpen] = useState<boolean>(() => getHashKey() === 'admin');
  const [settingsOpen, setSettingsOpen] = useState<boolean>(() => {
    const h = getHashKey();
    return h === 'preferencias' || h === 'config';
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

  const openSettings = useCallback(() => {
    setDirectContactOpen(false);
    setAdminOpen(false);
    setProjectRequestOpen(false);
    setSettingsOpen(true);
    if (window.history?.replaceState) {
      const cleanPath = window.location.pathname === '/index.html' ? '/' : window.location.pathname;
      window.history.replaceState(null, '', `${cleanPath}#preferencias`);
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
      setAdminOpen(hash === 'admin');
      setSettingsOpen(hash === 'preferencias' || hash === 'config');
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

      const settingsTrigger = target?.closest('.js-open-settings');
      if (settingsTrigger) {
        event.preventDefault();
        openSettings();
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
        openDirectContact({
          mode: 'compose',
          packageInterest: pkg || undefined,
          topic,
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
        user={visitorUser}
        authChecking={authChecking}
        preferences={preferences}
        onUpdatePreferences={handleUpdatePreferences}
        onResetPreferences={handleResetPreferences}
        onOpenProjectRequest={() => openProjectRequest()}
        onClose={closeSettings}
      />
      <ProjectRequestModal
        isOpen={projectRequestOpen}
        user={visitorUser}
        authChecking={authChecking}
        initialProfession={projectRequestOptions.profession}
        initialPackage={projectRequestOptions.packageInterest}
        onClose={closeProjectRequest}
      />
      <AdminPortal isOpen={adminOpen} onClose={closeAdmin} />
    </>
  );
}
