import { useTastingPreview } from '../lib/tasting-preview';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { type Product } from '../data/survey-domain';
import { fetchProduct } from '../lib/database';
import { useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, Clock, ClipboardList } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { getBlindStudyCategoryLabel, getBlindStudyDisplayName } from '../lib/blind-study';
import { useServingPosition } from '../lib/use-serving-position';
import { DEFAULT_SURVEY_SECTIONS, SURVEY_SECTION_LABELS } from '../lib/survey-sections';
import { PanelistTaskUnavailable } from './panelist-task-state';
import { useScrollToTop } from '../lib/use-scroll-to-top';

export function QuestionnaireDescription() {
  const preview = useTastingPreview();
  const { productId:routeId } = useParams<{ productId: string }>();
  const productId = preview?.product.id ?? routeId;
  const navigate = useNavigate();
  const { user } = useAuth();
  useScrollToTop(productId);

  const [product, setProduct] = useState<Product | null>(preview?.product ?? null);
  const [loading, setLoading] = useState(!preview);
  useEffect(() => {
    if (preview || !productId) return;
    fetchProduct(productId).then(p => { setProduct(p); setLoading(false); }).catch(() => setLoading(false));
  }, [productId,preview]);

  const assignedServing = useServingPosition(product);
  const serving = preview?.serving ? {...preview.serving, loading:false} : assignedServing;
  if (serving.blocked) return <PanelistTaskUnavailable message={serving.blocked} onBack={() => preview ? preview.exit() : navigate('/panelist')} />;
  if (loading || serving.loading) return <div className="max-w-4xl mx-auto p-8 text-slate-500">Loading…</div>;

  if (!product) {
    return (
      <div className="max-w-4xl mx-auto">
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>Product not found</AlertDescription>
        </Alert>
      </div>
    );
  }

  const sections = product.surveySections ?? DEFAULT_SURVEY_SECTIONS;
  const instructions = {
    cata: 'Select all the attributes you perceive in the sample.',
    intensity: 'Rate how strongly you perceive the selected attributes on a 1–9 scale.',
    hedonic: 'Rate how much you like the sample and its individual characteristics.',
    emotions: 'Rate how strongly you feel each emotion after tasting.',
    comments: 'Add any other observations about this sample.',
  };
  const displayName = getBlindStudyDisplayName(product);
  const categoryLabel = getBlindStudyCategoryLabel(product);

  return (
    <div className="max-w-3xl mx-auto space-y-1 rounded-2xl bg-white p-1 sm:p-3">
      {/* Header */}
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="text-2xl">Tasting instructions</CardTitle>
          <div className="space-y-1 text-sm text-slate-700">
            <p className="sample-code"><strong>{displayName}</strong></p>
            {serving.position && serving.codes && <p className="sample-code font-semibold">Sample {serving.position} of {serving.codes.length} · Match {serving.codes[serving.position - 1]} before tasting</p>}
            {!product.blinded && <p><strong>Category:</strong> {categoryLabel}</p>}
            <p><strong>Panelist ID:</strong> {preview?.panelistId ?? user?.panelistId}</p>
          </div>
        </CardHeader>
      </Card>

      {/* Overview */}
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="size-6 text-slate-500" />
            What you’ll evaluate
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-4">
            {sections.map((section, index) => <li key={section} className="flex items-start gap-3 py-1">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-800 font-bold text-white">{index + 1}</span>
              <div>
                <h4 className="font-semibold text-slate-900">{SURVEY_SECTION_LABELS[section]}</h4>
                <p className="mt-1 text-sm text-slate-700">{instructions[section]}</p>
              </div>
            </li>)}
          </ol>
        </CardContent>
      </Card>

      {/* Important Information */}
      <Card className="border border-slate-200 bg-slate-50">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Clock className="size-5 text-slate-500" />
            Before you begin
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Estimated Time:</strong> 10-15 minutes
            </p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>You can review your responses</strong> before final submission
            </p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Review carefully.</strong> A repeat submission records a separate run.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Tap or click an underlined term</strong> to read its definition.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <div className="flex flex-col gap-4 sm:flex-row">
        <Button
          variant="outline"
          onClick={() => preview ? preview.exit() : navigate('/panelist')}
          className="min-h-11 sm:flex-1"
        >
          {preview ? 'Exit preview' : 'Back to tasting inbox'}
        </Button>
        <Button
          onClick={() => preview ? preview.start() : navigate(`/questionnaire/${productId}`)}
          className="min-h-11 sm:flex-1"
        >
          <ClipboardList className="size-4 mr-2" />
          Start Questionnaire
        </Button>
      </div>
    </div>
  );
}
