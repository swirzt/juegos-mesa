export interface BoardGame {
  id: string;
  slug: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  unlimitedPlayers: boolean;
  publisher: string;
  moods: string[];
  minAge: number;
  durationMinutes: number | null;
  durationEstimated: boolean;
  expansions: string[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  isFavorite: boolean;
  playCount: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface UpsertBoardGamePayload {
  name: string;
  minPlayers: number;
  maxPlayers: number;
  unlimitedPlayers: boolean;
  publisher: string;
  moods: string[];
  minAge: number;
  durationMinutes: number | null;
  expansions: string[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  isFavorite?: boolean;
  playCount?: number;
}

export interface FacetCount {
  name: string;
  count: number;
}

export interface CatalogMeta {
  totalGames: number;
  totalExpansions: number;
  favoriteCount: number;
  totalPlays: number;
  moods: FacetCount[];
  publishers: FacetCount[];
}

export interface AuthSession {
  token: string;
  username: string;
  expiresAtUtc: string;
}

export type SortOption =
  | 'name-asc'
  | 'name-desc'
  | 'duration-asc'
  | 'duration-desc'
  | 'players-desc'
  | 'age-asc'
  | 'newest'
  | 'plays-desc';

export interface FilterState {
  q: string;
  players: number | null;
  moods: string[];
  publisher: string;
  maxDuration: number | null;
  ageMode: 'all' | 'kids' | 'family' | 'adult-only';
  hasExpansions: boolean;
  onlyFavorites: boolean;
  sort: SortOption;
}
