import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Copy,
  Eye,
  EyeOff,
  Globe,
  ImagePlus,
  Layers,
  Link2,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { BoardGame, GameExpansion, GameVisibility, UpsertBoardGamePayload } from '../types';
import { formatDuration, moodToneClass, normalizeText } from '../utils/filterGames';
import { BggImportModal, type BggImportedFields } from './BggImportModal';
import { CommunityImportModal } from './CommunityImportModal';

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

const DIFFICULTY_PRESETS = [
  'Igual',
  'Baja',
  'Media',
  'Media · Más caótico',
  'Media · Más táctico',
  'Alta · Más estratégico',
  'Picante +18',
];

interface ExpansionDraft {
  name: string;
  summary: string;
  imageUrl: string;
  addsPlayers: boolean;
  newMaxPlayers: string;
  difficulty: string;
  minAge: string;
  durationMinutes: string;
  maxDurationMinutes: string;
}

const EMPTY_EXPANSION_DRAFT: ExpansionDraft = {
  name: '',
  summary: '',
  imageUrl: '',
  addsPlayers: false,
  newMaxPlayers: '',
  difficulty: '',
  minAge: '',
  durationMinutes: '',
  maxDurationMinutes: '',
};

interface GameFormModalProps {
  open: boolean;
  editingGame: BoardGame | null;
  importTemplate?: { game: BoardGame; ownerDisplayName: string } | null;
  token: string;
  existingMoods: string[];
  existingPublishers: string[];
  onClose: () => void;
  onSaved: (game: BoardGame, isEdit: boolean) => void;
}

export function GameFormModal({
  open,
  editingGame,
  importTemplate = null,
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
  const [durationMode, setDurationMode] = useState<'fixed' | 'range'>('fixed');
  const [durationMinutes, setDurationMinutes] = useState<string>('30');
  const [maxDurationMinutes, setMaxDurationMinutes] = useState<string>('');
  const [moods, setMoods] = useState<string[]>([]);
  const [customMood, setCustomMood] = useState('');
  const [expansions, setExpansions] = useState<GameExpansion[]>([]);
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [bggId, setBggId] = useState<number | null>(null);
  const [isFavorite, setIsFavorite] = useState(false);
  const [playCount, setPlayCount] = useState(0);
  const [visibility, setVisibility] = useState<GameVisibility>('normal');
  const [copiedFromGameId, setCopiedFromGameId] = useState<string | null>(null);
  const [copiedFromOwner, setCopiedFromOwner] = useState<string | null>(null);

  // Rich expansion inline editor state
  const [expEditorOpen, setExpEditorOpen] = useState(false);
  const [editingExpIdx, setEditingExpIdx] = useState<number | null>(null);
  const [expDraft, setExpDraft] = useState<ExpansionDraft>(EMPTY_EXPANSION_DRAFT);
  const [uploadingExpImg, setUploadingExpImg] = useState(false);
  const expFileInputRef = useRef<HTMLInputElement>(null);

  // BGG & Community modal state
  const [bggModalOpen, setBggModalOpen] = useState(false);
  const [communityModalOpen, setCommunityModalOpen] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setExpEditorOpen(false);
    setEditingExpIdx(null);
    setExpDraft(EMPTY_EXPANSION_DRAFT);
    if (editingGame) {
      const hasRange = Boolean(
        editingGame.durationMinutes &&
          editingGame.maxDurationMinutes &&
          editingGame.maxDurationMinutes > editingGame.durationMinutes,
      );
      setName(editingGame.name);
      setPublisher(editingGame.publisher);
      setMinPlayers(editingGame.minPlayers);
      setMaxPlayers(editingGame.unlimitedPlayers ? 100 : editingGame.maxPlayers);
      setUnlimitedPlayers(editingGame.unlimitedPlayers);
      setMinAge(editingGame.minAge);
      setDurationMode(hasRange ? 'range' : 'fixed');
      setDurationMinutes(editingGame.durationMinutes ? String(editingGame.durationMinutes) : '');
      setMaxDurationMinutes(hasRange && editingGame.maxDurationMinutes ? String(editingGame.maxDurationMinutes) : '');
      setMoods(editingGame.moods);
      setExpansions(editingGame.expansions);
      setDescription(editingGame.description);
      setNotes(editingGame.notes ?? '');
      setImageUrl(editingGame.imageUrl ?? '');
      setBggId(editingGame.bggId);
      setIsFavorite(editingGame.isFavorite);
      setPlayCount(editingGame.playCount);
      setVisibility(editingGame.visibility ?? 'normal');
      setCopiedFromGameId(editingGame.copiedFromGameId ?? null);
      setCopiedFromOwner(editingGame.copiedFromOwner ?? null);
    } else if (importTemplate) {
      const src = importTemplate.game;
      const hasRange = Boolean(
        src.durationMinutes &&
          src.maxDurationMinutes &&
          src.maxDurationMinutes > src.durationMinutes,
      );
      setName(src.name);
      setPublisher(src.publisher);
      setMinPlayers(src.minPlayers);
      setMaxPlayers(src.unlimitedPlayers ? 100 : src.maxPlayers);
      setUnlimitedPlayers(src.unlimitedPlayers);
      setMinAge(src.minAge);
      setDurationMode(hasRange ? 'range' : 'fixed');
      setDurationMinutes(src.durationMinutes ? String(src.durationMinutes) : '');
      setMaxDurationMinutes(hasRange && src.maxDurationMinutes ? String(src.maxDurationMinutes) : '');
      setMoods([...src.moods]);
      setExpansions(src.expansions.map((e) => ({ ...e })));
      setDescription(src.description);
      setNotes('');
      setImageUrl(src.imageUrl ?? '');
      setBggId(src.bggId);
      setIsFavorite(false);
      setPlayCount(0);
      setVisibility('normal');
      setCopiedFromGameId(src.id);
      setCopiedFromOwner(importTemplate.ownerDisplayName);
    } else {
      setName('');
      setPublisher('');
      setMinPlayers(2);
      setMaxPlayers(6);
      setUnlimitedPlayers(false);
      setMinAge(8);
      setDurationMode('fixed');
      setDurationMinutes('30');
      setMaxDurationMinutes('');
      setMoods(['Casual']);
      setExpansions([]);
      setDescription('');
      setNotes('');
      setImageUrl('');
      setBggId(null);
      setIsFavorite(false);
      setPlayCount(0);
      setVisibility('normal');
      setCopiedFromGameId(null);
      setCopiedFromOwner(null);
    }
    setCustomMood('');
  }, [open, editingGame, importTemplate]);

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

  const openNewExpansion = () => {
    setEditingExpIdx(null);
    setExpDraft(EMPTY_EXPANSION_DRAFT);
    setExpEditorOpen(true);
  };

  const openEditExpansion = (idx: number) => {
    const cur = expansions[idx];
    setEditingExpIdx(idx);
    setExpDraft({
      name: cur.name,
      summary: cur.summary ?? '',
      imageUrl: cur.imageUrl ?? '',
      addsPlayers: cur.addsPlayers,
      newMaxPlayers: cur.newMaxPlayers ? String(cur.newMaxPlayers) : '',
      difficulty: cur.difficulty ?? '',
      minAge: cur.minAge ? String(cur.minAge) : '',
      durationMinutes: cur.durationMinutes ? String(cur.durationMinutes) : '',
      maxDurationMinutes:
        cur.durationMinutes && cur.maxDurationMinutes && cur.maxDurationMinutes > cur.durationMinutes
          ? String(cur.maxDurationMinutes)
          : '',
    });
    setExpEditorOpen(true);
  };

  const saveExpansionDraft = () => {
    const trimmedName = expDraft.name.trim();
    if (!trimmedName) return;

    const expMinDur = Number(expDraft.durationMinutes) > 0 ? Number(expDraft.durationMinutes) : null;
    const expMaxDurRaw =
      Number(expDraft.maxDurationMinutes) > 0 ? Number(expDraft.maxDurationMinutes) : null;
    const expMaxDur =
      expMinDur !== null && expMaxDurRaw !== null && expMaxDurRaw > expMinDur ? expMaxDurRaw : null;

    const item: GameExpansion = {
      name: trimmedName,
      summary: expDraft.summary.trim() || null,
      imageUrl: expDraft.imageUrl.trim() || null,
      addsPlayers: expDraft.addsPlayers,
      newMaxPlayers:
        expDraft.addsPlayers && Number(expDraft.newMaxPlayers) > 0
          ? Number(expDraft.newMaxPlayers)
          : null,
      difficulty: expDraft.difficulty.trim() || null,
      minAge: Number(expDraft.minAge) > 0 ? Number(expDraft.minAge) : null,
      durationMinutes: expMinDur,
      maxDurationMinutes: expMaxDur,
    };

    setExpansions((prev) => {
      if (editingExpIdx !== null) {
        return prev.map((e, i) => (i === editingExpIdx ? item : e));
      }
      if (prev.some((e) => normalizeText(e.name) === normalizeText(trimmedName))) {
        return prev.map((e) =>
          normalizeText(e.name) === normalizeText(trimmedName) ? item : e,
        );
      }
      return [...prev, item];
    });

    setExpEditorOpen(false);
    setEditingExpIdx(null);
    setExpDraft(EMPTY_EXPANSION_DRAFT);
  };

  const handleExpFilePick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploadingExpImg(true);
    try {
      const { url } = await api.uploadCover(
        token,
        file,
        `exp-${name || 'juego'}-${expDraft.name || 'exp'}`,
      );
      setExpDraft((prev) => ({ ...prev, imageUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo subir la imagen de la expansión.');
    } finally {
      setUploadingExpImg(false);
      if (expFileInputRef.current) expFileInputRef.current.value = '';
    }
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

  const handleApplyBgg = (fields: BggImportedFields) => {
    setBggId(fields.bggId);
    if (fields.name) setName(fields.name);
    if (fields.publisher) setPublisher(fields.publisher);
    if (fields.minPlayers) setMinPlayers(fields.minPlayers);
    if (fields.maxPlayers) {
      setMaxPlayers(fields.maxPlayers);
      setUnlimitedPlayers(fields.maxPlayers >= 99);
    }
    if (fields.minAge) setMinAge(fields.minAge);
    if (fields.durationMinutes) {
      setDurationMinutes(String(fields.durationMinutes));
      if (fields.maxDurationMinutes && fields.maxDurationMinutes > fields.durationMinutes) {
        setDurationMode('range');
        setMaxDurationMinutes(String(fields.maxDurationMinutes));
      } else {
        setDurationMode('fixed');
        setMaxDurationMinutes('');
      }
    }
    if (fields.moods && fields.moods.length > 0) setMoods(fields.moods);
    if (fields.description) setDescription(fields.description);
    if (fields.imageUrl) setImageUrl(fields.imageUrl);
    setBggModalOpen(false);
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

    const parsedMinDuration = durationMinutes.trim() ? Number(durationMinutes) : null;
    const parsedMaxDurationRaw =
      durationMode === 'range' && maxDurationMinutes.trim() ? Number(maxDurationMinutes) : null;

    if (
      parsedMinDuration !== null &&
      (!Number.isInteger(parsedMinDuration) || parsedMinDuration < 1 || parsedMinDuration > 1440)
    ) {
      setError('La duración debe ser un número entero entre 1 y 1440 minutos.');
      return;
    }

    if (durationMode === 'range') {
      if ((parsedMinDuration === null) !== (parsedMaxDurationRaw === null)) {
        setError('Para cargar un rango de tiempo, completá tanto el mínimo como el máximo (o elegí Valor fijo).');
        return;
      }
      if (
        parsedMaxDurationRaw !== null &&
        (!Number.isInteger(parsedMaxDurationRaw) || parsedMaxDurationRaw < 1 || parsedMaxDurationRaw > 1440)
      ) {
        setError('La duración máxima debe ser un número entero entre 1 y 1440 minutos.');
        return;
      }
      if (
        parsedMinDuration !== null &&
        parsedMaxDurationRaw !== null &&
        parsedMaxDurationRaw < parsedMinDuration
      ) {
        setError('La duración máxima no puede ser menor a la mínima.');
        return;
      }
    }

    const finalMaxDuration =
      durationMode === 'range' &&
      parsedMinDuration !== null &&
      parsedMaxDurationRaw !== null &&
      parsedMaxDurationRaw > parsedMinDuration
        ? parsedMaxDurationRaw
        : null;

    const payload: UpsertBoardGamePayload = {
      name: name.trim(),
      publisher: publisher.trim(),
      minPlayers,
      maxPlayers: unlimitedPlayers ? 100 : maxPlayers,
      unlimitedPlayers,
      minAge,
      durationMinutes: parsedMinDuration,
      maxDurationMinutes: finalMaxDuration,
      moods,
      expansions,
      description: description.trim(),
      notes: notes.trim() || null,
      imageUrl: imageUrl.trim() || null,
      bggId,
      isFavorite,
      playCount,
      visibility,
      copiedFromGameId,
      copiedFromOwner,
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
    <>
      <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="form-title">
        <div className="modal-card form-modal" onClick={(e) => e.stopPropagation()}>
          <div className="modal-header">
            <h2 id="form-title">
              {editingGame
                ? `Editar "${editingGame.name}"`
                : copiedFromOwner
                  ? 'Importar copia a mi ludoteca'
                  : 'Agregar juego nuevo'}
            </h2>
            <div className="modal-header-right">
              {!editingGame && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setCommunityModalOpen(true)}
                  title="Traer una copia de un juego público compartido por otro usuario"
                >
                  <Copy size={15} /> Comunidad
                </button>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setBggModalOpen(true)}
                title="Buscar datos y ediciones en BoardGameGeek"
              >
                <Globe size={15} /> BGG
              </button>
              <button type="button" className="modal-close inline" onClick={onClose} aria-label="Cerrar">
                <X size={20} />
              </button>
            </div>
          </div>

          <form className="game-form" onSubmit={handleSubmit}>
            {copiedFromOwner && !editingGame && (
              <div className="form-info-banner">
                <Copy size={15} />
                <span>
                  Copiando desde la ludoteca de <strong>{copiedFromOwner}</strong>. Podés modificar cualquier dato; no afecta al juego original.
                </span>
              </div>
            )}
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

            <div className="form-grid-3">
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
            </div>

            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={unlimitedPlayers}
                onChange={(e) => setUnlimitedPlayers(e.target.checked)}
              />
              <span>Sin límite máximo de jugadores (se muestra como {minPlayers}+)</span>
            </label>

            <div className="duration-field-box">
              <div className="duration-field-header">
                <span className="field-label-inline">
                  <Clock size={14} /> Tiempo de juego (min)
                </span>
                <div className="duration-field-header-right">
                  <span className="duration-preview-pill">
                    {formatDuration({
                      durationMinutes: durationMinutes.trim() ? Number(durationMinutes) : null,
                      maxDurationMinutes:
                        durationMode === 'range' && maxDurationMinutes.trim()
                          ? Number(maxDurationMinutes)
                          : null,
                    })}
                  </span>
                  <div className="segmented-toggle" role="group" aria-label="Tipo de duración">
                    <button
                      type="button"
                      className={`segmented-btn ${durationMode === 'fixed' ? 'active' : ''}`}
                      onClick={() => setDurationMode('fixed')}
                    >
                      Valor fijo
                    </button>
                    <button
                      type="button"
                      className={`segmented-btn ${durationMode === 'range' ? 'active' : ''}`}
                      onClick={() => setDurationMode('range')}
                    >
                      Rango
                    </button>
                  </div>
                </div>
              </div>

              {durationMode === 'fixed' ? (
                <label className="field compact">
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={durationMinutes}
                    placeholder="Ej. 30 (dejá vacío si varía)"
                    onChange={(e) => setDurationMinutes(e.target.value)}
                    aria-label="Duración fija en minutos"
                  />
                </label>
              ) : (
                <div className="duration-range-row">
                  <label className="field compact">
                    <span>Desde (min)</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={durationMinutes}
                      placeholder="Ej. 30"
                      onChange={(e) => setDurationMinutes(e.target.value)}
                    />
                  </label>
                  <span className="duration-range-sep" aria-hidden="true">–</span>
                  <label className="field compact">
                    <span>Hasta (min)</span>
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={maxDurationMinutes}
                      placeholder="Ej. 60"
                      onChange={(e) => setMaxDurationMinutes(e.target.value)}
                    />
                  </label>
                </div>
              )}
            </div>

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

            {/* RICH EXPANSIONS EDITOR */}
            <div className="field">
              <div className="exp-section-header">
                <span className="field-label-inline">
                  <Layers size={14} /> Expansiones ({expansions.length})
                </span>
                {!expEditorOpen && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={openNewExpansion}>
                    <Plus size={14} /> Agregar expansión
                  </button>
                )}
              </div>

              {expansions.length > 0 && (
                <div className="exp-form-list">
                  {expansions.map((exp, idx) => (
                    <div key={`${exp.name}-${idx}`} className="exp-form-row">
                      {exp.imageUrl && (
                        <img src={exp.imageUrl} alt={exp.name} className="exp-form-thumb" />
                      )}
                      <div className="exp-form-info">
                        <strong>{exp.name}</strong>
                        <span className="exp-form-sub">
                          {[
                            exp.difficulty,
                            exp.addsPlayers
                              ? exp.newMaxPlayers
                                ? `Hasta ${exp.newMaxPlayers} jug.`
                                : '+ jugadores'
                              : null,
                            exp.minAge ? `${exp.minAge}+` : null,
                            exp.durationMinutes
                              ? formatDuration({
                                  durationMinutes: exp.durationMinutes,
                                  maxDurationMinutes: exp.maxDurationMinutes,
                                })
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || exp.summary || 'Sin detalles extra'}
                        </span>
                      </div>
                      <div className="exp-form-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => openEditExpansion(idx)}
                          title="Editar expansión"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => setExpansions((prev) => prev.filter((_, i) => i !== idx))}
                          title="Eliminar expansión"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {expEditorOpen && (
                <div className="exp-editor-box">
                  <div className="exp-editor-title">
                    <strong>{editingExpIdx !== null ? 'Editar expansión' : 'Nueva expansión'}</strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setExpEditorOpen(false);
                        setEditingExpIdx(null);
                      }}
                    >
                      Cancelar
                    </button>
                  </div>

                  <div className="form-grid-2">
                    <label className="field">
                      <span>Nombre de la expansión *</span>
                      <input
                        type="text"
                        value={expDraft.name}
                        onChange={(e) => setExpDraft((p) => ({ ...p, name: e.target.value }))}
                        placeholder="Ej. Ciudades y Caballeros, 5-6 jugadores..."
                      />
                    </label>
                    <label className="field">
                      <span>Dificultad / Cambio que suma</span>
                      <input
                        type="text"
                        list="difficulty-presets"
                        value={expDraft.difficulty}
                        onChange={(e) => setExpDraft((p) => ({ ...p, difficulty: e.target.value }))}
                        placeholder="Ej. Alta · Más estratégico"
                      />
                      <datalist id="difficulty-presets">
                        {DIFFICULTY_PRESETS.map((d) => (
                          <option key={d} value={d} />
                        ))}
                      </datalist>
                    </label>
                  </div>

                  <label className="field">
                    <span>Resumen (qué agrega al juego base)</span>
                    <textarea
                      rows={2}
                      value={expDraft.summary}
                      onChange={(e) => setExpDraft((p) => ({ ...p, summary: e.target.value }))}
                      placeholder="Ej. Suma metrópolis, caballeros y nuevas cartas de progreso..."
                    />
                  </label>

                  <div className="exp-img-upload-row">
                    <input
                      ref={expFileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/avif"
                      hidden
                      onChange={(e) => void handleExpFilePick(e.target.files?.[0])}
                    />
                    {expDraft.imageUrl && (
                      <img src={expDraft.imageUrl} alt="Portada expansión" className="exp-form-thumb lg" />
                    )}
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={uploadingExpImg}
                      onClick={() => expFileInputRef.current?.click()}
                    >
                      <Upload size={14} /> {uploadingExpImg ? 'Subiendo...' : 'Subir foto'}
                    </button>
                    <input
                      type="text"
                      value={expDraft.imageUrl}
                      onChange={(e) => setExpDraft((p) => ({ ...p, imageUrl: e.target.value }))}
                      placeholder="O pegá URL de portada de la expansión"
                      className="exp-url-input"
                    />
                  </div>

                  <div className="form-grid-2">
                    <label className="checkbox-row exp-check-span">
                      <input
                        type="checkbox"
                        checked={expDraft.addsPlayers}
                        onChange={(e) =>
                          setExpDraft((p) => ({ ...p, addsPlayers: e.target.checked }))
                        }
                      />
                      <span>¿Agrega jugadores?</span>
                    </label>
                    <label className="field">
                      <span>Nuevo máx. jug.</span>
                      <input
                        type="number"
                        min={1}
                        disabled={!expDraft.addsPlayers}
                        value={expDraft.newMaxPlayers}
                        placeholder="Ej. 6"
                        onChange={(e) =>
                          setExpDraft((p) => ({ ...p, newMaxPlayers: e.target.value }))
                        }
                      />
                    </label>
                  </div>

                  <div className="form-grid-3">
                    <label className="field">
                      <span>Edad mín.</span>
                      <input
                        type="number"
                        min={1}
                        value={expDraft.minAge}
                        placeholder="Opcional"
                        onChange={(e) => setExpDraft((p) => ({ ...p, minAge: e.target.value }))}
                      />
                    </label>
                    <label className="field">
                      <span>Duración (min)</span>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={expDraft.durationMinutes}
                        placeholder="Fija o mín."
                        onChange={(e) =>
                          setExpDraft((p) => ({ ...p, durationMinutes: e.target.value }))
                        }
                      />
                    </label>
                    <label className="field">
                      <span>Hasta (min)</span>
                      <input
                        type="number"
                        min={1}
                        max={1440}
                        value={expDraft.maxDurationMinutes}
                        placeholder="Si es rango"
                        onChange={(e) =>
                          setExpDraft((p) => ({ ...p, maxDurationMinutes: e.target.value }))
                        }
                      />
                    </label>
                  </div>

                  <div className="exp-editor-footer">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={!expDraft.name.trim() || uploadingExpImg}
                      onClick={saveExpansionDraft}
                    >
                      {editingExpIdx !== null ? 'Guardar expansión' : 'Sumar expansión'}
                    </button>
                  </div>
                </div>
              )}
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
              <span>Notas personales (siempre privadas · solo visibles en Modo Admin)</span>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ej. Prestado a..., reglas caseras, sleeves que usa..."
              />
            </label>

            <div className="field">
              <span>Visibilidad del juego</span>
              <div className="visibility-picker" role="radiogroup" aria-label="Visibilidad del juego">
                <button
                  type="button"
                  className={`vis-option ${visibility === 'public' ? 'active' : ''}`}
                  onClick={() => setVisibility('public')}
                >
                  <Globe size={15} />
                  <div>
                    <strong>Público</strong>
                    <small>Visible en tu web y otros pueden copiarlo</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`vis-option ${visibility === 'normal' ? 'active' : ''}`}
                  onClick={() => setVisibility('normal')}
                >
                  <Eye size={15} />
                  <div>
                    <strong>Normal</strong>
                    <small>Visible en tu web, sin copia pública</small>
                  </div>
                </button>
                <button
                  type="button"
                  className={`vis-option ${visibility === 'private' ? 'active' : ''}`}
                  onClick={() => setVisibility('private')}
                >
                  <EyeOff size={15} />
                  <div>
                    <strong>Privado</strong>
                    <small>Oculto en tu web, solo visible para vos</small>
                  </div>
                </button>
              </div>
            </div>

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
              <button type="submit" className="btn btn-primary" disabled={saving || uploading || uploadingExpImg}>
                {saving ? 'Guardando...' : editingGame ? 'Guardar cambios' : 'Agregar a mi ludoteca'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <BggImportModal
        open={bggModalOpen}
        initialQuery={name}
        token={token}
        onClose={() => setBggModalOpen(false)}
        onApply={handleApplyBgg}
      />

      <CommunityImportModal
        open={communityModalOpen}
        token={token}
        onClose={() => setCommunityModalOpen(false)}
        onSelectTemplate={(src, ownerDisplayName) => {
          setName(src.name);
          setPublisher(src.publisher);
          setMinPlayers(src.minPlayers);
          setMaxPlayers(src.unlimitedPlayers ? 100 : src.maxPlayers);
          setUnlimitedPlayers(src.unlimitedPlayers);
          setMinAge(src.minAge);
          setDurationMinutes(src.durationMinutes ? String(src.durationMinutes) : '');
          setMoods([...src.moods]);
          setExpansions(src.expansions.map((e) => ({ ...e })));
          setDescription(src.description);
          setImageUrl(src.imageUrl ?? '');
          setBggId(src.bggId);
          setCopiedFromGameId(src.id);
          setCopiedFromOwner(ownerDisplayName);
          setCommunityModalOpen(false);
        }}
      />
    </>
  );
}
