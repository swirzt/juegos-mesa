import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { BggGameDetail, BggSearchHit, BggVersion } from '../types';
import { formatDuration } from '../utils/filterGames';

export interface BggImportedFields {
  bggId: number;
  name?: string;
  publisher?: string;
  minPlayers?: number;
  maxPlayers?: number;
  minAge?: number;
  durationMinutes?: number;
  maxDurationMinutes?: number;
  moods?: string[];
  description?: string;
  imageUrl?: string;
}

interface BggImportModalProps {
  open: boolean;
  initialQuery: string;
  token: string;
  onClose: () => void;
  onApply: (fields: BggImportedFields) => void;
}

export function BggImportModal({
  open,
  initialQuery,
  token,
  onClose,
  onApply,
}: BggImportModalProps) {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [hits, setHits] = useState<BggSearchHit[]>([]);
  const [searchedOnce, setSearchedOnce] = useState(false);

  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detail, setDetail] = useState<BggGameDetail | null>(null);
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);

  const [applyName, setApplyName] = useState(true);
  const [applyPublisher, setApplyPublisher] = useState(true);
  const [applyPlayers, setApplyPlayers] = useState(true);
  const [applyAge, setApplyAge] = useState(true);
  const [applyDuration, setApplyDuration] = useState(true);
  const [applyMoods, setApplyMoods] = useState(true);
  const [applyDescription, setApplyDescription] = useState(false);
  const [applyImage, setApplyImage] = useState(true);
  const [downloadImageLocally, setDownloadImageLocally] = useState(true);

  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery(initialQuery);
    setHits([]);
    setSearchedOnce(false);
    setDetail(null);
    setSelectedVersionId(null);
    setError(null);
  }, [open, initialQuery]);

  if (!open) return null;

  const selectedVersion: BggVersion | null =
    detail && selectedVersionId !== null
      ? detail.versions.find((v) => v.versionId === selectedVersionId) ?? null
      : null;

  const effectiveName = selectedVersion?.name
    ? selectedVersion.name.replace(/\s*\([^)]*edition[^)]*\)\s*$/i, '').trim()
    : detail?.name ?? '';

  const effectivePublisher =
    selectedVersion?.publishers?.[0] ?? detail?.publishers?.[0] ?? '';

  const effectiveImage = selectedVersion?.imageUrl ?? detail?.imageUrl ?? '';

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setError(null);
    setSearching(true);
    setSearchedOnce(true);
    setDetail(null);
    try {
      const results = await api.bggSearch(token, query.trim());
      setHits(results);
      if (results.length === 1) {
        await handleSelectHit(results[0]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo consultar BoardGameGeek.');
    } finally {
      setSearching(false);
    }
  };

  const handleSelectHit = async (hit: BggSearchHit) => {
    setError(null);
    setLoadingDetail(true);
    try {
      const full = await api.bggDetail(token, hit.bggId);
      setDetail(full);
      setSelectedVersionId(null);
      setApplyName(true);
      setApplyPublisher(Boolean(full.publishers.length || full.versions.length));
      setApplyPlayers(Boolean(full.minPlayers || full.maxPlayers));
      setApplyAge(Boolean(full.minAge));
      setApplyDuration(Boolean(full.durationMinutes));
      setApplyMoods(full.suggestedMoods.length > 0);
      setApplyDescription(false); // suele venir en inglés; el usuario decide si traerla
      setApplyImage(Boolean(full.imageUrl));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el detalle del juego.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleConfirm = async () => {
    if (!detail) return;
    setError(null);
    setApplying(true);
    try {
      let finalImageUrl: string | undefined;
      if (applyImage && effectiveImage) {
        if (downloadImageLocally) {
          const uploaded = await api.uploadCoverFromUrl(
            token,
            effectiveImage,
            effectiveName || detail.name,
          );
          finalImageUrl = uploaded.url;
        } else {
          finalImageUrl = effectiveImage;
        }
      }

      const payload: BggImportedFields = {
        bggId: detail.bggId,
        ...(applyName && effectiveName ? { name: effectiveName } : {}),
        ...(applyPublisher && effectivePublisher ? { publisher: effectivePublisher } : {}),
        ...(applyPlayers && detail.minPlayers ? { minPlayers: detail.minPlayers } : {}),
        ...(applyPlayers && detail.maxPlayers ? { maxPlayers: detail.maxPlayers } : {}),
        ...(applyAge && detail.minAge ? { minAge: detail.minAge } : {}),
        ...(applyDuration && detail.durationMinutes
          ? {
              durationMinutes: detail.durationMinutes,
              ...(detail.maxDurationMinutes && detail.maxDurationMinutes > detail.durationMinutes
                ? { maxDurationMinutes: detail.maxDurationMinutes }
                : {}),
            }
          : {}),
        ...(applyMoods && detail.suggestedMoods.length > 0
          ? { moods: detail.suggestedMoods }
          : {}),
        ...(applyDescription && detail.shortDescription
          ? { description: detail.shortDescription }
          : {}),
        ...(finalImageUrl ? { imageUrl: finalImageUrl } : {}),
      };

      onApply(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar la portada o los datos.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="modal-backdrop bgg-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="bgg-modal-title"
    >
      <div className="modal-card bgg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="bgg-modal-title" className="auth-title">
            <Globe size={19} /> Importar desde BoardGameGeek
          </h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="bgg-body">
          {error && <div className="form-error">{error}</div>}

          {!detail ? (
            <>
              <p className="auth-hint">
                Buscá por nombre (ej. <strong>Hues and Cues</strong>, <strong>Dixit</strong>,{' '}
                <strong>Azul</strong>) o pegá directamente el link o ID de BoardGameGeek (ej.{' '}
                <code>boardgamegeek.com/boardgame/302520</code>). Antes de aplicar nada vas a poder
                elegir tu edición exacta y confirmar cada campo.
              </p>

              <form className="inline-add-row" onSubmit={handleSearch}>
                <input
                  type="text"
                  value={query}
                  autoFocus
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Nombre del juego, URL o ID de BGG..."
                />
                <button type="submit" className="btn btn-primary" disabled={searching || !query.trim()}>
                  {searching ? <Loader2 size={15} className="spin" /> : <Search size={15} />}
                  Buscar
                </button>
              </form>

              {loadingDetail && (
                <div className="bgg-loading">
                  <Loader2 size={20} className="spin" /> Cargando ficha y ediciones desde BGG...
                </div>
              )}

              {!loadingDetail && hits.length > 0 && (
                <div className="bgg-hits-list">
                  {hits.map((hit) => (
                    <div key={hit.bggId} className="bgg-hit-card">
                      <div className="bgg-hit-thumb">
                        {hit.thumbnailUrl ? (
                          <img src={hit.thumbnailUrl} alt={hit.name} />
                        ) : (
                          <Sparkles size={20} />
                        )}
                      </div>
                      <div className="bgg-hit-info">
                        <div className="bgg-hit-title-row">
                          <strong>{hit.name}</strong>
                          {hit.yearPublished && <span className="bgg-year">({hit.yearPublished})</span>}
                          <a
                            href={hit.bggUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="bgg-ext-link"
                            onClick={(e) => e.stopPropagation()}
                          >
                            BGG #{hit.bggId} <ExternalLink size={12} />
                          </a>
                        </div>
                        {hit.shortDescription && <p>{hit.shortDescription}</p>}
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => void handleSelectHit(hit)}
                      >
                        Elegir
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {!searching && !loadingDetail && searchedOnce && hits.length === 0 && (
                <div className="bgg-empty">
                  <p>
                    No encontramos resultados automáticos para esa búsqueda. Si el juego es muy
                    nuevo o local, abrí{' '}
                    <a href="https://boardgamegeek.com" target="_blank" rel="noreferrer">
                      boardgamegeek.com
                    </a>{' '}
                    y pegá acá el link o ID del juego (ej. <code>302520</code>).
                  </p>
                </div>
              )}
            </>
          ) : (
            <div className="bgg-confirm-wrap">
              <div className="bgg-confirm-top">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDetail(null)}
                >
                  <ArrowLeft size={14} /> Volver a resultados
                </button>
                <a
                  href={detail.bggUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="bgg-ext-link"
                >
                  Abrir ficha en BoardGameGeek <ExternalLink size={13} />
                </a>
              </div>

              <div className="bgg-preview-banner">
                <div className="bgg-preview-img">
                  {effectiveImage ? (
                    <img src={effectiveImage} alt={effectiveName} />
                  ) : (
                    <Sparkles size={26} />
                  )}
                </div>
                <div className="bgg-preview-meta">
                  <h3>{effectiveName}</h3>
                  <p className="bgg-preview-sub">
                    {effectivePublisher || 'Editorial sin definir'}
                    {selectedVersion?.yearPublished
                      ? ` · ${selectedVersion.yearPublished}`
                      : detail.yearPublished
                        ? ` · ${detail.yearPublished}`
                        : ''}
                  </p>
                  <div className="game-stats">
                    {detail.minPlayers && detail.maxPlayers && (
                      <span className="stat-pill">
                        {detail.minPlayers}–{detail.maxPlayers} jug.
                      </span>
                    )}
                    {detail.durationMinutes && (
                      <span className="stat-pill">{formatDuration(detail)}</span>
                    )}
                    {detail.minAge && <span className="stat-pill">{detail.minAge}+</span>}
                  </div>
                </div>
              </div>

              {detail.versions.length > 0 && (
                <div className="bgg-versions-section">
                  <span className="bgg-section-label">
                    1. Elegí tu edición / editorial ({detail.versions.length} versiones encontradas —
                    español e inglés primero)
                  </span>
                  <div className="bgg-versions-grid">
                    <button
                      type="button"
                      className={`bgg-version-btn ${selectedVersionId === null ? 'selected' : ''}`}
                      onClick={() => setSelectedVersionId(null)}
                    >
                      <div className="bgg-version-thumb">
                        {detail.imageUrl ? <img src={detail.imageUrl} alt={detail.name} /> : <Sparkles size={16} />}
                      </div>
                      <div className="bgg-version-text">
                        <strong>Ficha general ({detail.name})</strong>
                        <span>{detail.publishers[0] ?? 'BGG'} · {detail.yearPublished ?? ''}</span>
                      </div>
                    </button>

                    {detail.versions.map((v) => (
                      <button
                        key={v.versionId}
                        type="button"
                        className={`bgg-version-btn ${selectedVersionId === v.versionId ? 'selected' : ''}`}
                        onClick={() => setSelectedVersionId(v.versionId)}
                      >
                        <div className="bgg-version-thumb">
                          {v.thumbnailUrl ? <img src={v.thumbnailUrl} alt={v.name} /> : <Sparkles size={16} />}
                        </div>
                        <div className="bgg-version-text">
                          <strong>{v.name}</strong>
                          <span>
                            {v.publishers.join(', ') || 'Sin editorial'}
                            {v.languages.length > 0 ? ` · ${v.languages.join('/')}` : ''}
                            {v.yearPublished ? ` (${v.yearPublished})` : ''}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="bgg-fields-section">
                <span className="bgg-section-label">2. Confirmá qué datos cargar al formulario</span>
                <div className="bgg-checks-grid">
                  <label className="checkbox-row">
                    <input type="checkbox" checked={applyName} onChange={(e) => setApplyName(e.target.checked)} />
                    <span>Nombre: <strong>{effectiveName}</strong></span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={applyPublisher}
                      disabled={!effectivePublisher}
                      onChange={(e) => setApplyPublisher(e.target.checked)}
                    />
                    <span>Editorial: <strong>{effectivePublisher || '—'}</strong></span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={applyPlayers}
                      disabled={!detail.minPlayers && !detail.maxPlayers}
                      onChange={(e) => setApplyPlayers(e.target.checked)}
                    />
                    <span>
                      Jugadores: <strong>{detail.minPlayers ?? '?'}–{detail.maxPlayers ?? '?'}</strong>
                    </span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={applyAge}
                      disabled={!detail.minAge}
                      onChange={(e) => setApplyAge(e.target.checked)}
                    />
                    <span>Edad mínima: <strong>{detail.minAge ? `${detail.minAge}+` : '—'}</strong></span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={applyDuration}
                      disabled={!detail.durationMinutes}
                      onChange={(e) => setApplyDuration(e.target.checked)}
                    />
                    <span>
                      Duración:{' '}
                      <strong>{detail.durationMinutes ? formatDuration(detail) : '—'}</strong>
                    </span>
                  </label>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={applyMoods}
                      disabled={detail.suggestedMoods.length === 0}
                      onChange={(e) => setApplyMoods(e.target.checked)}
                    />
                    <span>Categorías: <strong>{detail.suggestedMoods.join(', ') || '—'}</strong></span>
                  </label>
                  {detail.shortDescription && (
                    <label className="checkbox-row bgg-check-full">
                      <input
                        type="checkbox"
                        checked={applyDescription}
                        onChange={(e) => setApplyDescription(e.target.checked)}
                      />
                      <span>
                        Descripción (en inglés de BGG): <em>{detail.shortDescription}</em>
                      </span>
                    </label>
                  )}
                  <label className="checkbox-row bgg-check-full">
                    <input
                      type="checkbox"
                      checked={applyImage}
                      disabled={!effectiveImage}
                      onChange={(e) => setApplyImage(e.target.checked)}
                    />
                    <span>Usar portada de esta edición</span>
                  </label>
                  {applyImage && effectiveImage && (
                    <label className="checkbox-row bgg-check-sub">
                      <input
                        type="checkbox"
                        checked={downloadImageLocally}
                        onChange={(e) => setDownloadImageLocally(e.target.checked)}
                      />
                      <span>Guardar una copia local en mi servidor (recomendado)</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" className="btn btn-ghost" onClick={onClose}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={applying}
                  onClick={() => void handleConfirm()}
                >
                  {applying ? <Loader2 size={15} className="spin" /> : <Check size={16} />}
                  {applying ? 'Importando...' : 'Confirmar y cargar al formulario'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
