import { SampleCup } from './sample-cup';
import { AnswerProgress } from './tasting-mode';
import { buildQuestions, blankAnswers, readDraft, type Scores } from '../lib/tasting-workflow';
import { DEFAULT_SURVEY_SECTIONS } from '../lib/survey-sections';
import { getDefaultCataAttributes } from '../data/survey-domain';
import { conceptSurveysVisible } from '../lib/generation-ui';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { useAuth } from '../contexts/auth-context';
import { useActiveProducts, useUserResponses, useConceptTestsForPanelist, useConceptResponses } from '../lib/hooks';
import { CheckCircle2, ClipboardList, Edit2, Layers, AlertCircle, Megaphone, ImageIcon, LockKeyhole, ArrowRight, Info } from 'lucide-react';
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
  const { data: products = [], isLoading: productsLoading, isError: productsError, refetch: retryProducts } = useActiveProducts()
  const { data: userResponses = [], isLoading: responsesLoading, isError: responsesError, refetch: retryResponses } = useUserResponses(userId)
  const { data: conceptTests = [], isLoading: conceptsLoading, isError: conceptsError, refetch: retryConcepts } = useConceptTestsForPanelist(conceptSurveysVisible ? userId : '')
  const { data: conceptResponses = [], isLoading: conceptResponsesLoading, isError: conceptResponsesError, refetch: retryConceptResponses } = useConceptResponses(conceptSurveysVisible ? userId : '')
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loading = productsLoading || responsesLoading || conceptsLoading || conceptResponsesLoading
  const fetchError = (productsError || responsesError || conceptsError || conceptResponsesError)
    ? 'Unable to load tastings. Check your connection and try again.'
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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">{[user?.name,user?.panelistId].filter(Boolean).join(' · ')}</p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-950">Your tasting inbox</h1>
        </div>
        {!loading && !fetchError && <div className="flex flex-wrap gap-3 text-sm text-slate-600">
          <span><strong>{availableProducts.length}</strong> {availableProducts.length === 1 ? 'tasting' : 'tastings'} left</span>
          {availableConceptTests.length>0 && <span>{availableConceptTests.length} concept tasks left</span>}
          <span>{completedProductsList.length + completedConceptIds.size} completed</span>
        </div>}
      </header>

      {fetchError && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertDescription>{fetchError}
            <Button variant="outline" className="min-h-11" onClick={() => {
              if (productsError) void retryProducts();
              if (responsesError) void retryResponses();
              if (conceptSurveysVisible && conceptsError) void retryConcepts();
              if (conceptSurveysVisible && conceptResponsesError) void retryConceptResponses();
            }}>Try again</Button>
          </AlertDescription>
        </Alert>
      )}

      {loading && <div role="status" className="h-52 animate-pulse rounded-3xl bg-slate-200 p-6 text-sm text-slate-700">Loading tastings…</div>}

      {!loading && !fetchError && availableProducts.length > 0 && (
        <section aria-labelledby="tasting-box-heading">
          <h2 id="tasting-box-heading" className="mb-3 text-lg font-bold">Assigned tastings</h2>
          <ol className="space-y-3">
            {availableProducts.map((product, index) => {
              const serving = positions.get(product.id);
              const samples = product.isMultiSample ? triangleSamples(product, userId) : undefined;
              const blocked = serving?.blocked || (samples && !samples.length ? 'Check the sample codes with your researcher.' : '');
              const summary = taskSummary(samples ? {...product, samples} : product);
              const draft = readDraft((product.isMultiSample?'multi_':'')+'qs_draft_'+userId+'_'+product.id) as (Scores & {currentStep?:string;currentSampleIndex?:number})|null;
              const answers = draft ?? blankAnswers();
              const intensity = product.isMultiSample && !answers.selectedCata.length ? (product.customAttributes || getDefaultCataAttributes(product.category)).slice(0,8) : answers.selectedCata;
              const questions = buildQuestions(product.surveySections??DEFAULT_SURVEY_SECTIONS,answers,intensity);
              const started = draft && (draft.cursor || draft.currentStep || questions.some(q=>q.answered));
              const rating = !product.isMultiSample || !draft?.currentStep || draft.currentStep==='sample';
              const code = samples ? samples[draft?.currentSampleIndex??0]?.code : serving?.position?serving.codes[serving.position-1]:product.blinded?product.blindCode:'';
              const primary = index===0 && !blocked;
              const link = started ? (product.isMultiSample?'/multi-sample/':'/questionnaire/')+product.id : summary.route;
              return <li key={product.id} className={'rounded-2xl border p-4 sm:p-6 '+(primary?'border-emerald-200 bg-gradient-to-br from-emerald-50 to-white':'border-slate-200 bg-white')}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-widest text-slate-700">{serving?.position?'Sample '+serving.position+' of '+serving.codes.length:'Tasting '+(index+1)+' of '+availableProducts.length}</span>
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-700">{blocked?<><LockKeyhole className="size-4"/>Locked</>:started?'In progress':'Ready'}</span>
                </div>
                <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row-reverse">
                  {primary && rating && code && code.length<=5 && <SampleCup code={code}/>}
                  <div className="w-full min-w-0 flex-1 space-y-2">
                    <h3 className="sample-code text-xl font-bold [overflow-wrap:anywhere]">{summary.label}</h3>
                    {!product.blinded && !samples && summary.sampleCue !== summary.label && <p className="sample-code font-medium">{summary.sampleCue}</p>}
                    {samples?.length ? <p className="sample-code font-semibold">Score in order · {samples.map(s=>s.code).join(' → ')}</p> : null}
                    <p className="text-sm text-slate-600">{summary.taskType} · {summary.estimate}{samples?' · Keep all servings together':''}</p>
                    {!blocked && rating && <AnswerProgress questions={questions}/>}
                    {started && !blocked && <p className="text-sm font-medium text-emerald-800">Draft saved in this tab{samples && rating?' · Serving '+((draft?.currentSampleIndex??0)+1)+' of 3':''}</p>}
                  </div>
                </div>
                {blocked ? <p className="mt-3 text-sm font-medium text-slate-700">{blocked}</p> :
                <Button asChild variant={primary?'default':'outline'} className="mt-4 h-12 w-full rounded-xl"><Link to={link}>{started?'Resume tasting':index===0?'Open tasting':'Open tasting '+(index+1)}<ArrowRight className="size-4"/></Link></Button>}
              </li>;
            })}
          </ol>
          <p className="mt-4 flex items-start gap-2 text-sm text-slate-600"><Info className="size-4 shrink-0"/>Follow the assigned order and match each sample code before tasting.</p>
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

      {/* Completed tastings */}
      {completedProductsList.length > 0 && (
        <div>
          <h2 className="text-xl font-bold text-slate-900 mb-4 flex items-center gap-2">
            <CheckCircle2 className="size-6 text-slate-500" />
            Completed tastings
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
                        <p className="text-sm font-medium text-slate-900"><CheckCircle2 className="size-4 inline mr-1" />Tasting locked</p>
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
            <p className="text-slate-700">Your assigned tastings will appear here. If you received a box, use the code on the insert.</p>
            <Button asChild variant="outline" className="mt-4 min-h-11"><Link to="/join">Enter box code</Link></Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
