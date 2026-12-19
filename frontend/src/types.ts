export interface GameExpansion {
  name: string;
  summary: string | null;
  imageUrl: string | null;
  addsPlayers: boolean;
  newMaxPlayers: number | null;
  difficulty: string | null;
  minAge: number | null;
  durationMinutes: number | null;
}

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
  expansions: GameExpansion[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  bggId: number | null;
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
  expansions: GameExpansion[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  bggId?: number | null;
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

export interface BggSearchHit {
  bggId: number;
  name: string;
  yearPublished: number | null;
  thumbnailUrl: string | null;
  shortDescription: string | null;
  bggUrl: string;
}

export interface BggVersion {
  versionId: number;
  name: string;
  yearPublished: number | null;
  publishers: string[];
  languages: string[];
  imageUrl: string | null;
  thumbnailUrl: string | null;
}

export interface BggGameDetail {
  bggId: number;
  name: string;
  yearPublished: number | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  minAge: number | null;
  durationMinutes: number | null;
  shortDescription: string | null;
  imageUrl: string | null;
  bggUrl: string;
  suggestedMoods: string[];
  publishers: string[];
  categories: string[];
  versions: BggVersion[];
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
