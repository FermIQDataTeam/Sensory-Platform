interface RangeScaleTicksProps {
  min: number;
  max: number;
  step?: number;
  className?: string;
  onSelect?: (value: number) => void;
  selected?: number;
  label?: string;
}

export function RangeScaleTicks({ min, max, step = 1, className = '', onSelect, selected, label }: RangeScaleTicksProps) {
  const values: number[] = [];
  for (let value = min; value <= max; value += step) values.push(value);

  if (onSelect) return (
    <div className="mt-1 flex justify-between" role="group" aria-label={label}>
      {values.map(value => (
        <button key={value} type="button" onClick={() => onSelect(value)}
          aria-label={label + ' ' + value} aria-pressed={selected === value}
          className="min-h-11 min-w-0 flex-1 rounded text-sm font-semibold tabular-nums focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current text-slate-700 hover:bg-slate-100 aria-pressed:bg-slate-900 aria-pressed:text-white">
          {value}
        </button>
      ))}
    </div>
  );
  return (
    <div
      aria-hidden="true"
      className={`mt-1 flex h-6 justify-between px-2 text-xs leading-none tabular-nums text-slate-600 ${className}`}
    >
      {values.map(value => (
        <span key={value} className="flex w-0 flex-col items-center gap-1">
          <span className="h-1.5 w-px shrink-0 bg-slate-300" />
          <span>{value}</span>
        </span>
      ))}
    </div>
  );
}
