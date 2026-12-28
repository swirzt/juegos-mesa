import type { ThemePaletteId } from './utils/palettes';

export type GameVisibility = 'private' | 'normal' | 'public';

export interface UserProfile {
  id: string;
  username: string;
  email: string | null;
  displayName: string;
  customSlug: string;
  collectionTitle: string | null;
  collectionSubtitle: string | null;
  themePalette: ThemePaletteId;
  role: 'SuperAdmin' | 'User' | string;
}

export interface UserPublicProfile {
  displayName: string;
  customSlug: string;
  collectionTitle: string;
  collectionSubtitle: string | null;
  themePalette: ThemePaletteId;
}

export interface DirectoryUser {
  customSlug: string;
  displayName: string;
  collectionTitle: string;
  collectionSubtitle: string | null;
  themePalette: ThemePaletteId;
  visibleGamesCount: number;
  publicGamesCount: number;
}

export interface GameExpansion {
  name: string;
  summary: string | null;
  imageUrl: string | null;
  addsPlayers: boolean;
  newMaxPlayers: number | null;
  difficulty: string | null;
  minAge: number | null;
  durationMinutes: number | null;
  maxDurationMinutes?: number | null;
}

export interface BoardGame {
  id: string;
  ownerId: string;
  slug: string;
  name: string;
  minPlayers: number;
  maxPlayers: number;
  unlimitedPlayers: boolean;
  publisher: string;
  moods: string[];
  minAge: number;
  durationMinutes: number | null;
  maxDurationMinutes: number | null;
  durationEstimated: boolean;
  expansions: GameExpansion[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  bggId: number | null;
  isFavorite: boolean;
  playCount: number;
  visibility: GameVisibility;
  copiedFromGameId: string | null;
  copiedFromOwner: string | null;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface UserCatalogResponse {
  owner: UserPublicProfile;
  isOwner: boolean;
  games: BoardGame[];
}

export interface CommunityGame {
  game: BoardGame;
  ownerDisplayName: string;
  ownerSlug: string;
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
  maxDurationMinutes: number | null;
  expansions: GameExpansion[];
  description: string;
  notes: string | null;
  imageUrl: string | null;
  bggId?: number | null;
  isFavorite?: boolean;
  playCount?: number;
  visibility: GameVisibility;
  copiedFromGameId?: string | null;
  copiedFromOwner?: string | null;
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
  user: UserProfile;
}

export interface InvitePreview {
  code: string;
  recipientEmail: string | null;
  expiresAtUtc: string;
  valid: boolean;
  message: string | null;
}

export interface InviteItem {
  id: string;
  code: string;
  recipientEmail: string | null;
  note: string | null;
  status: 'active' | 'used' | 'expired' | 'revoked' | string;
  createdAtUtc: string;
  expiresAtUtc: string;
  usedAtUtc: string | null;
  usedByUsername: string | null;
  revokedAtUtc: string | null;
  registerUrl: string;
}

export interface AdminUserSummary {
  id: string;
  username: string;
  displayName: string;
  customSlug: string;
  email: string | null;
  role: string;
  gamesCount: number;
  createdAtUtc: string;
}

export interface ApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  createdAtUtc: string;
  lastUsedAtUtc: string | null;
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
  maxDurationMinutes: number | null;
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
  minDuration: number | null;
  maxDuration: number | null;
  ageMode: 'all' | 'kids' | 'family' | 'adult-only';
  hasExpansions: boolean;
  onlyFavorites: boolean;
  sort: SortOption;
}
