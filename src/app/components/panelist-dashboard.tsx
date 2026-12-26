import { conceptSurveysVisible } from '../lib/generation-ui';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { useActiveProducts, useUserResponses, useConceptTestsForPanelist, useConceptResponses } from '../lib/hooks';
import { CheckCircle2, ClipboardList, Edit2, Layers, AlertCircle, Megaphone, ImageIcon, PackageCheck } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { Link } from 'react-router';
import { isPanelistAssignedToProduct } from '../lib/assignments';
import { getBlindStudyCategoryLabel, getBlindStudyDisplayName } from '../lib/blind-study';
import { orderedTasks, triangleSamples } from '../lib/serving-order';
import { taskSummary } from '../lib/panelist-box-workflow';
import { firstResponseTimestamp, responseRepeatWindow } from '../lib/response-repeat-window';

export function PanelistDashboard() {
  const { user } = useAuth();
  const userId = user?.id ?? ''
  const { data: products = [], isLoading: productsLoading, isError: productsError } = useActiveProducts()
  const { data: userResponses = [], isLoading: responsesLoading, isError: responsesError } = useUserResponses(userId)
  const { data: conceptTests = [], isLoading: conceptsLoading, isError: conceptsError } = useConceptTestsForPanelist(conceptSurveysVisible ? userId : '')
  const { data: conceptResponses = [], isLoading: conceptResponsesLoading, isError: conceptResponsesError } = useConceptResponses(conceptSurveysVisible ? userId : '')
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loading = productsLoading || responsesLoading || conceptsLoading || conceptResponsesLoading
  const fetchError = (productsError || responsesError || conceptsError || conceptResponsesError)
    ? 'Unable to load questionnaires. Please check your connection and refresh the page.'
    : ''

  const assignedProducts = products.filter(product => isPanelistAssignedToProduct(product, userId));
  const completedProductIds = new Set(userResponses.map(r => r.productId));
  const {ordered, positions} = orderedTasks(assignedProducts, userId, completedProductIds);
  const availableProducts = ordered.filter(p => !completedProductIds.has(p.id) && p.status !== 'completed');
  const completedProductsList = ordered.filter(p => completedProductIds.has(p.id));

  const completedConceptIds = new Set(conceptSurveysVisible ? conceptResponses.map(r => r.conceptTestId) : []);
  const availableConceptTests = conceptSurveysVisible ? conceptTests.filter(t => !completedConceptIds.has(t.id)) : [];
  const completedConceptTests = conceptSurveysVisible ? conceptTests.filter(t => completedConceptIds.has(t.id)) : [];

  useEffect(() => {
    const nextClosure = completedProductsList.reduce<number | null>((earliest, product) => {
      const repeatWindow = responseRepeatWindow(firstResponseTimestamp(userResponses, product.id), nowMs);
      if (!repeatWindow?.isOpen) return earliest;
      return earliest == null ? repeatWindow.closesAt : Math.min(earliest, repeatWindow.closesAt);
    }, null);
    if (nextClosure == null) return;
    const timeout = window.setTimeout(() => setNowMs(Date.now()), Math.max(0, nextClosure - nowMs + 25));
    return () => window.clearTimeout(timeout);
  }, [completedProductsList, nowMs, userResponses]);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header className="rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-950">Your task inbox</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Welcome, {user?.name}. Your assigned work waits here on any phone, tablet, or laptop. Scanning the box QR code is an optional phone shortcut.</p>
          </div>
          {user?.panelistId && <span className="shrink-0 rounded-md bg-slate-100 px-3 py-2 text-xs text-slate-600">Panelist <strong className="font-mono text-slate-900">{user.panelistId}</strong></span>}
        </div>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 border-t border-slate-100 pt-4 text-sm">
          <span><strong className="text-slate-950">{availableProducts.length}</strong> tasting task{availableProducts.length === 1 ? '' : 's'} left</span>
          {availableConceptTests.length > 0 && <span><strong className="text-slate-950">{availableConceptTests.length}</strong> concept task{availableConceptTests.length === 1 ? '' : 's'} left</span>}
          <span className="text-slate-500">{completedProductIds.size + completedConceptIds.size} completed</span>
        </div>
      </header>


      {fetchError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{fetchError}</AlertDescription>
        </Alert>
      )}

      {loading && (
        <Card className="bg-slate-50">
          <CardContent className="pt-12 pb-12 text-center text-slate-500">Loading questionnaires…</CardContent>
        </Card>
      )}

      {!loading && !fetchError && availableProducts.length > 0 && (
        <section aria-labelledby="tasting-box-heading">
          <div className="mb-3 flex items-end justify-between gap-4">
          <h2 id="tasting-box-heading" className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <PackageCheck className="size-6 text-slate-500" />
            Assigned tasting tasks
          </h2>
          <p className="text-xs text-slate-500">Complete top to bottom</p>
          </div>
          <ol className="overflow-hidden rounded-lg border border-slate-200 bg-white divide-y divide-slate-200">
            {availableProducts.map((product, index) => {
              const serving = positions.get(product.id);
              const samples = product.isMultiSample ? triangleSamples(product, userId) : undefined;
              const blocked = serving?.blocked || (samples && !samples.length ? 'Check the sample codes with your researcher.' : '');
              const summary = taskSummary(samples ? {...product, samples} : product);
              return (
              <li key={product.id} className="p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">{index + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><h3 className="sample-code font-bold text-slate-950">{summary.label}</h3>{product.blinded && <Badge variant="outline" className="border-slate-300 text-xs text-slate-700">Coded</Badge>}</div>
                    <p className="sample-code mt-1 text-sm font-semibold text-slate-700">{serving?.position ? 'Sample ' + serving.position + ' of ' + serving.codes.length + ' · Find ' + serving.codes[serving.position - 1]
                      : samples?.length ? 'Score in order · ' + samples.map(s => s.code).join(' → ') : 'Find: ' + summary.sampleCue}</p>
                    <p className="mt-1 text-sm leading-5 text-slate-600">{summary.taskType} · {summary.estimate}{product.isMultiSample && product.samples?.length ? ' · Keep all coded servings together' : ''}</p>
                  </div>
                </div>
                {blocked ? <p className="mt-3 rounded-md bg-slate-50 p-3 text-sm text-slate-600">{blocked}</p> :
                <Button asChild className={`mt-4 h-11 w-full ${index === 0 ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white text-slate-800 border border-slate-300 hover:bg-slate-50'}`}><Link to={summary.route}>{product.isMultiSample ? <Layers className="size-4" /> : <ClipboardList className="size-4" />}{index === 0 ? 'Start this task' : `Open task ${index + 1}`}</Link></Button>}
              </li>
              );
            })}
          </ol>
        </section>
      )}

      {/* Available Marketing / Concept Tests */}
      {availableConceptTests.length > 0 && (
        <div>
          <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
            <Megaphone className="size-6 text-slate-500" />
            Marketing Evaluations
          </h2>
          <div className="grid gap-4">
            {availableConceptTests.map(test => (
              <Card key={test.id} className="border border-slate-200 bg-white transition hover:border-slate-400">
                <CardHeader>
                  <div className="flex items-start gap-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center flex-shrink-0">
                      <Megaphone className="size-5 text-white" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <CardTitle className="text-lg">{test.name}</CardTitle>
                      </div>
                      <p className="text-xs text-slate-700">{test.category}</p>
                      <div className="mt-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <div className="flex items-center gap-2 mb-1">
                          <Badge variant="outline" className="border-slate-200 text-slate-700 text-xs">Marketing Concept Test</Badge>
                          {test.imageUrls.filter(u => u.trim()).length > 0 && (
                            <Badge variant="outline" className="text-xs border-slate-200 text-slate-700">
                              <ImageIcon className="size-3 mr-1" />
                              {test.imageUrls.filter(u => u.trim()).length} image{test.imageUrls.filter(u => u.trim()).length !== 1 ? 's' : ''}
                            </Badge>
                          )}
                        </div>
                        {test.description && (
                          <p className="text-xs text-slate-700 line-clamp-2 mt-1">{test.description}</p>
                        )}
                        <p className="text-xs text-slate-500 mt-1">
                          {test.questions.length} question{test.questions.length !== 1 ? 's' : ''} · Est. {Math.ceil(test.questions.length * 0.6)} min
                        </p>
                      </div>
                      <p className="text-xs text-slate-500 mt-2">
                        Added {new Date(test.createdAt).toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <Button asChild className="w-full text-base py-6 bg-slate-900 hover:bg-slate-800 text-white">
                    <Link to={`/concept-survey/${test.id}`}>
                      <Megaphone className="size-5 mr-2" />
                      Begin Marketing Evaluation
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Completed Questionnaires */}
      {completedProductsList.length > 0 && (
        <div>
          <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
            <CheckCircle2 className="size-6 text-slate-500" />
            Completed Questionnaires
          </h2>
          <div className="grid gap-4">
            {completedProductsList.map(product => {
              const firstSubmittedAt = firstResponseTimestamp(userResponses, product.id);
              const response = userResponses.find(r => r.productId === product.id && r.runNumber === 1)
                ?? userResponses.find(r => r.productId === product.id);
              const repeatWindow = responseRepeatWindow(firstSubmittedAt, nowMs);
              const canAddRun = !positions.get(product.id)?.blocked && !product.isMultiSample && product.status !== 'completed' && repeatWindow?.isOpen;
              const displayName = getBlindStudyDisplayName(product);
              const categoryLabel = getBlindStudyCategoryLabel(product);
              return (
                <Card key={product.id} className="border border-slate-200 bg-white">
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <div className="flex items-center gap-3 mb-2">
                          <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 bg-slate-900">
                            {product.isMultiSample ? (
                              <Layers className="size-5 text-white" />
                            ) : (
                              <CheckCircle2 className="size-5 text-white" />
                            )}
                          </div>
                          <div className="flex-1">
                            <div className="flex items-center gap-2">
                              <CardTitle className="sample-code text-lg">{displayName}</CardTitle>
                              {product.blinded && <Badge variant="outline" className="border-slate-200 text-slate-700 text-xs">Blinded</Badge>}
                            </div>
                            <p className="text-xs text-slate-700">{categoryLabel}</p>
                          </div>
                          <Badge variant="outline" className="border-emerald-300 text-emerald-700">
                            <CheckCircle2 className="size-4 mr-1" />
                            Complete
                          </Badge>
                        </div>

                        {product.isMultiSample && (
                          <div className="flex items-center gap-2 mb-2">
                            <Badge variant="outline" className="border-slate-200 text-slate-700">
                              <Layers className="size-3 mr-1" />
                              Multi-Sample Comparison
                            </Badge>
                          </div>
                        )}

                        {response && (
                          <p className="text-xs text-slate-500 mt-2">
                            <CheckCircle2 className="size-3.5 inline mr-1 text-emerald-600" />Completed {new Date(response.timestamp).toLocaleDateString()} at {new Date(response.timestamp).toLocaleTimeString()}
                          </p>
                        )}
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {canAddRun ? (
                      <div className="space-y-3">
                        <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                          <p className="text-xs text-slate-700">Submitting again creates a new run. This option locks at {new Date(repeatWindow.closesAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}, 30 minutes after your first submission.</p>
                        </div>
                        <Button asChild variant="outline" className="w-full border-slate-200 text-slate-700 hover:bg-slate-50">
                          <Link to={`/questionnaire/${product.id}`}>
                            <Edit2 className="size-4 mr-2" />
                            Add another run
                          </Link>
                        </Button>
                      </div>
                    ) : product.isMultiSample ? (
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <p className="text-sm text-slate-900 font-medium">
                          <CheckCircle2 className="size-4 inline mr-1" />Multi-sample evaluation completed
                        </p>
                        <p className="text-xs text-slate-700 mt-1">
                          Multi-sample evaluations cannot be edited after submission to preserve data integrity
                        </p>
                      </div>
                    ) : (
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                        <p className="text-sm font-medium text-slate-900"><CheckCircle2 className="size-4 inline mr-1" />Survey locked</p>
                        <p className="text-xs text-slate-700 mt-1">{positions.get(product.id)?.blocked ?? 'The 30-minute window for adding another run has ended.'}</p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* Completed Marketing Evaluations */}
      {completedConceptTests.length > 0 && (
        <div>
          <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
            <CheckCircle2 className="size-6 text-emerald-600" />
            Completed Marketing Evaluations
          </h2>
          <div className="grid gap-4">
            {completedConceptTests.map(test => (
              <Card key={test.id} className="border border-slate-200 bg-white">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-lg bg-slate-900 flex items-center justify-center flex-shrink-0">
                      <CheckCircle2 className="size-5 text-white" />
                    </div>
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <CardTitle className="text-lg">{test.name}</CardTitle>
                        <Badge variant="outline" className="border-emerald-300 text-emerald-700">
                          <CheckCircle2 className="size-3 mr-1" /> Complete
                        </Badge>
                      </div>
                      <p className="text-xs text-slate-700">{test.category}</p>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <p className="text-sm text-slate-900 font-medium flex items-center gap-1.5"><CheckCircle2 className="size-4" />Marketing evaluation completed</p>
                    <p className="text-xs text-slate-700 mt-1">Thank you for your feedback on this concept.</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Empty State */}
      {!loading && !fetchError && availableProducts.length === 0 && completedProductsList.length === 0 && availableConceptTests.length === 0 && completedConceptTests.length === 0 && (
        <Card className="bg-slate-50">
          <CardContent className="pt-12 pb-12 text-center">
            <ClipboardList className="size-16 text-slate-500 mx-auto mb-4" />
            <h3 className="text-xl font-bold text-slate-700 mb-2">Your inbox is clear</h3>
            <p className="text-slate-700">New tasks appear here as soon as the study team assigns a tasting box. Return on any signed-in device; you do not need to scan a QR code.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
