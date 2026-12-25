import { describe, expect, it } from 'vitest';
import type { BoardGame } from '../types';
import {
  DEFAULT_FILTERS,
  computeFacets,
  filterAndSortGames,
  formatPlayers,
} from './filterGames';

const SAMPLE: BoardGame[] = [
  {
    id: '1',
    ownerId: 'u-1',
    slug: 'catan',
    name: 'Catan',
    minPlayers: 3,
    maxPlayers: 4,
    unlimitedPlayers: false,
    publisher: 'Devir',
    moods: ['Estrategia', 'Familiar'],
    minAge: 10,
    durationMinutes: 120,
    durationEstimated: false,
    expansions: [
      {
        name: 'Ampliación 5-6 jugadores',
        summary: 'Permite jugar hasta 6 personas.',
        imageUrl: null,
        addsPlayers: true,
        newMaxPlayers: 6,
        difficulty: 'Igual',
        minAge: 10,
        durationMinutes: 120,
      },
    ],
    description: 'Negociá recursos en la isla.',
    notes: null,
    imageUrl: '/uploads/covers/catan.webp',
    bggId: 13,
    isFavorite: true,
    playCount: 5,
    visibility: 'public',
    copiedFromGameId: null,
    copiedFromOwner: null,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: '2',
    ownerId: 'u-1',
    slug: 'hdp',
    name: 'HDP',
    minPlayers: 4,
    maxPlayers: 12,
    unlimitedPlayers: false,
    publisher: 'Buró',
    moods: ['Picante +18', 'Party'],
    minAge: 18,
    durationMinutes: 60,
    durationEstimated: false,
    expansions: [
      {
        name: 'Fútbol',
        summary: 'Expansión temática futbolera.',
        imageUrl: '/uploads/covers/exp-hdp-futbol.webp',
        addsPlayers: false,
        newMaxPlayers: null,
        difficulty: 'Picante +18',
        minAge: 18,
        durationMinutes: null,
      },
    ],
    description: 'Humor negro sin filtro.',
    notes: null,
    imageUrl: '/uploads/covers/hdp.webp',
    bggId: null,
    isFavorite: false,
    playCount: 10,
    visibility: 'normal',
    copiedFromGameId: null,
    copiedFromOwner: null,
    createdAtUtc: '2026-01-02T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  },
  {
    id: '3',
    ownerId: 'u-1',
    slug: 'erudito',
    name: 'Erudito',
    minPlayers: 2,
    maxPlayers: 100,
    unlimitedPlayers: true,
    publisher: 'Maldón',
    moods: ['Trivia', 'Familiar'],
    minAge: 15,
    durationMinutes: 60,
    durationEstimated: false,
    expansions: [],
    description: 'Preguntas de cultura general.',
    notes: null,
    imageUrl: '/uploads/covers/erudito.webp',
    bggId: null,
    isFavorite: false,
    playCount: 2,
    visibility: 'private',
    copiedFromGameId: null,
    copiedFromOwner: null,
    createdAtUtc: '2026-01-03T00:00:00Z',
    updatedAtUtc: '2026-01-03T00:00:00Z',
  },
];

describe('filterAndSortGames', () => {
  it('filters by player count including unlimited games and player-adding expansions', () => {
    const fifteen = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, players: 15 });
    expect(fifteen.map((g) => g.slug)).toEqual(['erudito']);

    const six = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, players: 6 });
    expect(six.map((g) => g.slug)).toEqual(['catan', 'erudito', 'hdp']);
  });

  it('searches accent-insensitively across expansion names and summaries', () => {
    const res = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, q: 'futbolera' });
    expect(res.map((g) => g.slug)).toEqual(['hdp']);
  });

  it('filters family-friendly vs +18 games', () => {
    const family = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, ageMode: 'family' });
    expect(family.map((g) => g.slug)).toEqual(['catan', 'erudito']);

    const adult = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, ageMode: 'adult-only' });
    expect(adult.map((g) => g.slug)).toEqual(['hdp']);
  });

  it('formats players with expansion cap and computes facets', () => {
    expect(formatPlayers(SAMPLE[0])).toBe('3–4 (6 c/exp)');
    expect(formatPlayers(SAMPLE[2])).toBe('2+');

    const facets = computeFacets(SAMPLE);
    expect(facets.moods[0]).toEqual({ name: 'Familiar', count: 2 });
    expect(facets.publishers).toHaveLength(3);
  });
});
