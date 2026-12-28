import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  KeyRound,
  Link2,
  Mail,
  Palette,
  Plus,
  Settings,
  Shield,
  Terminal,
  Trash2,
  User,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AdminUserSummary, ApiTokenItem, AuthSession, InviteItem, UserProfile } from '../types';
import { normalizePalette, THEME_PALETTES, type ThemePaletteId } from '../utils/palettes';
import { navigate } from '../utils/router';

type SettingsTab = 'profile' | 'security' | 'developer' | 'invites';

interface UserSettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  session: AuthSession;
  onClose: () => void;
  onProfileUpdated: (profile: UserProfile) => void;
  onPreviewPalette: (palette: ThemePaletteId | null) => void;
  onToast: (message: string) => void;
}

export function UserSettingsModal({
  open,
  initialTab = 'profile',
  session,
  onClose,
  onProfileUpdated,
  onPreviewPalette,
  onToast,
}: UserSettingsModalProps) {
  const isSuperAdmin = session.user.role === 'SuperAdmin';
  const [tab, setTab] = useState<SettingsTab>(initialTab);

  // Profile state
  const [displayName, setDisplayName] = useState(session.user.displayName);
  const [customSlug, setCustomSlug] = useState(session.user.customSlug);
  const [email, setEmail] = useState(session.user.email ?? '');
  const [collectionTitle, setCollectionTitle] = useState(session.user.collectionTitle ?? '');
  const [collectionSubtitle, setCollectionSubtitle] = useState(session.user.collectionSubtitle ?? '');
  const [themePalette, setThemePalette] = useState<ThemePaletteId>(
    normalizePalette(session.user.themePalette),
  );
  const [slugCheck, setSlugCheck] = useState<{ available: boolean; message: string | null } | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Security state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdError, setPwdError] = useState<string | null>(null);

  // Developer API tokens state
  const [tokens, setTokens] = useState<ApiTokenItem[]>([]);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [newTokenName, setNewTokenName] = useState('');
  const [createdTokenPlain, setCreatedTokenPlain] = useState<string | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenError, setTokenError] = useState<string | null>(null);

  // SuperAdmin Invites & Users state
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [invites, setInvites] = useState<InviteItem[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUserSummary[]>([]);
  const [invitesLoading, setInvitesLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteSendEmail, setInviteSendEmail] = useState(false);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [lastCreatedInvite, setLastCreatedInvite] = useState<{
    invite: InviteItem;
    emailSent: boolean;
    emailWarning: string | null;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      onPreviewPalette(null);
      return;
    }
    setTab(initialTab === 'invites' && !isSuperAdmin ? 'profile' : initialTab);
    setDisplayName(session.user.displayName);
    setCustomSlug(session.user.customSlug);
    setEmail(session.user.email ?? '');
    setCollectionTitle(session.user.collectionTitle ?? '');
    setCollectionSubtitle(session.user.collectionSubtitle ?? '');
    setThemePalette(normalizePalette(session.user.themePalette));
    setProfileError(null);
    setPwdError(null);
    setTokenError(null);
    setInviteError(null);
    setCreatedTokenPlain(null);
    setLastCreatedInvite(null);
  }, [open, initialTab, isSuperAdmin, session.user, onPreviewPalette]);

  useEffect(() => {
    if (!open || tab !== 'profile') return;
    const clean = customSlug.trim().toLowerCase();
    if (!clean || clean === session.user.customSlug) {
      setSlugCheck(null);
      return;
    }
    const t = window.setTimeout(() => {
      api
        .checkSlug(clean, session.token)
        .then((res) => setSlugCheck({ available: res.available, message: res.message }))
        .catch(() => setSlugCheck(null));
    }, 300);
    return () => window.clearTimeout(t);
  }, [open, tab, customSlug, session.token, session.user.customSlug]);

  useEffect(() => {
    if (!open || tab !== 'developer') return;
    let active = true;
    setTokensLoading(true);
    api
      .listApiTokens(session.token)
      .then((list) => {
        if (active) setTokens(list);
      })
      .catch((err) => {
        if (active) setTokenError(err instanceof Error ? err.message : 'No se pudieron cargar los tokens.');
      })
      .finally(() => {
        if (active) setTokensLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, session.token]);

  useEffect(() => {
    if (!open || tab !== 'invites' || !isSuperAdmin) return;
    let active = true;
    setInvitesLoading(true);
    Promise.all([api.listInvites(session.token), api.listAdminUsers(session.token)])
      .then(([invRes, usersRes]) => {
        if (!active) return;
        setSmtpConfigured(invRes.smtpConfigured);
        setInvites(invRes.invites);
        setAdminUsers(usersRes);
      })
      .catch((err) => {
        if (active) setInviteError(err instanceof Error ? err.message : 'No se pudieron cargar las invitaciones.');
      })
      .finally(() => {
        if (active) setInvitesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, tab, isSuperAdmin, session.token]);

  if (!open) return null;

  const copyText = async (text: string, key: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      onToast(toastMsg);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      onToast('No se pudo copiar automáticamente. Copialo manualmente.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileBusy(true);
    try {
      const updated = await api.updateProfile(session.token, {
        displayName: displayName.trim(),
        customSlug: customSlug.trim(),
        email: email.trim() || null,
        collectionTitle: collectionTitle.trim() || null,
        collectionSubtitle: collectionSubtitle.trim() || null,
        themePalette,
      });
      onPreviewPalette(null);
      onProfileUpdated(updated);
      onToast('Perfil, URL y paleta de colores guardados.');
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'No se pudo guardar el perfil.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError(null);
    setPwdBusy(true);
    try {
      const res = await api.changePassword(session.token, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onToast(res.message);
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTokenName.trim()) return;
    setTokenError(null);
    setTokenBusy(true);
    try {
      const res = await api.createApiToken(session.token, newTokenName.trim());
      setTokens((prev) => [res.token, ...prev]);
      setCreatedTokenPlain(res.plainTextToken);
      setNewTokenName('');
      onToast('Token de API generado. Copialo ahora, no se volverá a mostrar.');
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'No se pudo generar el token.');
    } finally {
      setTokenBusy(false);
    }
  };

  const handleRevokeToken = async (id: string) => {
    try {
      await api.revokeApiToken(session.token, id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
      onToast('Token revocado.');
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'No se pudo revocar el token.');
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setInviteError(null);
    setInviteBusy(true);
    try {
      const res = await api.createInvite(session.token, {
        recipientEmail: inviteEmail.trim() || null,
        note: inviteNote.trim() || null,
        sendEmail: smtpConfigured && inviteSendEmail,
      });
      setInvites((prev) => [res.invite, ...prev]);
      setLastCreatedInvite(res);
      setInviteEmail('');
      setInviteNote('');
      onToast(
        res.emailSent
          ? `Invitación ${res.invite.code} enviada por correo.`
          : `Código de invitación ${res.invite.code} generado (válido 7 días).`,
      );
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'No se pudo generar la invitación.');
    } finally {
      setInviteBusy(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    try {
      await api.revokeInvite(session.token, id);
      setInvites((prev) =>
        prev.map((i) => (i.id === id ? { ...i, status: 'revoked', revokedAtUtc: new Date().toISOString() } : i)),
      );
      onToast('Invitación revocada.');
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'No se pudo revocar.');
    }
  };

  const origin = window.location.origin;
  const originHost = origin.replace(/^https?:\/\//, '');
  const apiBase = `${origin}/api/v1`;
  const tokenPlaceholder = createdTokenPlain ?? 'TU_API_TOKEN';

  const curlBulkExample = `curl -X POST "${apiBase}/games/bulk" \\
  -H "Authorization: Bearer ${tokenPlaceholder}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "skipDuplicates": true,
    "downloadExternalCovers": true,
    "games": [
      {
        "name": "Azul",
        "publisher": "Next Move",
        "minPlayers": 2,
        "maxPlayers": 4,
        "minAge": 8,
        "durationMinutes": 30,
        "maxDurationMinutes": 45,
        "moods": ["Estrategia", "Familiar"],
        "description": "Armá mosaicos de azulejos optimizando puntajes.",
        "visibility": "public"
      }
    ]
  }'`;

  const agentPrompt = `Quiero que cargues mis juegos de mesa en mi ludoteca usando esta API REST.

URL base: ${apiBase}
Header de autenticación: Authorization: Bearer ${tokenPlaceholder}

Endpoints disponibles:
1. Listar mis juegos actuales:
   GET ${apiBase}/games
2. Buscar ficha/portada en BoardGameGeek (opcional):
   GET ${apiBase}/bgg/search?q=<nombre>
   GET ${apiBase}/bgg/game/<bggId>
3. Cargar varios juegos de una sola vez (RECOMENDADO):
   POST ${apiBase}/games/bulk
   Body JSON:
   {
     "skipDuplicates": true,
     "downloadExternalCovers": true,
     "games": [
       {
         "name": "Nombre del juego",
         "publisher": "Editorial",
         "minPlayers": 2,
         "maxPlayers": 4,
         "unlimitedPlayers": false,
         "minAge": 8,
         "durationMinutes": 30,
         "maxDurationMinutes": 60, // opcional (solo si es rango; omitir o null para valor fijo)
         "moods": ["Familiar", "Estrategia"],
         "description": "Resumen breve en español",
         "imageUrl": "https://... (opcional)",
         "bggId": 230802,
         "visibility": "normal" // "public" | "normal" | "private"
       }
     ]
   }

Cargá los siguientes juegos de mi colección (buscá los datos reales de jugadores, duración, edad, editorial y categoría si faltan):
- `;

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="modal-card settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="settings-title" className="auth-title">
            <Settings size={19} /> Ajustes de cuenta
          </h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <div className="settings-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'profile'}
            className={`settings-tab ${tab === 'profile' ? 'active' : ''}`}
            onClick={() => setTab('profile')}
          >
            <User size={15} /> Perfil y URL
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'security'}
            className={`settings-tab ${tab === 'security' ? 'active' : ''}`}
            onClick={() => setTab('security')}
          >
            <KeyRound size={15} /> Seguridad
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'developer'}
            className={`settings-tab ${tab === 'developer' ? 'active' : ''}`}
            onClick={() => setTab('developer')}
          >
            <Code2 size={15} /> Developer
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'invites'}
              className={`settings-tab ${tab === 'invites' ? 'active' : ''}`}
              onClick={() => setTab('invites')}
            >
              <Shield size={15} /> Invitaciones
            </button>
          )}
        </div>

        <div className="settings-body">
          {tab === 'profile' && (
            <form className="game-form" onSubmit={handleSaveProfile}>
              {profileError && <div className="form-error">{profileError}</div>}

              <div className="form-grid-2">
                <label className="field">
                  <span>Nombre visible *</span>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                </label>

                <label className="field">
                  <span>Email (opcional)</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@mail.com"
                  />
                </label>
              </div>

              <label className="field">
                <span>URL personalizada de tu ludoteca *</span>
                <div className="slug-input-group">
                  <span className="slug-prefix">{originHost}/</span>
                  <input
                    type="text"
                    required
                    value={customSlug}
                    onChange={(e) =>
                      setCustomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''))
                    }
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    title="Copiar tu link público"
                    onClick={() => copyText(`${origin}/${customSlug}`, 'my-url', 'Link de tu ludoteca copiado.')}
                  >
                    {copiedKey === 'my-url' ? <Check size={14} /> : <Copy size={14} />}
                  </button>
                </div>
                {slugCheck && (
                  <small className={`field-hint ${slugCheck.available ? 'ok' : 'err'}`}>
                    {slugCheck.available ? (
                      <>
                        <CheckCircle2 size={13} /> URL disponible
                      </>
                    ) : (
                      <>
                        <XCircle size={13} /> {slugCheck.message}
                      </>
                    )}
                  </small>
                )}
              </label>

              <label className="field">
                <span>Título de tu ludoteca</span>
                <input
                  type="text"
                  value={collectionTitle}
                  onChange={(e) => setCollectionTitle(e.target.value)}
                  placeholder={`Ludoteca de ${displayName || session.user.displayName}`}
                />
              </label>

              <label className="field">
                <span>Subtítulo / bajada (opcional)</span>
                <input
                  type="text"
                  value={collectionSubtitle}
                  onChange={(e) => setCollectionSubtitle(e.target.value)}
                  placeholder="Elegí cuántos son, cuánto tiempo tienen y qué onda buscan..."
                />
              </label>

              <div className="field">
                <span className="field-label-inline">
                  <Palette size={14} /> Paleta de colores de tu página (vista previa en vivo)
                </span>
                <div className="palette-grid">
                  {THEME_PALETTES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`palette-card ${themePalette === p.id ? 'active' : ''}`}
                      onClick={() => {
                        setThemePalette(p.id);
                        onPreviewPalette(p.id);
                      }}
                    >
                      <span className="palette-swatches" aria-hidden="true">
                        {p.swatches.map((hex) => (
                          <span key={hex} className="palette-dot" style={{ background: hex }} />
                        ))}
                      </span>
                      <span className="palette-info">
                        <strong>{p.name}</strong>
                        <small>{p.tagline}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="modal-actions">
                <button type="submit" className="btn btn-primary" disabled={profileBusy}>
                  {profileBusy ? 'Guardando...' : 'Guardar perfil'}
                </button>
              </div>
            </form>
          )}

          {tab === 'security' && (
            <form className="game-form" onSubmit={handleChangePassword}>
              {pwdError && <div className="form-error">{pwdError}</div>}
              <p className="auth-hint">
                Usuario de acceso: <strong>{session.user.username}</strong>
              </p>
              <label className="field">
                <span>Contraseña actual</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Nueva contraseña (mín. 6 caracteres)</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </label>
              <div className="modal-actions">
                <button type="submit" className="btn btn-primary" disabled={pwdBusy}>
                  {pwdBusy ? 'Actualizando...' : 'Cambiar contraseña'}
                </button>
              </div>
            </form>
          )}

          {tab === 'developer' && (
            <div className="developer-panel">
              <div className="dev-section">
                <div className="dev-section-head">
                  <h3>
                    <KeyRound size={16} /> Tokens de acceso personal (API)
                  </h3>
                  <p>
                    Generá un token para que tu agente de IA (Claude, ChatGPT, scripts, etc.) pueda cargar o actualizar juegos en tu colección automáticamente.
                  </p>
                </div>

                {tokenError && <div className="form-error">{tokenError}</div>}

                <form className="inline-add-row" onSubmit={handleCreateToken}>
                  <input
                    type="text"
                    required
                    value={newTokenName}
                    onChange={(e) => setNewTokenName(e.target.value)}
                    placeholder="Nombre del token (ej. Mi agente, Script carga...)"
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={tokenBusy}>
                    <Plus size={15} /> {tokenBusy ? 'Generando...' : 'Generar token'}
                  </button>
                </form>

                {createdTokenPlain && (
                  <div className="secret-reveal-box">
                    <div className="secret-reveal-head">
                      <strong>Tu nuevo API Token (copialo ahora, no se vuelve a mostrar):</strong>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => copyText(createdTokenPlain, 'plain-token', 'API token copiado.')}
                      >
                        {copiedKey === 'plain-token' ? <Check size={14} /> : <Copy size={14} />}
                        Copiar token
                      </button>
                    </div>
                    <code className="secret-code">{createdTokenPlain}</code>
                  </div>
                )}

                <div className="token-list">
                  {tokensLoading ? (
                    <div className="muted-line">Cargando tokens...</div>
                  ) : tokens.length === 0 ? (
                    <div className="muted-line">Todavía no tenés tokens activos.</div>
                  ) : (
                    tokens.map((t) => (
                      <div key={t.id} className="token-row">
                        <div>
                          <strong>{t.name}</strong>
                          <div className="token-meta">
                            <code>{t.tokenPrefix}</code>
                            <span>· creado {new Date(t.createdAtUtc).toLocaleDateString('es-AR')}</span>
                            {t.lastUsedAtUtc && (
                              <span>
                                · último uso {new Date(t.lastUsedAtUtc).toLocaleDateString('es-AR')}
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-danger-ghost btn-sm"
                          onClick={() => void handleRevokeToken(t.id)}
                        >
                          <Trash2 size={14} /> Revocar
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="dev-section">
                <div className="dev-section-head row-between">
                  <div>
                    <h3>
                      <Terminal size={16} /> Overview rápido de la API
                    </h3>
                    <p>
                      Base URL: <code>{apiBase}</code> · Header: <code>Authorization: Bearer &lt;TOKEN&gt;</code> (o <code>X-Api-Key</code>)
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() =>
                      copyText(agentPrompt, 'agent-prompt', 'Instrucciones para tu agente copiadas.')
                    }
                  >
                    {copiedKey === 'agent-prompt' ? <Check size={14} /> : <Copy size={14} />}
                    Copiar prompt para mi agente
                  </button>
                </div>

                <div className="endpoints-grid">
                  <div className="endpoint-chip">
                    <span className="method get">GET</span>
                    <code>/api/v1/games</code>
                    <span>Listar tu colección</span>
                  </div>
                  <div className="endpoint-chip">
                    <span className="method post">POST</span>
                    <code>/api/v1/games/bulk</code>
                    <span>Cargar una lista completa de juegos</span>
                  </div>
                  <div className="endpoint-chip">
                    <span className="method post">POST</span>
                    <code>/api/v1/games</code>
                    <span>Crear un juego individual</span>
                  </div>
                  <div className="endpoint-chip">
                    <span className="method put">PUT</span>
                    <code>/api/v1/games/&#123;id&#125;</code>
                    <span>Actualizar un juego</span>
                  </div>
                  <div className="endpoint-chip">
                    <span className="method get">GET</span>
                    <code>/api/v1/bgg/search?q=...</code>
                    <span>Buscar ficha en BoardGameGeek</span>
                  </div>
                  <div className="endpoint-chip">
                    <span className="method post">POST</span>
                    <code>/api/v1/uploads/cover-from-url</code>
                    <span>Guardar portada desde URL</span>
                  </div>
                </div>

                <div className="code-example-wrap">
                  <div className="code-example-bar">
                    <span>Ejemplo: carga masiva (bulk)</span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => copyText(curlBulkExample, 'curl-bulk', 'Ejemplo cURL copiado.')}
                    >
                      {copiedKey === 'curl-bulk' ? <Check size={13} /> : <Copy size={13} />} Copiar
                    </button>
                  </div>
                  <pre className="code-block">
                    <code>{curlBulkExample}</code>
                  </pre>
                </div>
              </div>
            </div>
          )}

          {tab === 'invites' && isSuperAdmin && (
            <div className="developer-panel">
              <div className="dev-section">
                <div className="dev-section-head">
                  <h3>
                    <Shield size={16} /> Generar invitación (válida por 7 días)
                  </h3>
                  <p>
                    Cada código tiene 8 letras separadas por guión (<code>XXXX-XXXX</code>), es de un solo uso y vence automáticamente a los 7 días.
                  </p>
                </div>

                {inviteError && <div className="form-error">{inviteError}</div>}

                <form className="game-form" onSubmit={handleCreateInvite}>
                  <div className="form-grid-2">
                    <label className="field">
                      <span>Nota / Para quién es (opcional)</span>
                      <input
                        type="text"
                        value={inviteNote}
                        onChange={(e) => setInviteNote(e.target.value)}
                        placeholder="Ej. Mati, Agus..."
                      />
                    </label>
                    <label className="field">
                      <span>Email del invitado (opcional)</span>
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="amigo@mail.com"
                      />
                    </label>
                  </div>

                  {smtpConfigured ? (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={inviteSendEmail}
                        onChange={(e) => setInviteSendEmail(e.target.checked)}
                      />
                      <span>Enviar invitación automáticamente por correo electrónico</span>
                    </label>
                  ) : (
                    <p className="field-hint">
                      SMTP no configurado todavía: se generará el código y el link directo para copiarlo y pasarlo por WhatsApp o mail.
                    </p>
                  )}

                  <div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={inviteBusy}>
                      <Plus size={15} /> {inviteBusy ? 'Generando...' : 'Generar invitación'}
                    </button>
                  </div>
                </form>

                {lastCreatedInvite && (
                  <div className="secret-reveal-box">
                    <div className="secret-reveal-head">
                      <strong>Invitación generada: {lastCreatedInvite.invite.code}</strong>
                      <div className="secret-actions">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() =>
                            copyText(
                              lastCreatedInvite.invite.code,
                              'inv-code',
                              'Código copiado.',
                            )
                          }
                        >
                          <Copy size={13} /> Copiar código
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() =>
                            copyText(
                              lastCreatedInvite.invite.registerUrl,
                              'inv-link',
                              'Link de registro copiado.',
                            )
                          }
                        >
                          <Link2 size={13} /> Copiar link
                        </button>
                        {lastCreatedInvite.invite.recipientEmail && !lastCreatedInvite.emailSent && (
                          <a
                            className="btn btn-secondary btn-sm"
                            href={`mailto:${encodeURIComponent(lastCreatedInvite.invite.recipientEmail)}?subject=${encodeURIComponent('Invitación a Ludoteca de Juegos de Mesa')}&body=${encodeURIComponent(`¡Hola! Te invito a crear tu ludoteca de juegos de mesa.\n\nEntrá acá: ${lastCreatedInvite.invite.registerUrl}\nCódigo: ${lastCreatedInvite.invite.code}\n(Válido por 7 días)`)}`}
                          >
                            <Mail size={13} /> Abrir mail
                          </a>
                        )}
                      </div>
                    </div>
                    <code className="secret-code">{lastCreatedInvite.invite.registerUrl}</code>
                    {lastCreatedInvite.emailWarning && (
                      <small className="field-hint">{lastCreatedInvite.emailWarning}</small>
                    )}
                  </div>
                )}

                <div className="token-list">
                  {invitesLoading ? (
                    <div className="muted-line">Cargando invitaciones...</div>
                  ) : invites.length === 0 ? (
                    <div className="muted-line">Todavía no generaste invitaciones.</div>
                  ) : (
                    invites.map((inv) => (
                      <div key={inv.id} className="token-row">
                        <div>
                          <div className="invite-row-head">
                            <code className="invite-code-pill">{inv.code}</code>
                            <span className={`invite-status status-${inv.status}`}>
                              {inv.status === 'active'
                                ? 'Activa'
                                : inv.status === 'used'
                                  ? `Usada${inv.usedByUsername ? ` por @${inv.usedByUsername}` : ''}`
                                  : inv.status === 'expired'
                                    ? 'Vencida'
                                    : 'Revocada'}
                            </span>
                            {inv.note && <span className="invite-note-label">{inv.note}</span>}
                          </div>
                          <div className="token-meta">
                            {inv.recipientEmail && <span>{inv.recipientEmail} · </span>}
                            <span>vence {new Date(inv.expiresAtUtc).toLocaleDateString('es-AR')}</span>
                          </div>
                        </div>

                        {inv.status === 'active' && (
                          <div className="secret-actions">
                            <button
                              type="button"
                              className="icon-btn"
                              title="Copiar link de registro"
                              onClick={() => copyText(inv.registerUrl, inv.id, 'Link de invitación copiado.')}
                            >
                              {copiedKey === inv.id ? <Check size={14} /> : <Link2 size={14} />}
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger-ghost btn-sm"
                              onClick={() => void handleRevokeInvite(inv.id)}
                            >
                              Revocar
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="dev-section">
                <div className="dev-section-head">
                  <h3>
                    <Users size={16} /> Usuarios registrados ({adminUsers.length})
                  </h3>
                </div>
                <div className="token-list">
                  {adminUsers.map((u) => (
                    <div key={u.id} className="token-row">
                      <div>
                        <strong>{u.displayName}</strong>{' '}
                        <span className="muted-inline">(@{u.username})</span>
                        <div className="token-meta">
                          <a
                            href={`/${u.customSlug}`}
                            className="inline-link"
                            onClick={(e) => {
                              e.preventDefault();
                              onClose();
                              navigate(`/${u.customSlug}`);
                            }}
                          >
                            /{u.customSlug}
                          </a>
                          <span>· {u.gamesCount} juegos</span>
                          {u.email && <span>· {u.email}</span>}
                        </div>
                      </div>
                      <span className="invite-status status-active">{u.role}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
