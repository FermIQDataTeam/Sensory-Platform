import { SURVEY_EMOTIONS } from '../data/survey-domain';
import type { SurveySection } from './survey-sections';
import { isAnsweredNinePointScale } from './sensory-scales';

export const HEDONIC_ASPECTS = ['overall', 'appearance', 'aroma', 'flavor', 'texture'] as const;
export const emotionKeys = [...SURVEY_EMOTIONS.positive, ...SURVEY_EMOTIONS.negative];
export type Scores = {
  selectedCata: string[];
  intensityRatings: Record<string, number>;
  hedonicScores: Partial<Record<(typeof HEDONIC_ASPECTS)[number], number>>;
  emotions: Record<string, number>;
  comments: string;
  cursor?: string;
  cataConfirmed?: boolean;
};

export function blankAnswers(): Scores {
  return { selectedCata: [], intensityRatings: {}, hedonicScores: {}, emotions: {}, comments: '' };
}

export function readDraft(key: string, read = (id: string) => sessionStorage.getItem(id)): Scores | null {
  try {
    const raw = read(key);
    if (!raw) return null;
    const d = JSON.parse(raw);
    const age = Date.now() - (d?.savedAt ?? 0);
    if (!Number.isFinite(age) || age < 0 || age >= 2 * 60 * 60_000) {
      discardDraft(key);
      return null;
    }
    if (
      !Array.isArray(d?.selectedCata) ||
      !d.selectedCata.every((x: unknown) => typeof x === 'string') ||
      typeof d.comments !== 'string' ||
      ![d.hedonicScores, d.emotions, d.intensityRatings].every(
        (m) =>
          m && typeof m === 'object' && !Array.isArray(m) && Object.values(m).every(isAnsweredNinePointScale),
      )
    )
      return null;
    return d;
  } catch {
    return null;
  }
}

export function persistDraft(key: string, data: object) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ ...data, savedAt: Date.now() }));
    return true;
  } catch {
    return false;
  }
}

export function discardDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Storage blocked. */
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* Legacy browser storage blocked. */
  }
}

export type TastingQuestion = {
  id: string;
  section: SurveySection;
  key: string;
  value?: number;
  answered: boolean;
};
export const ratingFields = {
  intensity: 'intensityRatings',
  hedonic: 'hedonicScores',
  emotions: 'emotions',
} as const;
export function buildQuestions(
  sections: SurveySection[],
  data: Scores,
  intensity = data.selectedCata,
): TastingQuestion[] {
  const list: TastingQuestion[] = [];
  for (const section of sections) {
    if (section === 'cata' || section === 'comments') {
      const answered =
        section === 'cata' ? !!data.cataConfirmed || data.selectedCata.length > 0 : !!data.comments.trim();
      list.push({ id: section, section, key: section, answered });
      continue;
    }
    const values: Record<string, number | undefined> = data[ratingFields[section]];
    const keys = section === 'intensity' ? intensity : section === 'hedonic' ? HEDONIC_ASPECTS : emotionKeys;
    for (const key of keys) {
      const value = values[key];
      list.push({ id: section + ':' + key, section, key, value, answered: isAnsweredNinePointScale(value) });
    }
  }
  return list;
}

export function parseInvites(raw: string) {
  const emails: string[] = [],
    invalid: string[] = [];
  for (const email of new Set(
    raw
      .trim()
      .toLowerCase()
      .split(/[\s,;]+/)
      .filter(Boolean),
  )) {
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) emails.push(email);
    else invalid.push(email);
  }
  return { emails, invalid };
}

// One completed task per assigned person, even for repeat runs and triangle rows.
export function summarizeProgress<T extends { id: string; assignedPanelistIds?: string[] }>(
  tasks: T[],
  responses: { userId: string; productId: string }[],
) {
  const submitted = new Map<string, Set<string>>();
  for (const r of responses) {
    if (!submitted.has(r.productId)) submitted.set(r.productId, new Set());
    submitted.get(r.productId)!.add(r.userId);
  }
  const people = new Map<string, { done: number; total: number }>();
  const rows = tasks.map((task) => {
    const roster = new Set(task.assignedPanelistIds);
    let done = 0;
    for (const id of roster) {
      const p = people.get(id) ?? { done: 0, total: 0 };
      p.total++;
      if (submitted.get(task.id)?.has(id)) {
        p.done++;
        done++;
      }
      people.set(id, p);
    }
    return { task, done, total: roster.size };
  });
  const counts = [0, 0, 0];
  for (const p of people.values()) counts[p.done === 0 ? 0 : p.done < p.total ? 1 : 2]++;
  return { people, tasks: rows, counts };
}
