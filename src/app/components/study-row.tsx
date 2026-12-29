import { ArrowRight, ClipboardList, Eye, Layers, Lightbulb, MoreHorizontal, QrCode, Trash2 } from 'lucide-react';
import { Link } from 'react-router';
import type { Product } from '../data/survey-domain';
import { generationVisible } from '../lib/generation-ui';
import type { StudySummary } from '../lib/studies';
import { Button } from './ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/dropdown-menu';
import { Progress } from './ui/progress';

export const studyMethods = {
  product_sensory: { label: 'Single sample', icon: ClipboardList, color: 'text-blue-800' },
  multi_sample: { label: 'Triangle test', icon: Layers, color: 'text-purple-800' },
  concept_test: { label: 'Concept test', icon: Lightbulb, color: 'text-teal-800' },
};

type StudyRowProps = {
  study: StudySummary;
  product?: Product;
  updating: boolean;
  onEdit: () => void;
  onProgress: () => void;
  onClose: () => void;
  onDelete: () => void;
  onPreview: (product: Product) => void;
  onShare: (id: string) => void;
};

export function StudyRow({ study, product, updating, onEdit, onProgress, onClose, onDelete, onPreview, onShare }: StudyRowProps) {
  const { label, icon: Icon, color } = studyMethods[study.type];
  const canShare = product?.status === 'active' && !!product.assignedPanelistIds?.length;
  const setup = product?.status === 'draft' || (product?.status === 'active' && !canShare);
  const open = setup || canShare;
  const readyToReview = study.invitedCount > 0 && study.completedCount >= study.invitedCount;
  const description = setup ? study.nextAction.description
    : readyToReview ? 'Review responses before closing the study.'
    : study.completedCount ? 'Check outstanding tastings.'
    : 'Share the tasting link with your assigned panelists.';

  return (
    <section role="group" aria-label={study.name} className="min-w-0 space-y-3 py-5 first:pt-1 last:pb-1">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-medium">
            <span className={'inline-flex items-center gap-1 ' + color}><Icon className="size-4" />{label}</span>
            <span className={'capitalize ' + (study.status === 'active' ? 'text-emerald-800' : 'text-slate-600')}>{study.status}</span>
            {product?.blinded && <span className="text-slate-600">Blinded</span>}
          </div>
          <h2 className="mt-1 text-lg font-bold text-slate-900 [overflow-wrap:anywhere]">{study.name}</h2>
          <p className="text-sm text-slate-600 [overflow-wrap:anywhere]">{study.assignmentLabel}</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" size="icon" variant="ghost" className="size-11 shrink-0" aria-label={'More actions for ' + study.name}>
              <MoreHorizontal aria-hidden />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-w-[min(20rem,85vw)]">
            <div className="border-b px-2 py-2 text-sm text-slate-600 [overflow-wrap:anywhere]">
              {study.linkedLabel}
              {study.sourceImportBatchName && <p>Source file · {study.sourceImportBatchName}</p>}
            </div>
            {product && !setup && product.status !== 'archived' && <DropdownMenuItem onSelect={onEdit}>Edit study</DropdownMenuItem>}
            {study.status === 'active' && <DropdownMenuItem disabled={updating} onSelect={onClose}>Close study</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={onDelete}><Trash2 aria-hidden />Delete study</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {study.invitedCount > 0 && <div>
        <div className="mb-2 flex flex-wrap justify-between gap-1 text-sm text-slate-600">
          <span>Panel completion</span><span>{study.responseProgressLabel}</span>
        </div>
        <Progress aria-label="Panel completion" value={study.completionPercent} className="h-1.5 bg-slate-100" />
      </div>}
      {product && product.status !== 'archived' && <>
        {open && <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1 basis-48 text-sm">
            <span className="font-semibold text-slate-900">Next action</span>
            <p className="text-slate-600">{description}</p>
          </div>
          <Button variant="outline" className="min-h-11 max-sm:w-full" onClick={setup ? onEdit : onProgress}>
            {setup ? study.nextAction.label : 'View progress'}<ArrowRight />
          </Button>
        </div>}
        <div className="flex flex-wrap items-center gap-x-3">
          <Button variant="ghost" className="min-h-11 px-1" onClick={() => onPreview(product)}><Eye />Preview as panelist</Button>
          {canShare && <Button variant="ghost" className="min-h-11 px-1" onClick={() => onShare(product.id)}><QrCode />QR code</Button>}
        </div>
      </>}
      {study.type === 'concept_test' && generationVisible && <Button asChild variant="outline">
        <Link to={study.nextAction.href ?? '/concept-testing'}>{study.nextAction.label}</Link>
      </Button>}
    </section>
  );
}
