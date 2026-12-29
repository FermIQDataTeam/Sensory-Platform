import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CheckCheck, ChevronLeft, ListChecks, Pencil } from 'lucide-react';
import { Button } from './ui/button';
import { AttributeTooltip } from './attribute-tooltip';
import {
  EMOTION_DEFINITIONS,
  HEDONIC_DEFINITIONS,
  INTENSITY_DEFINITIONS,
  getCataDefinition,
} from '../data/attribute-definitions';
import { buildQuestions, ratingFields, type Scores, type TastingQuestion } from '../lib/tasting-workflow';
import type { SurveySection } from '../lib/survey-sections';

const LIKING = [
  'Dislike extremely',
  'Dislike very much',
  'Dislike moderately',
  'Dislike slightly',
  'Neither like nor dislike',
  'Like slightly',
  'Like moderately',
  'Like very much',
  'Like extremely',
];

function wording(q: TastingQuestion) {
  const { section, key } = q;
  if (section === 'cata') return { label: 'Flavor and aroma', prompt: 'Which attributes do you perceive?' };
  if (section === 'comments') return { label: 'Comments', prompt: 'Anything else you noticed?' };
  if (section === 'intensity')
    return {
      label: key + ' intensity',
      prompt: 'How intense is “' + key + '”?',
      definition: INTENSITY_DEFINITIONS[key] || getCataDefinition(key),
      ends: ['Not present', 'Extremely intense'],
    };
  if (section === 'emotions')
    return {
      label: key,
      prompt: 'How strongly do you feel “' + key + '” right now?',
      definition: EMOTION_DEFINITIONS[key] || key,
      ends: ['Not at all', 'Very strongly'],
    };
  return {
    label: key === 'overall' ? 'Overall liking' : key,
    prompt:
      key === 'overall'
        ? 'How much do you like this sample overall?'
        : 'How much do you like the ' + key + '?',
    definition: HEDONIC_DEFINITIONS[key] || key,
  };
}

export function AnswerProgress({ questions }: { questions: TastingQuestion[] }) {
  const total = questions.length;
  const answered = questions.filter((q) => q.answered).length;
  return (
    <div className="space-y-2">
      <div className="text-sm text-slate-600">
        {answered} of {total} answered
      </div>
      <div
        data-answer-progress=""
        className="flex h-1.5 gap-1 overflow-hidden rounded-full bg-slate-200/60"
        aria-hidden
      >
        {total <= 12 ? (
          questions.map((q) => (
            <span
              key={q.id}
              className={'flex-1 rounded-full ' + (q.answered ? 'bg-emerald-700' : 'bg-slate-200')}
            />
          ))
        ) : (
          <span className="rounded-full bg-emerald-700" style={{ width: (answered / total) * 100 + '%' }} />
        )}
      </div>
    </div>
  );
}

interface Props {
  sample: string;
  position?: string;
  sections: SurveySection[];
  data: Scores;
  attributes: string[];
  intensity: string[];
  category: string;
  onChange: (next: Scores) => void;
  onExit: () => void;
  onComplete: () => void;
  action: string;
  pending?: boolean;
  storageError: boolean;
  repeat?: boolean;
  error?: string;
  notice?: React.ReactNode;
  preview?: boolean;
}

export function TastingMode({
  sample,
  position,
  sections,
  data,
  attributes,
  intensity,
  category,
  onChange,
  onExit,
  onComplete,
  action,
  pending,
  storageError,
  error,
  notice,
  preview,
  repeat,
}: Props) {
  const questions = buildQuestions(sections, data, intensity);
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const review = data.cursor === 'review' || !questions.length;
  const index = Math.max(
    0,
    questions.findIndex((q) => q.id === data.cursor),
  );
  const q = questions[index];
  const last = index === questions.length - 1;
  const text = q && wording(q);
  const skipped = questions.filter((item) => !item.answered && item.section !== 'comments');
  const hasAnswer = questions.some((item) => item.answered);
  const score = (value?: number) => {
    if (q.section === 'cata' || q.section === 'comments') return;
    const field = ratingFields[q.section];
    const ratings: Record<string, number | undefined> = { ...data[field] };
    if (value === undefined) delete ratings[q.key];
    else ratings[q.key] = value;
    onChange({ ...data, [field]: ratings });
  };
  function go(cursor: string, edit = false, next = data) {
    setEditing(edit);
    onChange({ ...next, cursor });
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      const scroller = heading.current?.closest('[data-preview-scroll]');
      if (scroller) scroller.scrollTo(0, 0);
      else window.scrollTo(0, 0);
    });
  }
  function advance() {
    const next = q.section === 'cata' ? { ...data, cataConfirmed: true } : data;
    go(editing || last ? 'review' : questions[index + 1].id, false, next);
  }
  const isScale = q && q.section !== 'cata' && q.section !== 'comments';
  const saved = !!data.cursor || hasAnswer;
  return (
    <section className="mx-auto w-full max-w-lg space-y-4 rounded-3xl border border-slate-200 bg-white p-4 text-slate-950 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            aria-label={preview ? 'Exit preview' : 'Back to tasting inbox'}
            onClick={onExit}
            disabled={pending}
            className="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 hover:bg-slate-50"
          >
            <ChevronLeft className="size-5" />
          </button>
          <div className="min-w-0">
            {position && <p className="text-sm text-slate-600">{position}</p>}
            <h1 className="sample-code text-xl font-bold [overflow-wrap:anywhere]">{sample}</h1>
          </div>
        </div>
        <span className="flex items-center gap-1 text-sm font-medium text-emerald-800" role="status">
          {preview ? (
            'Admin preview'
          ) : repeat ? (
            'Repeat run'
          ) : storageError ? (
            ''
          ) : saved ? (
            <>
              <CheckCheck className="size-4" />
              Draft saved in this tab
            </>
          ) : (
            'Ready'
          )}
        </span>
      </div>
      {storageError && (
        <p role="alert" className="text-sm text-amber-900">
          Draft unavailable. Keep this page open until you submit.
        </p>
      )}
      {notice}
      <div className="space-y-1">
        <strong className="float-right text-sm">
          {review ? 'Final review' : 'Question ' + (index + 1) + ' of ' + questions.length}
        </strong>
        <AnswerProgress questions={questions} />
      </div>
      <div
        className="space-y-4 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
        key={review ? 'review' : q.id}
      >
        <h2
          ref={heading}
          tabIndex={-1}
          className="pt-2 text-[22px] font-bold leading-tight tracking-tight [overflow-wrap:anywhere]"
        >
          {review ? 'Review your answers' : text.prompt}
        </h2>
        {review ? (
          <>
            {skipped.length > 0 && (
              <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                {skipped.length} unanswered. Select a row to add a rating or leave it blank.
              </p>
            )}
            <div className="space-y-2">
              {questions.map((item) => {
                const answer =
                  item.section === 'cata'
                    ? data.selectedCata.join(', ') || (data.cataConfirmed ? 'None selected' : 'Skipped')
                    : item.section === 'comments'
                      ? data.comments || 'No comment'
                      : item.answered
                        ? item.value + ' / 9'
                        : 'Skipped';
                return (
                  <button
                    type="button"
                    key={item.id}
                    disabled={pending}
                    onClick={() => go(item.id, true)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-left text-sm [overflow-wrap:anywhere] hover:bg-slate-50"
                  >
                    <span className="font-semibold capitalize">{wording(item).label}</span>
                    <span className="flex items-center justify-end gap-2 whitespace-pre-wrap text-right text-slate-700">
                      {answer}
                      <Pencil className="size-4 shrink-0" />
                    </span>
                  </button>
                );
              })}
            </div>
            {!questions.length && (
              <p role="alert">No questions are available. Please contact your study team.</p>
            )}
            {error && (
              <p role="alert" className="text-sm text-rose-800">
                {error}
              </p>
            )}
            {!hasAnswer && (
              <p className="text-sm font-medium text-amber-900">Answer at least one question to continue.</p>
            )}
            <Button className="min-h-12 w-full" disabled={pending || !hasAnswer} onClick={onComplete}>
              {pending ? 'Saving your answers…' : action}
              <Check className="size-4" />
            </Button>
            {!!questions.length && (
              <Button
                variant="ghost"
                className="min-h-11 w-full"
                disabled={pending}
                onClick={() =>
                  go(questions.find((item) => !item.answered)?.id ?? questions[questions.length - 1].id)
                }
              >
                Back to tasting
              </Button>
            )}
          </>
        ) : (
          <>
            {q.section === 'cata' ? (
              <>
                <p className="text-sm text-slate-600">
                  Check all that apply. Tap an underlined term for its definition.
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {attributes.map((attr, i) => {
                    const id = 'cata-' + i;
                    const checked = data.selectedCata.includes(attr);
                    return (
                      <div
                        key={attr}
                        className={
                          'flex items-center gap-2 rounded-xl border px-2 py-1 ' +
                          (checked ? 'border-emerald-700 bg-emerald-50' : 'border-slate-200')
                        }
                      >
                        <label className="grid min-h-11 min-w-10 place-items-center" htmlFor={id}>
                          <input
                            type="checkbox"
                            className="size-5 accent-emerald-700"
                            id={id}
                            checked={checked}
                            aria-label={attr}
                            onChange={() =>
                              onChange({
                                ...data,
                                selectedCata: checked
                                  ? data.selectedCata.filter((a) => a !== attr)
                                  : [...data.selectedCata, attr],
                                cataConfirmed: false,
                              })
                            }
                          />
                        </label>
                        <AttributeTooltip
                          term={attr}
                          definition={getCataDefinition(attr, category)}
                          htmlFor={id}
                        />
                      </div>
                    );
                  })}
                </div>
              </>
            ) : q.section === 'comments' ? (
              <textarea
                className="min-h-36 w-full rounded-xl border border-slate-300 p-3 text-base"
                aria-label="Additional comments"
                placeholder="Optional comments"
                value={data.comments}
                onChange={(e) => onChange({ ...data, comments: e.target.value })}
              />
            ) : (
              <>
                <AttributeTooltip term={q.key} definition={text.definition || q.key} />
                <div className="grid grid-cols-3 gap-2" role="group" aria-label={text.prompt}>
                  {LIKING.map((liking, i) => {
                    const caption =
                      q.section === 'hedonic'
                        ? liking
                        : i === 0
                          ? text.ends?.[0]
                          : i === 8
                            ? text.ends?.[1]
                            : '';
                    return (
                      <button
                        type="button"
                        key={i}
                        aria-label={[String(i + 1), caption].filter(Boolean).join(' ')}
                        aria-pressed={q.value === i + 1}
                        onClick={() => score(i + 1)}
                        className="rating-option flex min-h-[76px] flex-col items-center justify-center gap-1 rounded-xl border border-slate-200 p-1 text-sm font-medium leading-tight transition-colors hover:bg-slate-50 aria-pressed:border-slate-950 aria-pressed:bg-slate-950 aria-pressed:text-white"
                      >
                        <strong className="text-xl leading-6">{i + 1}</strong>
                        {caption && (
                          <span className="text-[13px] [overflow-wrap:anywhere] text-balance">{caption}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <div className="flex gap-2">
              <Button
                variant="outline"
                className="size-12"
                aria-label="Previous question"
                disabled={!index}
                onClick={() => go(questions[index - 1].id)}
              >
                <ArrowLeft />
              </Button>
              <Button className="min-h-12 flex-1" disabled={isScale && !q.answered} onClick={advance}>
                {editing ? 'Save answer' : last ? 'Review answers' : 'Continue'}
                <ArrowRight />
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              {isScale ? (
                <Button
                  variant="ghost"
                  className="min-h-11 px-1"
                  onClick={() => (q.answered ? score() : advance())}
                >
                  {q.answered ? 'Clear rating' : 'Skip question'}
                </Button>
              ) : (
                <span />
              )}
              <Button variant="ghost" className="min-h-11 px-1" onClick={() => go('review')}>
                Review all
                <ListChecks />
              </Button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
