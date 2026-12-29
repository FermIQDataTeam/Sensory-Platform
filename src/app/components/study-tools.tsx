import { useState, useRef, useMemo } from 'react';
import QRCode from 'react-qr-code';
import { Copy, Download, Eye } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from './ui/dialog';
import { Button } from './ui/button';
import { tenantAuthRedirectUrl } from '../lib/tenant';
import { PreviewContext } from '../lib/tasting-preview';
import type { Product } from '../data/survey-domain';
import type { PanelistInfo } from '../lib/database';
import { designOf, orderedTasks } from '../lib/serving-order';
import { QuestionnaireDescription } from './questionnaire-description';
import { QuestionnaireForm } from './questionnaire-form';
import { MultiSampleDescription } from './multi-sample-description';
import { MultiSampleQuestionnaire } from './multi-sample-questionnaire';

type Props = { product: Product; close: () => void };
export function TastingCode({ product, close }: Props) {
  const code = useRef<HTMLDivElement>(null);
  const [feedback, setFeedback] = useState('');
  const url = tenantAuthRedirectUrl(
    (product.isMultiSample ? '/multi-sample-info/' : '/questionnaire-info/') + encodeURIComponent(product.id),
  );
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setFeedback('Link copied');
    } catch {
      setFeedback('Select the link above to copy it manually.');
    }
  }
  function download() {
    const svg = code.current?.querySelector('svg');
    if (!svg) return;
    const file = svg.cloneNode(true) as SVGSVGElement;
    const { width, height } = svg.viewBox.baseVal;
    const pad = Math.ceil(width / 8);
    file.setAttribute('viewBox', [-pad, -pad, width + 2 * pad, height + 2 * pad].join(' '));
    file.setAttribute('width', '600');
    file.setAttribute('height', '600');
    const background = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [key, n] of Object.entries({
      x: -pad,
      y: -pad,
      width: width + 2 * pad,
      height: height + 2 * pad,
    }))
      background.setAttribute(key, String(n));
    background.setAttribute('fill', 'white');
    file.prepend(background);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([new XMLSerializer().serializeToString(file)], { type: 'image/svg+xml' }),
    );
    link.download = 'tasting-' + product.id + '.svg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
  const available = product.status === 'active' && !!product.assignedPanelistIds?.length;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="max-h-[94svh] max-w-[95vw] overflow-y-auto sm:max-w-sm">
        <DialogTitle>Tasting QR code</DialogTitle>
        <DialogDescription>
          Only assigned panelists can open this tasting after signing in. Their serving order still applies.
        </DialogDescription>
        {available ? (
          <>
            <div ref={code} className="mx-auto w-full max-w-64 bg-white p-6">
              <QRCode
                title="Scan to open assigned tasting"
                size={224}
                level="M"
                value={url}
                style={{ width: '100%', height: 'auto' }}
              />
            </div>
            <input
              aria-label="Tasting link"
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
              className="w-full min-w-0 rounded-md bg-slate-100 p-3 text-sm"
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="flex-1" onClick={copyLink}>
                <Copy />
                Copy link
              </Button>
              <Button className="flex-1" onClick={download}>
                <Download />
                Download QR
              </Button>
            </div>
            <p className="text-sm text-emerald-800" role="status">
              {feedback}
            </p>
          </>
        ) : (
          <p>Assign panelists and launch this study first.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function PanelistPreview({
  product,
  products,
  panelists,
  close,
}: Props & { products: Product[]; panelists: PanelistInfo[] }) {
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const ids = product.assignedPanelistIds ?? [];
  const id = ids[index] ?? '';
  const label = (at: number) => panelists.find((p) => p.id === ids[at])?.panelistId || 'Panelist ' + (at + 1);
  const previewProduct = useMemo(() => ({ ...product, assignedPanelistIds: id ? [id] : [] }), [product, id]);
  const group = designOf(product)?.group;
  const serving = useMemo(() => {
    if (!group || product.isMultiSample) return undefined;
    const set = products.filter((p) => designOf(p)?.group === group && !p.isMultiSample);
    return orderedTasks(set, id, new Set(set.map((p) => p.id))).positions.get(product.id);
  }, [group, product, id, products]);
  const Info = product.isMultiSample ? MultiSampleDescription : QuestionnaireDescription;
  const Form = product.isMultiSample ? MultiSampleQuestionnaire : QuestionnaireForm;
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent className="flex h-[96svh] w-[96vw] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 pr-12">
          <div>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Eye className="size-4" />
              Panelist preview
            </DialogTitle>
            <DialogDescription className="text-sm">
              {id ? 'Assigned order' : 'Example order'} · No responses saved
            </DialogDescription>
          </div>
          {ids.length > 0 && (
            <select
              disabled={started}
              aria-label="Preview serving order for"
              className="max-w-full rounded-md border bg-white p-2 text-sm"
              value={index}
              onChange={(e) => setIndex(Number(e.target.value))}
            >
              {ids.map((person, i) => (
                <option key={person} value={i}>
                  {label(i)}
                </option>
              ))}
            </select>
          )}
        </div>
        <div
          key={String(started) + id}
          className="min-h-0 min-w-0 flex-1 overflow-y-auto bg-slate-50 p-2 sm:p-5"
          data-preview-scroll=""
        >
          <PreviewContext.Provider
            value={{
              product: previewProduct,
              panelistId: id ? label(index) : 'Example',
              serving,
              start: () => setStarted(true),
              exit: close,
            }}
          >
            {started ? <Form /> : <Info />}
          </PreviewContext.Provider>
        </div>
      </DialogContent>
    </Dialog>
  );
}
