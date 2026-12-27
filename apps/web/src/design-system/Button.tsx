import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { LoaderCircle, type LucideIcon } from 'lucide-react';
import { cx } from '../utilities/cx.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'build';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-ink text-midnight hover:bg-white disabled:bg-surface-3 disabled:text-faint',
  secondary: 'bg-ink/[0.08] text-ink hover:bg-ink/[0.14] disabled:text-faint',
  ghost: 'bg-transparent text-ink hover:bg-ink/[0.07] disabled:text-faint/70',
  danger: 'bg-pink/15 text-pink hover:bg-pink/25 disabled:opacity-50',
  build: 'bg-lavender/15 text-lavender hover:bg-lavender/25 disabled:text-faint',
};

const SIZES: Record<ButtonSize, string> = {
  // `sm` keeps a 44px hit area on touch screens via the ::after inset below.
  sm: 'h-9 px-3.5 text-[13px] gap-1.5 relative after:absolute after:-inset-1 pointer-coarse:after:-inset-[5px]',
  md: 'h-11 px-5 text-sm gap-2',
  lg: 'h-13 px-7 text-base gap-2.5',
};

const base =
  'inline-flex items-center justify-center rounded-full font-medium select-none whitespace-nowrap transition-colors duration-200 ease-civis disabled:cursor-not-allowed';

interface CommonProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  children?: ReactNode;
}

export interface ButtonProps extends CommonProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, loading = false, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} className={cx(base, VARIANTS[variant], SIZES[size], className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <LoaderCircle aria-hidden className="size-4 animate-spin" /> : Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden className="size-4 shrink-0" /> : null}
    </button>
  );
});

export interface LinkButtonProps extends CommonProps, Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> {}

/** A real link (keyboard and middle-click friendly) styled as a button. */
export function LinkButton({ variant = 'secondary', size = 'md', icon: Icon, iconRight: IconRight, className, children, ...rest }: LinkButtonProps) {
  return (
    <a className={cx(base, 'no-underline', VARIANTS[variant], SIZES[size], className)} {...rest}>
      {Icon ? <Icon aria-hidden className="size-4 shrink-0" /> : null}
      {children}
      {IconRight ? <IconRight aria-hidden className="size-4 shrink-0" /> : null}
    </a>
  );
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: LucideIcon;
  /** Required: read by screen readers and shown as a tooltip. */
  label: string;
  variant?: ButtonVariant;
  pressed?: boolean;
  size?: 'md' | 'lg';
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon: Icon, label, variant = 'ghost', pressed, size = 'md', className, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={cx(
        base,
        VARIANTS[variant],
        size === 'lg' ? 'size-13' : 'size-11',
        pressed ? 'bg-ink/[0.13] text-ink' : '',
        className,
      )}
      {...rest}
    >
      <Icon aria-hidden className={size === 'lg' ? 'size-5.5' : 'size-[18px]'} />
    </button>
  );
});
