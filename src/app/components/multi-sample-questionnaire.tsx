import { useTastingPreview } from '../lib/tasting-preview';
import { useMemo, useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Label } from './ui/label';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { SURVEY_EMOTIONS, getDefaultCataAttributes, type Product } from '../data/survey-domain';
import {
  fetchProduct,
  fetchLatestUserResponse,
  insertResponseBatch,
  markPanelistKitSubmitted,
} from '../lib/database';
import { AlertCircle, CheckCircle2, ChevronRight } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { getBlindStudyCategoryLabel, getBlindStudyDisplayName } from '../lib/blind-study';
import { triangleSamples } from '../lib/serving-order';
import { isPanelistAssignedToProduct } from '../lib/assignments';
import { useScrollToTop } from '../lib/use-scroll-to-top';
import { queryClient } from '../lib/query-client';
import { queryKeys } from '../lib/hooks';
import { DEFAULT_SURVEY_SECTIONS } from '../lib/survey-sections';
import {
  PanelistSubmissionSuccess,
  PanelistTaskLoading,
  PanelistTaskUnavailable,
} from './panelist-task-state';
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
const PALATE_CLEANSE_SECONDS = 20;

type Step = 'intro' | 'sample' | 'cleanse' | 'discrimination' | 'confirmation' | 'submitted';

interface SampleResponse {
  sampleId: string;
  sampleCode: string;
  cataAttributes: string[];
  intensityRatings: Record<string, number>;
  hedonicScores: Partial<{
    overall: number;
    appearance: number;
    aroma: number;
    flavor: number;
    texture: number;
  }>;
  emotions: Record<string, number>;
  comments: string;
}

interface MultiSampleDraft extends Scores {
  currentStep: Exclude<Step, 'submitted'>;
  currentSampleIndex: number;
  sampleResponses: SampleResponse[];
  servingCodes?: string[];
  differentSample: string;
}

export function MultiSampleQuestionnaire() {
  const preview = useTastingPreview();
  const { productId: routeId } = useParams<{ productId: string }>();
  const productId = preview?.product.id ?? routeId;
  const navigate = useNavigate();
  const { user } = useAuth();

  const [storageError, setStorageError] = useState(false);
  const [product, setProduct] = useState<Product | null>(preview?.product ?? null);
  const [productLoading, setProductLoading] = useState(!preview);
  const [productError, setProductError] = useState('');
  const [completionCheckLoading, setCompletionCheckLoading] = useState(!preview);
  const [completionCheckError, setCompletionCheckError] = useState('');

  useEffect(() => {
    if (preview || !productId) return;
    fetchProduct(productId)
      .then(setProduct)
      .catch(() =>
        setProductError(
          'This study could not be loaded. Check your connection, or return to your task list and try again.',
        ),
      )
      .finally(() => setProductLoading(false));
  }, [productId, preview]);

  // Multi-sample flow state
  const [currentStep, setCurrentStep] = useState<Step>('intro');
  const [currentSampleIndex, setCurrentSampleIndex] = useState(0);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);

  const samples = useMemo(() => {
    if (!product) return [];
    if (
      user?.role === 'panelist' &&
      (product.status !== 'active' || !isPanelistAssignedToProduct(product, user.id))
    )
      return [];
    return triangleSamples(
      product,
      user?.role === 'admin' ? (product.assignedPanelistIds?.[0] ?? '') : (user?.id ?? ''),
    );
  }, [product, user?.id, user?.role]);

  // Responses for each sample
  const [sampleResponses, setSampleResponses] = useState<SampleResponse[]>([]);

  // Current sample form state
  const [answers, setAnswers] = useState<Scores>(blankAnswers);
  const { selectedCata, intensityRatings, hedonicScores, emotions, comments } = answers;
  const [savedOrder, setSavedOrder] = useState<string[]>();

  // Discrimination question state
  const [differentSample, setDifferentSample] = useState<string>('');

  // Palate cleanse countdown
  const [cleanseCountdown, setCleanseCountdown] = useState(PALATE_CLEANSE_SECONDS);
  const cleanseIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [completionWarning, setCompletionWarning] = useState('');
  useScrollToTop(productId + ':' + String(currentStep));
  useEffect(() => {
    if (!(currentStep === 'submitted') || completionWarning) return;
    const timer = window.setTimeout(() => navigate('/panelist'), 3000);
    return () => window.clearTimeout(timer);
  }, [currentStep, completionWarning, navigate]);
  const [discriminationError, setDiscriminationError] = useState('');
  const draftLoadComplete = useRef(false);

  useEffect(() => {
    if (currentStep !== 'cleanse') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initialising an interval-timer countdown
    setCleanseCountdown(PALATE_CLEANSE_SECONDS);
    cleanseIntervalRef.current = setInterval(() => {
      setCleanseCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(cleanseIntervalRef.current!);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (cleanseIntervalRef.current) clearInterval(cleanseIntervalRef.current);
    };
  }, [currentStep]);

  const cataAttributes = product?.customAttributes || getDefaultCataAttributes(product?.category ?? '');
  const configuredSections = product?.surveySections ?? DEFAULT_SURVEY_SECTIONS;
  // Preserve the original triangle fallback when no CATA terms were selected.
  const intensityAttributes = selectedCata.length > 0 ? selectedCata : cataAttributes.slice(0, 8);
  const emotionAttributes = [...SURVEY_EMOTIONS.positive, ...SURVEY_EMOTIONS.negative];

  useEffect(() => {
    if (preview || !user?.id || !productId) return;
    const draftKey = `multi_qs_draft_${user.id}_${productId}`;
    fetchLatestUserResponse(user.id, productId)
      .then((existing) => {
        if (existing) {
          setAlreadyCompleted(true);
          discardDraft(draftKey);
          return;
        }
        const draft = readDraft(draftKey) as MultiSampleDraft | null;
        if (
          !draft ||
          !Number.isInteger(draft.currentSampleIndex) ||
          (draft.servingCodes !== undefined && !Array.isArray(draft.servingCodes)) ||
          !Array.isArray(draft.sampleResponses) ||
          !['sample', 'cleanse', 'discrimination', 'confirmation'].includes(draft.currentStep)
        )
          return;
        try {
          setSavedOrder(draft.servingCodes);
          setCurrentStep(draft.currentStep);
          setCurrentSampleIndex(draft.currentSampleIndex);
          setSampleResponses(draft.sampleResponses);
          setAnswers({
            selectedCata: draft.selectedCata,
            intensityRatings: draft.intensityRatings,
            hedonicScores: draft.hedonicScores,
            emotions: draft.emotions,
            comments: draft.comments,
            cursor: draft.cursor,
            cataConfirmed: draft.cataConfirmed,
          });
          setDifferentSample(draft.differentSample);
        } catch {
          discardDraft(draftKey);
        }
      })
      .catch(() => {
        setCompletionCheckError(
          'We could not verify whether you already completed this task. Refresh before entering answers so a previous triangle result is not duplicated.',
        );
      })
      .finally(() => {
        draftLoadComplete.current = true;
        setCompletionCheckLoading(false);
      });
  }, [productId, user?.id, preview]);

  const invalidDraft =
    (!!savedOrder && savedOrder.join('|') !== samples.map((s) => s.code).join('|')) ||
    (currentStep === 'sample' && sampleResponses.length !== currentSampleIndex) ||
    (currentStep === 'cleanse' &&
      (sampleResponses.length !== currentSampleIndex + 1 || !samples[currentSampleIndex + 1])) ||
    (['discrimination', 'confirmation'].includes(currentStep) && sampleResponses.length !== samples.length) ||
    sampleResponses.some(
      (answer, i) => answer?.sampleCode !== samples[i]?.code || answer?.sampleId !== samples[i]?.id,
    );

  useEffect(() => {
    if (
      !user?.id ||
      !productId ||
      !draftLoadComplete.current ||
      currentStep === 'intro' ||
      currentStep === 'submitted' ||
      alreadyCompleted
    )
      return;
    if (
      !samples.length ||
      productLoading ||
      completionCheckLoading ||
      completionCheckError ||
      user.role !== 'panelist' ||
      invalidDraft
    )
      return;
    const draft: MultiSampleDraft = {
      ...answers,
      currentStep,
      currentSampleIndex,
      sampleResponses,
      differentSample,
      servingCodes: samples.map((sample) => sample.code),
    };
    if (!persistDraft(`multi_qs_draft_${user.id}_${productId}`, draft)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- report a failed storage write
      setStorageError(true);
    }
  }, [
    alreadyCompleted,
    answers,
    currentSampleIndex,
    currentStep,
    differentSample,
    productId,
    sampleResponses,
    user,
    samples,
    productLoading,
    completionCheckLoading,
    completionCheckError,
    invalidDraft,
  ]);

  const saveSampleResponse = () => {
    const completedIntensityRatings = configuredSections.includes('intensity')
      ? answeredNinePointValues(intensityAttributes, intensityRatings)
      : {};
    const completedEmotions = configuredSections.includes('emotions')
      ? answeredNinePointValues(emotionAttributes, emotions)
      : {};
    const response: SampleResponse = {
      sampleId: samples[currentSampleIndex].id,
      sampleCode: samples[currentSampleIndex].code,
      cataAttributes: configuredSections.includes('cata') ? selectedCata : [],
      intensityRatings: completedIntensityRatings,
      hedonicScores: configuredSections.includes('hedonic')
        ? answeredNinePointValues(HEDONIC_ASPECTS, hedonicScores)
        : {},
      emotions: completedEmotions,
      comments: configuredSections.includes('comments') ? comments : '',
    };

    setSampleResponses((prev) => [...prev, response]);

    // Reset form for next sample
    setAnswers(blankAnswers());
  };

  const handleContinueFromSample = () => {
    saveSampleResponse();
    if (currentSampleIndex < samples.length - 1) {
      setCleanseCountdown(PALATE_CLEANSE_SECONDS);
      setCurrentStep('cleanse');
    } else {
      setCurrentStep('discrimination');
    }
  };

  const handleContinueFromCleanse = () => {
    setCurrentSampleIndex((prev) => prev + 1);
    setCurrentStep('sample');
  };

  const handleContinueFromDiscrimination = () => {
    if (!differentSample) {
      setDiscriminationError('Please select which sample is different before continuing.');
      return;
    }
    setDiscriminationError('');
    setCurrentStep('confirmation');
  };

  const handleFinalSubmit = async () => {
    if (
      !user?.id ||
      !productId ||
      isSubmitting ||
      sampleResponses.length !== samples.length ||
      !samples.some((s) => s.code === differentSample)
    )
      return;
    setIsSubmitting(true);
    setSubmitError('');
    if (user.role !== 'panelist') {
      setSubmitError('Preview mode only. Sign in as a panelist to submit a response.');
      setIsSubmitting(false);
      return;
    }
    try {
      await insertResponseBatch(
        sampleResponses.map((response) => ({
          userId: user.id,
          productId,
          cataAttributes: response.cataAttributes,
          intensityRatings: response.intensityRatings,
          hedonicScores: response.hedonicScores,
          emotionalProfile: response.emotions,
          sessionType: `${samples.length}-sample-sequential`,
          sampleCode: response.sampleCode,
          differentSample,
          ranking: [],
          presentationOrder: samples.map((sample) => sample.code),
          comments: response.comments,
        })),
      );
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
      discardDraft(`multi_qs_draft_${user.id}_${productId}`);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userResponses(user.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allResponses }),
      ]);
      setCurrentStep('submitted');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'Submission failed. Please check your connection and try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  if (productLoading) {
    return <PanelistTaskLoading message="Loading your tasting task…" />;
  }

  if (completionCheckLoading) {
    return <PanelistTaskLoading message="Checking your saved progress…" />;
  }

  if (completionCheckError) {
    return (
      <PanelistTaskUnavailable
        message={completionCheckError}
        onRetry={() => window.location.reload()}
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  if (!product || !samples.length || !samples[currentSampleIndex] || invalidDraft) {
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
  const categoryLabel = getBlindStudyCategoryLabel(product);

  if (!preview && product.status === 'completed') {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="border border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="size-6 text-slate-500" />
              This study is closed
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-slate-700">
              No further responses are being accepted for <strong>{displayName}</strong>.
            </p>
            <Button variant="outline" onClick={() => navigate('/panelist')}>
              {preview ? 'Exit preview' : 'Back to tasting inbox'}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (alreadyCompleted) {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="border-2 border-amber-300 bg-amber-50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="size-6 text-amber-600" />
              Already Completed
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-slate-700 mb-4">
              You have already completed the triangle test for <strong>{displayName}</strong>.
            </p>
            <Button onClick={() => (preview ? preview.exit() : navigate('/panelist'))}>
              Back to tasting inbox
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Introduction screen
  if (currentStep === 'intro') {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="border border-slate-200 bg-white">
          <CardHeader className="border-b border-slate-200 bg-white">
            <CardTitle className="text-2xl">Triangle test</CardTitle>
          </CardHeader>
          <CardContent className="pt-6 space-y-4">
            <div>
              <h3 className="mb-2 font-bold text-slate-900">
                Score in order · {samples.map((s) => s.code).join(' → ')}
              </h3>
              <ol className="list-decimal list-inside space-y-2 text-slate-700">
                <li>
                  You will evaluate <strong>3 coded servings</strong> sequentially
                </li>
                <li>
                  Each sample is identified only by a unique <strong>3-digit code</strong>
                </li>
                <li>Complete the questionnaire for each sample before continuing</li>
                <li>
                  After all samples, you will identify which coded serving is <strong>different</strong>
                </li>
                <li>Review all responses before final submission</li>
              </ol>
            </div>

            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-sm text-slate-900 font-medium mb-2 flex items-center gap-1.5">
                <AlertCircle className="size-3.5" />
                {product.blinded ? 'Blind Evaluation Protocol' : 'Coded Evaluation Protocol'}
              </p>
              <p className="text-sm text-slate-700">
                {product.blinded
                  ? 'Sample identities are concealed to ensure unbiased evaluation. You will only see 3-digit codes during this test. Do not discuss or attempt to identify samples.'
                  : 'Use the assigned 3-digit codes when answering sample and triangle-test questions.'}
              </p>
            </div>

            <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <h4 className="font-bold text-slate-900">Session Information:</h4>
                {product.blinded ? (
                  <Badge variant="outline" className="border-slate-200 text-slate-700 text-sm tracking-wider">
                    BLINDED
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-sm text-slate-700 border-slate-200 bg-white">
                    UNBLINDED
                  </Badge>
                )}
              </div>
              <div className="text-sm space-y-1 text-slate-700">
                <p className="sample-code">
                  <strong>Study:</strong> {displayName}
                </p>
                <p>
                  <strong>Category:</strong> {categoryLabel}
                </p>
                <p>
                  <strong>Panelist ID:</strong> {preview?.panelistId ?? user?.panelistId}
                </p>
                <p>
                  <strong>Samples:</strong> {samples.length}
                </p>
                <p>
                  <strong>Estimated time:</strong> {15 + (samples.length - 3) * 5}-
                  {20 + (samples.length - 3) * 5} minutes
                </p>
              </div>
            </div>

            <Button onClick={() => setCurrentStep('sample')} className="w-full text-base sm:text-lg py-6">
              Begin Evaluation
              <ChevronRight className="size-5 ml-2" />
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Sample evaluation screen
  if (currentStep === 'sample') {
    return (
      <TastingMode
        key={currentSampleIndex}
        sample={'Sample ' + samples[currentSampleIndex].code}
        position={'Serving ' + (currentSampleIndex + 1) + ' of ' + samples.length}
        sections={configuredSections}
        data={answers}
        attributes={cataAttributes}
        intensity={intensityAttributes}
        category={product.category}
        onChange={setAnswers}
        storageError={storageError}
        preview={user?.role === 'admin'}
        onExit={() =>
          user?.role === 'admin' ? (preview ? preview.exit() : navigate('/admin')) : navigate('/panelist')
        }
        action={currentSampleIndex < samples.length - 1 ? 'Next sample' : 'Compare samples'}
        onComplete={() => {
          handleContinueFromSample();
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  // Palate cleanse interstitial
  if (currentStep === 'cleanse') {
    const nextSampleCode = samples[currentSampleIndex + 1]?.code ?? '';
    const cleanseBadgeClass =
      cleanseCountdown > 0
        ? 'border-slate-200 text-slate-700 bg-slate-50'
        : 'border-emerald-300 text-emerald-800 bg-emerald-50';
    return (
      <div className="max-w-4xl mx-auto px-3 sm:px-0">
        <Card className="border border-slate-200 bg-white">
          <CardHeader className="text-center pb-4">
            <CardTitle className="text-2xl text-slate-900">Palate Cleanse Required</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 text-center">
            <p className="text-slate-700 text-base">
              Take a sip of water and eat a plain cracker. Wait {PALATE_CLEANSE_SECONDS} seconds before
              continuing.
            </p>
            <div className="flex items-center justify-center">
              <div
                className={`w-24 h-24 rounded-full flex items-center justify-center text-4xl font-bold border-4 ${cleanseBadgeClass}`}
              >
                {cleanseCountdown > 0 ? cleanseCountdown : <CheckCircle2 className="size-10" />}
              </div>
            </div>
            <Button
              onClick={handleContinueFromCleanse}
              disabled={cleanseCountdown > 0}
              className="w-full text-base sm:text-lg py-6 disabled:opacity-50"
            >
              {cleanseCountdown > 0 ? `Wait ${cleanseCountdown}s…` : `Start sample ${nextSampleCode}`}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Discrimination question screen
  if (currentStep === 'discrimination') {
    return (
      <div className="max-w-4xl mx-auto space-y-4 pb-[env(safe-area-inset-bottom)] sm:space-y-6">
        <Card className="border border-slate-200 bg-white">
          <CardContent className="pt-4">
            <Badge variant="outline" className="border-slate-200 text-slate-700 text-lg px-4 py-2">
              Step 4/4
            </Badge>
          </CardContent>
        </Card>

        <Card className="border border-slate-200">
          <CardHeader className="bg-white">
            <CardTitle className="text-2xl">Which sample is different?</CardTitle>
            <p className="text-slate-700 mt-2">
              You have just tasted three coded servings. Two are the same and one is different.
            </p>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="space-y-4">
              <Label className="text-lg font-bold">Which coded serving is different?</Label>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
                {samples.map((sample) => (
                  <button
                    key={sample.code}
                    aria-pressed={differentSample === sample.code}
                    onClick={() => setDifferentSample(sample.code)}
                    className={`rounded-lg border-2 p-3 transition-colors sm:p-6 ${
                      differentSample === sample.code
                        ? 'border-slate-900 bg-slate-50'
                        : 'border-slate-200 bg-white hover:border-slate-500'
                    }`}
                  >
                    <div className="sample-code text-2xl font-bold text-slate-900 mb-2 sm:text-3xl">
                      {sample.code}
                    </div>
                    {differentSample === sample.code && (
                      <CheckCircle2 className="size-6 text-slate-700 mx-auto" />
                    )}
                  </button>
                ))}
              </div>

              <div className="bg-slate-50 p-4 rounded-lg border border-slate-200 mt-4">
                <p className="text-sm text-slate-700">
                  <strong>Note:</strong> Consider differences in taste, texture, aroma, and appearance when
                  making your selection.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {discriminationError && (
          <Alert variant="destructive">
            <AlertCircle className="size-4" />
            <AlertDescription>{discriminationError}</AlertDescription>
          </Alert>
        )}

        <div className="border-t border-slate-200 pt-4">
          <Button
            onClick={handleContinueFromDiscrimination}
            disabled={!differentSample}
            className="w-full text-sm py-6 disabled:opacity-50 sm:text-lg"
          >
            Review & Confirm
            <ChevronRight className="size-5 ml-2" />
          </Button>
        </div>
      </div>
    );
  }

  // Confirmation screen
  if (currentStep === 'confirmation') {
    return (
      <div className="max-w-6xl mx-auto space-y-4 pb-[env(safe-area-inset-bottom)] sm:space-y-6">
        <Card className="border border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="text-2xl">Review Your Responses</CardTitle>
            <p className="text-slate-700">
              Please review all information before final submission. Your responses will be securely recorded
              and available to study administrators.
            </p>
          </CardHeader>
        </Card>

        {/* Sample responses */}
        {sampleResponses.map((response) => (
          <Card key={response.sampleCode} className="border border-slate-200">
            <CardHeader className="bg-slate-50">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-lg flex-shrink-0">
                  {response.sampleCode}
                </div>
                <CardTitle>Sample Code: {response.sampleCode}</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                {configuredSections.includes('cata') && (
                  <div>
                    <h4 className="font-bold text-slate-900 mb-2">CATA Attributes Selected:</h4>
                    <div className="flex flex-wrap gap-2">
                      {response.cataAttributes.map((attr) => (
                        <Badge key={attr} variant="outline" className="border-slate-200 text-slate-700">
                          {attr}
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}
                {configuredSections.includes('hedonic') && (
                  <div>
                    <h4 className="font-bold text-slate-900 mb-2">Hedonic Scores:</h4>
                    <div className="space-y-1 text-sm">
                      {Object.entries(response.hedonicScores).map(([aspect, value]) => (
                        <div key={aspect} className="flex justify-between">
                          <span className="capitalize text-slate-700">{aspect}:</span>
                          <span className="font-bold text-slate-900">{value}/9</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {(
                  [
                    ['intensity', response.intensityRatings],
                    ['emotions', response.emotions],
                  ] as const
                ).map(
                  ([section, values]) =>
                    configuredSections.includes(section) && (
                      <div key={section} className="text-sm">
                        <h4 className="mb-2 font-bold capitalize">{section}</h4>
                        {Object.entries(values).map(([name, value]) => (
                          <p key={name} className="flex justify-between gap-2">
                            <span className="[overflow-wrap:anywhere]">{name}</span>
                            <strong>{value}/9</strong>
                          </p>
                        ))}
                      </div>
                    ),
                )}
                {configuredSections.includes('comments') && response.comments && (
                  <div className="md:col-span-2">
                    <h4 className="mb-2 font-bold text-slate-900">Additional comments:</h4>
                    <p className="whitespace-pre-wrap text-sm text-slate-700">{response.comments}</p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        ))}

        {/* Triangle test choice */}
        <Card className="border border-slate-200">
          <CardHeader className="bg-white">
            <CardTitle>Which sample is different?</CardTitle>
          </CardHeader>
          <CardContent className="pt-4">
            <div className="space-y-3">
              <div>
                <span className="font-bold text-slate-900">Different coded serving: </span>
                <Badge variant="outline" className="border-slate-200 text-lg text-slate-700">
                  {differentSample}
                </Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Submit */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
          <Alert className="border-slate-200 bg-white">
            <AlertCircle className="size-4 text-slate-500" />
            <AlertDescription className="text-slate-700">
              <strong>Important:</strong> Once submitted, you cannot edit your responses. Please review all
              information carefully.
            </AlertDescription>
          </Alert>
          {submitError && (
            <Alert variant="destructive">
              <AlertCircle className="size-4" />
              <AlertDescription>
                <strong>Submission failed:</strong> {submitError}
              </AlertDescription>
            </Alert>
          )}
          <Button
            onClick={
              user?.role === 'admin'
                ? () => (preview ? preview.exit() : navigate('/admin'))
                : handleFinalSubmit
            }
            disabled={isSubmitting}
            className="w-full text-sm py-6 disabled:opacity-70 sm:text-lg"
          >
            <CheckCircle2 className="size-5 mr-2" />
            {isSubmitting
              ? 'Submitting…'
              : user?.role === 'admin'
                ? 'Finish preview'
                : 'Submit questionnaire'}
          </Button>
        </div>
      </div>
    );
  }

  // Submitted screen
  if (currentStep === 'submitted') {
    return (
      <PanelistSubmissionSuccess
        title="Triangle test submitted"
        message={
          <>
            Thank you for completing the triangle test for <strong>{displayName}</strong>.
          </>
        }
        warning={completionWarning}
        onBack={() => (preview ? preview.exit() : navigate('/panelist'))}
      />
    );
  }

  return null;
}
