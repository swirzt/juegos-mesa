import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, loadStoredSession, saveSession } from './api';
import { AdminAuthModal } from './components/AdminAuthModal';
import { CatalogView } from './components/CatalogView';
import { HomeView } from './components/HomeView';
import { RegisterView } from './components/RegisterView';
import { UserSettingsModal } from './components/UserSettingsModal';
import type { AuthSession, UserProfile } from './types';
import { DEFAULT_PALETTE, normalizePalette, type ThemePaletteId } from './utils/palettes';
import { navigate, parseRoute, useRouter } from './utils/router';

export function App() {
  const location = useRouter();
  const route = useMemo(() => parseRoute(location), [location]);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('juegos_mesa_theme');
    return saved === 'light' ? 'light' : 'dark';
  });
  const [pagePalette, setPagePalette] = useState<ThemePaletteId>(DEFAULT_PALETTE);
  const [previewPalette, setPreviewPalette] = useState<ThemePaletteId | null>(null);

  const [session, setSession] = useState<AuthSession | null>(() => loadStoredSession());
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3400);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('juegos_mesa_theme', theme);
  }, [theme]);

  useEffect(() => {
    if (route.kind === 'home' || route.kind === 'directory') {
      setPagePalette(DEFAULT_PALETTE);
    }
  }, [route.kind]);

  useEffect(() => {
    document.documentElement.dataset.palette = previewPalette ?? pagePalette;
  }, [previewPalette, pagePalette]);

  // Verificar sesión guardada y refrescar perfil actual
  useEffect(() => {
    if (!session) return;
    let active = true;
    api
      .verifySession(session.token)
      .then((res) => {
        if (!active || !res.user) return;
        const changed = JSON.stringify(res.user) !== JSON.stringify(session.user);
        if (changed) {
          const updated: AuthSession = { ...session, user: res.user };
          saveSession(updated);
          setSession(updated);
        }
      })
      .catch(() => {
        if (!active) return;
        saveSession(null);
        setSession(null);
      });
    return () => {
      active = false;
    };
  }, [session?.token]);

  // Si entra a la raíz `/` y ya está logueado, redirigir a su propia web.
  // Si entra a la web de otro (`/:otroSlug`) o a `/usuarios`, NO redirige.
  useEffect(() => {
    if (route.kind === 'home' && session?.user.customSlug) {
      navigate(`/${session.user.customSlug}`, true);
    }
  }, [route.kind, session?.user.customSlug]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleLoggedIn = useCallback(
    (newSession: AuthSession, redirectToOwn: boolean) => {
      saveSession(newSession);
      setSession(newSession);
      setLoginModalOpen(false);
      showToast(`¡Bienvenido, ${newSession.user.displayName}!`);
      if (redirectToOwn) {
        navigate(`/${newSession.user.customSlug}`);
      }
    },
    [showToast],
  );

  const handleLogout = useCallback(() => {
    saveSession(null);
    setSession(null);
    setSettingsOpen(false);
    showToast('Sesión cerrada.');
  }, [showToast]);

  const handlePaletteChange = useCallback((palette: string) => {
    setPagePalette(normalizePalette(palette));
  }, []);

  const handleProfileUpdated = useCallback(
    (updatedProfile: UserProfile) => {
      if (!session) return;
      const oldSlug = session.user.customSlug;
      const nextSession: AuthSession = { ...session, user: updatedProfile };
      saveSession(nextSession);
      setSession(nextSession);
      if (
        route.kind === 'catalog' &&
        route.userSlug.toLowerCase() === oldSlug.toLowerCase() &&
        updatedProfile.customSlug !== oldSlug
      ) {
        navigate(`/${updatedProfile.customSlug}`, true);
      }
    },
    [session, route],
  );

  return (
    <>
      {route.kind === 'register' ? (
        <RegisterView
          initialToken={route.token}
          theme={theme}
          onToggleTheme={toggleTheme}
          onRegistered={(newSession) => handleLoggedIn(newSession, true)}
        />
      ) : route.kind === 'home' || route.kind === 'directory' ? (
        <HomeView
          session={session}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLoggedIn={(newSession) => handleLoggedIn(newSession, true)}
          onLogout={handleLogout}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : (
        <CatalogView
          userSlug={route.userSlug}
          session={session}
          theme={theme}
          onToggleTheme={toggleTheme}
          onOpenLogin={() => setLoginModalOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
          onLogout={handleLogout}
          onToast={showToast}
          onPaletteChange={handlePaletteChange}
        />
      )}

      <AdminAuthModal
        open={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        onLoggedIn={(newSession) =>
          handleLoggedIn(newSession, route.kind === 'home' || route.kind === 'directory')
        }
      />

      {session && (
        <UserSettingsModal
          open={settingsOpen}
          session={session}
          onClose={() => {
            setPreviewPalette(null);
            setSettingsOpen(false);
          }}
          onProfileUpdated={handleProfileUpdated}
          onPreviewPalette={setPreviewPalette}
          onToast={showToast}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </>
  );
}
