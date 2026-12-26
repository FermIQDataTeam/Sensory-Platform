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
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  useScrollToTop(productId);

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!productId) return;
    fetchProduct(productId).then(p => { setProduct(p); setLoading(false); }).catch(() => setLoading(false));
  }, [productId]);

  const serving = useServingPosition(product);
  if (serving.blocked) return <PanelistTaskUnavailable message={serving.blocked} onBack={() => navigate('/panelist')} />;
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
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <Card className="border border-slate-200 bg-white">
        <CardHeader>
          <CardTitle className="text-2xl">Questionnaire Information</CardTitle>
          <div className="space-y-1 text-sm text-slate-700">
            <p className="sample-code"><strong>{product.blinded ? 'Sample' : 'Product'}:</strong> {displayName}</p>
            {serving.position && serving.codes && <p className="sample-code font-semibold">Sample {serving.position} of {serving.codes.length} · Match {serving.codes[serving.position - 1]} before tasting</p>}
            <p><strong>Category:</strong> {categoryLabel}</p>
            <p><strong>Your Panelist ID:</strong> {user?.panelistId}</p>
          </div>
        </CardHeader>
      </Card>

      {/* Overview */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardList className="size-6 text-slate-500" />
            What You'll Be Evaluating
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <ol className="grid gap-3">
            {sections.map((section, index) => <li key={section} className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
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
            Before You Begin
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
          onClick={() => navigate('/panelist')}
          className="min-h-11 sm:flex-1"
        >
          Back to Dashboard
        </Button>
        <Button
          onClick={() => navigate(`/questionnaire/${productId}`)}
          className="min-h-11 sm:flex-1"
        >
          <ClipboardList className="size-4 mr-2" />
          Start Questionnaire
        </Button>
      </div>
    </div>
  );
}
