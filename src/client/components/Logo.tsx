import { Link } from 'react-router';
import logoUrl from '../assets/brand/feast-lens.png';
import { cn } from './ui';

// The feast-lens logo is supplied artwork (sticker-style "Lens" with the feast. wordmark set in the L).
// It is used as an image and never redrawn; to change the logo, replace src/client/assets/brand/feast-lens.png
// (and public/favicon.png).

/** The logo as a plain image, for places that are not links (e.g. the auth card). */
export function LogoMark({ className }: { className?: string }) {
  return <img src={logoUrl} alt="feast-lens" className={cn('h-12 w-auto', className)} />;
}

/** The logo linking to the home page. */
export function Logo({ className }: { className?: string }) {
  return (
    <Link to="/" className="flex shrink-0 items-center" aria-label="feast-lens">
      <img src={logoUrl} alt="" className={cn('h-12 w-auto', className)} />
    </Link>
  );
}
