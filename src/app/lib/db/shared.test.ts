import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Json } from './database.types';
import { asJson } from './shared';

describe('JSON writes', () => {
  it('preserves required objects and arrays, including nested nulls', () => {
    const record = { description: null, ratings: [1, null] };
    expectTypeOf(asJson(record)).toEqualTypeOf<NonNullable<Json>>();
    expectTypeOf(asJson(record.ratings)).toEqualTypeOf<NonNullable<Json>>();
    expect(asJson(record)).toBe(record);
    expect(asJson(record.ratings)).toBe(record.ratings);
  });

  it('keeps nullable callers distinct from required JSON writes', () => {
    const convert = (value: { score: number } | null) => asJson(value);
    expectTypeOf(convert).returns.toEqualTypeOf<Json>();
    expect(convert(null)).toBeNull();
  });
});
