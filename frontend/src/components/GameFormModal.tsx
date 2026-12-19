import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Link2, Plus, Upload, X } from 'lucide-react';
import { api } from '../api';
import type { BoardGame, UpsertBoardGamePayload } from '../types';
import { moodToneClass, normalizeText } from '../utils/filterGames';

const SUGGESTED_MOODS = [
  'Party',
  'Casual',
  'Familiar',
  'Estrategia',
  'Cartas',
  'Palabras',
  'Trivia',
  'Deducción',
  'Rapidez',
  'Picante +18',
];

interface GameFormModalProps {
  open: boolean;
  editingGame: BoardGame | null;
  token: string;
  existingMoods: string[];
  existingPublishers: string[];
  onClose: () => void;
  onSaved: (game: BoardGame, isEdit: boolean) => void;
}

export function GameFormModal({
  open,
  editingGame,
  token,
  existingMoods,
  existingPublishers,
  onClose,
  onSaved,
}: GameFormModalProps) {
  const [name, setName] = useState('');
  const [publisher, setPublisher] = useState('');
  const [minPlayers, setMinPlayers] = useState(2);
  const [maxPlayers, setMaxPlayers] = useState(6);
  const [unlimitedPlayers, setUnlimitedPlayers] = useState(false);
  const [minAge, setMinAge] = useState(8);
  const [durationMinutes, setDurationMinutes] = useState<string>('30');
  const [moods, setMoods] = useState<string[]>([]);
  const [customMood, setCustomMood] = useState('');
  const [expansions, setExpansions] = useState<string[]>([]);
  const [newExpansion, setNewExpansion] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [playCount, setPlayCount] = useState(0);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingGame) {
      setName(editingGame.name);
      setPublisher(editingGame.publisher);
      setMinPlayers(editingGame.minPlayers);
      setMaxPlayers(editingGame.unlimitedPlayers ? 100 : editingGame.maxPlayers);
      setUnlimitedPlayers(editingGame.unlimitedPlayers);
      setMinAge(editingGame.minAge);
      setDurationMinutes(editingGame.durationMinutes ? String(editingGame.durationMinutes) : '');
      setMoods(editingGame.moods);
      setExpansions(editingGame.expansions);
      setDescription(editingGame.description);
      setNotes(editingGame.notes ?? '');
      setImageUrl(editingGame.imageUrl ?? '');
      setIsFavorite(editingGame.isFavorite);
      setPlayCount(editingGame.playCount);
    } else {
      setName('');
      setPublisher('');
      setMinPlayers(2);
      setMaxPlayers(6);
      setUnlimitedPlayers(false);
      setMinAge(8);
      setDurationMinutes('30');
      setMoods(['Casual']);
      setExpansions([]);
      setDescription('');
      setNotes('');
      setImageUrl('');
      setIsFavorite(false);
      setPlayCount(0);
    }
    setCustomMood('');
    setNewExpansion('');
  }, [open, editingGame]);

  if (!open) return null;

  const allMoodOptions = Array.from(
    new Map(
      [...SUGGESTED_MOODS, ...existingMoods, ...moods].map((m) => [normalizeText(m), m]),
    ).values(),
  );

  const toggleMood = (mood: string) => {
    const key = normalizeText(mood);
    setMoods((prev) =>
      prev.some((m) => normalizeText(m) === key)
        ? prev.filter((m) => normalizeText(m) !== key)
        : [...prev, mood],
    );
  };

  const addCustomMood = () => {
    const trimmed = customMood.trim();
    if (!trimmed) return;
    if (!moods.some((m) => normalizeText(m) === normalizeText(trimmed))) {
      setMoods((prev) => [...prev, trimmed]);
    }
    setCustomMood('');
  };

  const addExpansion = () => {
    const trimmed = newExpansion.trim();
    if (!trimmed) return;
    if (!expansions.some((e) => normalizeText(e) === normalizeText(trimmed))) {
      setExpansions((prev) => [...prev, trimmed]);
    }
    setNewExpansion('');
  };

  const handleFilePick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const { url } = await api.uploadCover(token, file, name || 'juego');
      setImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!name.trim() || !publisher.trim()) {
      setError('Completá al menos el nombre del juego y la editorial.');
      return;
    }

    if (!unlimitedPlayers && maxPlayers < minPlayers) {
      setError('El máximo de jugadores no puede ser menor al mínimo.');
      return;
    }

    const parsedDuration = durationMinutes.trim() ? Number(durationMinutes) : null;
    if (parsedDuration !== null && (Number.isNaN(parsedDuration) || parsedDuration <= 0)) {
      setError('La duración debe ser un número positivo en minutos.');
      return;
    }

    const payload: UpsertBoardGamePayload = {
      name: name.trim(),
      publisher: publisher.trim(),
      minPlayers,
      maxPlayers: unlimitedPlayers ? 100 : maxPlayers,
      unlimitedPlayers,
      minAge,
      durationMinutes: parsedDuration,
      moods,
      expansions,
      description: description.trim(),
      notes: notes.trim() || null,
      imageUrl: imageUrl.trim() || null,
      isFavorite,
      playCount,
    };

    setSaving(true);
    try {
      const saved = editingGame
        ? await api.updateGame(token, editingGame.id, payload)
        : await api.createGame(token, payload);
      onSaved(saved, Boolean(editingGame));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el juego.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="form-title">
      <div className="modal-card form-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 id="form-title">{editingGame ? `Editar "${editingGame.name}"` : 'Agregar juego nuevo'}</h2>
          <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>

        <form className="game-form" onSubmit={handleSubmit}>
          {error && <div className="form-error">{error}</div>}

          <div className="cover-upload-row">
            <div
              className="cover-preview-box"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleFilePick(e.dataTransfer.files?.[0]);
              }}
              role="button"
              tabIndex={0}
              title="Subir o arrastrar foto de la caja"
            >
              {imageUrl ? (
                <img src={imageUrl} alt="Vista previa" />
              ) : (
                <div className="upload-empty">
                  <ImagePlus size={26} />
                  <span>{uploading ? 'Subiendo...' : 'Subir portada'}</span>
                </div>
              )}
            </div>

            <div className="cover-upload-controls">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                hidden
                onChange={(e) => void handleFilePick(e.target.files?.[0])}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} />
                {uploading ? 'Comprimiendo y subiendo...' : 'Elegir foto / sacar foto'}
              </button>
              <label className="field compact">
                <span className="field-label-inline">
                  <Link2 size={13} /> O pegá una URL de imagen
                </span>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="/uploads/covers/... o https://..."
                />
              </label>
            </div>
          </div>

          <div className="form-grid-2">
            <label className="field">
              <span>Nombre *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Dixit, Azul, Carcassonne..."
              />
            </label>

            <label className="field">
              <span>Editorial / Empresa *</span>
              <input
                type="text"
                required
                list="publishers-datalist"
                value={publisher}
                onChange={(e) => setPublisher(e.target.value)}
                placeholder="Ej. Buró, Devir, Maldón..."
              />
              <datalist id="publishers-datalist">
                {existingPublishers.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
          </div>

          <div className="form-grid-4">
            <label className="field">
              <span>Mín. jug.</span>
              <input
                type="number"
                min={1}
                max={99}
                value={minPlayers}
                onChange={(e) => setMinPlayers(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>

            <label className="field">
              <span>Máx. jug.</span>
              <input
                type="number"
                min={1}
                max={500}
                disabled={unlimitedPlayers}
                value={unlimitedPlayers ? '' : maxPlayers}
                placeholder={unlimitedPlayers ? 'Sin límite' : ''}
                onChange={(e) => setMaxPlayers(Math.max(1, Number(e.target.value) || 1))}
              />
            </label>

            <label className="field">
              <span>Edad mín.</span>
              <input
                type="number"
                min={1}
                max={99}
                value={minAge}
                onChange={(e) => setMinAge(Math.max(1, Number(e.target.value) || 6))}
              />
            </label>

            <label className="field">
              <span>Duración (min)</span>
              <input
                type="number"
                min={1}
                max={1440}
                value={durationMinutes}
                placeholder="Ej. 30"
                onChange={(e) => setDurationMinutes(e.target.value)}
              />
            </label>
          </div>

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={unlimitedPlayers}
              onChange={(e) => setUnlimitedPlayers(e.target.checked)}
            />
            <span>Sin límite máximo de jugadores (se muestra como {minPlayers}+)</span>
          </label>

          <div className="field">
            <span>Categorías / Mood</span>
            <div className="mood-picker">
              {allMoodOptions.map((m) => {
                const selected = moods.some((x) => normalizeText(x) === normalizeText(m));
                return (
                  <button
                    key={m}
                    type="button"
                    className={`mood-pick-chip ${moodToneClass(m)} ${selected ? 'selected' : ''}`}
                    onClick={() => toggleMood(m)}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
            <div className="inline-add-row">
              <input
                type="text"
                value={customMood}
                onChange={(e) => setCustomMood(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomMood();
                  }
                }}
                placeholder="Crear categoría nueva (ej. Cooperativo, Roll & Write...)"
              />
              <button type="button" className="btn btn-secondary" onClick={addCustomMood}>
                <Plus size={15} /> Sumar
              </button>
            </div>
          </div>

          <div className="field">
            <span>Expansiones ({expansions.length})</span>
            {expansions.length > 0 && (
              <div className="expansion-tags editable">
                {expansions.map((exp) => (
                  <span key={exp} className="expansion-tag">
                    {exp}
                    <button
                      type="button"
                      onClick={() => setExpansions((prev) => prev.filter((x) => x !== exp))}
                      aria-label={`Quitar expansión ${exp}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className="inline-add-row">
              <input
                type="text"
                value={newExpansion}
                onChange={(e) => setNewExpansion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addExpansion();
                  }
                }}
                placeholder="Nombre de expansión y Enter..."
              />
              <button type="button" className="btn btn-secondary" onClick={addExpansion}>
                <Plus size={15} /> Agregar
              </button>
            </div>
          </div>

          <label className="field">
            <span>Descripción breve</span>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="¿De qué trata el juego en una o dos líneas?"
            />
          </label>

          <label className="field">
            <span>Notas personales (opcional)</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Prestado a..., reglas caseras, sleeves que usa..."
            />
          </label>

          <div className="form-grid-2">
            <label className="checkbox-row">
              <input type="checkbox" checked={isFavorite} onChange={(e) => setIsFavorite(e.target.checked)} />
              <span>Marcar como favorito</span>
            </label>

            <label className="field inline-number">
              <span>Partidas jugadas</span>
              <input
                type="number"
                min={0}
                value={playCount}
                onChange={(e) => setPlayCount(Math.max(0, Number(e.target.value) || 0))}
              />
            </label>
          </div>

          <div className="modal-actions">
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving || uploading}>
              {saving ? 'Guardando...' : editingGame ? 'Guardar cambios' : 'Agregar a mi ludoteca'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
