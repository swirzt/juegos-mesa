import { describe, expect, it } from 'vitest';
import { parseRoute } from './router';

describe('parseRoute', () => {
  it('parses root, directory, register with token, and custom user slug routes', () => {
    expect(parseRoute({ pathname: '/', search: '' })).toEqual({ kind: 'home' });
    expect(parseRoute({ pathname: '/usuarios', search: '' })).toEqual({ kind: 'directory' });
    expect(parseRoute({ pathname: '/register', search: '?token=ABCD-EFGH' })).toEqual({
      kind: 'register',
      token: 'ABCD-EFGH',
    });
    expect(parseRoute({ pathname: '/santi', search: '?players=4' })).toEqual({
      kind: 'catalog',
      userSlug: 'santi',
    });
    expect(parseRoute({ pathname: '/mati_juegos/', search: '' })).toEqual({
      kind: 'catalog',
      userSlug: 'mati_juegos',
    });
  });
});
