import type { ButtonHTMLAttributes, ComponentProps, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

type ButtonVariant = 'primary' | 'dark' | 'secondary' | 'ghost' | 'danger';
type ButtonSize = 'sm' | 'md' | 'lg';

const buttonVariants: Record<ButtonVariant, string> = {
  primary: 'bg-brand text-ink hover:bg-brand-dark',
  dark: 'bg-ink text-white hover:bg-ink-soft',
  secondary: 'bg-white text-ink ring-1 ring-inset ring-ink/15 hover:bg-surface hover:ring-ink/25',
  ghost: 'text-ink-muted hover:bg-ink/5 hover:text-ink',
  danger: 'text-brand-text hover:bg-brand-soft',
};

const buttonSizes: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 rounded-lg px-3 text-xs',
  md: 'h-10 gap-2 rounded-xl px-4 text-sm',
  lg: 'h-12 gap-2 rounded-xl px-6 text-base',
};

export function buttonClass(variant: ButtonVariant = 'primary', size: ButtonSize = 'md', className?: string): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center font-semibold whitespace-nowrap transition-colors',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
    'disabled:pointer-events-none disabled:opacity-50',
    buttonVariants[variant],
    buttonSizes[size],
    className,
  );
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} {...rest}>
      {loading ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Form alanları
// ---------------------------------------------------------------------------

const fieldBase =
  'w-full rounded-xl border-0 bg-white px-3.5 text-sm text-ink ring-1 ring-inset ring-ink/15 placeholder:text-ink/35 transition focus:ring-2 focus:ring-brand focus:outline-none disabled:bg-surface';

export function Input({ className, ...rest }: ComponentProps<'input'>) {
  return <input className={cn(fieldBase, 'h-10', className)} {...rest} />;
}

export function Textarea({ className, ...rest }: ComponentProps<'textarea'>) {
  return <textarea className={cn(fieldBase, 'min-h-24 py-2.5 leading-relaxed', className)} {...rest} />;
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(fieldBase, 'h-10 pr-8', className)} {...rest}>
      {children}
    </select>
  );
}

interface FieldProps {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  optional?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, htmlFor, hint, optional, children, className }: FieldProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-ink">
        {label}
        {optional && <span className="ml-1 font-normal text-ink/40">({optional})</span>}
      </label>
      {children}
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </div>
  );
}

export function Checkbox({ label, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={cn('flex cursor-pointer items-center gap-2.5 text-sm text-ink select-none', className)}>
      <input type="checkbox" className="size-4 rounded accent-brand" {...rest} />
      {label}
    </label>
  );
}

// ---------------------------------------------------------------------------
// Yerleşim / geri bildirim
// ---------------------------------------------------------------------------

export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('rounded-2xl bg-white ring-1 ring-ink/10', className)}>{children}</div>;
}

type BadgeTone = 'neutral' | 'brand' | 'success' | 'warning' | 'ink';
const badgeTones: Record<BadgeTone, string> = {
  neutral: 'bg-ink/5 text-ink-muted',
  brand: 'bg-brand-soft text-brand-text',
  // Lime, tasarımda tek "hazır / üretildi" işaretidir.
  success: 'bg-lime text-ink',
  warning: 'bg-amber-50 text-amber-700',
  ink: 'bg-ink text-white',
};

export function Badge({ tone = 'neutral', className, children }: { tone?: BadgeTone; className?: string; children: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-sm px-2 py-0.5 font-mono text-[11px] font-medium', badgeTones[tone], className)}>
      {children}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn('size-5 animate-spin text-brand', className)} />;
}

export function PageLoader() {
  return (
    <div className="grid min-h-[40vh] place-items-center">
      <Spinner className="size-7" />
    </div>
  );
}

export function ErrorText({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="flex items-start gap-2 rounded-xl bg-brand-soft px-3 py-2.5 text-sm text-brand-text">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-[28px] leading-tight font-medium tracking-[-0.04em] sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-1.5 max-w-2xl text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: ReactNode; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="tabletop flex flex-col items-center rounded-2xl border border-dashed border-ink/20 px-6 py-14 text-center">
      {/* Boş durum = boş tabak: yuvarlak, beyaz, ince kenarlı. */}
      <div className="mb-4 grid size-16 place-items-center rounded-full bg-white text-brand-text ring-1 ring-ink/10">{icon}</div>
      <p className="bg-white px-2 text-lg font-medium tracking-[-0.02em]">{title}</p>
      {body && <p className="mt-1 max-w-md bg-white px-2 text-sm text-ink-muted">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Container({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('mx-auto w-full max-w-[1240px] px-4 sm:px-6', className)}>{children}</div>;
}

/** Menü satırındaki noktalı çizgi: ad ile fiyat (ya da etiket ile değer) arasını doldurur. */
export function Leader({ className }: { className?: string }) {
  return <span aria-hidden className={cn('min-w-4 grow -translate-y-1 border-b border-dotted border-ink/35', className)} />;
}

/** Bölüm üstü küçük etiket (mono, büyük harf). */
export function Eyebrow({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cn('font-mono text-xs tracking-[0.08em] text-ink-muted uppercase', className)}>{children}</p>;
}
