import { useState } from 'react';
import { Lock, UserPlus, X } from 'lucide-react';
import { api } from '../api';
import type { AuthSession } from '../types';
import { navigate } from '../utils/router';

interface AdminAuthModalProps {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (session: AuthSession) => void;
}

export function AdminAuthModal({ open, onClose, onLoggedIn }: AdminAuthModalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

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

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card auth-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="auth-title">
            <Lock size={19} /> Iniciar sesión
          </h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <form className="game-form" onSubmit={handleLogin}>
          <p className="auth-hint">
            Ingresá con tu cuenta para administrar tu ludoteca o copiar juegos públicos de otros usuarios.
          </p>
          {error && <div className="form-error">{error}</div>}
          <label className="field">
            <span>Usuario o email</span>
            <input
              type="text"
              autoComplete="username"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="tu_usuario"
            />
          </label>
          <label className="field">
            <span>Contraseña</span>
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                onClose();
                navigate('/register');
              }}
            >
              <UserPlus size={15} /> Tengo invitación
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Ingresando...' : 'Ingresar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
