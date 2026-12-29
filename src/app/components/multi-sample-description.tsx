import { useTastingPreview } from '../lib/tasting-preview';
import { useParams, useNavigate } from 'react-router';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { type Product } from '../data/survey-domain';
import { fetchProduct } from '../lib/database';
import { useMemo, useState, useEffect } from 'react';
import { AlertCircle, CheckCircle2, Clock, Layers, Target, Lock } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { getBlindStudyCategoryLabel, getBlindStudyDisplayName } from '../lib/blind-study';
import { triangleSamples } from '../lib/serving-order';
import { isPanelistAssignedToProduct } from '../lib/assignments';
import { DEFAULT_SURVEY_SECTIONS, SURVEY_SECTION_LABELS } from '../lib/survey-sections';
import { useScrollToTop } from '../lib/use-scroll-to-top';

export function MultiSampleDescription() {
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

  const orderedSamples = useMemo(() => {
    if (!product) return [];
    if (user?.role === 'panelist' && (product.status !== 'active' || !isPanelistAssignedToProduct(product, user.id))) return [];
    return triangleSamples(product, user?.role === 'admin' ? product.assignedPanelistIds?.[0] ?? '' : user?.id ?? '');
  }, [product, user?.id, user?.role]);

  if (loading) return <div className="max-w-4xl mx-auto p-8 text-slate-500">Loading…</div>;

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

  if (!orderedSamples.length) {
    return (
      <div className="max-w-4xl mx-auto">
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>Unable to confirm three assigned sample codes. Check with your study team before tasting.</AlertDescription>
        </Alert>
      </div>
    );
  }

  const displayName = getBlindStudyDisplayName(product);
  const categoryLabel = getBlindStudyCategoryLabel(product);
  const sampleCount = orderedSamples.length;

  if (!preview && product.status === 'completed') {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="border-0 shadow-none">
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
            <Button variant="outline" onClick={() => navigate('/panelist')}>Back to tasting inbox</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-1 rounded-2xl bg-white p-1 sm:p-3">
      {/* Header */}
      <Card className="border-0 shadow-none">
        <CardHeader>
          <div className="flex items-center gap-2 mb-2">
            <Layers className="size-6 text-slate-500" />
            <CardTitle className="text-2xl">Triangle test</CardTitle>
          </div>
          <div className="space-y-1 text-sm text-slate-700">
            <p className="sample-code"><strong>Study:</strong> {displayName}</p>
            <p><strong>Category:</strong> {categoryLabel}</p>
            <p><strong>Panelist ID:</strong> {preview?.panelistId ?? user?.panelistId}</p>
            <p><strong>Number of Samples:</strong> {sampleCount}</p>
          </div>
        </CardHeader>
      </Card>

      {/* Samples Information */}
      <Card className="border border-slate-200">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Layers className="size-6 text-slate-500" />
            Samples You'll Evaluate
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-slate-700 mb-4">
            You will taste and evaluate <strong>three coded samples</strong> in this session.
            Each sample is identified by a unique 3-digit code.
          </p>
          <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
            <p className="text-sm text-slate-900 font-medium mb-3 flex items-center gap-1.5">
              <Lock className="size-3.5" />
              {product.blinded ? 'Blind Evaluation' : 'Coded Evaluation'}
            </p>
            <p className="text-sm text-slate-700">
              {product.blinded
                ? 'Sample identities are concealed to ensure unbiased evaluation. You will only see sample codes during the test.'
                : 'Use the sample codes shown here when evaluating each serving and choosing the odd one out.'}
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            {orderedSamples.map((sample, idx) => (
              <div key={sample.id} className="flex min-w-0 flex-col items-center gap-2 px-1 py-4 bg-slate-50 sm:px-4 rounded-lg border border-slate-200">
                <div className="sample-code w-14 h-14 rounded-full bg-slate-900 text-white flex items-center justify-center font-bold text-xl flex-shrink-0">
                  {sample.code}
                </div>
                <div className="text-xs text-slate-700 font-medium">Sample {idx + 1}</div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Process Overview */}
      <Card className="border-0 shadow-none">
        <CardHeader>
          <CardTitle>Evaluation Process</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-slate-700">
            This triangle test consists of <strong>4 main steps</strong>:
          </p>

          <div className="grid gap-4">
            <div className="flex items-start gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold flex-shrink-0">1-{sampleCount}</div>
              <div>
                <h4 className="font-bold text-slate-900">Sequential Sample Evaluation</h4>
                <p className="text-sm text-slate-700 mt-1">
                  Evaluate each sample individually using the same questionnaire:
                </p>
                <ul className="text-sm text-slate-700 mt-2 ml-4 list-disc space-y-1">
                  {(product.surveySections ?? DEFAULT_SURVEY_SECTIONS).map(section => <li key={section}>{SURVEY_SECTION_LABELS[section]}</li>)}
                </ul>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 bg-slate-50 rounded-lg border border-slate-200">
              <div className="w-8 h-8 rounded-full bg-slate-800 text-white flex items-center justify-center font-bold flex-shrink-0">{sampleCount + 1}</div>
              <div>
                <h4 className="font-bold text-slate-900 flex items-center gap-2">
                  Which sample is different?
                  <Target className="size-4 text-slate-500" />
                </h4>
                <p className="text-sm text-slate-700 mt-1">
                  Identify the odd sample that is different from the other two based on taste, texture, aroma, and appearance.
                </p>
              </div>
            </div>
          </div>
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
              <strong>Estimated Time:</strong> 15-20 minutes
            </p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Evaluate samples in order</strong> - complete each sample before moving to the next
            </p>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Tap or click an underlined term</strong> to read its definition.
            </p>
          </div>
          <div className="flex items-start gap-2">
            <AlertCircle className="size-5 text-slate-500 flex-shrink-0 mt-0.5" />
            <p className="text-sm text-slate-700">
              <strong>Cannot edit after submission</strong> - please review carefully before final submit
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          variant="outline"
          onClick={() => preview ? preview.exit() : navigate('/panelist')}
          className="min-h-11 sm:flex-1"
        >
          {preview ? 'Exit preview' : 'Back to tasting inbox'}
        </Button>
        <Button
          onClick={() => preview ? preview.start() : navigate(`/multi-sample/${productId}`)}
          className="min-h-11 sm:flex-1"
        >
          <Layers className="size-4 mr-2" />
          Begin Triangle Test
        </Button>
      </div>
    </div>
  );
}
