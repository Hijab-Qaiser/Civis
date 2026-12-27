import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Wordmark } from '../design-system/Wordmark.tsx';
import { href, type RoutePath } from '../routes/router.ts';

export function PageHeader({ back = '/', backLabel = 'Back', title, actions }: { back?: RoutePath; backLabel?: string; title: string; actions?: ReactNode }) {
  return (
    <header className="mx-auto flex max-w-7xl items-center gap-3 px-5 pt-5 md:px-8">
      <a href={href(back)} className="inline-flex size-11 items-center justify-center rounded-[10px] text-muted hover:bg-white/5 hover:text-ink" aria-label={backLabel}>
        <ArrowLeft aria-hidden className="size-[18px]" />
      </a>
      <a href={href('/')} className="no-underline" aria-label="Civis home">
        <Wordmark size="sm" />
      </a>
      <span aria-hidden className="text-faint">/</span>
      <h1 data-route-focus tabIndex={-1} className="truncate text-base font-medium text-ink outline-none">
        {title}
      </h1>
      <div className="ml-auto flex items-center gap-2">{actions}</div>
    </header>
  );
}
