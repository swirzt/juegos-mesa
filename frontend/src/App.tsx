import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Dices,
  Download,
  KeyRound,
  Layers,
  Lock,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Star,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { api, loadStoredSession, saveSession } from './api';
import { AdminAuthModal } from './components/AdminAuthModal';
import { GameCard } from './components/GameCard';
import { GameDetailModal } from './components/GameDetailModal';
import { GameFormModal } from './components/GameFormModal';
import { RandomPickerModal } from './components/RandomPickerModal';
import type { AuthSession, BoardGame, FilterState, SortOption } from './types';
import {
  DEFAULT_FILTERS,
  computeFacets,
  countActiveFilters,
  filterAndSortGames,
  filtersFromSearchParams,
  filtersToSearchParams,
  moodToneClass,
  normalizeText,
} from './utils/filterGames';

const PLAYER_PRESETS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
const DURATION_OPTIONS = [
  { label: 'Cualquier duración', value: null },
  { label: 'Hasta 15 min', value: 15 },
  { label: 'Hasta 30 min', value: 30 },
  { label: 'Hasta 45 min', value: 45 },
  { label: 'Hasta 60 min', value: 60 },
];

export function App() {
  const [games, setGames] = useState<BoardGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<FilterState>(() =>
    filtersFromSearchParams(window.location.search),
  );
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('juegos_mesa_theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [session, setSession] = useState<AuthSession | null>(() => loadStoredSession());
  const [authModalMode, setAuthModalMode] = useState<'login' | 'change-password' | null>(null);

  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<BoardGame | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('juegos_mesa_theme', theme);
  }, [theme]);

  useEffect(() => {
    const nextSearch = filtersToSearchParams(filters);
    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}`);
    }
  }, [filters]);

  const fetchGames = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.listGames();
      setGames(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchGames();
  }, [fetchGames]);

  useEffect(() => {
    if (!session) return;
    api.verifySession(session.token).catch(() => {
      saveSession(null);
      setSession(null);
    });
  }, [session]);

  const facets = useMemo(() => computeFacets(games), [games]);
  const visibleGames = useMemo(() => filterAndSortGames(games, filters), [games, filters]);
  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);

  const selectedGame = useMemo(
    () => (selectedGameId ? games.find((g) => g.id === selectedGameId) ?? null : null),
    [games, selectedGameId],
  );

  const totalExpansions = useMemo(
    () => games.reduce((acc, g) => acc + g.expansions.length, 0),
    [games],
  );
  const favoriteCount = useMemo(() => games.filter((g) => g.isFavorite).length, [games]);
  const totalPlays = useMemo(() => games.reduce((acc, g) => acc + g.playCount, 0), [games]);

  const toggleMoodFilter = (mood: string) => {
    const key = normalizeText(mood);
    setFilters((prev) => ({
      ...prev,
      moods: prev.moods.some((m) => normalizeText(m) === key)
        ? prev.moods.filter((m) => normalizeText(m) !== key)
        : [...prev.moods, mood],
    }));
  };

  const resetFilters = () => setFilters(DEFAULT_FILTERS);

  const handleShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      showToast('Link copiado al portapapeles.');
    } catch {
      showToast('Copiá la dirección desde la barra del navegador.');
    }
  };

  const handleLogout = () => {
    saveSession(null);
    setSession(null);
    showToast('Sesión de administrador cerrada.');
  };

  const handleExport = async () => {
    if (!session) return;
    try {
      const data = await api.exportJson(session.token);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ludoteca-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Backup descargado (${data.length} juegos).`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo exportar.');
    }
  };

  const handleSavedGame = (saved: BoardGame, isEdit: boolean) => {
    setGames((prev) =>
      isEdit ? prev.map((g) => (g.id === saved.id ? saved : g)) : [saved, ...prev],
    );
    setFormOpen(false);
    setEditingGame(null);
    setSelectedGameId(saved.id);
    showToast(isEdit ? `"${saved.name}" actualizado.` : `"${saved.name}" sumado a tu ludoteca.`);
  };

  const handleDeleteGame = async (game: BoardGame) => {
    if (!session) return;
    await api.deleteGame(session.token, game.id);
    setGames((prev) => prev.filter((g) => g.id !== game.id));
    setSelectedGameId(null);
    showToast(`"${game.name}" eliminado.`);
  };

  const handleToggleFavorite = async (game: BoardGame) => {
    if (!session) return;
    const updated = await api.toggleFavorite(session.token, game.id);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    showToast(updated.isFavorite ? `"${updated.name}" marcado como favorito.` : `Quitado de favoritos.`);
  };

  const handleRecordPlay = async (game: BoardGame, delta: number) => {
    if (!session) return;
    const updated = await api.recordPlay(session.token, game.id, delta);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    showToast(`¡Partida registrada! ${updated.name}: ${updated.playCount}.`);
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
              <span className="brand-label">Ludoteca personal</span>
            </div>

            <div className="topbar-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={handleShareLink}
                title="Copiar link con los filtros actuales"
              >
                <Share2 size={16} />
                <span className="hide-xs">Compartir</span>
              </button>

              <button
                type="button"
                className="icon-btn"
                onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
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
                    onClick={() => {
                      setEditingGame(null);
                      setFormOpen(true);
                    }}
                  >
                    <Plus size={16} /> Agregar juego
                  </button>
                  <button type="button" className="icon-btn" onClick={handleExport} title="Exportar backup JSON">
                    <Download size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setAuthModalMode('change-password')}
                    title="Cambiar contraseña"
                  >
                    <KeyRound size={16} />
                  </button>
                  <button type="button" className="icon-btn" onClick={handleLogout} title="Cerrar sesión admin">
                    <LogOut size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setAuthModalMode('login')}
                  title="Ingresar como administrador"
                >
                  <Lock size={15} />
                  <span>Admin</span>
                </button>
              )}
            </div>
          </div>

          <div className="hero-content">
            <div className="hero-copy">
              <h1>Mis Juegos de Mesa</h1>
              <p>
                Elegí cuántos son, cuánto tiempo tienen y qué onda buscan para armar la próxima partida.
              </p>
            </div>

            <div className="hero-cta">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                disabled={visibleGames.length === 0}
                onClick={() => setPickerOpen(true)}
              >
                <Dices size={19} />
                ¿Qué jugamos hoy?
              </button>
            </div>
          </div>

          <div className="hero-stats">
            <div className="hero-stat">
              <strong>{games.length}</strong>
              <span>juegos</span>
            </div>
            <div className="hero-stat">
              <strong>{totalExpansions}</strong>
              <span>expansiones</span>
            </div>
            <div className="hero-stat">
              <strong>{facets.publishers.length}</strong>
              <span>editoriales</span>
            </div>
            {totalPlays > 0 && (
              <div className="hero-stat">
                <strong>{totalPlays}</strong>
                <span>partidas</span>
              </div>
            )}
          </div>
        </div>
      </header>

      <section className="filters-bar" aria-label="Filtros del catálogo">
        <div className="container">
          <div className="filters-top-row">
            <div className="search-input-wrap">
              <Search size={17} className="search-icon" />
              <input
                type="search"
                value={filters.q}
                onChange={(e) => setFilters((prev) => ({ ...prev, q: e.target.value }))}
                placeholder="Buscar juego, editorial, expansión o categoría..."
                aria-label="Buscar juegos de mesa"
              />
              {filters.q && (
                <button
                  type="button"
                  className="search-clear"
                  onClick={() => setFilters((prev) => ({ ...prev, q: '' }))}
                  aria-label="Limpiar búsqueda"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="players-strip" role="group" aria-label="Cantidad de jugadores">
              <span className="strip-label">
                <Users size={14} /> ¿Cuántos son?
              </span>
              <button
                type="button"
                className={`pill-btn ${filters.players === null ? 'active' : ''}`}
                onClick={() => setFilters((prev) => ({ ...prev, players: null }))}
              >
                Todos
              </button>
              {PLAYER_PRESETS.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={`pill-btn ${filters.players === n ? 'active' : ''}`}
                  onClick={() =>
                    setFilters((prev) => ({ ...prev, players: prev.players === n ? null : n }))
                  }
                >
                  {n}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`btn btn-secondary btn-sm more-filters-btn ${showMoreFilters ? 'active' : ''}`}
              onClick={() => setShowMoreFilters((s) => !s)}
            >
              <SlidersHorizontal size={15} />
              Más filtros
              {activeFilterCount > 0 && <span className="filter-count-dot">{activeFilterCount}</span>}
            </button>
          </div>

          <div className="moods-strip" role="group" aria-label="Categorías y mood">
            <button
              type="button"
              className={`mood-filter-chip ${filters.moods.length === 0 ? 'active' : ''}`}
              onClick={() => setFilters((prev) => ({ ...prev, moods: [] }))}
            >
              Todas las categorías
            </button>
            {facets.moods.map((m) => {
              const active = filters.moods.some((x) => normalizeText(x) === normalizeText(m.name));
              return (
                <button
                  key={m.name}
                  type="button"
                  className={`mood-filter-chip ${moodToneClass(m.name)} ${active ? 'active' : ''}`}
                  onClick={() => toggleMoodFilter(m.name)}
                >
                  <span>{m.name}</span>
                  <span className="chip-qty">{m.count}</span>
                </button>
              );
            })}
          </div>

          {showMoreFilters && (
            <div className="advanced-filters">
              <label className="select-field">
                <span>Duración</span>
                <select
                  value={filters.maxDuration ?? ''}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      maxDuration: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                >
                  {DURATION_OPTIONS.map((opt) => (
                    <option key={opt.label} value={opt.value ?? ''}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-field">
                <span>Editorial</span>
                <select
                  value={filters.publisher}
                  onChange={(e) => setFilters((prev) => ({ ...prev, publisher: e.target.value }))}
                >
                  <option value="">Todas ({facets.publishers.length})</option>
                  {facets.publishers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.name} ({p.count})
                    </option>
                  ))}
                </select>
              </label>

              <label className="select-field">
                <span>Edad</span>
                <select
                  value={filters.ageMode}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      ageMode: e.target.value as FilterState['ageMode'],
                    }))
                  }
                >
                  <option value="all">Todas las edades</option>
                  <option value="kids">Apto chicos (hasta 8+)</option>
                  <option value="family">Sin +18 (familiar)</option>
                  <option value="adult-only">Solo +18 (picantes)</option>
                </select>
              </label>

              <label className="select-field">
                <span>Ordenar por</span>
                <select
                  value={filters.sort}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, sort: e.target.value as SortOption }))
                  }
                >
                  <option value="name-asc">Nombre (A → Z)</option>
                  <option value="name-desc">Nombre (Z → A)</option>
                  <option value="duration-asc">Más rápidos primero</option>
                  <option value="duration-desc">Más largos primero</option>
                  <option value="players-desc">Más jugadores primero</option>
                  <option value="age-asc">Menor edad primero</option>
                  <option value="newest">Agregados recientemente</option>
                  <option value="plays-desc">Más jugados</option>
                </select>
              </label>

              <div className="toggle-chips">
                <button
                  type="button"
                  className={`pill-btn ${filters.hasExpansions ? 'active' : ''}`}
                  onClick={() => setFilters((prev) => ({ ...prev, hasExpansions: !prev.hasExpansions }))}
                >
                  <Layers size={14} /> Con expansiones
                </button>
                {favoriteCount > 0 && (
                  <button
                    type="button"
                    className={`pill-btn ${filters.onlyFavorites ? 'active' : ''}`}
                    onClick={() => setFilters((prev) => ({ ...prev, onlyFavorites: !prev.onlyFavorites }))}
                  >
                    <Star size={14} /> Favoritos ({favoriteCount})
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="results-meta">
            <span>
              Mostrando <strong>{visibleGames.length}</strong> de {games.length} juegos
              {filters.players ? ` para ${filters.players} ${filters.players === 1 ? 'jugador' : 'jugadores'}` : ''}
            </span>
            {activeFilterCount > 0 && (
              <button type="button" className="reset-link" onClick={resetFilters}>
                <RotateCcw size={13} /> Limpiar filtros ({activeFilterCount})
              </button>
            )}
          </div>
        </div>
      </section>

      <main className="catalog-main">
        <div className="container">
          {loading ? (
            <div className="games-grid">
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="skeleton-card" />
              ))}
            </div>
          ) : loadError ? (
            <div className="empty-state">
              <p>{loadError}</p>
              <button type="button" className="btn btn-primary" onClick={() => void fetchGames()}>
                Reintentar
              </button>
            </div>
          ) : visibleGames.length === 0 ? (
            <div className="empty-state">
              <Dices size={36} />
              <h3>No encontramos juegos con esos filtros</h3>
              <p>Probá sacar alguna categoría, subir la duración o cambiar la cantidad de jugadores.</p>
              <button type="button" className="btn btn-primary" onClick={resetFilters}>
                Ver todos los juegos
              </button>
            </div>
          ) : (
            <div className="games-grid">
              {visibleGames.map((game) => (
                <GameCard key={game.id} game={game} onSelect={(g) => setSelectedGameId(g.id)} />
              ))}
            </div>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <div className="container">
          <span>Ludoteca · {games.length} juegos de mesa</span>
          {session && <span className="footer-admin-badge">Sesión activa: {session.username}</span>}
        </div>
      </footer>

      <GameDetailModal
        game={selectedGame}
        isAdmin={Boolean(session)}
        onClose={() => setSelectedGameId(null)}
        onEdit={(g) => {
          setSelectedGameId(null);
          setEditingGame(g);
          setFormOpen(true);
        }}
        onDelete={handleDeleteGame}
        onToggleFavorite={handleToggleFavorite}
        onRecordPlay={handleRecordPlay}
      />

      {session && (
        <GameFormModal
          open={formOpen}
          editingGame={editingGame}
          token={session.token}
          existingMoods={facets.moods.map((m) => m.name)}
          existingPublishers={facets.publishers.map((p) => p.name)}
          onClose={() => {
            setFormOpen(false);
            setEditingGame(null);
          }}
          onSaved={handleSavedGame}
        />
      )}

      <AdminAuthModal
        mode={authModalMode}
        token={session?.token ?? null}
        onClose={() => setAuthModalMode(null)}
        onLoggedIn={(newSession) => {
          saveSession(newSession);
          setSession(newSession);
          setAuthModalMode(null);
          showToast(`¡Bienvenido, ${newSession.username}! Modo admin activado.`);
        }}
        onPasswordChanged={(msg) => {
          setAuthModalMode(null);
          showToast(msg);
        }}
      />

      <RandomPickerModal
        open={pickerOpen}
        pool={visibleGames}
        onClose={() => setPickerOpen(false)}
        onOpenDetail={(g) => setSelectedGameId(g.id)}
      />

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
