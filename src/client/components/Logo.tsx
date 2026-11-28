import { Link } from 'react-router';
import { cn } from './ui';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#FF3434" />
      <circle cx="32" cy="32" r="16" fill="none" stroke="#FFFFFF" strokeWidth="5" />
      <circle cx="32" cy="32" r="6.5" fill="#101828" />
    </svg>
  );
}

export function Logo({ inverted = false }: { inverted?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5" aria-label="feast-lens">
      <LogoMark />
      <span className={cn('text-lg font-extrabold tracking-tight', inverted ? 'text-white' : 'text-ink')}>
        feast<span className="text-brand">-lens</span>
      </span>
    </Link>
  );
}
