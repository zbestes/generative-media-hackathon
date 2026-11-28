import { useState, type ReactNode } from 'react';
import { isNativeApp } from '../native/platform';
import { shareGeneration, type ShareableGeneration } from '../native/share';

interface DownloadLinkProps {
  generation: ShareableGeneration;
  className?: string;
  'aria-label'?: string;
  /** Yalnızca ikonlu kullanımda üzerine gelince gösterilen ipucu */
  title?: string;
  children: ReactNode;
}

/**
 * Üretimi indirme bağlantısı. Web'de sunucunun indirme ucuna giden `<a download>`; iOS uygulamasında dosyayı
 * indirip paylaşım sayfasını açan bir düğme (WKWebView indirme bağlantılarını desteklemez).
 */
export function DownloadLink({ generation, className, title, children, ...rest }: DownloadLinkProps) {
  const [busy, setBusy] = useState(false);
  if (!isNativeApp) {
    return (
      <a href={`/api/generations/${generation.id}/download`} download className={className} title={title} aria-label={rest['aria-label']}>
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      className={className}
      title={title}
      aria-label={rest['aria-label']}
      aria-busy={busy}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        // Kullanıcı paylaşım sayfasını kapatınca Share reddeder; bu bir hata değildir.
        void shareGeneration(generation)
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
    >
      {children}
    </button>
  );
}
