import { describe, expect, it } from 'vitest';
import { toFtsQuery } from '../src/search/query.ts';
import { makePost, newRepo } from './helpers.ts';

describe('toFtsQuery', () => {
  it.each([
    ['dashboard', '"dashboard"*'],
    ['librería para crear un calendario', '"librería" OR "crear" OR "calendario"*'],
    ['c++', '"c++"'],
    ['NOT react', '"not" OR "react"*'],
    ['say "hi"', '"say" OR """hi"""'],
    ['', null],
    ['para el', null],
    ['😀', null],
    ['  Cómo   usar  ', '"usar"*'],
  ])('%j -> %j', (input, expected) => {
    expect(toFtsQuery(input)).toBe(expected);
  });

  it('runs against FTS5: c++ matches "C++" and not "calendario"', () => {
    const repo = newRepo();
    repo.insert(makePost('CPLUS', { text: 'Aprendé C++ desde cero' }));
    repo.insert(makePost('CALEN', { text: 'Un calendario para React' }));
    expect(repo.searchKeyword(toFtsQuery('c++')!, {}, 10).map((r) => r.id)).toEqual(['instagram:CPLUS']);
    expect(() => repo.searchKeyword(toFtsQuery('say "hi" NOT (x')!, {}, 10)).not.toThrow();
  });
});
