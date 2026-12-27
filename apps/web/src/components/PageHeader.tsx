import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Wordmark } from '../design-system/Wordmark.tsx';
import { href, type RoutePath } from '../routes/router.ts';

/** Top of every page outside the city: a way back, the wordmark, and one plain title. */
export function PageHeader({ back = '/', backLabel = 'Back', title, note, actions, className = 'max-w-[1440px]' }: { back?: RoutePath; backLabel?: string; title: string; note?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <header className={`mx-auto px-5 pt-4 md:px-12 md:pt-7 ${className}`}>
      <div className="flex min-h-11 items-center gap-1">
        <a href={href(back)} className="-ml-3 inline-flex size-11 items-center justify-center rounded-full text-muted hover:bg-ink/[0.07] hover:text-ink" aria-label={backLabel} title={backLabel}>
          <ArrowLeft aria-hidden className="size-[18px]" />
        </a>
        <a href={href('/')} className="no-underline" aria-label="Civis home">
          <Wordmark size="sm" />
        </a>
        <div className="ml-auto flex items-center gap-2">{actions}</div>
      </div>
      <h1 data-route-focus tabIndex={-1} className="statement mt-8 text-[clamp(2.25rem,4.4vw,4rem)] outline-none md:mt-12">
        {title}
      </h1>
      {note ? <div className="mt-3 text-muted">{note}</div> : null}
    </header>
  );
}
