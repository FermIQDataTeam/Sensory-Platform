import { useState } from 'react';
import { CircleHelp, X } from 'lucide-react';
import { Close } from '@radix-ui/react-popover';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

interface AttributeTooltipProps {
  term: string;
  definition: string;
  htmlFor?: string;
}

export function AttributeTooltip({ term, definition, htmlFor }: AttributeTooltipProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {htmlFor && <label htmlFor={htmlFor} className="sr-only">{term}</label>}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={`Definition of ${term}`}
            title={definition}
            className="inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-sm text-left text-sm font-semibold capitalize underline decoration-dotted underline-offset-4 hover:text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="[overflow-wrap:anywhere]">{term}</span>
            <CircleHelp className="size-4 shrink-0" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent
          side="top"
          collisionPadding={12}
          aria-label={`Definition of ${term}`}
          className="max-w-[calc(100vw-1.5rem)]"
          onKeyDown={event => {
            if (event.key === 'Escape') setOpen(false);
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <strong className="capitalize [overflow-wrap:anywhere]">{term}</strong>
            <Close aria-label="Close definition" className="grid size-9 shrink-0 place-items-center rounded-md hover:bg-slate-100">
              <X className="size-4" />
            </Close>
          </div>
          <p className="mt-1 text-sm leading-6">{definition}</p>
        </PopoverContent>
      </Popover>
    </>
  );
}
