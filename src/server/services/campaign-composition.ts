import { and, eq } from 'drizzle-orm';
import { db } from '../db/client';
import { campaigns, generations, projects, type Generation } from '../db/schema';
import { errorMessage } from '../lib/http-error';
import { campaignValidity } from '../lib/campaign-copy';
import { composeCampaignImage } from '../lib/campaign-layout';
import { absMediaPath, removeMedia, writeMedia } from '../lib/storage';

/**
 * Kampanya kreatifi: temiz kampanya görselinin üstüne sihirbazdaki başlık, fırsat, kodla hesaplanan geçerlilik ve
 * restoran adı basılır (lib/campaign-layout). Temiz görsel feast'e gider (feast başlığı ve açıklamayı kendisi
 * gösterir); kompozisyon indirme ve Instagram içindir. Kompozisyon üretimi düşürmez: hata loglanır, temiz görsel kalır.
 */
export async function composeCampaignGeneration(gen: Pick<Generation, 'id' | 'kind' | 'mode' | 'campaignId' | 'projectId' | 'outputPath' | 'composedPath' | 'concept'>): Promise<void> {
  if (gen.kind !== 'campaign_image' || gen.mode !== 'normal' || !gen.campaignId || !gen.outputPath) return;
  const campaign = db.select().from(campaigns).where(eq(campaigns.id, gen.campaignId)).get();
  const project = db.select().from(projects).where(eq(projects.id, gen.projectId)).get();
  if (!campaign || !project) return;
  const relPath = `generated/${gen.projectId}/${gen.id}-campaign.jpg`;
  try {
    const image = await composeCampaignImage(absMediaPath(gen.outputPath), {
      headline: campaign.title,
      offer: campaign.offer,
      validity: campaignValidity(campaign.startsAt, campaign.endsAt, campaign.intent),
      brand: project.restaurant.name,
      brandColor: project.restaurant.menuTheme.primaryColor,
      intent: campaign.intent,
      // Özel günde künye, art director'ın brief'ten okuduğu günün adıdır ("ÖZEL GÜN" yerine "YILBAŞI").
      kicker: campaign.intent === 'special' ? gen.concept?.occasion : null,
    });
    await writeMedia(relPath, image);
    db.update(generations).set({ composedPath: relPath }).where(eq(generations.id, gen.id)).run();
  } catch (err) {
    console.warn(`[campaign] could not compose generation ${gen.id}, keeping the clean image: ${errorMessage(err)}`);
    if (gen.composedPath) await removeMedia(gen.composedPath);
    db.update(generations).set({ composedPath: null }).where(eq(generations.id, gen.id)).run();
  }
}

/** Kampanyanın metni ya da tarihleri değişince tamamlanmış görsellerin kompozisyonu yeniden basılır. */
export async function recomposeCampaign(campaignId: string): Promise<void> {
  const done = db
    .select()
    .from(generations)
    .where(and(eq(generations.campaignId, campaignId), eq(generations.kind, 'campaign_image'), eq(generations.status, 'completed')))
    .all();
  for (const gen of done) await composeCampaignGeneration(gen);
}
