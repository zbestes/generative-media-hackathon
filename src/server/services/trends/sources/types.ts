import type { HookFormat, HookType } from '../../../../shared/hooks';
import type { HookSignalAnalysis, HookSignalMetrics, TrendSource } from '../../../db/schema';

/** Bir kaynaktan gelen ham örnek; hat bunu `hook_signals` tablosuna yazar (kaynak + dış kimlik tekil). */
export interface RawSignal {
  source: TrendSource;
  externalId: string;
  url?: string | null;
  mediaUrl?: string | null;
  thumbnailUrl?: string | null;
  caption?: string | null;
  advertiser?: string | null;
  country?: string | null;
  format?: HookFormat | null;
  startedAt?: Date | null;
  lastSeenAt?: Date | null;
  metrics?: HookSignalMetrics;
  /** Küratörlü veya elle girilen örnek zaten etiketliyse analiz atlanır */
  hookType?: HookType | null;
  hookDescription?: string | null;
  analysis?: HookSignalAnalysis | null;
}

export interface SignalSource {
  name: TrendSource;
  /** Kaynak yapılandırılmamışsa (anahtar yoksa) false: hat onu atlar */
  enabled(): boolean;
  fetch(): Promise<RawSignal[]>;
}
