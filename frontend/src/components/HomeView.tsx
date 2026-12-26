import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Dices,
  Globe,
  KeyRound,
  LogIn,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import type { AuthSession, DirectoryUser } from '../types';
import { navigate } from '../utils/router';
import { normalizeText } from '../utils/filterGames';
import { normalizePalette } from '../utils/palettes';

interface HomeViewProps {
  session: AuthSession | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onLoggedIn: (session: AuthSession) => void;
  onLogout: () => void;
  onOpenSettings: () => void;
}

export function HomeView({
  session,
  theme,
  onToggleTheme,
  onLoggedIn,
  onLogout,
  onOpenSettings,
}: HomeViewProps) {
  const [users, setUsers] = useState<DirectoryUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Inline quick login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    api
      .getDirectory()
      .then((data) => {
        if (active) setUsers(data);
      })
      .catch((err) => {
        if (active) setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el listado.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return users;
    return users.filter(
      (u) =>
        normalizeText(u.displayName).includes(q) ||
        normalizeText(u.collectionTitle).includes(q) ||
        normalizeText(u.customSlug).includes(q),
    );
  }, [users, search]);

  const handleQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const nextSession = await api.login(username.trim(), password);
      setPassword('');
      onLoggedIn(nextSession);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Usuario o contraseña incorrectos.');
    } finally {
      setLoginBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="container">
          <div className="topbar">
            <div className="brand-mark">
              <span className="brand-dice" aria-hidden="true">
                <Dices size={18} />
              </span>
              <span className="brand-label">Ludotecas · Juegos de Mesa</span>
            </div>

            <div className="topbar-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                <span className="hide-xs">{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
              </button>

              {session ? (
                <div className="admin-cluster">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/${session.user.customSlug}`)}
                  >
                    <Dices size={15} /> Mi ludoteca
                  </button>
                  <button type="button" className="icon-btn" onClick={onOpenSettings} title="Ajustes">
                    <Settings size={16} />
                    <span className="hide-xs">Ajustes</span>
                  </button>
                  <button type="button" className="icon-btn" onClick={onLogout} title="Cerrar sesión">
                    <LogOut size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => navigate('/register')}
                >
                  <UserPlus size={15} /> Tengo invitación
                </button>
              )}
            </div>
          </div>

          <div className="hero-content">
            <div className="hero-copy">
              <h1>Colecciones de Juegos de Mesa</h1>
              <p>
                Explorá la ludoteca de cada integrante para elegir qué jugar en la próxima juntada, o iniciá sesión para gestionar tu propia colección.
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="catalog-main">
        <div className="container">
          <div className={`home-layout ${session ? 'single-col' : ''}`}>
            <section className="directory-section">
              <div className="directory-header">
                <div>
                  <h2 className="section-heading">
                    <Users size={19} /> Ludotecas ({users.length})
                  </h2>
                  <p className="section-sub">Elegí un perfil para explorar su catálogo y filtros.</p>
                </div>

                {users.length > 4 && (
                  <div className="search-input-wrap compact-search">
                    <Search size={16} className="search-icon" />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Buscar ludoteca..."
                    />
                  </div>
                )}
              </div>

              {loading ? (
                <div className="directory-grid">
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="skeleton-card directory-skeleton" />
                  ))}
                </div>
              ) : loadError ? (
                <div className="empty-state">
                  <p>{loadError}</p>
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="empty-state">
                  <Dices size={32} />
                  <h3>No encontramos ludotecas</h3>
                  <p>Probá con otro nombre o volvé más tarde.</p>
                </div>
              ) : (
                <div className="directory-grid">
                  {filteredUsers.map((u) => {
                    const isMine = session?.user.customSlug === u.customSlug;
                    return (
                      <a
                        key={u.customSlug}
                        href={`/${u.customSlug}`}
                        data-palette={normalizePalette(u.themePalette)}
                        className={`directory-card ${isMine ? 'is-mine' : ''}`}
                        onClick={(e) => {
                          e.preventDefault();
                          navigate(`/${u.customSlug}`);
                        }}
                      >
                        <div className="directory-card-top">
                          <div className="directory-avatar" aria-hidden="true">
                            {u.displayName.slice(0, 1).toUpperCase()}
                          </div>
                          <div className="directory-card-meta">
                            <h3>{u.collectionTitle}</h3>
                            <span className="directory-owner">
                              {u.displayName} · <code>/{u.customSlug}</code>
                              {isMine && <span className="pill-tag-mine">Tu perfil</span>}
                            </span>
                          </div>
                          <ArrowRight size={18} className="directory-arrow" />
                        </div>

                        {u.collectionSubtitle && (
                          <p className="directory-subtitle">{u.collectionSubtitle}</p>
                        )}

                        <div className="directory-card-stats">
                          <span className="stat-pill">
                            <Dices size={13} />
                            {u.visibleGamesCount} {u.visibleGamesCount === 1 ? 'juego' : 'juegos'}
                          </span>
                          {u.publicGamesCount > 0 && (
                            <span className="stat-pill">
                              <Globe size={13} />
                              {u.publicGamesCount} {u.publicGamesCount === 1 ? 'público' : 'públicos'}
                            </span>
                          )}
                        </div>
                      </a>
                    );
                  })}
                </div>
              )}
            </section>

            {!session && (
              <aside className="quick-login-card" aria-label="Inicio de sesión rápido">
                <div className="quick-login-head">
                  <span className="quick-login-icon">
                    <LogIn size={18} />
                  </span>
                  <div>
                    <h2>Ingresar a tu cuenta</h2>
                    <p>Accedé directo a tu ludoteca personal.</p>
                  </div>
                </div>

                <form className="game-form" onSubmit={handleQuickLogin}>
                  {loginError && <div className="form-error">{loginError}</div>}

                  <label className="field">
                    <span>Usuario o email</span>
                    <input
                      type="text"
                      autoComplete="username"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="tu_usuario"
                    />
                  </label>

                  <label className="field">
                    <span>Contraseña</span>
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                    />
                  </label>

                  <button type="submit" className="btn btn-primary btn-full" disabled={loginBusy}>
                    <LogIn size={16} />
                    {loginBusy ? 'Ingresando...' : 'Entrar a mi ludoteca'}
                  </button>
                </form>

                <div className="quick-login-divider" />

                <div className="quick-login-invite">
                  <span>
                    <KeyRound size={14} /> ¿Te pasaron un código de invitación?
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm btn-full"
                    onClick={() => navigate('/register')}
                  >
                    <UserPlus size={15} /> Crear mi cuenta con invitación
                  </button>
                </div>
              </aside>
            )}
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <div className="container">
          <span>Ludotecas de Juegos de Mesa</span>
          {session && <span className="footer-admin-badge">Sesión: {session.user.displayName}</span>}
        </div>
      </footer>
    </div>
  );
}
