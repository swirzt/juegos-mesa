import { useEffect, useState } from 'react';
import { Clock, Copy, Globe, Layers, Search, Sparkles, Users, X } from 'lucide-react';
import { api } from '../api';
import type { BoardGame, CommunityGame } from '../types';
import { formatDuration, formatPlayers } from '../utils/filterGames';

interface CommunityImportModalProps {
  open: boolean;
  token: string;
  onClose: () => void;
  onSelectTemplate: (game: BoardGame, ownerDisplayName: string) => void;
}

export function CommunityImportModal({
  open,
  token,
  onClose,
  onSelectTemplate,
}: CommunityImportModalProps) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<CommunityGame[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      api
        .getCommunityGames(token, query.trim() || undefined)
        .then((res) => {
          if (active) setItems(res);
        })
        .catch((err) => {
          if (active) setError(err instanceof Error ? err.message : 'No se pudieron cargar juegos públicos.');
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, query, token]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="community-title">
      <div className="modal-card community-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="community-title" className="auth-title">
            <Globe size={19} /> Importar juego público de otro usuario
          </h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="community-modal-body">
          <p className="auth-hint">
            Elegí un juego compartido para traer una copia editable a tu colección. Lo que cambies no modifica los datos de la persona que lo compartió.
          </p>

          <div className="search-input-wrap">
            <Search size={16} className="search-icon" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre, editorial, categoría o usuario..."
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="community-list">
            {loading ? (
              <div className="community-empty">Buscando juegos compartidos...</div>
            ) : items.length === 0 ? (
              <div className="community-empty">
                <Sparkles size={24} />
                <span>No hay juegos públicos que coincidan con esa búsqueda.</span>
              </div>
            ) : (
              items.map(({ game, ownerDisplayName }) => (
                <div key={game.id} className="community-item">
                  <div className="community-thumb">
                    {game.imageUrl ? (
                      <img src={game.imageUrl} alt={game.name} loading="lazy" />
                    ) : (
                      <Sparkles size={18} />
                    )}
                  </div>
                  <div className="community-item-info">
                    <div className="community-item-head">
                      <strong>{game.name}</strong>
                      <span className="community-owner-tag">de {ownerDisplayName}</span>
                    </div>
                    <div className="community-item-sub">
                      <span>{game.publisher}</span>
                      <span>
                        <Users size={12} /> {formatPlayers(game)}
                      </span>
                      <span>
                        <Clock size={12} /> {formatDuration(game)}
                      </span>
                      {game.expansions.length > 0 && (
                        <span>
                          <Layers size={12} /> {game.expansions.length} exp.
                        </span>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onSelectTemplate(game, ownerDisplayName)}
                  >
                    <Copy size={14} /> Copiar
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
