import type { BoardGame, FacetCount, FilterState } from '../types';

export const DEFAULT_FILTERS: FilterState = {
  q: '',
  players: null,
  moods: [],
  publisher: '',
  minDuration: null,
  maxDuration: null,
  ageMode: 'all',
  hasExpansions: false,
  onlyFavorites: false,
  sort: 'name-asc',
};

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getEffectiveMaxPlayers(
  game: Pick<BoardGame, 'maxPlayers' | 'unlimitedPlayers' | 'expansions'>,
): number {
  let max = game.maxPlayers;
  for (const exp of game.expansions ?? []) {
    if (exp.addsPlayers && exp.newMaxPlayers && exp.newMaxPlayers > max) {
      max = exp.newMaxPlayers;
    }
  }
  return max;
}

export function formatPlayers(
  game: Pick<BoardGame, 'minPlayers' | 'maxPlayers' | 'unlimitedPlayers' | 'expansions'>,
): string {
  if (game.unlimitedPlayers || game.maxPlayers >= 99) {
    return `${game.minPlayers}+`;
  }
  const effectiveMax = getEffectiveMaxPlayers(game);
  if (game.minPlayers === effectiveMax) {
    return `${game.minPlayers}`;
  }
  if (effectiveMax > game.maxPlayers) {
    return `${game.minPlayers}–${game.maxPlayers} (${effectiveMax} c/exp)`;
  }
  return `${game.minPlayers}–${game.maxPlayers}`;
}

export function getDurationBounds(
  game: Pick<BoardGame, 'durationMinutes'> & { maxDurationMinutes?: number | null },
): { min: number; max: number } | null {
  if (!game.durationMinutes || game.durationMinutes <= 0) return null;
  const min = game.durationMinutes;
  const max =
    game.maxDurationMinutes && game.maxDurationMinutes > min ? game.maxDurationMinutes : min;
  return { min, max };
}

export function formatDuration(
  game: Pick<BoardGame, 'durationMinutes'> & {
    maxDurationMinutes?: number | null;
    durationEstimated?: boolean;
  },
): string {
  const bounds = getDurationBounds(game);
  if (!bounds) return 'Varía';
  const prefix = game.durationEstimated ? '~' : '';
  if (bounds.max > bounds.min) {
    if (bounds.min >= 60 && bounds.min % 60 === 0 && bounds.max >= 60 && bounds.max % 60 === 0) {
      return `${prefix}${bounds.min / 60}–${bounds.max / 60} h`;
    }
    return `${prefix}${bounds.min}–${bounds.max} min`;
  }
  if (bounds.min >= 60 && bounds.min % 60 === 0) {
    const hrs = bounds.min / 60;
    return `${prefix}${hrs} h`;
  }
  return `${prefix}${bounds.min} min`;
}

export function formatDurationFilterLabel(
  minDuration: number | null,
  maxDuration: number | null,
): string | null {
  if (minDuration === null && maxDuration === null) return null;
  if (minDuration !== null && maxDuration !== null) {
    if (minDuration === maxDuration) {
      return formatDuration({ durationMinutes: minDuration });
    }
    if (minDuration < maxDuration) {
      return formatDuration({ durationMinutes: minDuration, maxDurationMinutes: maxDuration });
    }
    return `${minDuration}–${maxDuration} min`;
  }
  if (maxDuration !== null) {
    return `hasta ${formatDuration({ durationMinutes: maxDuration })}`;
  }
  return `desde ${formatDuration({ durationMinutes: minDuration })}`;
}

export function filterAndSortGames(games: BoardGame[], filters: FilterState): BoardGame[] {
  const term = normalizeText(filters.q);

  const filtered = games.filter((g) => {
    if (term) {
      const expText = g.expansions.flatMap((e) => [e.name, e.summary ?? '', e.difficulty ?? '']);
      const hay = normalizeText(
        [g.name, g.publisher, g.description, g.notes ?? '', ...g.moods, ...expText].join(' '),
      );
      if (!hay.includes(term)) return false;
    }

    if (filters.players !== null) {
      const p = filters.players;
      if (g.minPlayers > p) return false;
      if (!g.unlimitedPlayers && getEffectiveMaxPlayers(g) < p) return false;
    }

    if (filters.moods.length > 0) {
      const gameMoods = g.moods.map((m) => normalizeText(m));
      const matchesAny = filters.moods.some((wanted) => gameMoods.includes(normalizeText(wanted)));
      if (!matchesAny) return false;
    }

    if (filters.publisher) {
      if (normalizeText(g.publisher) !== normalizeText(filters.publisher)) return false;
    }

    if (filters.minDuration !== null || filters.maxDuration !== null) {
      const bounds = getDurationBounds(g);
      if (!bounds) return false;
      if (filters.minDuration !== null && bounds.max < filters.minDuration) return false;
      if (filters.maxDuration !== null && bounds.min > filters.maxDuration) return false;
    }

    if (filters.ageMode === 'kids' && g.minAge > 8) return false;
    if (filters.ageMode === 'family' && g.minAge >= 18) return false;
    if (filters.ageMode === 'adult-only' && g.minAge < 18) return false;

    if (filters.hasExpansions && g.expansions.length === 0) return false;
    if (filters.onlyFavorites && !g.isFavorite) return false;

    return true;
  });

  const collator = new Intl.Collator('es-AR', { sensitivity: 'base' });
  const copy = [...filtered];

  switch (filters.sort) {
    case 'name-desc':
      copy.sort((a, b) => collator.compare(b.name, a.name));
      break;
    case 'duration-asc':
      copy.sort((a, b) => {
        const ba = getDurationBounds(a);
        const bb = getDurationBounds(b);
        return (
          (ba?.min ?? 9999) - (bb?.min ?? 9999) ||
          (ba?.max ?? 9999) - (bb?.max ?? 9999) ||
          collator.compare(a.name, b.name)
        );
      });
      break;
    case 'duration-desc':
      copy.sort((a, b) => {
        const ba = getDurationBounds(a);
        const bb = getDurationBounds(b);
        return (
          (bb?.max ?? -1) - (ba?.max ?? -1) ||
          (bb?.min ?? -1) - (ba?.min ?? -1) ||
          collator.compare(a.name, b.name)
        );
      });
      break;
    case 'players-desc':
      copy.sort(
        (a, b) =>
          (b.unlimitedPlayers ? 999 : getEffectiveMaxPlayers(b)) -
            (a.unlimitedPlayers ? 999 : getEffectiveMaxPlayers(a)) ||
          collator.compare(a.name, b.name),
      );
      break;
    case 'age-asc':
      copy.sort((a, b) => a.minAge - b.minAge || collator.compare(a.name, b.name));
      break;
    case 'newest':
      copy.sort((a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime());
      break;
    case 'plays-desc':
      copy.sort((a, b) => b.playCount - a.playCount || collator.compare(a.name, b.name));
      break;
    default:
      copy.sort((a, b) => collator.compare(a.name, b.name));
      break;
  }

  return copy;
}

export function computeFacets(games: BoardGame[]): { moods: FacetCount[]; publishers: FacetCount[] } {
  const moodMap = new Map<string, { label: string; count: number }>();
  const pubMap = new Map<string, { label: string; count: number }>();

  for (const g of games) {
    for (const m of g.moods) {
      const key = normalizeText(m);
      if (!key) continue;
      const cur = moodMap.get(key);
      if (cur) cur.count++;
      else moodMap.set(key, { label: m, count: 1 });
    }
    const pKey = normalizeText(g.publisher);
    if (pKey) {
      const cur = pubMap.get(pKey);
      if (cur) cur.count++;
      else pubMap.set(pKey, { label: g.publisher, count: 1 });
    }
  }

  const toSorted = (map: Map<string, { label: string; count: number }>): FacetCount[] =>
    [...map.values()]
      .map((x) => ({ name: x.label, count: x.count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es-AR'));

  return {
    moods: toSorted(moodMap),
    publishers: toSorted(pubMap),
  };
}

export function countActiveFilters(f: FilterState): number {
  let n = 0;
  if (f.q.trim()) n++;
  if (f.players !== null) n++;
  if (f.moods.length > 0) n += f.moods.length;
  if (f.publisher) n++;
  if (f.minDuration !== null || f.maxDuration !== null) n++;
  if (f.ageMode !== 'all') n++;
  if (f.hasExpansions) n++;
  if (f.onlyFavorites) n++;
  return n;
}

export function filtersFromSearchParams(search: string): FilterState {
  const params = new URLSearchParams(search);
  const playersRaw = params.get('players');
  const minDurRaw = params.get('minDuration');
  const maxDurRaw = params.get('maxDuration');
  const ageRaw = params.get('age');
  const sortRaw = params.get('sort') as FilterState['sort'] | null;

  return {
    q: params.get('q') ?? '',
    players: playersRaw && Number(playersRaw) > 0 ? Number(playersRaw) : null,
    moods: (params.get('mood') ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    publisher: params.get('publisher') ?? '',
    minDuration: minDurRaw && Number(minDurRaw) > 0 ? Number(minDurRaw) : null,
    maxDuration: maxDurRaw && Number(maxDurRaw) > 0 ? Number(maxDurRaw) : null,
    ageMode: ageRaw === 'kids' || ageRaw === 'family' || ageRaw === 'adult-only' ? ageRaw : 'all',
    hasExpansions: params.get('expansions') === '1',
    onlyFavorites: params.get('fav') === '1',
    sort: sortRaw ?? 'name-asc',
  };
}

export function filtersToSearchParams(f: FilterState): string {
  const params = new URLSearchParams();
  if (f.q.trim()) params.set('q', f.q.trim());
  if (f.players !== null) params.set('players', String(f.players));
  if (f.moods.length > 0) params.set('mood', f.moods.join(','));
  if (f.publisher) params.set('publisher', f.publisher);
  if (f.minDuration !== null) params.set('minDuration', String(f.minDuration));
  if (f.maxDuration !== null) params.set('maxDuration', String(f.maxDuration));
  if (f.ageMode !== 'all') params.set('age', f.ageMode);
  if (f.hasExpansions) params.set('expansions', '1');
  if (f.onlyFavorites) params.set('fav', '1');
  if (f.sort !== 'name-asc') params.set('sort', f.sort);
  const str = params.toString();
  return str ? `?${str}` : '';
}

const MOOD_TONE_MAP: Record<string, string> = {
  party: 'tone-party',
  casual: 'tone-casual',
  familiar: 'tone-familiar',
  estrategia: 'tone-estrategia',
  cartas: 'tone-cartas',
  palabras: 'tone-palabras',
  trivia: 'tone-trivia',
  deduccion: 'tone-deduccion',
  rapidez: 'tone-rapidez',
  'picante +18': 'tone-picante',
};

export function moodToneClass(mood: string): string {
  return MOOD_TONE_MAP[normalizeText(mood)] ?? 'tone-default';
}
