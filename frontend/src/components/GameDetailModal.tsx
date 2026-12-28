import { useEffect, useState } from 'react';
import {
  Building2,
  Cake,
  Clock,
  Copy,
  Dices,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  Globe,
  Layers,
  Pencil,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { BoardGame } from '../types';
import { formatDuration, formatPlayers, moodToneClass } from '../utils/filterGames';

interface GameDetailModalProps {
  game: BoardGame | null;
  isAdmin: boolean;
  canImport?: boolean;
  onClose: () => void;
  onEdit: (game: BoardGame) => void;
  onDelete: (game: BoardGame) => Promise<void>;
  onToggleFavorite: (game: BoardGame) => Promise<void>;
  onRecordPlay: (game: BoardGame, delta: number) => Promise<void>;
  onImport?: (game: BoardGame) => void;
}

export function GameDetailModal({
  game,
  isAdmin,
  canImport = false,
  onClose,
  onEdit,
  onDelete,
  onToggleFavorite,
  onRecordPlay,
  onImport,
}: GameDetailModalProps) {
  const [imgBroken, setImgBroken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setImgBroken(false);
    setConfirmDelete(false);
  }, [game?.id]);

  useEffect(() => {
    if (!game) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [game, onClose]);

  if (!game) return null;

  const handleAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="detail-title">
      <div className="modal-card detail-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
          <X size={20} />
        </button>

        <div className="detail-layout">
          <div className="detail-cover">
            {game.imageUrl && !imgBroken ? (
              <img src={game.imageUrl} alt={`Portada de ${game.name}`} onError={() => setImgBroken(true)} />
            ) : (
              <div className="cover-placeholder large">
                <Sparkles size={40} />
                <span>{game.name}</span>
              </div>
            )}
          </div>

          <div className="detail-content">
            <div className="detail-eyebrow">
              <Building2 size={14} />
              <span>{game.publisher}</span>
              {game.playCount > 0 && (
                <span className="detail-plays">· {game.playCount} {game.playCount === 1 ? 'partida' : 'partidas'}</span>
              )}
              {game.bggId && (
                <a
                  href={`https://boardgamegeek.com/boardgame/${game.bggId}`}
                  target="_blank"
                  rel="noreferrer"
                  className="bgg-ext-link"
                >
                  · BGG <ExternalLink size={12} />
                </a>
              )}
              {isAdmin && (
                <span className={`visibility-inline-tag vis-${game.visibility}`}>
                  {game.visibility === 'public' ? (
                    <>
                      <Globe size={11} /> Público
                    </>
                  ) : game.visibility === 'private' ? (
                    <>
                      <EyeOff size={11} /> Privado
                    </>
                  ) : (
                    <>
                      <Eye size={11} /> Normal
                    </>
                  )}
                </span>
              )}
            </div>

            <h2 id="detail-title" className="detail-title">
              {game.name}
            </h2>

            {game.moods.length > 0 && (
              <div className="mood-list detail-moods">
                {game.moods.map((m) => (
                  <span key={m} className={`mood-pill ${moodToneClass(m)}`}>
                    {m}
                  </span>
                ))}
              </div>
            )}

            <div className="detail-specs">
              <div className="spec-box">
                <Users size={18} />
                <div>
                  <span className="spec-label">Jugadores</span>
                  <strong>{formatPlayers(game)}</strong>
                </div>
              </div>
              <div className="spec-box">
                <Clock size={18} />
                <div>
                  <span className="spec-label">Duración</span>
                  <strong>{formatDuration(game)}</strong>
                </div>
              </div>
              <div className="spec-box">
                <Cake size={18} />
                <div>
                  <span className="spec-label">Edad mínima</span>
                  <strong>{game.minAge}+ años</strong>
                </div>
              </div>
            </div>

            {game.description && <p className="detail-description">{game.description}</p>}

            {game.expansions.length > 0 && (
              <div className="detail-section">
                <h4 className="detail-section-title">
                  <Layers size={15} />
                  Expansiones que tengo ({game.expansions.length})
                </h4>
                <div className="expansions-cards-list">
                  {game.expansions.map((exp) => (
                    <div key={exp.name} className="expansion-card">
                      {exp.imageUrl && (
                        <div className="expansion-card-thumb">
                          <img src={exp.imageUrl} alt={exp.name} loading="lazy" />
                        </div>
                      )}
                      <div className="expansion-card-body">
                        <div className="expansion-card-head">
                          <strong>{exp.name}</strong>
                          <div className="expansion-meta-pills">
                            {exp.addsPlayers && (
                              <span className="exp-meta-pill accent">
                                <UserPlus size={11} />
                                {exp.newMaxPlayers ? `Hasta ${exp.newMaxPlayers} jug.` : '+ jugadores'}
                              </span>
                            )}
                            {exp.difficulty && (
                              <span className="exp-meta-pill">
                                <Gauge size={11} />
                                {exp.difficulty}
                              </span>
                            )}
                            {exp.minAge && exp.minAge !== game.minAge && (
                              <span className="exp-meta-pill">{exp.minAge}+</span>
                            )}
                            {exp.durationMinutes &&
                              (exp.durationMinutes !== game.durationMinutes ||
                                (exp.maxDurationMinutes ?? null) !== (game.maxDurationMinutes ?? null)) && (
                                <span className="exp-meta-pill">
                                  <Clock size={11} />{' '}
                                  {formatDuration({
                                    durationMinutes: exp.durationMinutes,
                                    maxDurationMinutes: exp.maxDurationMinutes,
                                  })}
                                </span>
                              )}
                          </div>
                        </div>
                        {exp.summary && <p className="expansion-card-summary">{exp.summary}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isAdmin && game.notes && (
              <div className="detail-section detail-notes">
                <h4 className="detail-section-title">
                  <StickyNote size={15} />
                  Notas personales (solo admin)
                </h4>
                <p>{game.notes}</p>
              </div>
            )}

            {canImport && onImport && game.visibility === 'public' && (
              <div className="detail-admin-bar">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onImport(game)}
                >
                  <Copy size={15} />
                  Importar copia a mi ludoteca
                </button>
              </div>
            )}

            {isAdmin && (
              <div className="detail-admin-bar">
                <button
                  type="button"
                  className={`btn btn-ghost ${game.isFavorite ? 'is-fav-active' : ''}`}
                  disabled={busy}
                  onClick={() => handleAction(() => onToggleFavorite(game))}
                >
                  <Star size={16} fill={game.isFavorite ? 'currentColor' : 'none'} />
                  {game.isFavorite ? 'Favorito' : 'Marcar favorito'}
                </button>

                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={busy}
                  onClick={() => handleAction(() => onRecordPlay(game, 1))}
                >
                  <Dices size={16} />
                  +1 partida
                </button>

                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onEdit(game)}>
                  <Pencil size={15} />
                  Editar
                </button>

                {!confirmDelete ? (
                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    disabled={busy}
                    onClick={() => setConfirmDelete(true)}
                  >
                    <Trash2 size={15} />
                    Eliminar
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={() => handleAction(() => onDelete(game))}
                  >
                    ¿Confirmar borrado?
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
