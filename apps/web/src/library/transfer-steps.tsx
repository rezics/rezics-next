/** A position indicator only. Each workflow owns the transitions and their eligibility. */
export function TransferSteps({ labels, current, title }: { labels: string[]; current: number; title: string }) {
  return (
    <ol className="flex min-w-0 gap-2 sm:gap-4" aria-label={title}>
      {labels.map((label, index) => (
        <li
          key={index}
          aria-current={index === current ? 'step' : undefined}
          className={`min-w-0 border-t-2 pt-1.5 text-sm [overflow-wrap:anywhere] sm:flex-1 ${
            index === current
              ? 'flex-1 border-primary font-semibold'
              : `w-5 text-muted-foreground ${index < current ? 'border-primary/60' : 'border-border'}`
          }`}
        >
          <span aria-hidden className={index === current ? 'mr-2 tabular-nums' : 'mr-2 hidden tabular-nums sm:inline'}>
            {index + 1}
          </span>
          <span className={index === current ? '' : 'sr-only sm:not-sr-only'}>{label}</span>
        </li>
      ))}
    </ol>
  );
}
