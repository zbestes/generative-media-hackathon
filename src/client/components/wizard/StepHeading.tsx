import type { ReactNode } from 'react';

/** Her adımın başlığı: büyük, sade bir soru ve kısa bir açıklama. */
export function StepHeading({ title, body, aside }: { title: string; body: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-[clamp(28px,4vw,44px)] leading-[1.05] font-medium tracking-[-0.04em]">{title}</h1>
      <p className="max-w-2xl text-ink-muted">{body}</p>
      {aside}
    </div>
  );
}
