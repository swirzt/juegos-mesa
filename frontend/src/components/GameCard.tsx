import { useState } from 'react';
import { Clock, EyeOff, Globe, Layers, Sparkles, Star, Users } from 'lucide-react';
import type { BoardGame } from '../types';
import { formatDuration, formatPlayers, moodToneClass } from '../utils/filterGames';

interface GameCardProps {
  game: BoardGame;
  showVisibilityBadge?: boolean;
  onSelect: (game: BoardGame) => void;
}

export function GameCard({ game, showVisibilityBadge = false, onSelect }: GameCardProps) {
  const [imgBroken, setImgBroken] = useState(false);

  return (
    <article
      className="game-card"
      onClick={() => onSelect(game)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(game);
        }
      }}
    >
      <div className="game-card-media">
        {game.imageUrl && !imgBroken ? (
          <img
            src={game.imageUrl}
            alt={`Portada de ${game.name}`}
            loading="lazy"
            decoding="async"
            onError={() => setImgBroken(true)}
          />
        ) : (
          <div className="cover-placeholder" aria-hidden="true">
            <Sparkles size={28} />
            <span>{game.name}</span>
          </div>
        )}

        <div className="card-badges">
          {showVisibilityBadge && game.visibility === 'private' && (
            <span className="badge badge-private" title="Juego privado (oculto en tu web)">
              <EyeOff size={11} /> Privado
            </span>
          )}
          {showVisibilityBadge && game.visibility === 'public' && (
            <span className="badge badge-public" title="Público (otros pueden copiarlo)">
              <Globe size={11} />
            </span>
          )}
          {game.isFavorite && (
            <span className="badge badge-fav" title="Favorito">
              <Star size={12} fill="currentColor" />
            </span>
          )}
          {game.minAge >= 18 && <span className="badge badge-adult">+18</span>}
          {game.expansions.length > 0 && (
            <span className="badge badge-exp" title={`${game.expansions.length} expansiones`}>
              <Layers size={11} />+{game.expansions.length}
            </span>
          )}
        </div>
      </div>

      <div className="game-card-body">
        <div className="game-card-header">
          <h3 className="game-title">{game.name}</h3>
          <span className="game-publisher">{game.publisher}</span>
        </div>

        <div className="game-stats">
          <span className="stat-pill" title="Jugadores">
            <Users size={13} />
            {formatPlayers(game)}
          </span>
          <span className="stat-pill" title={game.durationEstimated ? 'Duración aproximada' : 'Duración'}>
            <Clock size={13} />
            {formatDuration(game)}
          </span>
          <span className="stat-pill" title="Edad mínima">
            {game.minAge}+
          </span>
        </div>

        {game.moods.length > 0 && (
          <div className="mood-list">
            {game.moods.slice(0, 3).map((m) => (
              <span key={m} className={`mood-pill ${moodToneClass(m)}`}>
                {m}
              </span>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}
