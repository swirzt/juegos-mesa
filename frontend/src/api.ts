import type {
  AdminUserSummary,
  ApiTokenItem,
  AuthSession,
  BggGameDetail,
  BggSearchHit,
  BoardGame,
  CommunityGame,
  DirectoryUser,
  InviteItem,
  InvitePreview,
  UpsertBoardGamePayload,
  UserCatalogResponse,
  UserProfile,
} from './types';

const TOKEN_STORAGE_KEY = 'juegos_mesa_admin_session';

export function loadStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed.token || !parsed.user || new Date(parsed.expiresAtUtc).getTime() <= Date.now()) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveSession(session: AuthSession | null): void {
  if (!session) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } else {
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(session));
  }
}

async function apiRequest<T>(path: string, init: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    let message = `Error ${res.status}`;
    try {
      const body = (await res.json()) as { message?: string; title?: string };
      message = body.message || body.title || message;
    } catch {
      // ignore non-json error body
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  // Public directory & user catalogs
  getDirectory: () => apiRequest<DirectoryUser[]>('/api/catalog/directory'),

  getUserCatalog: (userSlug: string, token?: string | null) =>
    apiRequest<UserCatalogResponse>(`/api/catalog/${encodeURIComponent(userSlug)}`, {}, token),

  getCommunityGames: (token: string, q?: string) =>
    apiRequest<CommunityGame[]>(
      `/api/catalog/community${q ? `?q=${encodeURIComponent(q)}` : ''}`,
      {},
      token,
    ),

  // Auth & Profile
  login: (username: string, password: string) =>
    apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  previewInvite: (code: string) =>
    apiRequest<InvitePreview>(`/api/auth/invite/${encodeURIComponent(code)}`),

  register: (payload: {
    inviteCode: string;
    username: string;
    email: string | null;
    displayName: string;
    customSlug: string;
    password: string;
    themePalette?: string;
  }) =>
    apiRequest<AuthSession>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkSlug: (slug: string, token?: string | null) =>
    apiRequest<{ slug: string; available: boolean; message: string | null }>(
      `/api/auth/check-slug/${encodeURIComponent(slug)}`,
      {},
      token,
    ),

  verifySession: (token: string) =>
    apiRequest<{ username: string; authenticated: boolean; user: UserProfile }>('/api/auth/me', {}, token),

  updateProfile: (
    token: string,
    payload: {
      displayName: string;
      customSlug: string;
      email: string | null;
      collectionTitle: string | null;
      collectionSubtitle: string | null;
      themePalette: string;
    },
  ) =>
    apiRequest<UserProfile>(
      '/api/auth/profile',
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    apiRequest<{ message: string }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      token,
    ),

  // Games CRUD (authenticated user's own collection)
  listGames: (token?: string | null) => apiRequest<BoardGame[]>('/api/games', {}, token),

  createGame: (token: string, payload: UpsertBoardGamePayload) =>
    apiRequest<BoardGame>(
      '/api/games',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  updateGame: (token: string, id: string, payload: UpsertBoardGamePayload) =>
    apiRequest<BoardGame>(
      `/api/games/${id}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
      token,
    ),

  deleteGame: (token: string, id: string) =>
    apiRequest<void>(`/api/games/${id}`, { method: 'DELETE' }, token),

  toggleFavorite: (token: string, id: string) =>
    apiRequest<BoardGame>(`/api/games/${id}/favorite`, { method: 'POST' }, token),

  recordPlay: (token: string, id: string, delta = 1) =>
    apiRequest<BoardGame>(
      `/api/games/${id}/play`,
      {
        method: 'POST',
        body: JSON.stringify({ delta }),
      },
      token,
    ),

  exportJson: (token: string) => apiRequest<BoardGame[]>('/api/games/export', {}, token),

  // Developer API tokens
  listApiTokens: (token: string) => apiRequest<ApiTokenItem[]>('/api/developer/tokens', {}, token),

  createApiToken: (token: string, name: string) =>
    apiRequest<{ token: ApiTokenItem; plainTextToken: string }>(
      '/api/developer/tokens',
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      },
      token,
    ),

  revokeApiToken: (token: string, id: string) =>
    apiRequest<void>(`/api/developer/tokens/${id}`, { method: 'DELETE' }, token),

  // SuperAdmin Invites & Users
  listInvites: (token: string) =>
    apiRequest<{ smtpConfigured: boolean; invites: InviteItem[] }>('/api/admin/invites', {}, token),

  createInvite: (
    token: string,
    payload: { recipientEmail: string | null; note: string | null; sendEmail: boolean },
  ) =>
    apiRequest<{ invite: InviteItem; emailSent: boolean; emailWarning: string | null }>(
      '/api/admin/invites',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      token,
    ),

  revokeInvite: (token: string, id: string) =>
    apiRequest<void>(`/api/admin/invites/${id}`, { method: 'DELETE' }, token),

  listAdminUsers: (token: string) => apiRequest<AdminUserSummary[]>('/api/admin/users', {}, token),

  // BGG & Covers
  bggSearch: (token: string, q: string) =>
    apiRequest<BggSearchHit[]>(`/api/bgg/search?q=${encodeURIComponent(q)}`, {}, token),

  bggDetail: (token: string, bggId: number) =>
    apiRequest<BggGameDetail>(`/api/bgg/game/${bggId}`, {}, token),

  uploadCoverFromUrl: (token: string, url: string, nameHint: string) =>
    apiRequest<{ url: string }>(
      '/api/uploads/cover-from-url',
      {
        method: 'POST',
        body: JSON.stringify({ url, nameHint }),
      },
      token,
    ),

  uploadCover: async (token: string, file: File, nameHint: string): Promise<{ url: string }> => {
    const processed = await compressImageIfLarge(file);
    const form = new FormData();
    form.append('file', processed, processed.name);
    form.append('nameHint', nameHint);
    return apiRequest<{ url: string }>(
      '/api/uploads/cover',
      {
        method: 'POST',
        body: form,
      },
      token,
    );
  },
};

async function compressImageIfLarge(file: File): Promise<File> {
  if (file.size <= 350 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1000;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.84),
    );
    if (!blob || blob.size >= file.size) return file;

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'cover';
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' });
  } catch {
    return file;
  }
}
