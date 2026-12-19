import type {
  AuthSession,
  BggGameDetail,
  BggSearchHit,
  BoardGame,
  UpsertBoardGamePayload,
} from './types';

const TOKEN_STORAGE_KEY = 'juegos_mesa_admin_session';

export function loadStoredSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    if (!parsed.token || new Date(parsed.expiresAtUtc).getTime() <= Date.now()) {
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
  listGames: () => apiRequest<BoardGame[]>('/api/games'),

  login: (username: string, password: string) =>
    apiRequest<AuthSession>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),

  verifySession: (token: string) =>
    apiRequest<{ username: string; authenticated: boolean }>('/api/auth/me', {}, token),

  changePassword: (token: string, currentPassword: string, newPassword: string) =>
    apiRequest<{ message: string }>(
      '/api/auth/change-password',
      {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      token,
    ),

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
