import express from 'express';
import { and, eq } from 'drizzle-orm';
import { createCampaignSchema, generateCampaignMediaSchema, selectGenerationSchema, type GenerationRequest, type VideoOptions } from '../../shared/schemas';
import { db } from '../db/client';
import { campaigns, type Campaign, type Project } from '../db/schema';
import { HttpError, notFound } from '../lib/http-error';
import { currentUserId } from '../middleware/auth';
import { toCampaignDTO, toGenerationDTO } from '../services/dto';
import { resolveReferences } from '../services/assets.service';
import { recomposeCampaign } from '../services/campaign-composition';
import { planCampaignConcepts } from '../services/campaign-creative.service';
import { campaignVideoBrief } from '../services/campaign-video';
import { planSocialCreative } from '../services/creative-plan.service';
import { providerForUser } from '../services/fal/user-key';
import { enqueueCampaignGeneration, enqueueSocialGeneration } from '../services/generation.service';
import { themePrompt } from '../services/prompts';
import {
  feastClientFor,
  getCompletedGeneration,
  getOwnedProject,
  toFeastMedia,
  assertCanPublishMedia,
  feastRestaurantIds,
} from '../services/project.service';

/**
 * /api/projects/:projectId/campaigns/... — requireAuth arkasında.
 * Kampanya görselleri feast'e kampanya olarak eklenebilir; videolar yalnızca indirilebilir.
 */
export const campaignsRouter = express.Router();

function getCampaign(projectId: string, campaignId: string): Campaign {
  const campaign = db
    .select()
    .from(campaigns)
    .where(and(eq(campaigns.id, campaignId), eq(campaigns.projectId, projectId)))
    .get();
  if (!campaign) throw notFound('Campaign');
  return campaign;
}

campaignsRouter.post('/:projectId/campaigns', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const input = createCampaignSchema.parse(req.body);
  const campaign = db
    .insert(campaigns)
    .values({
      projectId: project.id,
      title: input.title,
      description: input.description || null,
      intent: input.intent ?? null,
      offer: input.offer || null,
      startsAt: input.startsAt || null,
      endsAt: input.endsAt || null,
    })
    .returning()
    .get();
  res.status(201).json({ campaign: toCampaignDTO(campaign, []) });
});

/**
 * feast'e henüz gönderilmemiş kampanyanın başlık/açıklama/tarihlerini günceller (tam değiştirme).
 * Kampanya sihirbazında kullanıcı geri dönüp düzenlediğinde kopya kampanya oluşmasın diye kullanılır.
 */
campaignsRouter.patch('/:projectId/campaigns/:campaignId', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const campaign = getCampaign(project.id, req.params.campaignId);
  // feast kampanyaları API'den düzenlenemez; yerelde değiştirmek feast'teki ile ayrışmaya yol açar.
  if (campaign.feastCampaignId) {
    throw new HttpError(409, 'CAMPAIGN_ALREADY_ON_FEAST', 'This campaign already exists on feast and cannot be edited via the API');
  }
  const input = createCampaignSchema.parse(req.body);
  const updated = db
    .update(campaigns)
    .set({
      title: input.title,
      description: input.description || null,
      intent: input.intent ?? null,
      offer: input.offer || null,
      startsAt: input.startsAt || null,
      endsAt: input.endsAt || null,
    })
    .where(eq(campaigns.id, campaign.id))
    .returning()
    .get();
  // Başlık, fırsat ya da tarih değiştiyse hazır görsellerin kompozisyonu yeni metinle yeniden basılır.
  await recomposeCampaign(campaign.id);
  res.json({ campaign: toCampaignDTO(updated, []) });
});

campaignsRouter.delete('/:projectId/campaigns/:campaignId', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const campaign = getCampaign(project.id, req.params.campaignId);
  db.delete(campaigns).where(eq(campaigns.id, campaign.id)).run();
  res.status(204).end();
});

/**
 * Kampanya görseli veya (opsiyonel sesli) videosu üretir. Normal moddaki görselde önce art director konsept yazar
 * (services/campaign-creative.service) ve konsept başına bir görsel kuyruğa girer, her biri yalnızca o konseptin
 * yemekleriyle. Konsept alınamazsa (mock, hata, zaman aşımı) tek şablon görseli üretilir.
 */
campaignsRouter.post('/:projectId/campaigns/:campaignId/generate', async (req, res) => {
  const userId = currentUserId(req);
  const project = getOwnedProject(req.params.projectId, userId);
  const campaign = getCampaign(project.id, req.params.campaignId);
  const input = generateCampaignMediaSchema.parse(req.body);
  const request = input.request;

  const concepts =
    input.kind === 'image' && request.mode === 'normal'
      ? await planCampaignConcepts(providerForUser(userId), {
          project,
          campaign,
          theme: themePrompt(request.themeId) || request.themeId,
          note: request.note ?? null,
          references: resolveReferences(project.id, request.references.filter((ref) => ref.type === 'product')),
        })
      : null;

  const generations = concepts
    ? concepts.map((concept) => {
        // Konseptin yemek numaraları ürün referanslarının sırasıdır; diğer referanslar olduğu gibi kalır.
        const productRefs = request.references.filter((ref) => ref.type === 'product');
        const references = [
          ...concept.dishes.map((i) => productRefs[i]),
          ...request.references.filter((ref) => ref.type !== 'product'),
        ];
        return enqueueCampaignGeneration({ project, campaign, kind: 'image', request: { ...request, references }, concept });
      })
    : input.kind === 'video' && request.mode === 'normal'
      ? [await enqueueCampaignVideo(userId, project, campaign, request, input.video)]
      : [enqueueCampaignGeneration({ project, campaign, kind: input.kind, request, video: input.video })];
  res.status(202).json({ generation: toGenerationDTO(generations[0]), generations: generations.map(toGenerationDTO) });
});

/**
 * Kampanya videosu (normal mod): sosyal medya video hattından geçer (services/campaign-video), Beste'nin Gemini dinamik
 * planıyla. Gelişmiş modda prompt kullanıcınındır ve eski kampanya video yolu kullanılır.
 */
async function enqueueCampaignVideo(
  userId: string,
  project: Project,
  campaign: Campaign,
  request: Extract<GenerationRequest, { mode: 'normal' }>,
  video: VideoOptions | undefined,
) {
  const brief = campaignVideoBrief(campaign, request, video);
  const plan = await planSocialCreative(providerForUser(userId), project, brief);
  return enqueueSocialGeneration({ project, brief, output: 'video', plan, campaignId: campaign.id });
}

campaignsRouter.post('/:projectId/campaigns/:campaignId/select', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const campaign = getCampaign(project.id, req.params.campaignId);
  const { generationId } = selectGenerationSchema.parse(req.body);

  const gen = getCompletedGeneration(generationId, project.id);
  if (gen.campaignId !== campaign.id || gen.kind !== 'campaign_image') throw notFound('Generation');

  db.update(campaigns).set({ selectedImageGenerationId: gen.id }).where(eq(campaigns.id, campaign.id)).run();
  res.status(204).end();
});

/** Seçili kampanya görselini feast'e kampanya olarak ekler. */
campaignsRouter.post('/:projectId/campaigns/:campaignId/publish', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const campaign = getCampaign(project.id, req.params.campaignId);
  const gen = getCompletedGeneration(campaign.selectedImageGenerationId, project.id);
  if (gen.kind !== 'campaign_image') {
    throw new HttpError(400, 'VIDEO_NOT_PUBLISHABLE', 'Only campaign images can be published to feast');
  }
  // feast kampanyaları düzenlenemez/silinemez: aynı kampanyayı ikinci kez göndermek yeni bir kopya oluşturur.
  if (campaign.feastCampaignId) {
    throw new HttpError(409, 'CAMPAIGN_ALREADY_ON_FEAST', 'This campaign already exists on feast and cannot be edited via the API');
  }
  assertCanPublishMedia(project);

  // POST /campaigns'te tarihler zorunlu (YYYY-MM-DD, bitiş ≥ başlangıç).
  const { startsAt, endsAt } = campaign;
  const isDate = (value: string | null): value is string => Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value));
  if (!isDate(startsAt) || !isDate(endsAt) || endsAt < startsAt) {
    throw new HttpError(400, 'CAMPAIGN_DATES_REQUIRED', 'feast needs a start and end date (end on or after start)');
  }

  const created = await feastClientFor(project).createCampaign({
    title: campaign.title,
    description: campaign.description,
    startsAt,
    endsAt,
    restaurantIds: feastRestaurantIds(project),
    image: await toFeastMedia(gen),
  });

  const updated = db
    .update(campaigns)
    .set({ feastCampaignId: created.id, feastPendingApproval: created.pendingApproval, publishedAt: new Date() })
    .where(eq(campaigns.id, campaign.id))
    .returning()
    .get();
  res.json({ campaign: toCampaignDTO(updated, [toGenerationDTO(gen)]) });
});
