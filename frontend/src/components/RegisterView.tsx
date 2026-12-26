import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Dices,
  KeyRound,
  Moon,
  Palette,
  Sun,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type { AuthSession, InvitePreview } from '../types';
import { DEFAULT_PALETTE, THEME_PALETTES, type ThemePaletteId } from '../utils/palettes';
import { navigate } from '../utils/router';

interface RegisterViewProps {
  initialToken: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onRegistered: (session: AuthSession) => void;
}

function formatInviteInput(raw: string): string {
  const lettersOnly = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 8);
  if (lettersOnly.length > 4) {
    return `${lettersOnly.slice(0, 4)}-${lettersOnly.slice(4)}`;
  }
  return lettersOnly;
}

function suggestSlug(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 48);
}

export function RegisterView({
  initialToken,
  theme,
  onToggleTheme,
  onRegistered,
}: RegisterViewProps) {
  const [inviteCode, setInviteCode] = useState(() => formatInviteInput(initialToken));
  const [inviteStatus, setInviteStatus] = useState<InvitePreview | null>(null);
  const [checkingInvite, setCheckingInvite] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugCheck, setSlugCheck] = useState<{ available: boolean; message: string | null } | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [themePalette, setThemePalette] = useState<ThemePaletteId>(DEFAULT_PALETTE);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.palette = themePalette;
  }, [themePalette]);

  useEffect(() => {
    const clean = formatInviteInput(inviteCode);
    if (clean.length < 9) {
      setInviteStatus(null);
      return;
    }

    let active = true;
    setCheckingInvite(true);
    api
      .previewInvite(clean)
      .then((res) => {
        if (!active) return;
        setInviteStatus(res);
        if (res.valid && res.recipientEmail && !email) {
          setEmail(res.recipientEmail);
        }
      })
      .catch(() => {
        if (active) setInviteStatus(null);
      })
      .finally(() => {
        if (active) setCheckingInvite(false);
      });

    return () => {
      active = false;
    };
  }, [inviteCode]);

  useEffect(() => {
    const clean = customSlug.trim().toLowerCase();
    if (clean.length < 2) {
      setSlugCheck(null);
      return;
    }

    const timer = window.setTimeout(() => {
      api
        .checkSlug(clean)
        .then((res) => setSlugCheck({ available: res.available, message: res.message }))
        .catch(() => setSlugCheck(null));
    }, 300);

    return () => window.clearTimeout(timer);
  }, [customSlug]);

  const handleDisplayNameChange = (val: string) => {
    setDisplayName(val);
    if (!slugTouched) {
      setCustomSlug(suggestSlug(val));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await api.register({
        inviteCode: inviteCode.trim(),
        username: username.trim(),
        email: email.trim() || null,
        displayName: displayName.trim(),
        customSlug: customSlug.trim(),
        password,
        themePalette,
      });
      onRegistered(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el registro.');
    } finally {
      setBusy(false);
    }
  };

  const originHost = window.location.origin.replace(/^https?:\/\//, '');

  return (
    <div className="app-shell">
      <header className="hero">
        <div className="container">
          <div className="topbar">
            <button type="button" className="icon-btn" onClick={() => navigate('/')}>
              <ArrowLeft size={16} /> Volver al inicio
            </button>

            <button type="button" className="icon-btn" onClick={onToggleTheme}>
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
              <span className="hide-xs">{theme === 'dark' ? 'Claro' : 'Oscuro'}</span>
            </button>
          </div>

          <div className="hero-content">
            <div className="hero-copy">
              <h1>Crear tu ludoteca</h1>
              <p>El registro es solo por invitación. Ingresá el código de 8 letras que te enviaron para crear tu cuenta.</p>
            </div>
          </div>
        </div>
      </header>

      <main className="catalog-main">
        <div className="container">
          <div className="register-card">
            <form className="game-form" onSubmit={handleSubmit}>
              {error && <div className="form-error">{error}</div>}

              <label className="field">
                <span className="field-label-inline">
                  <KeyRound size={14} /> Código de invitación (8 letras, ej. ABCD-EFGH) *
                </span>
                <input
                  type="text"
                  required
                  maxLength={9}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(formatInviteInput(e.target.value))}
                  placeholder="ABCD-EFGH"
                  className="invite-code-input"
                />
                {checkingInvite && <small className="field-hint">Verificando código...</small>}
                {!checkingInvite && inviteStatus && (
                  <small className={`field-hint ${inviteStatus.valid ? 'ok' : 'err'}`}>
                    {inviteStatus.valid ? (
                      <>
                        <CheckCircle2 size={13} /> Invitación válida hasta el{' '}
                        {new Date(inviteStatus.expiresAtUtc).toLocaleDateString('es-AR')}
                      </>
                    ) : (
                      <>
                        <XCircle size={13} /> {inviteStatus.message}
                      </>
                    )}
                  </small>
                )}
              </label>

              <div className="form-grid-2">
                <label className="field">
                  <span>Tu nombre visible *</span>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => handleDisplayNameChange(e.target.value)}
                    placeholder="Ej. Mati"
                  />
                </label>

                <label className="field">
                  <span>Usuario (para iniciar sesión) *</span>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                    placeholder="ej. mati"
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
                    onChange={(e) => {
                      setSlugTouched(true);
                      setCustomSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ''));
                    }}
                    placeholder="tu_url"
                  />
                </div>
                {slugCheck && (
                  <small className={`field-hint ${slugCheck.available ? 'ok' : 'err'}`}>
                    {slugCheck.available ? (
                      <>
                        <CheckCircle2 size={13} /> Disponible: {originHost}/{customSlug}
                      </>
                    ) : (
                      <>
                        <XCircle size={13} /> {slugCheck.message}
                      </>
                    )}
                  </small>
                )}
              </label>

              <div className="form-grid-2">
                <label className="field">
                  <span>Email (opcional)</span>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@mail.com"
                  />
                </label>

                <label className="field">
                  <span>Contraseña (mín. 6 caracteres) *</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={6}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                  />
                </label>
              </div>

              <div className="field">
                <span className="field-label-inline">
                  <Palette size={14} /> Elegí la paleta de colores de tu página
                </span>
                <div className="palette-grid">
                  {THEME_PALETTES.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`palette-card ${themePalette === p.id ? 'active' : ''}`}
                      onClick={() => setThemePalette(p.id)}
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
                <button type="button" className="btn btn-ghost" onClick={() => navigate('/')}>
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busy || (inviteStatus !== null && !inviteStatus.valid)}
                >
                  <UserPlus size={16} />
                  {busy ? 'Creando cuenta...' : 'Crear cuenta y entrar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      <footer className="app-footer">
        <div className="container">
          <span>
            <Dices size={14} /> Ludotecas · Registro por invitación
          </span>
        </div>
      </footer>
    </div>
  );
}
