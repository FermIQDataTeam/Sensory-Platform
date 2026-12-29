import { useTastingPreview } from '../lib/tasting-preview';
import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { SURVEY_EMOTIONS, getDefaultCataAttributes, type Product } from '../data/survey-domain';
import {
  fetchProduct,
  fetchLatestUserResponse,
  fetchUserResponseAtRun,
  insertResponse,
  markPanelistKitSubmitted,
} from '../lib/database';
import { AlertCircle, ChevronLeft } from 'lucide-react';
import { getBlindStudyDisplayName } from '../lib/blind-study';
import { useServingPosition } from '../lib/use-serving-position';
import { useScrollToTop } from '../lib/use-scroll-to-top';
import { queryClient } from '../lib/query-client';
import { queryKeys } from '../lib/hooks';
import { DEFAULT_SURVEY_SECTIONS } from '../lib/survey-sections';
import {
  PanelistSubmissionSuccess,
  PanelistTaskLoading,
  PanelistTaskUnavailable,
} from './panelist-task-state';
import { responseRepeatWindow } from '../lib/response-repeat-window';
import { answeredNinePointValues } from '../lib/sensory-scales';

import { TastingMode } from './tasting-mode';
import {
  HEDONIC_ASPECTS,
  blankAnswers,
  discardDraft,
  persistDraft,
  readDraft,
  type Scores,
} from '../lib/tasting-workflow';

export function QuestionnaireForm() {
  const preview = useTastingPreview();
  const { productId: routeId } = useParams<{ productId: string }>();
  const productId = preview?.product.id ?? routeId;
  const navigate = useNavigate();
  const { user } = useAuth();

  const [storageError, setStorageError] = useState(false);
  const [product, setProduct] = useState<Product | null>(preview?.product ?? null);
  const assignedServing = useServingPosition(product);
  const serving = preview?.serving ? { ...preview.serving, loading: false } : assignedServing;
  const [productLoading, setProductLoading] = useState(!preview);
  const [productError, setProductError] = useState('');
  const [responseCheckLoading, setResponseCheckLoading] = useState(!preview);
  const [responseCheckError, setResponseCheckError] = useState('');
  const [showIntro, setShowIntro] = useState(true);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [existingResponseDate, setExistingResponseDate] = useState<string | null>(null);
  const [showDraftBanner, setShowDraftBanner] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Form state
  const [formData, setFormData] = useState<Scores>(blankAnswers);

  const initialLoadComplete = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completionWarning, setCompletionWarning] = useState('');
  useScrollToTop(productId + ':' + String(showIntro));
  useEffect(() => {
    if (!submitted || completionWarning) return;
    const timer = window.setTimeout(() => navigate('/panelist'), 3000);
    return () => window.clearTimeout(timer);
  }, [submitted, completionWarning, navigate]);

  const cataAttributes = product?.customAttributes || getDefaultCataAttributes(product?.category ?? '');
  // Intensity only shows attributes the panelist selected in CATA
  const intensityAttributes = formData.selectedCata.length > 0 ? formData.selectedCata : [];
  const emotionAttributes = [...SURVEY_EMOTIONS.positive, ...SURVEY_EMOTIONS.negative];
  const configuredSections = product?.surveySections ?? DEFAULT_SURVEY_SECTIONS;
  // Load product from Supabase
  useEffect(() => {
    if (preview || !productId) return;
    fetchProduct(productId)
      .then((p) => {
        setProduct(p);
        setProductLoading(false);
      })
      .catch(() => {
        setProductError(
          'This study could not be loaded. Check your connection, or return to your task list and try again.',
        );
        setProductLoading(false);
      });
  }, [productId, preview]);

  // Load existing response or draft — DB check runs first; draft restore only fires if no DB response
  useEffect(() => {
    if (preview || !user?.id || !productId) return;
    Promise.all([fetchLatestUserResponse(user.id, productId), fetchUserResponseAtRun(user.id, productId, 1)])
      .then(([existing, firstResponse]) => {
        if (existing) {
          setExistingResponseDate(firstResponse?.timestamp ?? existing.timestamp);
          setFormData({
            selectedCata: existing.cataAttributes || [],
            intensityRatings: existing.intensityRatings || {},
            hedonicScores: existing.hedonicScores || {},
            emotions: existing.emotionalProfile || {},
            comments: existing.comments || '',
          });
          setShowIntro(false);
          setAlreadyCompleted(true);
        } else {
          const draftKey = `qs_draft_${user.id}_${productId}`;
          const draft = readDraft(draftKey) ?? readDraft(draftKey, (key) => localStorage.getItem(key));
          if (
            draft &&
            (draft.cursor ||
              draft.selectedCata.length ||
              draft.comments ||
              draft.cataConfirmed ||
              Object.keys(draft.hedonicScores).length ||
              Object.keys(draft.emotions).length ||
              Object.keys(draft.intensityRatings).length) &&
            user.role === 'panelist'
          ) {
            setFormData(draft);
            setShowDraftBanner(true);
            setShowIntro(false);
          }
        }
      })
      .catch(() => {
        setResponseCheckError(
          'We could not verify whether you already completed this task. Refresh before entering answers so a previous response is not duplicated.',
        );
      })
      .finally(() => {
        initialLoadComplete.current = true;
        setResponseCheckLoading(false);
      });
  }, [productId, user?.id, user?.role, preview]);

  const repeatWindow = responseRepeatWindow(existingResponseDate, nowMs);

  useEffect(() => {
    if (!repeatWindow?.isOpen) return;
    const timeout = window.setTimeout(
      () => setNowMs(Date.now()),
      Math.max(0, repeatWindow.closesAt - nowMs + 25),
    );
    return () => window.clearTimeout(timeout);
  }, [nowMs, repeatWindow?.closesAt, repeatWindow?.isOpen]);

  // Persist draft on every formData change — guarded so we never overwrite a real draft on mount
  useEffect(() => {
    if (
      !productId ||
      !user?.id ||
      !initialLoadComplete.current ||
      user.role !== 'panelist' ||
      alreadyCompleted ||
      showIntro ||
      submitted ||
      responseCheckError ||
      responseCheckLoading
    )
      return;
    const key = `qs_draft_${user.id}_${productId}`;
    if (!persistDraft(key, formData)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- report a failed storage write
      setStorageError(true);
    } else {
      try {
        localStorage.removeItem(key);
      } catch {
        /* Legacy storage disabled. */
      }
    }
  }, [
    formData,
    productId,
    user?.id,
    user?.role,
    alreadyCompleted,
    showIntro,
    submitted,
    responseCheckError,
    responseCheckLoading,
  ]);

  const handleSubmit = async () => {
    if (!user?.id || !productId) return;
    if (isSubmitting) return;
    if (alreadyCompleted && !responseRepeatWindow(existingResponseDate, Date.now())?.isOpen) {
      setSubmitError(
        'This questionnaire is locked. Additional runs are available only for 30 minutes after the first submission.',
      );
      return;
    }
    setIsSubmitting(true);
    setSubmitError('');
    if (user.role !== 'panelist') {
      setSubmitError('Preview mode only. Sign in as a panelist to submit a response.');
      setIsSubmitting(false);
      return;
    }
    const completedIntensityRatings = configuredSections.includes('intensity')
      ? answeredNinePointValues(intensityAttributes, formData.intensityRatings)
      : {};
    const completedEmotionalProfile = configuredSections.includes('emotions')
      ? answeredNinePointValues(emotionAttributes, formData.emotions)
      : {};
    try {
      await insertResponse({
        userId: user.id,
        productId,
        cataAttributes: configuredSections.includes('cata') ? formData.selectedCata : [],
        intensityRatings: completedIntensityRatings,
        hedonicScores: configuredSections.includes('hedonic')
          ? answeredNinePointValues(HEDONIC_ASPECTS, formData.hedonicScores)
          : {},
        emotionalProfile: completedEmotionalProfile,
        comments: configuredSections.includes('comments') ? formData.comments : '',
        sampleCode: serving.position
          ? serving.codes?.[serving.position - 1]
          : product?.blinded
            ? (product.blindCode ?? undefined)
            : undefined,
        presentationOrder:
          serving.codes ?? (product?.blinded && product.blindCode ? [product.blindCode] : undefined),
      });
      try {
        const kitToken = sessionStorage.getItem(`panelist_kit_token_${productId}`);
        const manualCode = sessionStorage.getItem(`panelist_kit_manual_code_${productId}`);
        if (kitToken || manualCode) {
          try {
            await markPanelistKitSubmitted({ token: kitToken, manualCode });
            sessionStorage.removeItem(`panelist_kit_token_${productId}`);
            sessionStorage.removeItem(`panelist_kit_manual_code_${productId}`);
          } catch {
            setCompletionWarning(
              'Your answers are saved, but the box status could not be updated. Keep the insert and tell the study team your box code.',
            );
          }
        }
      } catch {
        setCompletionWarning(
          'Answers saved. If using a tasting box, keep the insert and contact the study team to confirm its status.',
        );
      }
      discardDraft(`qs_draft_${user.id}_${productId}`);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userResponses(user.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allResponses }),
      ]);
      setSubmitted(true);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save response. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!submitted && serving.blocked)
    return (
      <PanelistTaskUnavailable
        message={serving.blocked}
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  if (productLoading || serving.loading) {
    return <PanelistTaskLoading message="Loading your tasting task…" />;
  }

  if (responseCheckLoading) {
    return <PanelistTaskLoading message="Checking your saved progress…" />;
  }

  if (responseCheckError) {
    return (
      <PanelistTaskUnavailable
        message={responseCheckError}
        onRetry={() => window.location.reload()}
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  if (showIntro && product) {
    const displayName = getBlindStudyDisplayName(product);

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <Card className="border border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="sample-code text-2xl">Before you begin: {displayName}</CardTitle>
            {serving.position && serving.codes && (
              <p className="sample-code font-semibold">
                Sample {serving.position} of {serving.codes.length} · Find{' '}
                {serving.codes[serving.position - 1]}
              </p>
            )}
            <p className="text-slate-700 mt-1">A quick guide to the scales you'll use in this evaluation</p>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {configuredSections.includes('comments') && (
                <p className="rounded-lg border bg-slate-50 p-4 text-sm">
                  Add any observations in the comments section.
                </p>
              )}
              {configuredSections.includes('cata') && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-900 mb-2">Step 1 — Flavor Attributes</div>
                  <p className="text-sm text-slate-700 mb-3">
                    Check every attribute you can perceive in the sample. There are no right or wrong answers.
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {['Creamy', 'Nutty', 'Salty'].map((a) => (
                      <span
                        key={a}
                        className="px-2 py-1 bg-white border border-slate-200 text-slate-700 rounded text-sm font-medium"
                      >
                        {a}
                      </span>
                    ))}
                    <span className="text-sm text-slate-600 self-center">etc.</span>
                  </div>
                </div>
              )}
              {(configuredSections.includes('intensity') || configuredSections.includes('hedonic')) && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-900 mb-2">Rating scales</div>
                  <p className="text-sm text-slate-700 mb-3">
                    Selected intensity and liking questions use a <strong>1–9 scale</strong>. Choose a
                    numbered button for each rating.
                  </p>
                  <div className="space-y-2">
                    {configuredSections.includes('intensity') && (
                      <div>
                        <div className="text-sm font-medium text-slate-500 mb-1">
                          Intensity example (1–9):
                        </div>
                        <div className="flex justify-between text-sm text-slate-700">
                          <span>1 = Not present</span>
                          <span>9 = Extremely intense</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-2 mt-1">
                          <div className="bg-slate-700 h-2 rounded-full w-1/2" />
                        </div>
                      </div>
                    )}
                    {configuredSections.includes('hedonic') && (
                      <div>
                        <div className="text-sm font-medium text-slate-500 mb-1">Liking example (1–9):</div>
                        <div className="flex justify-between text-sm text-slate-700">
                          <span>1 = Dislike</span>
                          <span>9 = Like</span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-2 mt-1">
                          <div className="bg-slate-700 h-2 rounded-full w-8/9" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {configuredSections.includes('emotions') && (
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="font-bold text-slate-900 mb-2">Emotions</div>
                  <p className="text-sm text-slate-700 mb-3">
                    Rate how strongly you feel each emotion <em>right now</em>, after tasting.
                  </p>
                  <div className="flex justify-between text-sm text-slate-700 mb-1">
                    <span>1 = Not at all</span>
                    <span>9 = Very strongly</span>
                  </div>
                  <p className="text-sm text-slate-600 mt-2">
                    Higher = you feel it more strongly. This applies to both positive and negative emotions.
                  </p>
                </div>
              )}
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-700">
              Select an underlined term for its definition. Press Escape to close it.
            </div>
            <Button onClick={() => setShowIntro(false)} className="w-full text-base sm:text-lg py-6">
              Begin Evaluation →
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!product) {
    return (
      <PanelistTaskUnavailable
        message={
          productError ||
          'This tasting task is not available. Return to your task list or contact the study team.'
        }
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  const displayName = getBlindStudyDisplayName(product);

  if (!preview && product.status === 'completed') {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="border-2 border-slate-200 bg-slate-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-slate-700">
              <AlertCircle className="size-6 text-slate-500" />
              Evaluation Session Closed
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-slate-700">
              This evaluation session is closed. The study administrator has marked{' '}
              <strong>{displayName}</strong> as complete. No further submissions are being accepted.
            </p>
            <Button variant="outline" onClick={() => navigate('/panelist')}>
              <ChevronLeft className="size-4 mr-2" />
              {preview ? 'Exit preview' : 'Back to tasting inbox'}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (submitted) {
    return (
      <PanelistSubmissionSuccess
        title="Response submitted"
        message={
          <>
            Thank you for completing the evaluation for <strong>{displayName}</strong>.
          </>
        }
        warning={completionWarning}
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  if (alreadyCompleted && !repeatWindow?.isOpen) {
    return (
      <PanelistTaskUnavailable
        message="This questionnaire is locked. Additional runs are available only for 30 minutes after the first submission."
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  return (
    <TastingMode
      sample={serving.position ? 'Sample ' + serving.codes?.[serving.position - 1] : displayName}
      position={serving.position ? 'Serving ' + serving.position + ' of ' + serving.codes?.length : undefined}
      sections={configuredSections}
      data={formData}
      attributes={cataAttributes}
      category={product.category}
      intensity={intensityAttributes}
      onChange={setFormData}
      onExit={() =>
        user?.role === 'admin' ? (preview ? preview.exit() : navigate('/admin')) : navigate('/panelist')
      }
      storageError={storageError}
      repeat={alreadyCompleted}
      preview={user?.role === 'admin'}
      error={submitError}
      pending={isSubmitting}
      notice={
        alreadyCompleted ? (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
            You already submitted this sample. Submitting again before{' '}
            {repeatWindow
              ? new Date(repeatWindow.closesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
              : 'the window closes'}{' '}
            records a separate run.
          </p>
        ) : (
          showDraftBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-emerald-50 px-3 text-sm text-emerald-900">
              Draft restored
              <Button
                variant="ghost"
                disabled={isSubmitting}
                onClick={() => {
                  discardDraft(`qs_draft_${user?.id}_${productId}`);
                  setFormData(blankAnswers());
                  setShowDraftBanner(false);
                }}
              >
                Clear draft
              </Button>
            </div>
          )
        )
      }
      action={
        user?.role === 'admin'
          ? 'Finish preview'
          : alreadyCompleted
            ? 'Submit New Run'
            : 'Submit Questionnaire'
      }
      onComplete={() =>
        user?.role === 'admin' ? (preview ? preview.exit() : navigate('/admin')) : void handleSubmit()
      }
    />
  );
}
