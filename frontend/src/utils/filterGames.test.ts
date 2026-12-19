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
    expansions: [],
    description: 'Negociá recursos en la isla.',
    notes: null,
    imageUrl: '/uploads/covers/catan.webp',
    isFavorite: true,
    playCount: 5,
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z',
  },
  {
    id: '2',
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
    expansions: ['2', '3', 'Fútbol'],
    description: 'Humor negro sin filtro.',
    notes: null,
    imageUrl: '/uploads/covers/hdp.webp',
    isFavorite: false,
    playCount: 10,
    createdAtUtc: '2026-01-02T00:00:00Z',
    updatedAtUtc: '2026-01-02T00:00:00Z',
  },
  {
    id: '3',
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
    isFavorite: false,
    playCount: 2,
    createdAtUtc: '2026-01-03T00:00:00Z',
    updatedAtUtc: '2026-01-03T00:00:00Z',
  },
];

describe('filterAndSortGames', () => {
  it('filters by player count including unlimited games', () => {
    const res = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, players: 15 });
    expect(res.map((g) => g.slug)).toEqual(['erudito']);
  });

  it('searches accent-insensitively across expansions and publisher', () => {
    const res = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, q: 'futbol' });
    expect(res.map((g) => g.slug)).toEqual(['hdp']);
  });

  it('filters family-friendly vs +18 games', () => {
    const family = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, ageMode: 'family' });
    expect(family.map((g) => g.slug)).toEqual(['catan', 'erudito']);

    const adult = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, ageMode: 'adult-only' });
    expect(adult.map((g) => g.slug)).toEqual(['hdp']);
  });

  it('formats players and computes facets', () => {
    expect(formatPlayers(SAMPLE[0])).toBe('3–4');
    expect(formatPlayers(SAMPLE[2])).toBe('2+');

    const facets = computeFacets(SAMPLE);
    expect(facets.moods[0]).toEqual({ name: 'Familiar', count: 2 });
    expect(facets.publishers).toHaveLength(3);
  });
});
