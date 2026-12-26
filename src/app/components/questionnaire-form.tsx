import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Progress } from './ui/progress';
import { useAuth } from '../contexts/auth-context';
import { SURVEY_EMOTIONS, getDefaultCataAttributes, type Product } from '../data/survey-domain';
import { fetchProduct, fetchLatestUserResponse, fetchUserResponseAtRun, insertResponse, markPanelistKitSubmitted } from '../lib/database';
import { CATA_DEFINITIONS, INTENSITY_DEFINITIONS, HEDONIC_DEFINITIONS, EMOTION_DEFINITIONS, getCataDefinition } from '../data/attribute-definitions';
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Edit2 } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { AttributeTooltip } from './attribute-tooltip';
import { getBlindStudyDisplayName } from '../lib/blind-study';
import { useServingPosition } from '../lib/use-serving-position';
import { useScrollToTop } from '../lib/use-scroll-to-top';
import { queryClient } from '../lib/query-client';
import { queryKeys } from '../lib/hooks';
import { DEFAULT_SURVEY_SECTIONS, SURVEY_SECTION_LABELS, type SurveySection } from '../lib/survey-sections';
import { PanelistSubmissionSuccess, PanelistTaskLoading, PanelistTaskUnavailable } from './panelist-task-state';
import { responseRepeatWindow } from '../lib/response-repeat-window';
import { RangeScaleTicks } from './range-scale-ticks';
import { answeredNinePointValues } from '../lib/sensory-scales';

function sliderFill(value: number, min: number, max: number, color: string): React.CSSProperties {
  const pct = max > min ? ((value - min) / (max - min)) * 100 : 0;
  return { backgroundImage: `linear-gradient(to right, ${color} 0%, ${color} ${pct}%, #e2e8f0 ${pct}%, #e2e8f0 100%)` };
}

const SLIDER_MIN = 1;
const SLIDER_MAX = 9;
const SLIDER_MIDPOINT = 5;
const HEDONIC_ASPECTS = ['overall', 'appearance', 'aroma', 'flavor', 'texture'] as const;

function optionalSliderFill(value: number | undefined, color: string): React.CSSProperties {
  return value === undefined
    ? { backgroundColor: '#e2e8f0' }
    : sliderFill(value, SLIDER_MIN, SLIDER_MAX, color);
}

type FormData = {
  selectedCata: string[];
  intensityRatings: Record<string, number>;
  hedonicScores: Partial<Record<(typeof HEDONIC_ASPECTS)[number], number>>;
  emotions: Record<string, number>;
  comments: string;
};

export function QuestionnaireForm() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  useScrollToTop(productId);

  const [product, setProduct] = useState<Product | null>(null);
  const serving = useServingPosition(product);
  const [productLoading, setProductLoading] = useState(true);
  const [productError, setProductError] = useState('');
  const [responseCheckLoading, setResponseCheckLoading] = useState(true);
  const [responseCheckError, setResponseCheckError] = useState('');
  const [showIntro, setShowIntro] = useState(true);
  const [currentStep, setCurrentStep] = useState(1);
  const [submitted, setSubmitted] = useState(false);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [existingResponseDate, setExistingResponseDate] = useState<string | null>(null);
  const [showDraftBanner, setShowDraftBanner] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Form state
  const [formData, setFormData] = useState<FormData>({
    selectedCata: [],
    intensityRatings: {},
    hedonicScores: {},
    emotions: {},
    comments: '',
  });

  const initialLoadComplete = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [completionWarning, setCompletionWarning] = useState('');

  const cataAttributes = product?.customAttributes || getDefaultCataAttributes(product?.category ?? '');
  // Intensity only shows attributes the panelist selected in CATA
  const intensityAttributes = formData.selectedCata.length > 0 ? formData.selectedCata : [];
  const emotionAttributes = [...SURVEY_EMOTIONS.positive, ...SURVEY_EMOTIONS.negative];
  const configuredSections = product?.surveySections ?? DEFAULT_SURVEY_SECTIONS;
  const questionnaireSteps: Array<SurveySection | 'review'> = [...configuredSections, 'review'];
  const totalSteps = questionnaireSteps.length;
  const currentSection = questionnaireSteps[currentStep - 1] ?? 'review';

  // Load product from Supabase
  useEffect(() => {
    if (!productId) return;
    fetchProduct(productId)
      .then(p => { setProduct(p); setProductLoading(false); })
      .catch(() => {
        setProductError('This study could not be loaded. Check your connection, or return to your task list and try again.');
        setProductLoading(false);
      });
  }, [productId]);

  // Load existing response or draft — DB check runs first; draft restore only fires if no DB response
  useEffect(() => {
    if (!user?.id || !productId) return;
    Promise.all([
      fetchLatestUserResponse(user.id, productId),
      fetchUserResponseAtRun(user.id, productId, 1),
    ]).then(([existing, firstResponse]) => {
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
        const draft = sessionStorage.getItem(draftKey) ?? localStorage.getItem(draftKey);
        if (draft) {
          try {
            setFormData(JSON.parse(draft) as FormData);
            setShowDraftBanner(true);
            localStorage.removeItem(draftKey);
          } catch { /* ignore invalid JSON */ }
        }
      }
    }).catch(() => {
      setResponseCheckError('We could not verify whether you already completed this task. Refresh before entering answers so a previous response is not duplicated.');
    }).finally(() => {
      initialLoadComplete.current = true;
      setResponseCheckLoading(false);
    });
  }, [productId, user?.id]);

  const repeatWindow = responseRepeatWindow(existingResponseDate, nowMs);

  useEffect(() => {
    if (!repeatWindow?.isOpen) return;
    const timeout = window.setTimeout(() => setNowMs(Date.now()), Math.max(0, repeatWindow.closesAt - nowMs + 25));
    return () => window.clearTimeout(timeout);
  }, [nowMs, repeatWindow?.closesAt, repeatWindow?.isOpen]);

  // Persist draft on every formData change — guarded so we never overwrite a real draft on mount
  useEffect(() => {
    if (!productId || !user?.id || !initialLoadComplete.current) return;
    sessionStorage.setItem(`qs_draft_${user?.id}_${productId}`, JSON.stringify(formData));
  }, [formData, productId, user?.id]);

  const handleCataToggle = (attr: string) => {
    setFormData(prev => ({
      ...prev,
      selectedCata: prev.selectedCata.includes(attr)
        ? prev.selectedCata.filter(a => a !== attr)
        : [...prev.selectedCata, attr]
    }));
  };

  const handleIntensityChange = (attr: string, value: number) => {
    setFormData(prev => ({
      ...prev,
      intensityRatings: { ...prev.intensityRatings, [attr]: value }
    }));
  };

  const handleHedonicChange = (aspect: string, value: number) => {
    setFormData(prev => ({
      ...prev,
      hedonicScores: { ...prev.hedonicScores, [aspect]: value }
    }));
  };

  const handleEmotionChange = (emotion: string, value: number) => {
    setFormData(prev => ({
      ...prev,
      emotions: { ...prev.emotions, [emotion]: value }
    }));
  };

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1);
      window.scrollTo(0, 0);
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
      window.scrollTo(0, 0);
    }
  };

  const handleSubmit = async () => {
    if (!user?.id || !productId) return;
    if (isSubmitting) return;
    if (alreadyCompleted && !responseRepeatWindow(existingResponseDate, Date.now())?.isOpen) {
      setSubmitError('This survey is locked. Additional runs are available only for 30 minutes after the first submission.');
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
      let hasCompletionWarning = false;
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
        sampleCode: serving.position ? serving.codes?.[serving.position - 1] : product?.blinded ? product.blindCode ?? undefined : undefined,
        presentationOrder: serving.codes ?? (product?.blinded && product.blindCode ? [product.blindCode] : undefined),
      });
      const kitToken = sessionStorage.getItem(`panelist_kit_token_${productId}`);
      const manualCode = sessionStorage.getItem(`panelist_kit_manual_code_${productId}`);
      if (kitToken || manualCode) {
        try {
          await markPanelistKitSubmitted({ token: kitToken, manualCode });
          sessionStorage.removeItem(`panelist_kit_token_${productId}`);
          sessionStorage.removeItem(`panelist_kit_manual_code_${productId}`);
        } catch {
          hasCompletionWarning = true;
          setCompletionWarning('Your answers are saved, but the box status could not be updated. Keep the insert and tell the study team your box code.');
        }
      }
      sessionStorage.removeItem(`qs_draft_${user?.id}_${productId}`);
      localStorage.removeItem(`qs_draft_${user?.id}_${productId}`);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.userResponses(user.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.allResponses }),
      ]);
      setSubmitted(true);
      if (!hasCompletionWarning) setTimeout(() => navigate('/panelist'), 3000);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to save response. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const jumpToStep = (section: SurveySection) => {
    const step = questionnaireSteps.indexOf(section) + 1;
    if (step <= 0) return;
    setCurrentStep(step);
    window.scrollTo(0, 0);
  };

  const reviewCardProps = (section: SurveySection, label: string) => ({
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': `Edit ${label}`,
    onClick: () => jumpToStep(section),
    onKeyDown: (event: React.KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        jumpToStep(section);
      }
    },
  });

  if (!submitted && serving.blocked) return <PanelistTaskUnavailable message={serving.blocked} onBack={() => navigate('/panelist')} />;
  if (productLoading || serving.loading) {
    return <PanelistTaskLoading message="Loading your tasting task…" />;
  }

  if (responseCheckLoading) {
    return <PanelistTaskLoading message="Checking your saved progress…" />;
  }

  if (responseCheckError) {
    return <PanelistTaskUnavailable message={responseCheckError} onRetry={() => window.location.reload()} onBack={() => navigate('/panelist')} />;
  }

  if (showIntro && product) {
    const displayName = getBlindStudyDisplayName(product);

    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <Card className="border border-slate-200 bg-white">
          <CardHeader>
            <CardTitle className="sample-code text-2xl">Before You Begin: {displayName}</CardTitle>
            {serving.position && serving.codes && <p className="sample-code font-semibold">Sample {serving.position} of {serving.codes.length} · Find {serving.codes[serving.position - 1]}</p>}
            <p className="text-slate-700 mt-1">A quick guide to the scales you'll use in this evaluation</p>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {configuredSections.includes('comments') && <p className="rounded-lg border bg-slate-50 p-4 text-sm">Add any observations in the comments section.</p>}
              {configuredSections.includes('cata') && <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-bold text-slate-900 mb-2">Step 1 — Flavor Attributes</div>
                <p className="text-sm text-slate-700 mb-3">Check every attribute you can perceive in the sample. There are no right or wrong answers.</p>
                <div className="flex gap-2 flex-wrap">
                  {['Creamy', 'Nutty', 'Salty'].map(a => (
                    <span key={a} className="px-2 py-1 bg-white border border-slate-200 text-slate-700 rounded text-sm font-medium">{a}</span>
                  ))}
                  <span className="text-sm text-slate-600 self-center">etc.</span>
                </div>
              </div>}
              {(configuredSections.includes('intensity') || configuredSections.includes('hedonic')) && <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-bold text-slate-900 mb-2">Rating scales</div>
                <p className="text-sm text-slate-700 mb-3">Selected intensity and liking questions use a <strong>1–9 scale</strong>. Left end is lowest, right end is highest.</p>
                <div className="space-y-2">
                  {configuredSections.includes('intensity') && <div>
                    <div className="text-sm font-medium text-slate-500 mb-1">Intensity example (1–9):</div>
                    <div className="flex justify-between text-sm text-slate-700">
                      <span>1 = Not present</span><span>9 = Extremely intense</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 mt-1"><div className="bg-slate-700 h-2 rounded-full w-1/2" /></div>
                  </div>}
                  {configuredSections.includes('hedonic') && <div>
                    <div className="text-sm font-medium text-slate-500 mb-1">Liking example (1–9):</div>
                    <div className="flex justify-between text-sm text-slate-700">
                      <span>1 = Dislike</span><span>9 = Like</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 mt-1"><div className="bg-slate-700 h-2 rounded-full w-8/9" /></div>
                  </div>}
                </div>
              </div>}
              {configuredSections.includes('emotions') && <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                <div className="font-bold text-slate-900 mb-2">Emotions</div>
                <p className="text-sm text-slate-700 mb-3">Rate how strongly you feel each emotion <em>right now</em>, after tasting.</p>
                <div className="flex justify-between text-sm text-slate-700 mb-1">
                  <span>1 = Not at all</span><span>9 = Very strongly</span>
                </div>
                <p className="text-sm text-slate-600 mt-2">Higher = you feel it more strongly. This applies to both positive and negative emotions.</p>
              </div>}
            </div>
            <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 text-sm text-slate-700">
              Tap or click an underlined term for its definition. Press Escape to close it.
            </div>
            <Button
              onClick={() => setShowIntro(false)}
              className="w-full text-base sm:text-lg py-6"
            >
              Begin Evaluation →
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!product) {
    return <PanelistTaskUnavailable message={productError || 'This tasting task is not available. Return to your task list or contact the study team.'} onBack={() => navigate('/panelist')} />;
  }

  const displayName = getBlindStudyDisplayName(product);

  if (product.status === 'completed') {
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
              Back to Dashboard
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
        message={<>Thank you for completing the evaluation for <strong>{displayName}</strong>.</>}
        warning={completionWarning}
        onBack={() => navigate('/panelist')}
      />
    );
  }

  if (alreadyCompleted && !repeatWindow?.isOpen) {
    return <PanelistTaskUnavailable message="This survey is locked. Additional runs are available only for 30 minutes after the first submission." onBack={() => navigate('/panelist')} />;
  }

  const progressPercent = (currentStep / totalSteps) * 100;

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-[env(safe-area-inset-bottom)] sm:space-y-6">
      {/* Header with Progress */}
      <Card className="border border-slate-200 bg-white">
        <CardHeader>
          <div className="flex items-start justify-between gap-4 mb-4">
            <div>
              <CardTitle className="text-2xl">Product Evaluation</CardTitle>
              <div className="space-y-1 text-sm text-slate-700 mt-2">
                {serving.position && serving.codes && <p className="sample-code font-semibold">Sample {serving.position} of {serving.codes.length} · {serving.codes[serving.position - 1]}</p>}
                <p className="sample-code"><strong>{product.blinded ? 'Sample' : 'Product'}:</strong> {displayName}</p>
                <p><strong>Your ID:</strong> {user?.panelistId}</p>
              </div>
            </div>
            <div className="shrink-0 text-right">
                <div className="text-2xl font-bold text-slate-900 sm:text-3xl">
                {currentStep}/{totalSteps}
              </div>
              <div className="text-sm text-slate-700 mt-1">Steps</div>
            </div>
          </div>
          <div className="space-y-2">
            <Progress value={progressPercent} className="h-2" />
            <div className="text-sm text-slate-700 text-center">
              {currentSection === 'review' ? 'Review & Submit' : SURVEY_SECTION_LABELS[currentSection]}
            </div>
          </div>
        </CardHeader>
      </Card>

      {alreadyCompleted && currentStep === 1 && (
        <Alert className="border-slate-200 bg-slate-50">
          <Edit2 className="size-4" />
          <AlertDescription>
            You completed this evaluation on{' '}
            {existingResponseDate ? new Date(existingResponseDate).toLocaleDateString() : 'a previous date'}.
            {' '}Submit again before {repeatWindow ? new Date(repeatWindow.closesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'the repeat window closes'} to record a new run.
          </AlertDescription>
        </Alert>
      )}

      {showDraftBanner && currentStep === 1 && (
        <Alert className="border-amber-300 bg-amber-50">
          <AlertCircle className="size-4 text-amber-600" />
          <AlertDescription className="flex items-center justify-between">
            <span>You have a saved draft for this product. Your answers have been restored.</span>
            <button
              onClick={() => {
                sessionStorage.removeItem(`qs_draft_${user?.id}_${productId}`);
                localStorage.removeItem(`qs_draft_${user?.id}_${productId}`);
                setFormData({ selectedCata: [], intensityRatings: {}, hedonicScores: {}, emotions: {}, comments: '' });
                setShowDraftBanner(false);
              }}
              className="ml-4 text-sm text-amber-700 underline hover:text-amber-900 whitespace-nowrap"
            >
              Clear draft
            </button>
          </AlertDescription>
        </Alert>
      )}

      {/* Step 1: CATA */}
      {currentSection === 'cata' && (
        <Card>
          <CardHeader>
            <CardTitle>Step {questionnaireSteps.indexOf('cata') + 1}: Flavor & Aroma Attributes (CATA)</CardTitle>
            <p className="text-sm text-slate-700">
              Select ALL attributes that you perceive in this sample. Tap or click an underlined term for its definition.
            </p>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
              {cataAttributes.map(attr => (
                <div key={attr} className="flex items-center space-x-2">
                  <Checkbox
                    id={`cata-${attr}`}
                    checked={formData.selectedCata.includes(attr)}
                    onCheckedChange={() => handleCataToggle(attr)}
                  />
                  <AttributeTooltip
                    htmlFor={`cata-${attr}`}
                    term={attr}
                    definition={getCataDefinition(attr, product?.category)}
                  />
                </div>
              ))}
            </div>
            <div className="mt-6 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <p className="text-sm text-slate-700">
                <strong>Selected:</strong> {formData.selectedCata.length} attributes
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 2: Intensity */}
      {currentSection === 'intensity' && (
        <Card>
          <CardHeader>
            <CardTitle>Step {questionnaireSteps.indexOf('intensity') + 1}: Intensity Ratings</CardTitle>
            <p className="text-sm text-slate-700">
              Rate how intense each attribute is. These are the attributes you selected in Step 1.
            </p>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-slate-700 bg-slate-50 rounded px-3 py-1.5">
              <span>Scale: 1 = Not present</span><span>9 = Extremely intense</span>
            </div>
          </CardHeader>
          <CardContent>
            {intensityAttributes.length === 0 ? (
              <div className="p-6 text-center text-slate-500 text-sm">
                No attributes selected in Step 1. Go back and select the flavors you perceived.
              </div>
            ) : (
              <div className="space-y-6">
                {intensityAttributes.map(attr => {
                  const value = formData.intensityRatings[attr];
                  const controlId = `intensity-${attr.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
                  return <div key={attr} className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-x-2">
                      <AttributeTooltip
                        htmlFor={controlId}
                        term={attr}
                        definition={INTENSITY_DEFINITIONS[attr] || CATA_DEFINITIONS[attr] || 'Rate the intensity of this attribute'}
                      />
                      <span className="text-sm font-bold text-slate-900">
                        {value ?? 'Not answered'}
                      </span>
                    </div>
                    <input
                      id={controlId}
                      type="range"
                      min={SLIDER_MIN}
                      max={SLIDER_MAX}
                      step="1"
                      value={value ?? SLIDER_MIDPOINT}
                      onChange={(e) => handleIntensityChange(attr, parseInt(e.target.value))}
                      style={optionalSliderFill(value, '#334155')}
                      aria-valuetext={value === undefined ? `${attr}: not answered` : `${attr}: ${value} out of 9`}
                      className="score-range w-full appearance-none cursor-pointer accent-slate-700"
                    />
                    <RangeScaleTicks min={SLIDER_MIN} max={SLIDER_MAX} label={attr} selected={value} onSelect={score => handleIntensityChange(attr, score)} />
                    <div className="score-labels">
                      <span>Not present</span>
                      <span>Moderate</span>
                      <span>Extremely intense</span>
                    </div>
                  </div>;
                })}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 3: Hedonic */}
      {currentSection === 'hedonic' && (
        <Card>
          <CardHeader>
            <CardTitle>Step {questionnaireSteps.indexOf('hedonic') + 1}: Overall Liking</CardTitle>
            <p className="text-sm text-slate-700">
              Rate how much you like or dislike each aspect of the product.
            </p>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-slate-700 bg-slate-50 rounded px-3 py-1.5">
              <span>Scale: 1 = Dislike extremely</span><span>9 = Like extremely</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {HEDONIC_ASPECTS.map(aspect => {
                const value = formData.hedonicScores[aspect];
                const controlId = `hedonic-${aspect}`;
                return <div key={aspect} className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-x-2">
                    <AttributeTooltip
                      htmlFor={controlId}
                      term={aspect.replace(/([A-Z])/g, ' $1').trim()}
                      definition={HEDONIC_DEFINITIONS[aspect] || 'Rate your liking'}
                    />
                    <span className="text-sm font-bold text-slate-900">{value === undefined ? 'Not answered' : `${value} / 9`}</span>
                  </div>
                  <input
                    id={controlId}
                    type="range"
                    min={SLIDER_MIN}
                    max={SLIDER_MAX}
                    step="1"
                    value={value ?? SLIDER_MIDPOINT}
                    onChange={(e) => handleHedonicChange(aspect, parseInt(e.target.value))}
                    style={optionalSliderFill(value, '#334155')}
                    aria-valuetext={value === undefined ? `${aspect}: not answered` : `${aspect}: ${value} out of 9`}
                    className="score-range w-full appearance-none cursor-pointer accent-slate-700"
                  />
                  <RangeScaleTicks min={SLIDER_MIN} max={SLIDER_MAX} label={aspect} selected={value} onSelect={score => handleHedonicChange(aspect, score)} />
                  <div className="score-labels">
                    <span>Dislike extremely</span>
                    <span>Neither</span>
                    <span>Like extremely</span>
                  </div>
                </div>;
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Emotions */}
      {currentSection === 'emotions' && (
        <Card>
          <CardHeader>
            <CardTitle>Step {questionnaireSteps.indexOf('emotions') + 1}: Emotional Response</CardTitle>
            <p className="text-sm text-slate-700">
              Rate how strongly you feel each emotion <strong>right now</strong>, after tasting this product.
            </p>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-sm text-slate-700 bg-slate-50 rounded px-3 py-1.5">
              <span>1 = Not at all</span><span>9 = Very strongly</span>
            </div>
            <p className="text-sm text-amber-700 bg-amber-50 rounded px-3 py-1.5 mt-1">
              Higher numbers mean you feel that emotion more strongly — this applies to both positive and negative emotions.
            </p>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {/* Positive Emotions */}
              <div>
                <h4 className="font-bold text-emerald-700 mb-4">Positive Emotions</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {SURVEY_EMOTIONS.positive.map(emotion => {
                    const value = formData.emotions[emotion];
                    const controlId = `emotion-positive-${emotion.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
                    return <div key={emotion} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <AttributeTooltip
                          htmlFor={controlId}
                          term={emotion}
                          definition={EMOTION_DEFINITIONS[emotion] || emotion}
                        />
                        <span className="text-sm font-bold text-emerald-600">
                          {value ?? '—'}
                        </span>
                      </div>
                      <input
                        id={controlId}
                        type="range"
                        min={SLIDER_MIN}
                        max={SLIDER_MAX}
                        step="1"
                        value={value ?? SLIDER_MIDPOINT}
                        onChange={(e) => handleEmotionChange(emotion, parseInt(e.target.value))}
                        style={optionalSliderFill(value, '#059669')}
                        aria-valuetext={value === undefined ? `${emotion}: not answered` : `${emotion}: ${value} out of 9`}
                        className="score-range w-full appearance-none cursor-pointer accent-emerald-600"
                      />
                      <RangeScaleTicks min={SLIDER_MIN} max={SLIDER_MAX} label={emotion} selected={value} onSelect={score => handleEmotionChange(emotion, score)} />
                    </div>;
                  })}
                </div>
              </div>

              {/* Negative Emotions */}
              <div>
                <h4 className="font-bold text-rose-700 mb-4">Negative Emotions</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {SURVEY_EMOTIONS.negative.map(emotion => {
                    const value = formData.emotions[emotion];
                    const controlId = `emotion-negative-${emotion.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`;
                    return <div key={emotion} className="space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-2">
                        <AttributeTooltip
                          htmlFor={controlId}
                          term={emotion}
                          definition={EMOTION_DEFINITIONS[emotion] || emotion}
                        />
                        <span className="text-sm font-bold text-rose-600">
                          {value ?? '—'}
                        </span>
                      </div>
                      <input
                        id={controlId}
                        type="range"
                        min={SLIDER_MIN}
                        max={SLIDER_MAX}
                        step="1"
                        value={value ?? SLIDER_MIDPOINT}
                        onChange={(e) => handleEmotionChange(emotion, parseInt(e.target.value))}
                        style={optionalSliderFill(value, '#e11d48')}
                        aria-valuetext={value === undefined ? `${emotion}: not answered` : `${emotion}: ${value} out of 9`}
                        className="score-range w-full appearance-none cursor-pointer accent-rose-600"
                      />
                      <RangeScaleTicks min={SLIDER_MIN} max={SLIDER_MAX} label={emotion} selected={value} onSelect={score => handleEmotionChange(emotion, score)} />
                      <div className="score-labels">
                        <span>Not at all</span><span>Very strongly</span>
                      </div>
                    </div>;
                  })}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5: Review */}
      {currentSection === 'comments' && (
        <Card>
          <CardHeader>
            <CardTitle>Step {questionnaireSteps.indexOf('comments') + 1}: Additional comments</CardTitle>
            <p className="text-sm text-slate-700">Share anything important that the structured questions did not capture.</p>
          </CardHeader>
          <CardContent>
            <textarea
              className="w-full resize-none rounded-lg border border-slate-200 p-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-400"
              rows={5}
              maxLength={2000}
              placeholder="Describe anything else you noticed about this product…"
              aria-label="Additional comments about this product"
              value={formData.comments}
              onChange={(event) => setFormData(previous => ({ ...previous, comments: event.target.value }))}
            />
          </CardContent>
        </Card>
      )}

      {currentSection === 'review' && (
        <div className="space-y-6">
          <Card className="border-2 border-emerald-300">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="size-6 text-emerald-600" />
                Review your responses
              </CardTitle>
              <p className="text-sm text-slate-700">
                Please review your answers. Click on any section number to go back and make changes.
              </p>
            </CardHeader>
          </Card>

          {/* Review CATA */}
          {configuredSections.includes('cata') && <Card className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700" {...reviewCardProps('cata', 'CATA attributes')}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <span className="w-8 h-8 rounded-full bg-slate-50 text-slate-700 flex items-center justify-center text-sm font-bold">{questionnaireSteps.indexOf('cata') + 1}</span>
                  CATA Attributes
                </CardTitle>
                <Edit2 className="size-4 text-slate-500" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {formData.selectedCata.length > 0 ? (
                  formData.selectedCata.map(attr => (
                    <span key={attr} className="px-3 py-1 bg-slate-50 text-slate-700 rounded-full text-sm">
                      {attr}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-slate-600 italic">No attributes selected</span>
                )}
              </div>
            </CardContent>
          </Card>}

          {/* Review Intensity */}
          {configuredSections.includes('intensity') && <Card className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700" {...reviewCardProps('intensity', 'intensity ratings')}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <span className="w-8 h-8 rounded-full bg-slate-50 text-slate-700 flex items-center justify-center text-sm font-bold">{questionnaireSteps.indexOf('intensity') + 1}</span>
                  Intensity Ratings
                </CardTitle>
                <Edit2 className="size-4 text-slate-500" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {formData.selectedCata.length > 0 ? formData.selectedCata.map(attr => (
                  <div key={attr} className="flex items-center justify-between text-sm">
                    <span className="text-slate-700">{attr}:</span>
                    <span className="font-bold text-slate-900">
                      {formData.intensityRatings[attr] === undefined ? 'Not answered' : `${formData.intensityRatings[attr]}/9`}
                    </span>
                  </div>
                )) : (
                  <span className="text-sm text-slate-600 italic sm:col-span-2">No attributes rated</span>
                )}
              </div>
            </CardContent>
          </Card>}

          {/* Review Hedonic */}
          {configuredSections.includes('hedonic') && <Card className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700" {...reviewCardProps('hedonic', 'hedonic scores')}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <span className="w-8 h-8 rounded-full bg-slate-50 text-slate-700 flex items-center justify-center text-sm font-bold">{questionnaireSteps.indexOf('hedonic') + 1}</span>
                  Hedonic Scores
                </CardTitle>
                <Edit2 className="size-4 text-slate-500" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {HEDONIC_ASPECTS.map(aspect => (
                  <div key={aspect} className="flex items-center justify-between text-sm">
                    <span className="text-slate-700 capitalize">{aspect.replace(/([A-Z])/g, ' $1').trim()}:</span>
                    <span className="font-bold text-slate-900">
                      {formData.hedonicScores[aspect] === undefined ? 'Not answered' : `${formData.hedonicScores[aspect]}/9`}
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>}

          {/* Review Emotions */}
          {configuredSections.includes('emotions') && <Card className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700" {...reviewCardProps('emotions', 'emotional response')}>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-lg flex items-center gap-2">
                  <span className="w-8 h-8 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center text-sm font-bold">{questionnaireSteps.indexOf('emotions') + 1}</span>
                  Emotional Response
                </CardTitle>
                <Edit2 className="size-4 text-slate-500" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div>
                  <p className="text-sm font-bold text-emerald-700 mb-2">Positive Emotions:</p>
                  <div className="flex flex-wrap gap-2">
                    {SURVEY_EMOTIONS.positive
                      .map(emotion => (
                        <span key={emotion} className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded text-sm">
                          {emotion} ({formData.emotions[emotion] ?? 'not answered'})
                        </span>
                      ))}
                  </div>
                </div>
                <div>
                  <p className="text-sm font-bold text-rose-700 mb-2">Negative Emotions:</p>
                  <div className="flex flex-wrap gap-2">
                    {SURVEY_EMOTIONS.negative
                      .map(emotion => (
                        <span key={emotion} className="px-2 py-1 bg-rose-100 text-rose-700 rounded text-sm">
                          {emotion} ({formData.emotions[emotion] ?? 'not answered'})
                        </span>
                      ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>}

          {/* Open-ended comments */}
          {configuredSections.includes('comments') && <Card className="cursor-pointer transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-700" {...reviewCardProps('comments', 'additional comments')}>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-slate-50 text-slate-700 flex items-center justify-center text-sm font-bold">{questionnaireSteps.indexOf('comments') + 1}</span>
                Additional Comments <span className="text-sm font-normal text-slate-500">(optional)</span>
              </CardTitle>
              <p className="text-sm text-slate-600">Anything else you'd like to share about this product? Explain your ratings or describe anything not captured above.</p>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm text-slate-700">{formData.comments || 'No additional comments.'}</p>
            </CardContent>
          </Card>}

          {/* Final Confirmation */}
        <div className="space-y-3 border-t border-slate-200 pt-4">
              <Alert className="border-amber-300 bg-amber-50">
                <AlertCircle className="size-4" />
                <AlertDescription>
                  <strong>Are your responses accurate?</strong> A repeat submission records a separate run.
                </AlertDescription>
              </Alert>
              {submitError && (
                <Alert variant="destructive">
                  <AlertCircle className="size-4" />
                  <AlertDescription>{submitError}</AlertDescription>
                </Alert>
              )}
              <Button
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="w-full text-sm py-6 sm:text-lg"
              >
                <CheckCircle2 className="size-5 mr-2" />
                {isSubmitting ? 'Saving your answers…' : alreadyCompleted ? 'Submit New Run' : 'Submit Questionnaire'}
              </Button>
          </div>
        </div>
      )}

      {/* Navigation Buttons */}
      <div className={`gap-3 border-t border-slate-200 pt-4 ${currentStep === totalSteps ? 'hidden' : 'flex'}`}>
        <Button
          variant="outline"
          onClick={handleBack}
          disabled={currentStep === 1}
          className="flex-1 py-6"
        >
          <ChevronLeft className="size-4 mr-2" />
          Back
        </Button>
        {currentStep < totalSteps && (
          <Button
            onClick={handleNext}
            className="flex-1 py-6"
          >
            Next
            <ChevronRight className="size-4 ml-2" />
          </Button>
        )}
      </div>
    </div>
  );
}
