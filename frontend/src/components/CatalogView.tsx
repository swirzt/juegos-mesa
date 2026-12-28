import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Copy,
  Dices,
  Download,
  EyeOff,
  Layers,
  Lock,
  LogOut,
  Moon,
  Palette,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  SlidersHorizontal,
  Star,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api';
import { CommunityImportModal } from './CommunityImportModal';
import { GameCard } from './GameCard';
import { GameDetailModal } from './GameDetailModal';
import { GameFormModal } from './GameFormModal';
import { RandomPickerModal } from './RandomPickerModal';
import type { AuthSession, BoardGame, FilterState, SortOption, UserPublicProfile } from '../types';
import {
  DEFAULT_FILTERS,
  computeFacets,
  countActiveFilters,
  filterAndSortGames,
  filtersFromSearchParams,
  filtersToSearchParams,
  formatDurationFilterLabel,
  moodToneClass,
  normalizeText,
} from '../utils/filterGames';
import { navigate } from '../utils/router';

const PLAYER_PRESETS = [1, 2, 3, 4, 5, 6, 8, 10, 12];
const DURATION_PRESETS: Array<{ label: string; min: number | null; max: number | null }> = [
  { label: 'Todas', min: null, max: null },
  { label: '≤ 15 min', min: null, max: 15 },
  { label: '15–30 min', min: 15, max: 30 },
  { label: '30–60 min', min: 30, max: 60 },
  { label: '60–120 min', min: 60, max: 120 },
  { label: '120+ min', min: 120, max: null },
];

interface CatalogViewProps {
  userSlug: string;
  session: AuthSession | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onOpenLogin: () => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onToast: (message: string) => void;
  onPaletteChange: (palette: string) => void;
}

export function CatalogView({
  userSlug,
  session,
  theme,
  onToggleTheme,
  onOpenLogin,
  onOpenSettings,
  onLogout,
  onToast,
  onPaletteChange,
}: CatalogViewProps) {
  const [owner, setOwner] = useState<UserPublicProfile | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [games, setGames] = useState<BoardGame[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  // Modo Admin (sin pedir clave cuando ya iniciaste sesión en tu propia ludoteca)
  const [editMode, setEditMode] = useState(false);

  const [filters, setFilters] = useState<FilterState>(() =>
    filtersFromSearchParams(window.location.search),
  );
  const [onlyPrivateFilter, setOnlyPrivateFilter] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(() => {
    const init = filtersFromSearchParams(window.location.search);
    return Boolean(
      init.minDuration !== null ||
        init.maxDuration !== null ||
        init.publisher ||
        init.ageMode !== 'all' ||
        init.hasExpansions ||
        init.onlyFavorites,
    );
  });

  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingGame, setEditingGame] = useState<BoardGame | null>(null);
  const [importTemplate, setImportTemplate] = useState<{
    game: BoardGame;
    ownerDisplayName: string;
  } | null>(null);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Reset edit mode & selection when changing profile slug
  useEffect(() => {
    setEditMode(false);
    setOnlyPrivateFilter(false);
    setSelectedGameId(null);
    setFormOpen(false);
    setEditingGame(null);
    setImportTemplate(null);
    setFilters(filtersFromSearchParams(window.location.search));
  }, [userSlug]);

  // If user logs out or isn't owner anymore, turn off edit mode
  useEffect(() => {
    if (!session || !isOwner) {
      setEditMode(false);
      setOnlyPrivateFilter(false);
    }
  }, [session, isOwner]);

  useEffect(() => {
    const nextSearch = filtersToSearchParams(filters);
    if (window.location.search !== nextSearch) {
      window.history.replaceState(null, '', `${window.location.pathname}${nextSearch}`);
    }
  }, [filters]);

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      const data = await api.getUserCatalog(userSlug, session?.token);
      setOwner(data.owner);
      setIsOwner(data.isOwner);
      setGames(data.games);
      onPaletteChange(data.owner.themePalette);
      document.title = `${data.owner.collectionTitle} · Ludoteca`;
    } catch (err) {
      const status = (err as Error & { status?: number }).status;
      if (status === 404) {
        setNotFound(true);
        setOwner(null);
        setGames([]);
      } else {
        setLoadError(err instanceof Error ? err.message : 'No se pudo cargar el catálogo.');
      }
    } finally {
      setLoading(false);
    }
  }, [userSlug, session?.token, onPaletteChange]);

  // Sincronizar si el usuario actualiza su propia paleta/título desde Ajustes
  useEffect(() => {
    if (!isOwner || !session) return;
    setOwner((prev) =>
      prev
        ? {
            ...prev,
            displayName: session.user.displayName,
            collectionTitle:
              session.user.collectionTitle || `Ludoteca de ${session.user.displayName}`,
            collectionSubtitle: session.user.collectionSubtitle,
            themePalette: session.user.themePalette,
          }
        : prev,
    );
    onPaletteChange(session.user.themePalette);
  }, [isOwner, session, onPaletteChange]);

  useEffect(() => {
    void fetchCatalog();
  }, [fetchCatalog]);

  // En vista normal (sin Modo Admin activo), ocultamos los juegos privados incluso si sos el dueño
  const scopedGames = useMemo(() => {
    if (isOwner && editMode) {
      return onlyPrivateFilter ? games.filter((g) => g.visibility === 'private') : games;
    }
    return games.filter((g) => g.visibility !== 'private');
  }, [games, isOwner, editMode, onlyPrivateFilter]);

  const facets = useMemo(() => computeFacets(scopedGames), [scopedGames]);
  const visibleGames = useMemo(() => filterAndSortGames(scopedGames, filters), [scopedGames, filters]);
  const activeFilterCount = useMemo(
    () => countActiveFilters(filters) + (onlyPrivateFilter ? 1 : 0),
    [filters, onlyPrivateFilter],
  );
  const durationFilterSummary = useMemo(
    () => formatDurationFilterLabel(filters.minDuration, filters.maxDuration),
    [filters.minDuration, filters.maxDuration],
  );

  const selectedGame = useMemo(
    () => (selectedGameId ? scopedGames.find((g) => g.id === selectedGameId) ?? null : null),
    [scopedGames, selectedGameId],
  );

  const privateCount = useMemo(() => games.filter((g) => g.visibility === 'private').length, [games]);
  const totalExpansions = useMemo(
    () => scopedGames.reduce((acc, g) => acc + g.expansions.length, 0),
    [scopedGames],
  );
  const favoriteCount = useMemo(() => scopedGames.filter((g) => g.isFavorite).length, [scopedGames]);
  const totalPlays = useMemo(() => scopedGames.reduce((acc, g) => acc + g.playCount, 0), [scopedGames]);

  const toggleMoodFilter = (mood: string) => {
    const key = normalizeText(mood);
    setFilters((prev) => ({
      ...prev,
      moods: prev.moods.some((m) => normalizeText(m) === key)
        ? prev.moods.filter((m) => normalizeText(m) !== key)
        : [...prev.moods, mood],
    }));
  };

  const resetFilters = () => {
    setFilters(DEFAULT_FILTERS);
    setOnlyPrivateFilter(false);
  };

  const handleShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      onToast('Link copiado al portapapeles.');
    } catch {
      onToast('Copiá la dirección desde la barra del navegador.');
    }
  };

  const handleExport = async () => {
    if (!session) return;
    try {
      const data = await api.exportJson(session.token);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ludoteca-${session.user.customSlug}-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onToast(`Backup descargado (${data.length} juegos).`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'No se pudo exportar.');
    }
  };

  const handleSavedGame = (saved: BoardGame, isEdit: boolean) => {
    const wasImportingIntoOwnFromOther = !isOwner && Boolean(importTemplate);
    if (isOwner) {
      setGames((prev) =>
        isEdit ? prev.map((g) => (g.id === saved.id ? saved : g)) : [saved, ...prev],
      );
      setSelectedGameId(saved.id);
    }
    setFormOpen(false);
    setEditingGame(null);
    setImportTemplate(null);
    if (wasImportingIntoOwnFromOther) {
      onToast(`"${saved.name}" copiado a tu ludoteca.`);
    } else {
      onToast(isEdit ? `"${saved.name}" actualizado.` : `"${saved.name}" sumado a tu ludoteca.`);
    }
  };

  const handleDeleteGame = async (game: BoardGame) => {
    if (!session || !isOwner) return;
    await api.deleteGame(session.token, game.id);
    setGames((prev) => prev.filter((g) => g.id !== game.id));
    setSelectedGameId(null);
    onToast(`"${game.name}" eliminado.`);
  };

  const handleToggleFavorite = async (game: BoardGame) => {
    if (!session || !isOwner) return;
    const updated = await api.toggleFavorite(session.token, game.id);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    onToast(updated.isFavorite ? `"${updated.name}" marcado como favorito.` : 'Quitado de favoritos.');
  };

  const handleRecordPlay = async (game: BoardGame, delta: number) => {
    if (!session || !isOwner) return;
    const updated = await api.recordPlay(session.token, game.id, delta);
    setGames((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
    onToast(`¡Partida registrada! ${updated.name}: ${updated.playCount}.`);
  };

  if (notFound) {
    return (
      <div className="app-shell">
        <header className="hero">
          <div className="container">
            <div className="topbar">
              <button
                type="button"
                className="brand-mark brand-link"
                onClick={() => navigate(session ? '/usuarios' : '/')}
              >
                <span className="brand-dice" aria-hidden="true">
                  <Dices size={18} />
                </span>
                <span className="brand-label">Ludotecas</span>
              </button>
              <div className="topbar-actions">
                <button type="button" className="icon-btn" onClick={onToggleTheme}>
                  {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                </button>
              </div>
            </div>
          </div>
        </header>
        <main className="catalog-main">
          <div className="container">
            <div className="empty-state">
              <Dices size={40} />
              <h3>No encontramos la ludoteca "/{userSlug}"</h3>
              <p>Revisá que la URL esté bien escrita o explorá el listado de ludotecas disponibles.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate(session ? '/usuarios' : '/')}
              >
                Ver listado de ludotecas
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="container">
          <div className="topbar">
            <div className="topbar-left">
              <button
                type="button"
                className="brand-mark brand-link"
                onClick={() => navigate(session ? '/usuarios' : '/')}
                title="Ver todas las ludotecas"
              >
                <span className="brand-dice" aria-hidden="true">
                  <Dices size={18} />
                </span>
                <span className="brand-label">Ludotecas</span>
              </button>
              {owner && (
                <span className="topbar-slug-crumb">
                  / <strong>{owner.customSlug}</strong>
                </span>
              )}
            </div>

            <div className="topbar-actions">
              <button
                type="button"
                className="icon-btn"
                onClick={() => navigate(session ? '/usuarios' : '/')}
                title="Explorar ludotecas de otros usuarios"
              >
                <Users size={16} />
                <span className="hide-xs">Ludotecas</span>
              </button>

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
                onClick={onToggleTheme}
                title={theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                <span className="hide-xs">{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
              </button>

              {session ? (
                <div className="admin-cluster">
                  {isOwner ? (
                    <>
                      <button
                        type="button"
                        className={`btn btn-sm ${editMode ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => {
                          setEditMode((v) => {
                            const next = !v;
                            onToast(next ? 'Modo Admin activado.' : 'Vista normal activada.');
                            return next;
                          });
                        }}
                        title="Activar o desactivar edición de tu ludoteca"
                      >
                        <Pencil size={14} />
                        {editMode ? 'Salir de Admin' : 'Modo Admin'}
                      </button>

                      {editMode && (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => {
                              setEditingGame(null);
                              setImportTemplate(null);
                              setFormOpen(true);
                            }}
                          >
                            <Plus size={16} /> Agregar
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => setCommunityOpen(true)}
                            title="Importar juego público de otro usuario"
                          >
                            <Copy size={15} />
                            <span className="hide-xs">Importar</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={onOpenSettings}
                            title="Cambiar paleta de colores y perfil"
                          >
                            <Palette size={15} />
                            <span className="hide-xs">Colores</span>
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={handleExport}
                            title="Exportar backup JSON"
                          >
                            <Download size={16} />
                          </button>
                        </>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => navigate(`/${session.user.customSlug}`)}
                    >
                      <Dices size={15} /> Mi ludoteca
                    </button>
                  )}

                  <button
                    type="button"
                    className="icon-btn"
                    onClick={onOpenSettings}
                    title="Ajustes, URL personalizada y API Developer"
                  >
                    <Settings size={16} />
                  </button>
                  <button type="button" className="icon-btn" onClick={onLogout} title="Cerrar sesión">
                    <LogOut size={16} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onOpenLogin}
                  title="Iniciar sesión"
                >
                  <Lock size={15} />
                  <span>Ingresar</span>
                </button>
              )}
            </div>
          </div>

          <div className="hero-content">
            <div className="hero-copy">
              <h1>{owner?.collectionTitle ?? 'Cargando ludoteca...'}</h1>
              <p>
                {owner?.collectionSubtitle ||
                  'Elegí cuántos son, cuánto tiempo tienen y qué onda buscan para armar la próxima partida.'}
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
              <strong>{scopedGames.length}</strong>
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
            {isOwner && editMode && privateCount > 0 && (
              <div className="hero-stat">
                <strong>{privateCount}</strong>
                <span>privados</span>
              </div>
            )}
          </div>
        </div>
      </header>

      {isOwner && editMode && (
        <div className="edit-mode-banner">
          <div className="container edit-mode-banner-inner">
            <span>
              <strong>Modo Admin activo</strong> · Podés agregar, editar, ver juegos privados y notas personales.
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setEditMode(false)}
            >
              Volver a vista normal
            </button>
          </div>
        </div>
      )}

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
              <div className="duration-filter-block">
                <div className="duration-filter-head">
                  <span className="field-label-inline">
                    <Clock size={13} /> Tiempo de juego (min)
                  </span>
                  {(filters.minDuration !== null || filters.maxDuration !== null) && (
                    <button
                      type="button"
                      className="duration-clear-btn"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, minDuration: null, maxDuration: null }))
                      }
                    >
                      <X size={12} /> Quitar
                    </button>
                  )}
                </div>

                <div className="duration-filter-controls">
                  <div className="duration-presets" role="group" aria-label="Rangos rápidos de duración">
                    {DURATION_PRESETS.map((preset) => {
                      const active =
                        filters.minDuration === preset.min && filters.maxDuration === preset.max;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          className={`pill-btn ${active ? 'active' : ''}`}
                          onClick={() =>
                            setFilters((prev) => ({
                              ...prev,
                              minDuration: active ? null : preset.min,
                              maxDuration: active ? null : preset.max,
                            }))
                          }
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="duration-custom-inputs">
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={filters.minDuration ?? ''}
                      placeholder="Desde"
                      aria-label="Duración mínima en minutos"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const num = raw ? Number(raw) : null;
                        setFilters((prev) => ({
                          ...prev,
                          minDuration: num && num > 0 ? num : null,
                        }));
                      }}
                    />
                    <span aria-hidden="true">–</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={filters.maxDuration ?? ''}
                      placeholder="Hasta"
                      aria-label="Duración máxima en minutos"
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        const num = raw ? Number(raw) : null;
                        setFilters((prev) => ({
                          ...prev,
                          maxDuration: num && num > 0 ? num : null,
                        }));
                      }}
                    />
                    <span className="duration-unit">min</span>
                  </div>
                </div>
              </div>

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
                {isOwner && editMode && privateCount > 0 && (
                  <button
                    type="button"
                    className={`pill-btn ${onlyPrivateFilter ? 'active' : ''}`}
                    onClick={() => setOnlyPrivateFilter((v) => !v)}
                  >
                    <EyeOff size={14} /> Solo privados ({privateCount})
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="results-meta">
            <span>
              Mostrando <strong>{visibleGames.length}</strong> de {scopedGames.length} juegos
              {filters.players ? ` para ${filters.players} ${filters.players === 1 ? 'jugador' : 'jugadores'}` : ''}
              {durationFilterSummary ? ` · ${durationFilterSummary}` : ''}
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
              <button type="button" className="btn btn-primary" onClick={() => void fetchCatalog()}>
                Reintentar
              </button>
            </div>
          ) : visibleGames.length === 0 ? (
            <div className="empty-state">
              <Dices size={36} />
              <h3>
                {scopedGames.length === 0
                  ? 'Todavía no hay juegos cargados en esta ludoteca'
                  : 'No encontramos juegos con esos filtros'}
              </h3>
              <p>
                {scopedGames.length === 0 && isOwner
                  ? 'Activá el Modo Admin para cargar tus primeros juegos, importar de la comunidad o usar la API.'
                  : 'Probá sacar alguna categoría, subir la duración o cambiar la cantidad de jugadores.'}
              </p>
              {scopedGames.length > 0 ? (
                <button type="button" className="btn btn-primary" onClick={resetFilters}>
                  Ver todos los juegos
                </button>
              ) : (
                isOwner && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      setEditMode(true);
                      setEditingGame(null);
                      setImportTemplate(null);
                      setFormOpen(true);
                    }}
                  >
                    <Plus size={16} /> Agregar primer juego
                  </button>
                )
              )}
            </div>
          ) : (
            <div className="games-grid">
              {visibleGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  showVisibilityBadge={isOwner && editMode}
                  onSelect={(g) => setSelectedGameId(g.id)}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      <footer className="app-footer">
        <div className="container">
          <span>
            {owner?.collectionTitle ?? 'Ludoteca'} · {scopedGames.length} juegos de mesa
          </span>
          {session && (
            <span className="footer-admin-badge">
              Sesión activa: {session.user.displayName}
            </span>
          )}
        </div>
      </footer>

      <GameDetailModal
        game={selectedGame}
        isAdmin={isOwner && editMode}
        canImport={Boolean(session && !isOwner)}
        onClose={() => setSelectedGameId(null)}
        onEdit={(g) => {
          setSelectedGameId(null);
          setEditingGame(g);
          setImportTemplate(null);
          setFormOpen(true);
        }}
        onDelete={handleDeleteGame}
        onToggleFavorite={handleToggleFavorite}
        onRecordPlay={handleRecordPlay}
        onImport={(g) => {
          setSelectedGameId(null);
          setEditingGame(null);
          setImportTemplate({ game: g, ownerDisplayName: owner?.displayName ?? userSlug });
          setFormOpen(true);
        }}
      />

      {session && (
        <GameFormModal
          open={formOpen}
          editingGame={editingGame}
          importTemplate={importTemplate}
          token={session.token}
          existingMoods={facets.moods.map((m) => m.name)}
          existingPublishers={facets.publishers.map((p) => p.name)}
          onClose={() => {
            setFormOpen(false);
            setEditingGame(null);
            setImportTemplate(null);
          }}
          onSaved={handleSavedGame}
        />
      )}

      {session && isOwner && (
        <CommunityImportModal
          open={communityOpen}
          token={session.token}
          onClose={() => setCommunityOpen(false)}
          onSelectTemplate={(src, ownerDisplayName) => {
            setCommunityOpen(false);
            setEditingGame(null);
            setImportTemplate({ game: src, ownerDisplayName });
            setFormOpen(true);
          }}
        />
      )}

      <RandomPickerModal
        open={pickerOpen}
        pool={visibleGames}
        onClose={() => setPickerOpen(false)}
        onOpenDetail={(g) => setSelectedGameId(g.id)}
      />
    </div>
  );
}
