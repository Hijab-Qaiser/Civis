import type { ReactNode } from 'react';

/** A quiet expandable row: the title and its headline figure first, the detail on request. */
export function Fold({ title, value, open, children }: { title: string; value?: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <section aria-label={title} className="border-t border-line">
      <details className="disclosure" open={open}>
        <summary className="min-h-16! transition-colors hover:text-ink">
          <h2 className="text-lg">{title}</h2>
          {value !== undefined ? <span className="num ml-auto text-sm text-muted">{value}</span> : null}
        </summary>
        <div className="pb-7 pt-1">{children}</div>
      </details>
    </section>
  );
}
