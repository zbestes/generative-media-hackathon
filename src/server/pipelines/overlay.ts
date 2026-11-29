import { DEFAULT_HOOK_FOR_GOAL, fillOverlay, HOOKS, type HookType } from '../../shared/hooks';
import type { SocialGoal } from '../../shared/social';
import type { VideoOverlay } from '../../shared/schemas';
import type { OverlayRule } from './registry';

/** Bitiş kartının zemini: restoranın marka rengi (#rrggbb) varsa o, yoksa koyu. */
function endCardColor(primaryColor: string | null | undefined): string | null {
  return primaryColor && /^#[0-9a-f]{6}$/i.test(primaryColor) ? primaryColor : null; // yalnızca #rrggbb
}

const OVERLAY_MAX = 60;
const clip = (text: string) => (text.length > OVERLAY_MAX ? `${text.slice(0, OVERLAY_MAX - 1).trimEnd()}…` : text);

/**
 * Bitmiş videonun yazıları. Kanca yazısı sırası: sahibin başlığı (kendi sözü) → trend kancasının şablonu →
 * amacın varsayılan kancasının şablonu → yok. Şablondaki yemek adı bilinmiyorsa o şablon atlanır.
 */
export function resolveOverlay(opts: {
  rule: OverlayRule;
  restaurant: { name: string; primaryColor?: string | null };
  headline?: string | null;
  campaignTitle?: string | null;
  goal?: SocialGoal;
  hookType?: HookType;
  dish?: string | null;
}): VideoOverlay {
  let hook: string | null = null;
  if (opts.rule.hook === 'campaign_title') {
    hook = opts.campaignTitle?.trim() || null;
  } else {
    hook = opts.headline?.trim() || null;
    const candidates = [opts.hookType, opts.goal ? DEFAULT_HOOK_FOR_GOAL[opts.goal] : undefined].filter((id): id is HookType => Boolean(id));
    for (const id of candidates) {
      if (hook) break;
      hook = fillOverlay(HOOKS[id].overlayTr, { dish: opts.dish });
    }
  }
  return {
    hook: hook ? clip(hook) : null,
    endCard: clip(opts.restaurant.name.trim()),
    endCardColor: endCardColor(opts.restaurant.primaryColor),
  };
}
