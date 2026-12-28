import { describe, expect, it } from 'vitest';
import type { BoardGame } from '../types';
import {
  DEFAULT_FILTERS,
  computeFacets,
  countActiveFilters,
  filterAndSortGames,
  filtersFromSearchParams,
  filtersToSearchParams,
  formatDuration,
  formatDurationFilterLabel,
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
    durationMinutes: 60,
    maxDurationMinutes: 120,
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
    durationMinutes: 30,
    maxDurationMinutes: 60,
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
    durationMinutes: 45,
    maxDurationMinutes: null,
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

  it('formats fixed durations, duration ranges, hours and missing durations', () => {
    expect(formatDuration({ durationMinutes: null, maxDurationMinutes: null })).toBe('Varía');
    expect(formatDuration({ durationMinutes: 30, maxDurationMinutes: null })).toBe('30 min');
    expect(formatDuration({ durationMinutes: 60, maxDurationMinutes: null })).toBe('1 h');
    expect(formatDuration({ durationMinutes: 30, maxDurationMinutes: 30 })).toBe('30 min');
    expect(formatDuration({ durationMinutes: 30, maxDurationMinutes: 60 })).toBe('30–60 min');
    expect(formatDuration({ durationMinutes: 60, maxDurationMinutes: 120 })).toBe('1–2 h');
    expect(formatDuration({ durationMinutes: 60, maxDurationMinutes: 90 })).toBe('60–90 min');
    expect(
      formatDuration({ durationMinutes: 30, maxDurationMinutes: 45, durationEstimated: true }),
    ).toBe('~30–45 min');

    expect(formatDurationFilterLabel(null, null)).toBeNull();
    expect(formatDurationFilterLabel(null, 30)).toBe('hasta 30 min');
    expect(formatDurationFilterLabel(60, null)).toBe('desde 1 h');
    expect(formatDurationFilterLabel(30, 60)).toBe('30–60 min');
    expect(formatDurationFilterLabel(45, 45)).toBe('45 min');
  });

  it('filters by fixed duration and duration ranges using interval overlap', () => {
    // SAMPLE durations: catan = 60-120, hdp = 30-60, erudito = 45 (fixed)
    const upTo45 = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, maxDuration: 45 });
    expect(upTo45.map((g) => g.slug)).toEqual(['erudito', 'hdp']);

    const from60 = filterAndSortGames(SAMPLE, { ...DEFAULT_FILTERS, minDuration: 60 });
    expect(from60.map((g) => g.slug)).toEqual(['catan', 'hdp']);

    const exact45 = filterAndSortGames(SAMPLE, {
      ...DEFAULT_FILTERS,
      minDuration: 45,
      maxDuration: 45,
    });
    expect(exact45.map((g) => g.slug)).toEqual(['erudito', 'hdp']);

    const between90And150 = filterAndSortGames(SAMPLE, {
      ...DEFAULT_FILTERS,
      minDuration: 90,
      maxDuration: 150,
    });
    expect(between90And150.map((g) => g.slug)).toEqual(['catan']);

    const withMissing = [
      ...SAMPLE,
      {
        ...SAMPLE[2],
        id: '4',
        slug: 'sin-duracion',
        name: 'Sin duración',
        durationMinutes: null,
        maxDurationMinutes: null,
      },
    ];
    const filtered = filterAndSortGames(withMissing, { ...DEFAULT_FILTERS, maxDuration: 120 });
    expect(filtered.map((g) => g.slug)).not.toContain('sin-duracion');
  });

  it('sorts by duration-asc and duration-desc considering range bounds', () => {
    const extra: BoardGame[] = [
      ...SAMPLE,
      {
        ...SAMPLE[2],
        id: '4',
        slug: 'rapido-fijo',
        name: 'Rápido Fijo',
        durationMinutes: 30,
        maxDurationMinutes: null,
      },
    ];

    // Fastest first: rapido-fijo (30), hdp (30-60), erudito (45), catan (60-120)
    const asc = filterAndSortGames(extra, { ...DEFAULT_FILTERS, sort: 'duration-asc' });
    expect(asc.map((g) => g.slug)).toEqual(['rapido-fijo', 'hdp', 'erudito', 'catan']);

    // Longest first: catan (max 120), hdp (max 60), erudito (max 45), rapido-fijo (max 30)
    const desc = filterAndSortGames(extra, { ...DEFAULT_FILTERS, sort: 'duration-desc' });
    expect(desc.map((g) => g.slug)).toEqual(['catan', 'hdp', 'erudito', 'rapido-fijo']);
  });

  it('serializes and counts minDuration and maxDuration in URL params', () => {
    const state = { ...DEFAULT_FILTERS, minDuration: 30, maxDuration: 60 };
    expect(countActiveFilters(state)).toBe(1);

    const search = filtersToSearchParams(state);
    expect(search).toBe('?minDuration=30&maxDuration=60');
    expect(filtersFromSearchParams(search)).toEqual(state);
  });
});
