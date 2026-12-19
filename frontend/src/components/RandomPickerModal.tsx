import { useEffect, useState } from 'react';
import { Clock, Dices, Eye, Sparkles, Users, X } from 'lucide-react';
import type { BoardGame } from '../types';
import { formatDuration, formatPlayers, moodToneClass } from '../utils/filterGames';

interface RandomPickerModalProps {
  open: boolean;
  pool: BoardGame[];
  onClose: () => void;
  onOpenDetail: (game: BoardGame) => void;
}

export function RandomPickerModal({ open, pool, onClose, onOpenDetail }: RandomPickerModalProps) {
  const [picked, setPicked] = useState<BoardGame | null>(null);
  const [rolling, setRolling] = useState(false);

  const roll = () => {
    if (pool.length === 0) {
      setPicked(null);
      return;
    }
    if (pool.length === 1) {
      setPicked(pool[0]);
      return;
    }

    setRolling(true);
    let ticks = 0;
    const totalTicks = 12;
    const timer = window.setInterval(() => {
      ticks++;
      const idx = Math.floor(Math.random() * pool.length);
      setPicked(pool[idx]);
      if (ticks >= totalTicks) {
        window.clearInterval(timer);
        setRolling(false);
      }
    }, 65);
  };

  useEffect(() => {
    if (open) roll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card picker-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Cerrar">
          <X size={20} />
        </button>

        <div className="picker-header">
          <span className="picker-eyebrow">
            <Dices size={15} /> Ruleta sobre {pool.length} {pool.length === 1 ? 'juego' : 'juegos'}
          </span>
          <h2>¿Qué jugamos hoy?</h2>
        </div>

        {picked ? (
          <div className={`picker-result ${rolling ? 'is-rolling' : ''}`}>
            <div className="picker-cover">
              {picked.imageUrl ? (
                <img src={picked.imageUrl} alt={picked.name} />
              ) : (
                <div className="cover-placeholder">
                  <Sparkles size={32} />
                  <span>{picked.name}</span>
                </div>
              )}
            </div>
            <h3>{picked.name}</h3>
            <p className="picker-pub">{picked.publisher}</p>
            <div className="game-stats centered">
              <span className="stat-pill">
                <Users size={13} />
                {formatPlayers(picked)}
              </span>
              <span className="stat-pill">
                <Clock size={13} />
                {formatDuration(picked)}
              </span>
              <span className="stat-pill">{picked.minAge}+</span>
            </div>
            {picked.moods.length > 0 && (
              <div className="mood-list centered">
                {picked.moods.map((m) => (
                  <span key={m} className={`mood-pill ${moodToneClass(m)}`}>
                    {m}
                  </span>
                ))}
              </div>
            )}
            {picked.description && <p className="picker-desc">{picked.description}</p>}

            <div className="picker-actions">
              <button type="button" className="btn btn-primary" disabled={rolling} onClick={roll}>
                <Dices size={16} /> Tirar de nuevo
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={rolling}
                onClick={() => {
                  onClose();
                  onOpenDetail(picked);
                }}
              >
                <Eye size={16} /> Ver ficha
              </button>
            </div>
          </div>
        ) : (
          <p className="picker-empty">No hay juegos que coincidan con los filtros actuales.</p>
        )}
      </div>
    </div>
  );
}
