import { cx } from '../utilities/cx.ts';

/** The Civis wordmark: lower-case "civis" with a mint full stop. */
export function Wordmark({ className, size = 'md' }: { className?: string; size?: 'sm' | 'md' | 'xl' }) {
  const sizes = { sm: 'text-xl', md: 'text-3xl', xl: 'text-[clamp(3.5rem,10vw,7rem)] leading-[0.9]' } as const;
  return (
    <span className={cx('font-display font-semibold tracking-[-0.04em] text-ink', sizes[size], className)}>
      <span className="sr-only">Civis</span>
      <span aria-hidden>
        civis<span className="text-mint">.</span>
      </span>
    </span>
  );
}
