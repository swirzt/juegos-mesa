export type ThemePaletteId =
  | 'arcade'
  | 'sunset'
  | 'emerald'
  | 'ocean'
  | 'berry'
  | 'lime'
  | 'ruby'
  | 'amber';

export interface ThemePaletteOption {
  id: ThemePaletteId;
  name: string;
  tagline: string;
  swatches: [string, string, string];
}

export const DEFAULT_PALETTE: ThemePaletteId = 'arcade';

export const THEME_PALETTES: ThemePaletteOption[] = [
  {
    id: 'arcade',
    name: 'Noche de Juegos',
    tagline: 'Violeta, rosa neón y cian',
    swatches: ['#8b5cf6', '#ec4899', '#22d3ee'],
  },
  {
    id: 'sunset',
    name: 'Fiesta Coral',
    tagline: 'Coral vibrante y magenta',
    swatches: ['#ff6b4a', '#f43f5e', '#fbbf24'],
  },
  {
    id: 'emerald',
    name: 'Tablero Esmeralda',
    tagline: 'Esmeralda fresco y turquesa',
    swatches: ['#10b981', '#06b6d4', '#34d399'],
  },
  {
    id: 'ocean',
    name: 'Azul Catan',
    tagline: 'Cielo eléctrico e índigo',
    swatches: ['#38bdf8', '#6366f1', '#22d3ee'],
  },
  {
    id: 'berry',
    name: 'Berry Pop',
    tagline: 'Fucsia pop y rosa brillante',
    swatches: ['#d946ef', '#fb7185', '#a855f7'],
  },
  {
    id: 'lime',
    name: 'Dados Neón',
    tagline: 'Lima brillante y agua marina',
    swatches: ['#84cc16', '#14b8a6', '#bef264'],
  },
  {
    id: 'ruby',
    name: 'Rojo Casino',
    tagline: 'Carmesí lúdico y dorado',
    swatches: ['#f43f5e', '#f59e0b', '#fb7185'],
  },
  {
    id: 'amber',
    name: 'Madera Cálida',
    tagline: 'Ámbar clásico y dorado',
    swatches: ['#f59e0b', '#fbbf24', '#d97706'],
  },
];

export function normalizePalette(raw?: string | null): ThemePaletteId {
  if (!raw) return DEFAULT_PALETTE;
  const found = THEME_PALETTES.find((p) => p.id === raw.toLowerCase());
  return found ? found.id : DEFAULT_PALETTE;
}
