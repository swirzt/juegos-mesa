import { useState } from 'react';
import { KeyRound, Lock, X } from 'lucide-react';
import { api } from '../api';
import type { AuthSession } from '../types';

interface AdminAuthModalProps {
  mode: 'login' | 'change-password' | null;
  token: string | null;
  onClose: () => void;
  onLoggedIn: (session: AuthSession) => void;
  onPasswordChanged: (message: string) => void;
}

export function AdminAuthModal({
  mode,
  token,
  onClose,
  onLoggedIn,
  onPasswordChanged,
}: AdminAuthModalProps) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!mode) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const session = await api.login(username.trim(), password);
      setPassword('');
      onLoggedIn(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión.');
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setError(null);
    setBusy(true);
    try {
      const res = await api.changePassword(token, currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      onPasswordChanged(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cambiar la contraseña.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card auth-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="auth-title">
            {mode === 'login' ? (
              <>
                <Lock size={19} /> Modo Administrador
              </>
            ) : (
              <>
                <KeyRound size={19} /> Cambiar contraseña
              </>
            )}
          </h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        {mode === 'login' ? (
          <form className="game-form" onSubmit={handleLogin}>
            <p className="auth-hint">
              Iniciá sesión para agregar juegos nuevos, editar fichas, subir portadas y llevar tus partidas.
            </p>
            {error && <div className="form-error">{error}</div>}
            <label className="field">
              <span>Usuario</span>
              <input
                type="text"
                autoComplete="username"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </label>
            <label className="field">
              <span>Contraseña</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Ingresando...' : 'Ingresar'}
              </button>
            </div>
          </form>
        ) : (
          <form className="game-form" onSubmit={handleChangePassword}>
            {error && <div className="form-error">{error}</div>}
            <label className="field">
              <span>Contraseña actual</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                autoFocus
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
              <button type="button" className="btn btn-ghost" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Actualizando...' : 'Guardar nueva clave'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
