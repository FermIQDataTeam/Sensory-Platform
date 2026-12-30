import { describe, expect, it } from 'vitest';
import {
  buildQuestions,
  blankAnswers,
  summarizeProgress,
  parseInvites,
  readDraft,
  type Scores,
} from './tasting-workflow';

describe('tasting workflow', () => {
  it('counts actual answers, including a deliberate midpoint, without filling blanks', () => {
    const data = blankAnswers();
    data.hedonicScores = { appearance: 5, aroma: 1, texture: 9 };
    const list = buildQuestions(['hedonic'], data);
    expect(list.map((q) => q.key)).toEqual(['overall', 'appearance', 'aroma', 'flavor', 'texture']);
    expect(list.filter((q) => q.answered)).toHaveLength(3);
    expect(list[0].value).toBeUndefined();
  });
  it('keeps attribute-dependent intensity questions separate from liking and comments', () => {
    const data = { ...blankAnswers(), selectedCata: ['Salty'], intensityRatings: { Salty: 8, Sweet: 9 } };
    const list = buildQuestions(['cata', 'intensity', 'comments'], data);
    expect(list.map((q) => q.key)).toEqual(['cata', 'Salty', 'comments']);
    expect(list[1].value).toBe(8);
    expect(buildQuestions(['intensity'], blankAnswers())).toEqual([]);
    expect(buildQuestions(['intensity'], blankAnswers(), ['Bitter'])[0].key).toBe('Bitter');
  });
  it('rejects malformed drafts and remains usable if storage is unavailable', () => {
    expect(readDraft('x', () => '{')).toBeNull();
    expect(readDraft('x', () => JSON.stringify({ selectedCata: 2 }))).toBeNull();
    expect(
      readDraft('x', () => {
        throw Error('blocked');
      }),
    ).toBeNull();
    const data: Scores = { ...blankAnswers(), cursor: 'hedonic:aroma' };
    expect(readDraft('x', () => JSON.stringify({ ...data, savedAt: Date.now() - 7_200_000 }))).toBeNull();
    expect(readDraft('x', () => JSON.stringify({ ...data, savedAt: Date.now() }))?.cursor).toBe('hedonic:aroma');
  });
  it('deduplicates repeated runs and ignores unassigned and unrelated responses', () => {
    const tasks = [
      { id: 'a', assignedPanelistIds: ['1', '2', '3'] },
      { id: 'b', assignedPanelistIds: ['1', '2'] },
    ];
    const result = summarizeProgress(
      tasks,
      ['1a', '1a', '1b', '2a', '3b', '4a', '1c'].map(([userId, productId]) => ({ userId, productId })),
    );
    expect(result.counts).toEqual([1, 1, 1]);
    expect(result.tasks.map((row) => row.done)).toEqual([2, 1]);
    expect(result.people.get('2')).toEqual({ done: 1, total: 2 });
  });
  it('validates and deduplicates pasted addresses before any invitation', () => {
    expect(parseInvites('a@demo.test, A@demo.test;broken\nb@demo.test')).toEqual({
      emails: ['a@demo.test', 'b@demo.test'],
      invalid: ['broken'],
    });
  });
});
