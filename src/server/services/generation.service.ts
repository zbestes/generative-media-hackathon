import { and, asc, desc, eq } from 'drizzle-orm';
import { env, falMode } from '../config/env';
import {
  DEFAULT_ASPECT_RATIO,
  HIGH_DETAIL_KINDS,
  VIDEO_AUDIO_MODEL,
  defaultModel,
  getCatalogModel,
  resolveModel,
  type CatalogModel,
  type ModelInputContext,
} from '../config/models';
import { db } from '../db/client';
import {
  campaigns,
  generations,
  products,
  type Campaign,
  type CampaignConcept,
  type CampaignCritique,
  type Generation,
  type Product,
  type Project,
  type ResolvedReference,
} from '../db/schema';
import { brandingAspectRatio, brandingDetail } from '../../shared/branding';
import { BRANDING_DEFAULT_MODEL } from '../../shared/branding-models';
import {
  MAX_REFERENCES,
  type BrandingBrief,
  type GenerationRequest,
  type MediaRef,
  type ProductGenerationRequest,
  type SocialBrief,
  type VideoOptions,
} from '../../shared/schemas';
import { isSocialVideoFormat, socialAspectRatio } from '../../shared/social';
import { isGenerationPending, isVideoKind, type GenerationKind } from '../../shared/types';
import { HttpError, errorMessage, notFound } from '../lib/http-error';
import { renderPlaceholderSvg } from '../lib/placeholder';
import { absMediaPath, downloadToMedia, isRemoteUrl, mimeFromPath, removeMedia, writeMedia } from '../lib/storage';
import { resolveReference, resolveReferences } from './assets.service';
import { applySocialEndCard, editArtifacts, finishSpecFor, segmentLength, spliceEditedSegment } from './video-edit.service';
import { trendingHook } from './trends/trends.service';
import { finishVideo } from '../lib/video-finish';
import { resolveOverlay } from '../pipelines/overlay';
import { campaignVideoPipeline, socialPipeline } from '../pipelines/registry';
import { composeCampaignGeneration } from './campaign-composition';
import { critiqueCampaignImage, repairPrompt } from './campaign-creative.service';
import type { CreativePlan } from './creative-plan.service';
import { extractMediaUrl, isPermanentProviderError, isProviderAuthError, type MediaProvider } from './fal/provider';
import { providerForProject, providerForUser } from './fal/user-key';
import {
  DEFAULT_NEGATIVE_PROMPT,
  SOCIAL_MUSIC_PROMPT,
  SOCIAL_ANIMATED_NEGATIVE_PROMPT,
  SOCIAL_NEGATIVE_PROMPT,
  buildCampaignPrompt,
  buildBrandingPrompt,
  buildProductPrompt,
  buildSocialPrompt,
  socialEditHook,
  type BrandingReference,
} from './prompts';

/**
 * Üretim yaşam döngüsü:
 *   queued  → (worker) fal kuyruğuna gönderilir        → running
 *   running → (worker) fal durumu COMPLETED olunca indirilir → completed
 *   herhangi bir hata                                  → failed
 *
 * Durum tamamen DB'de tutulduğu için sunucu yeniden başlasa da işler kaldığı yerden devam eder.
 */

const MAX_SUBMITS_PER_TICK = 4;
const RUN_TIMEOUT_MS = 20 * 60 * 1000;
/** Art arda bu kadar geçici sağlayıcı hatasından sonra iş başarısız sayılır. */
const MAX_TRANSIENT_FAILURES = 8;

// ---------------------------------------------------------------------------
// Kuyruğa ekleme
// ---------------------------------------------------------------------------

interface EnqueueInput {
  project: Project;
  kind: GenerationKind;
  request: GenerationRequest;
  prompt: string;
  productId?: string;
  campaignId?: string;
  sourceImage?: string | null;
  references?: ResolvedReference[];
  videoOptions?: VideoOptions | null;
  concept?: CampaignConcept | null;
  /**
   * İstek dışından gelen model (marka kimliği: ürünün varsayılanı ya da "Gelişmiş"teki seçim).
   * request.modelKey'den farklı olarak açık seçim sayılmaz: görsel yoksa modelin metinden görsel ucuna düşülür.
   */
  modelKey?: string;
}

function enqueue(input: EnqueueInput): Generation {
  // Live modda kullanıcının kendi fal anahtarı olmadan kuyruğa alınmaz (409 FAL_KEY_REQUIRED).
  providerForUser(input.project.userId);
  // Seçilen model bu tür için izinli mi? (değilse 400 MODEL_NOT_ALLOWED)
  // Model normal modda da seçilebilir (menü stüdyosu); marka kimliğinde üretimin kendi modeli (input.modelKey) önce gelir.
  const model = resolveModel(input.kind, input.modelKey ?? input.request.modelKey);
  // Sınırı aşan prompt fal'da reddedilir; kuyruğa almadan, kullanıcı düzeltebilecekken söyle.
  if (model.maxPromptLength !== undefined && input.prompt.length > model.maxPromptLength) {
    throw new HttpError(
      400,
      'PROMPT_TOO_LONG',
      `Prompt is ${input.prompt.length} characters; ${model.label} accepts at most ${model.maxPromptLength}`,
    );
  }
  return db
    .insert(generations)
    .values({
      projectId: input.project.id,
      productId: input.productId ?? null,
      campaignId: input.campaignId ?? null,
      kind: input.kind,
      mode: input.request.mode,
      request: input.request,
      videoOptions: input.videoOptions ?? null,
      concept: input.concept ?? null,
      prompt: input.prompt,
      sourceImage: input.sourceImage ?? null,
      references: input.references?.length ? input.references : null,
      modelKey: model.key,
      modelId: falMode === 'mock' ? `mock/${model.key}` : model.endpointId,
      status: 'queued',
    })
    .returning()
    .get();
}

/** Restoran görseli / logo: gerçekten bir görsel olmalı (video veya ses olamaz). */
function imageReference(projectId: string, ref: MediaRef): ResolvedReference {
  const resolved = resolveReference(projectId, ref);
  if (!resolved.media || !resolved.mimeType?.startsWith('image/')) {
    throw new HttpError(400, 'REFERENCE_NOT_IMAGE', 'Restaurant photos and the logo must be images');
  }
  return resolved;
}

const wantsSourceImage = (request: GenerationRequest) => request.mode === 'normal' || request.useSourceImage;

/** Görseli olan referansları model sınırına keser; görselsiz (adıyla anlatılan) ürünler kalır. Sıra korunur. */
function limitImageReferences(refs: ResolvedReference[], max: number | undefined): ResolvedReference[] {
  if (!max) return refs;
  let images = 0;
  return refs.filter((ref) => !ref.media || (images += 1) <= max);
}

export function enqueueProductGeneration(project: Project, product: Product, request: ProductGenerationRequest): Generation {
  // Modele giden sıra: kaynak fotoğraf, referanslar, restoran görselleri, logo (prompt'taki Image N bu sırayı izler).
  const references = [
    ...resolveReferences(project.id, request.references ?? []),
    ...request.venueImages.map((ref) => ({ ...imageReference(project.id, ref), menuRole: 'venue' as const })),
    ...(request.logo ? [{ ...imageReference(project.id, request.logo), menuRole: 'logo' as const }] : []),
  ];
  const sourceImage = wantsSourceImage(request) ? (product.sourceImagePath ?? product.feastImageUrl) : null;
  return enqueue({
    project,
    kind: 'product_image',
    request,
    prompt: buildProductPrompt({
      restaurant: project.restaurant,
      product,
      request,
      references,
      hasSourceImage: Boolean(sourceImage),
      modelKey: request.modelKey,
    }),
    references,
    productId: product.id,
    sourceImage,
  });
}

export function enqueueCampaignGeneration(opts: {
  project: Project;
  campaign: Campaign;
  kind: 'image' | 'video';
  request: GenerationRequest;
  video?: VideoOptions;
  /** Art director konsepti (yalnızca görsel, normal mod); request.references zaten konseptin yemekleridir */
  concept?: CampaignConcept | null;
}): Generation {
  const { project, campaign, kind, request } = opts;
  // Prompt, modelin gerçekten alacağı girdilere göre yazılır: görsel almayan modele "görseli canlandır",
  // ses üretmeyen modele ses tarifi gönderilmez (ikisi de tek seferde istenen sonucu bozar).
  const model = resolveModel(
    kind === 'image' ? 'campaign_image' : 'campaign_video',
    request.mode === 'advanced' ? request.modelKey : undefined,
  );
  const acceptsImages = model.capabilities.requiresImage || model.capabilities.multiImage;

  // Seçili kampanya görseli yalnızca image-to-video modellerine kaynak kare olarak gider; reference-to-video
  // (varsayılan MiniMax H3) yemek fotoğraflarını referans alıp sahneyi kurar, bir kareyi canlandırmaz.
  // Gelişmiş modda isteğe bağlı görsel alan modeller (LTX) için gönderilmeye devam eder.
  let sourceImage: string | null = null;
  const sendsSourceImage = model.capabilities.requiresImage || request.mode === 'advanced';
  if (kind === 'video' && sendsSourceImage && wantsSourceImage(request) && campaign.selectedImageGenerationId) {
    const imageGen = db
      .select()
      .from(generations)
      .where(eq(generations.id, campaign.selectedImageGenerationId))
      .get();
    if (imageGen?.status === 'completed') sourceImage = imageGen.remoteUrl ?? imageGen.outputPath;
  }

  const references = limitImageReferences(resolveReferences(project.id, request.references ?? []), model.maxImages);
  // Bitmiş video yazıları her zaman sunucuda, hattın kuralından kurulur (istemcinin gönderdiği yok sayılır);
  // gelişmiş modda prompt kullanıcınındır, yazı eklenmez.
  const videoOptions =
    kind === 'video'
      ? {
          ...(opts.video ?? { durationSec: 5 as const, withAudio: true }),
          overlay:
            request.mode === 'normal'
              ? resolveOverlay({
                  rule: campaignVideoPipeline().overlay!,
                  restaurant: { name: project.restaurant.name, primaryColor: project.restaurant.menuTheme.primaryColor },
                  campaignTitle: campaign.title,
                })
              : undefined,
        }
      : null;
  return enqueue({
    project,
    kind: kind === 'image' ? 'campaign_image' : 'campaign_video',
    request,
    prompt: buildCampaignPrompt({
      restaurant: project.restaurant,
      campaign,
      request,
      kind,
      references,
      hasSourceImage: Boolean(sourceImage),
      modelKey: request.mode === 'advanced' ? request.modelKey : undefined,
      video: videoOptions
        ? { ...videoOptions, withAudio: videoOptions.withAudio && model.capabilities.nativeAudio }
        : undefined,
      acceptsImages,
      // Kampanya videosunun ilk saniyesi: ürün tanıtımı için şu an en güçlü kanca (trend hattı).
      hookType: kind === 'video' && request.mode === 'normal' ? trendingHook('product_promo') : undefined,
      concept: kind === 'image' ? opts.concept : null,
    }),
    references,
    campaignId: campaign.id,
    sourceImage,
    videoOptions,
    concept: kind === 'image' ? opts.concept : null,
  });
}

/**
 * Sosyal medya içeriği (ürüne/kampanyaya bağlı değil). Kullanıcının seçimleri prompt şablonlarıyla
 * birleştirilir ve gelişmiş mod isteği olarak saklanır: oran, negatif prompt ve referanslar worker'a
 * böylece değişmeden ulaşır. modelKey verilmez; türün varsayılan modeli ve onun fallback'i kullanılır.
 *  - output 'image': post / story görseli ya da video formatlarının kapak karesi
 *  - output 'video': sourceGenerationId verilirse o kapaktan canlandırılır (image-to-video); styleFrameId verilirse
 *    animasyonun stil karesi 1. referans olur ve her çekim o görünümde kalır
 *  - output 'keyframe': animasyonlu videonun yazısız, logosuz stil karesi (fal önerisi: görünümü önce bir karede kur)
 */
export function enqueueSocialGeneration(opts: {
  project: Project;
  brief: SocialBrief;
  output: 'image' | 'video' | 'keyframe';
  sourceGenerationId?: string;
  styleFrameId?: string;
  /** Dinamik prompt planı (creative-plan.service); yoksa şablon */
  plan?: CreativePlan | null;
  /** Kampanya videosu: üretim kampanyaya bağlanır ve campaign_video olur (services/campaign-video) */
  campaignId?: string;
}): Generation {
  const { project, brief, output } = opts;
  if (output !== 'image' && !isSocialVideoFormat(brief.format)) {
    throw new HttpError(400, 'VALIDATION_ERROR', `${brief.format} is an image format`);
  }
  const animated = Boolean(brief.video && brief.video.animation !== 'real');
  if (output === 'keyframe' && !animated) {
    throw new HttpError(400, 'VALIDATION_ERROR', 'A style keyframe is only made for animated videos');
  }

  // Animasyonun stil karesi: tamamlanmış bir sosyal medya görseli olmalı; videoya 1. referans olarak gider.
  let styleFrame: ResolvedReference | null = null;
  if (output === 'video' && opts.styleFrameId) {
    const frame = db
      .select()
      .from(generations)
      .where(and(eq(generations.id, opts.styleFrameId), eq(generations.projectId, project.id)))
      .get();
    if (!frame || frame.kind !== 'social_image') throw notFound('Generation');
    if (frame.status !== 'completed' || !frame.outputPath) {
      throw new HttpError(409, 'GENERATION_NOT_READY', 'Generation is not completed yet');
    }
    styleFrame = resolveReference(project.id, { type: 'generation', id: frame.id });
  }

  let sourceImage: string | null = null;
  if (output === 'video' && opts.sourceGenerationId) {
    const cover = db
      .select()
      .from(generations)
      .where(and(eq(generations.id, opts.sourceGenerationId), eq(generations.projectId, project.id)))
      .get();
    if (!cover || cover.kind !== 'social_image') throw notFound('Generation');
    if (cover.status !== 'completed' || !cover.outputPath) {
      throw new HttpError(409, 'GENERATION_NOT_READY', 'Generation is not completed yet');
    }
    sourceImage = cover.remoteUrl ?? cover.outputPath;
  }

  const kind: GenerationKind = output === 'video' ? (opts.campaignId ? 'campaign_video' : 'social_video') : 'social_image';
  const model = resolveModel(kind);
  // Videoda ve stil karesinde yazı ve logo istenmez (modeller bozar); logo yalnızca kapak görseline gider. Model
  // sınırının ötesindeki referanslar atılır: prompt'taki numaralar modele giden görsellerle eşleşsin (stil karesi de sayılır).
  const withoutLogo = output === 'image' ? brief.references : brief.references.filter((ref) => ref.role !== 'logo');
  const room = model.maxImages ? model.maxImages - (styleFrame ? 1 : 0) : undefined;
  const briefRefs = room !== undefined ? withoutLogo.slice(0, room) : withoutLogo;
  const resolved = resolveReferences(
    project.id,
    briefRefs.map(({ type, id }) => ({ type, id })),
  );
  if (resolved.some((ref) => ref.media && !(ref.mimeType ?? 'image/').startsWith('image/'))) {
    throw new HttpError(400, 'SOURCE_MUST_BE_IMAGE', 'Social media references must be images');
  }
  const references = resolved.map((ref, i) => ({ ...ref, role: briefRefs[i].role }));
  // Kapaktan canlandırılan videoda her şey zaten karede; aksi halde referanslar yalnızca
  // görsel kabul eden modellere gönderilir (metinden video modelleri görselleri yok sayar).
  const referencesAsMedia =
    !sourceImage && (output !== 'video' || model.capabilities.multiImage || model.capabilities.requiresImage);

  const video = brief.video ?? { durationSec: 5 as const, camera: 'auto' as const, music: 'upbeat' as const };
  // Hazır kurgu seçildiyse kancayı o belirler (videoya basılan Türkçe yazı da ona uyar); yoksa trend hattı seçer.
  const hookType = output === 'video' ? (socialEditHook(brief.video?.edit, brief.video?.cast) ?? trendingHook(brief.goal)) : undefined;
  const pipeline = socialPipeline(brief.format);
  // Şablondaki yemek adı: seçilen ilk menü ürünü, yoksa sahibin öne çıkardığı ürün.
  const dish = references.find((ref) => ref.type === 'product')?.label ?? brief.highlight ?? null;
  const videoOptions: VideoOptions | null =
    output === 'video'
      ? {
          durationSec: video.durationSec,
          withAudio: video.music !== 'none',
          audioPrompt: video.music === 'none' ? undefined : SOCIAL_MUSIC_PROMPT[video.music],
          // Bitiş kartı sahibin seçimine göre (restoran adı, kendi metni, logo ya da hiçbiri).
          overlay: pipeline.overlay
            ? applySocialEndCard(
                resolveOverlay({
                  rule: pipeline.overlay,
                  restaurant: { name: project.restaurant.name, primaryColor: project.restaurant.menuTheme.primaryColor },
                  headline: brief.headline,
                  goal: brief.goal,
                  hookType,
                  dish,
                }),
                brief,
                project.id,
              )
            : undefined,
        }
      : null;

  const prompt = buildSocialPrompt({
    restaurant: project.restaurant,
    brief,
    output: output === 'video' ? 'video' : 'image',
    references,
    referencesAsMedia,
    animatesImage: Boolean(sourceImage),
    hookType,
    plan: opts.plan,
    keyframe: output === 'keyframe',
    styleFrame: Boolean(styleFrame) && referencesAsMedia,
  });
  const useStyleFrame = Boolean(styleFrame) && referencesAsMedia;
  const sent = referencesAsMedia ? [...(useStyleFrame && styleFrame ? [styleFrame] : []), ...resolved] : [];
  return enqueue({
    project,
    kind,
    request: {
      mode: 'advanced',
      prompt,
      references: referencesAsMedia
        ? [
            ...(useStyleFrame && opts.styleFrameId ? [{ type: 'generation' as const, id: opts.styleFrameId }] : []),
            ...briefRefs.map(({ type, id }) => ({ type, id })),
          ]
        : [],
      aspectRatio: socialAspectRatio(brief.format, brief.adRatio),
      // Animasyon istendiyse "çizgi film/3D yok" diyen negatif prompt kullanılmaz.
      negativePrompt:
        output === 'video' && brief.video && brief.video.animation !== 'real' ? SOCIAL_ANIMATED_NEGATIVE_PROMPT : SOCIAL_NEGATIVE_PROMPT,
      useSourceImage: Boolean(sourceImage),
      textInImage: output === 'image' && Boolean(brief.headline),
    },
    prompt,
    references: sent,
    sourceImage,
    videoOptions,
    campaignId: opts.campaignId,
  });
}

/**
 * Marka kimliği tasarımı (ürüne/kampanyaya bağlı değil): 'concept' düz sunum, 'mockup' fotogerçekçi ürün.
 * Mockup'a sourceGenerationId verilirse o konsept kaynak görsel olur ve tasarım aynen ürüne uygulanır.
 * feast logosu (restaurant_logo) rotada PNG'ye çevrilip `restaurantLogo` olarak verilir.
 * Model: "Gelişmiş"te seçilen (brief.modelKey), yoksa ürünün testteki en iyi modeli (BRANDING_DEFAULT_MODEL).
 * Referans/kaynak yoksa modelin metinden görsel ucuna düşülür.
 */
export function enqueueBrandingGeneration(opts: {
  project: Project;
  brief: BrandingBrief;
  stage: 'concept' | 'mockup';
  sourceGenerationId?: string;
  restaurantLogo?: ResolvedReference | null;
  /** Logo rolündeki referansların hazırlanmış (düz zemin, kırpılmış) halleri; `${type}:${id}` → referans */
  preparedLogos?: Record<string, ResolvedReference>;
}): Generation {
  const { project, brief, stage } = opts;
  const kind = stage === 'concept' ? 'brand_concept' : 'brand_mockup';
  const model = resolveModel(kind, brief.modelKey ?? BRANDING_DEFAULT_MODEL[brief.item]);

  let sourceImage: string | null = null;
  if (stage === 'mockup' && opts.sourceGenerationId) {
    const concept = db
      .select()
      .from(generations)
      .where(and(eq(generations.id, opts.sourceGenerationId), eq(generations.projectId, project.id)))
      .get();
    if (!concept || concept.kind !== 'brand_concept') throw notFound('Generation');
    if (concept.status !== 'completed' || !concept.outputPath) {
      throw new HttpError(409, 'GENERATION_NOT_READY', 'Generation is not completed yet');
    }
    sourceImage = concept.remoteUrl ?? concept.outputPath;
  }

  // Konseptten üretilen mockup yalnızca konsepti alır: logo ya da ilham görseli ikinci kez verilince
  // modeller çift logo basıyor veya tasarımı yeniden yapıyordu.
  // Model daha az görsel kabul ediyorsa (Grok 3, Krea 8) önce logolar, sonra mevcut tasarımlar, sonra ilham tutulur.
  const ROLE_PRIORITY = { logo: 0, brand_design: 1, inspiration: 2 } as const;
  const keep = new Set(
    [...(sourceImage ? [] : brief.references)]
      .map((ref, index) => ({ ref, index }))
      .sort((a, b) => ROLE_PRIORITY[a.ref.role] - ROLE_PRIORITY[b.ref.role] || a.index - b.index)
      .slice(0, model.maxImages ?? MAX_REFERENCES)
      .map(({ index }) => index),
  );
  const briefRefs = sourceImage ? [] : brief.references.filter((_, index) => keep.has(index));
  const mediaRefs: MediaRef[] = briefRefs.flatMap((ref) => (ref.type === 'restaurant_logo' ? [] : [{ type: ref.type, id: ref.id }]));

  // Sihirbazdaki sıra korunur: prompt'taki "Image N" etiketleri modele giden sırayla eşleşir.
  const references: BrandingReference[] = briefRefs.map((ref): BrandingReference => {
    if (ref.type === 'restaurant_logo') {
      if (!opts.restaurantLogo) throw new HttpError(400, 'NO_RESTAURANT_LOGO', 'The restaurant has no logo on feast');
      return { ...opts.restaurantLogo, role: ref.role };
    }
    const prepared = ref.role === 'logo' ? opts.preparedLogos?.[`${ref.type}:${ref.id}`] : undefined;
    const resolved = prepared ?? resolveReference(project.id, { type: ref.type, id: ref.id });
    // Menü ürününün fotoğrafı olmayabilir; videolar da referans olamaz.
    if (!resolved.media || !(resolved.mimeType ?? '').startsWith('image/')) {
      throw new HttpError(400, 'SOURCE_MUST_BE_IMAGE', 'Brand references must be images');
    }
    return { ...resolved, role: ref.role };
  });

  const prompt = buildBrandingPrompt({
    restaurant: project.restaurant,
    brief,
    stage,
    references,
    hasSourceImage: Boolean(sourceImage),
    modelKey: model.key,
  });
  return enqueue({
    project,
    kind,
    request: {
      mode: 'advanced',
      prompt,
      references: mediaRefs,
      aspectRatio: brandingAspectRatio(brief.item),
      useSourceImage: Boolean(sourceImage),
      // Marka tasarımı marka adını (ve varsa sloganı) yazar: GPT Image yazıya uygun kalite ve planlamayla çizsin.
      textInImage: true,
      detail: brandingDetail(brief.item),
    },
    prompt,
    references: references.map(({ role: _role, ...ref }) => ref),
    sourceImage,
    modelKey: model.key,
  });
}

/** Aynı parametrelerle yeniden üretir (seed verilmemişse sonuç farklı olur). */
export function regenerate(gen: Generation, project: Project): Generation {
  return enqueue({
    project,
    kind: gen.kind,
    request: gen.request,
    prompt: gen.prompt,
    productId: gen.productId ?? undefined,
    campaignId: gen.campaignId ?? undefined,
    sourceImage: gen.sourceImage,
    references: gen.references ?? [],
    videoOptions: gen.videoOptions,
    concept: gen.concept,
    // Marka tasarımlarında model istekte değil üretimde tutulur (ürünün varsayılanı ya da "Gelişmiş" seçimi).
    modelKey: gen.kind === 'brand_concept' || gen.kind === 'brand_mockup' ? (gen.modelKey ?? undefined) : undefined,
  });
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

export function startGenerationWorker(): () => void {
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await tick();
    } catch (err) {
      console.error('[worker] tick failed', err);
    } finally {
      busy = false;
    }
  }, env.GENERATION_POLL_INTERVAL_MS);

  console.info(`[worker] generation worker started (fal: ${falMode})`);
  return () => clearInterval(timer);
}

/** Tek worker turu: kuyruktakileri gönderir, çalışanların durumunu sorgular. Test için dışa açık. */
export async function tick(): Promise<void> {
  const queued = db
    .select()
    .from(generations)
    .where(eq(generations.status, 'queued'))
    .orderBy(asc(generations.createdAt))
    .limit(MAX_SUBMITS_PER_TICK)
    .all();
  // Her iş, projenin sahibinin fal anahtarıyla gönderilir ve sorgulanır.
  for (const gen of queued) await guard(gen, () => submit(gen, providerForProject(gen.projectId)));

  const running = db.select().from(generations).where(eq(generations.status, 'running')).all();
  for (const gen of running) await guard(gen, () => poll(gen, providerForProject(gen.projectId)));
}

async function guard(gen: Generation, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (err) {
    // fal'ın 401/403'ü sağlayıcının metni yerine kullanıcının düzeltebileceği bir mesajla saklanır.
    const message = isProviderAuthError(err)
      ? 'fal rejected your API key — update it in account settings'
      : errorMessage(err);
    // Geçici hatalar (ağ, 5xx, 429) işi öldürmez: fal'daki iş sürdüğü için sonraki turda yeniden denenir.
    const transient = !(err instanceof HttpError) && !isPermanentProviderError(err);
    if (transient && gen.attempts + 1 < MAX_TRANSIENT_FAILURES) {
      console.warn(`[worker] generation ${gen.id} transient error (${gen.attempts + 1}/${MAX_TRANSIENT_FAILURES}): ${message}`);
      db.update(generations).set({ attempts: gen.attempts + 1 }).where(eq(generations.id, gen.id)).run();
      return;
    }
    console.error(`[worker] generation ${gen.id} failed: ${message}`);
    db.update(generations)
      .set({ status: 'failed', error: message.slice(0, 1000), completedAt: new Date() })
      .where(eq(generations.id, gen.id))
      .run();
  }
}

interface AvailableInputs {
  image: boolean;
  video: boolean;
  audio: boolean;
}

/**
 * Kullanılacak modeli belirler ve zorunlu girdileri kontrol eder.
 *  - Görsel eksikse ve model açıkça seçilmemişse katalogdaki "fallbackWithoutImage" modeline düşer.
 *  - Aksi halde (veya video/ses eksikse) anlaşılır bir hatayla başarısız olur.
 */
function pickModel(gen: Generation, inputs: AvailableInputs): CatalogModel {
  const chosen = getCatalogModel(gen.modelKey) ?? defaultModel(gen.kind);
  if (falMode === 'mock') return chosen;
  const c = chosen.capabilities;

  if (c.requiresImage && !inputs.image) {
    const explicit = gen.request.mode === 'advanced' && Boolean(gen.request.modelKey);
    const fallback = getCatalogModel(chosen.fallbackWithoutImage);
    if (!explicit && fallback) return pickModel({ ...gen, modelKey: fallback.key }, inputs);
    throw new HttpError(400, 'MODEL_NEEDS_IMAGE', `${chosen.label} needs a source or reference image — add one or pick a text-to-media model`);
  }
  if (c.requiresVideo && !inputs.video) {
    throw new HttpError(400, 'MODEL_NEEDS_VIDEO', `${chosen.label} needs a reference video — drag one from the content panel`);
  }
  if (c.requiresAudio && !inputs.audio) {
    throw new HttpError(400, 'MODEL_NEEDS_AUDIO', `${chosen.label} needs a reference audio file — drag one from the content panel`);
  }
  return chosen;
}

/** Lokal medya dosyasını fal'ın erişebileceği bir URL'e çevirir (gerekirse fal storage'a yükler). */
async function toFalUrl(provider: MediaProvider, media: string, mimeType?: string | null): Promise<string | undefined> {
  if (isRemoteUrl(media)) return media;
  if (provider.mode === 'mock') return undefined;
  return provider.uploadFile(absMediaPath(media), mimeType ?? mimeFromPath(media));
}

async function resolveSourceImage(provider: MediaProvider, gen: Generation): Promise<string | undefined> {
  return gen.sourceImage ? toFalUrl(provider, gen.sourceImage) : undefined;
}

/** Referansları türlerine göre ayırır: görseller listesi, tek video, tek ses. */
async function resolveReferenceMedia(provider: MediaProvider, refs: ResolvedReference[]) {
  const result: { imageUrls: string[]; videoUrl?: string; audioUrl?: string } = { imageUrls: [] };
  for (const ref of refs) {
    if (!ref.media) continue;
    const url = await toFalUrl(provider, ref.media, ref.mimeType);
    if (!url) continue;
    if (ref.mimeType?.startsWith('video/')) result.videoUrl ??= url;
    else if (ref.mimeType?.startsWith('audio/')) result.audioUrl ??= url;
    else result.imageUrls.push(url);
  }
  return result;
}

async function submit(gen: Generation, provider: MediaProvider): Promise<void> {
  const req = gen.request;
  const advanced = req.mode === 'advanced' ? req : null;
  const refMedia = await resolveReferenceMedia(provider, gen.references ?? []);
  const imageUrl = await resolveSourceImage(provider, gen);
  const model = pickModel(gen, {
    image: Boolean(imageUrl || refMedia.imageUrls.length),
    video: Boolean(refMedia.videoUrl),
    audio: Boolean(refMedia.audioUrl),
  });
  const endpointId = provider.mode === 'mock' ? `mock/${model.key}` : model.endpointId;
  // Video modeli kendi sesini üretemiyorsa ve ayrı ses modeli varsa ses 2. aşamada eklenir.
  const audioViaSeparateModel = !model.capabilities.nativeAudio && Boolean(VIDEO_AUDIO_MODEL.endpointId);

  const ctx: ModelInputContext = {
    prompt: gen.prompt,
    negativePrompt: advanced ? (advanced.negativePrompt ?? DEFAULT_NEGATIVE_PROMPT) : DEFAULT_NEGATIVE_PROMPT,
    imageUrl,
    referenceImageUrls: refMedia.imageUrls,
    videoUrl: refMedia.videoUrl,
    audioUrl: refMedia.audioUrl,
    aspectRatio: req.aspectRatio ?? DEFAULT_ASPECT_RATIO[gen.kind],
    seed: advanced?.seed,
    guidanceScale: advanced?.guidanceScale,
    strength: advanced?.strength,
    // Video düzenlemesinde parça yalnızca seçilen aralık kadar üretilir.
    durationSec: gen.segment?.mode === 'regenerate' ? segmentLength(gen.segment) : gen.videoOptions?.durationSec,
    withAudio: gen.videoOptions ? gen.videoOptions.withAudio && !audioViaSeparateModel : undefined,
    audioPrompt: gen.videoOptions?.audioPrompt,
    textInImage: advanced?.textInImage,
    highDetail: HIGH_DETAIL_KINDS.includes(gen.kind),
    startFrameUrl: gen.segment?.startFrame ? await toFalUrl(provider, gen.segment.startFrame, 'image/png') : undefined,
    endFrameUrl: gen.segment?.endFrame ? await toFalUrl(provider, gen.segment.endFrame, 'image/png') : undefined,
    detail: advanced?.detail,
  };
  const input = model.buildInput(ctx);
  const requestId = await provider.submit(endpointId, input);

  db.update(generations)
    .set({
      status: 'running',
      stage: 'main',
      modelKey: model.key,
      modelId: endpointId,
      falInput: input,
      falRequestId: requestId,
      startedAt: new Date(),
    })
    .where(eq(generations.id, gen.id))
    .run();
}

async function poll(gen: Generation, provider: MediaProvider): Promise<void> {
  if (!gen.falRequestId || !gen.modelId) {
    // Gönderim yarıda kalmış — yeniden kuyruğa al.
    db.update(generations).set({ status: 'queued' }).where(eq(generations.id, gen.id)).run();
    return;
  }
  if (gen.startedAt && Date.now() - gen.startedAt.getTime() > RUN_TIMEOUT_MS) {
    throw new HttpError(504, 'GENERATION_TIMEOUT', 'Generation timed out');
  }

  const endpointId = gen.stage === 'audio' ? VIDEO_AUDIO_MODEL.endpointId! : gen.modelId;
  const state = await provider.status(endpointId, gen.falRequestId);
  if (gen.attempts > 0) db.update(generations).set({ attempts: 0 }).where(eq(generations.id, gen.id)).run();
  if (state !== 'COMPLETED') return;

  const data = await provider.result(endpointId, gen.falRequestId);

  if (provider.mode === 'mock') {
    const relPath = `generated/${gen.projectId}/${gen.id}.svg`;
    await writeMedia(relPath, renderPlaceholderSvg({ kind: gen.kind, prompt: gen.prompt, seed: gen.id }));
    await finalize(gen, { relPath, mimeType: 'image/svg+xml', remoteUrl: null }, relPath, provider);
    return;
  }

  const url = extractMediaUrl(data);
  if (!url) throw new Error('fal response did not include a media url');

  // Opsiyonel 2. aşama: sessiz videoya ses ekle.
  const needsAudioStage =
    isVideoKind(gen.kind) && gen.stage === 'main' && gen.videoOptions?.withAudio && VIDEO_AUDIO_MODEL.endpointId;
  if (needsAudioStage) {
    const input = VIDEO_AUDIO_MODEL.buildInput({ videoUrl: url, prompt: gen.videoOptions?.audioPrompt ?? gen.prompt });
    const requestId = await provider.submit(VIDEO_AUDIO_MODEL.endpointId!, input);
    db.update(generations)
      .set({ stage: 'audio', falRequestId: requestId })
      .where(eq(generations.id, gen.id))
      .run();
    return;
  }

  const downloaded = await downloadToMedia(url, `generated/${gen.projectId}/${gen.id}`);
  // Video düzenlemesi: üretilen parça kaynak videonun seçilen aralığına yerleştirilir (ses kaynaktan korunur).
  const saved = gen.segment?.mode === 'regenerate' ? await spliceEditedSegment(gen, downloaded) : downloaded;
  const finished = gen.segment?.overlayBaked ? null : await finishIfNeeded(gen, saved);
  // Bitmiş video yerel dosyadır; fal'daki ham (yazısız) video adresi artık çıktıyı temsil etmez.
  // Düzenlenmiş videoda fal adresi yalnızca yeni parçayı gösterir; çıktı yereldeki birleştirilmiş dosyadır.
  await finalize(gen, finished ? { ...finished, remoteUrl: null } : { ...saved, remoteUrl: gen.segment ? null : url }, url, provider);
}

/**
 * Tamamlar. Konseptli kampanya görseli önce eleştirmene gider (services/campaign-creative.service; mock modda ve
 * hatada karar null). Düşen görsel seçilmez ve, kendisi bir düzeltme değilse, bir kez düzeltilir.
 */
async function finalize(
  gen: Generation,
  output: { relPath: string; mimeType: string; remoteUrl: string | null },
  outputUrl: string,
  provider: MediaProvider,
): Promise<void> {
  const critique = gen.kind === 'campaign_image' && gen.concept ? await campaignCritic(gen, outputUrl, provider) : null;
  const stored = complete(gen, output, critique);
  if (!stored) return;
  if (critique && !critique.pass && !gen.repairOf) enqueueRepair(gen, critique);
  await composeCampaignGeneration({ ...gen, outputPath: output.relPath });
}

/** Eleştirmen: konseptin yemek fotoğrafları ile çıktıyı karşılaştırır. Testler setCampaignCritic ile değiştirir. */
/** `provider`: üretimin sahibinin fal sağlayıcısı (worker'ın kullandığı). */
type CampaignCritic = (gen: Generation, outputUrl: string, provider: MediaProvider) => Promise<CampaignCritique | null>;

const defaultCampaignCritic: CampaignCritic = async (gen, outputUrl, provider) => {
  const refs = (gen.references ?? []).filter((ref) => ref.type === 'product' && ref.media);
  const urls = (await Promise.all(refs.map((ref) => toFalUrl(provider, ref.media!, ref.mimeType)))).filter((url): url is string => Boolean(url));
  if (!urls.length) return null;
  const campaign = gen.campaignId ? db.select().from(campaigns).where(eq(campaigns.id, gen.campaignId)).get() : undefined;
  const note = gen.request.mode === 'normal' ? gen.request.note : undefined;
  const allowed = [campaign?.offer, note].filter(Boolean).join('; ') || null;
  return critiqueCampaignImage(provider, urls, outputUrl, gen.concept, allowed);
};

let campaignCritic: CampaignCritic = defaultCampaignCritic;

export function setCampaignCritic(critic: CampaignCritic | null): void {
  campaignCritic = critic ?? defaultCampaignCritic;
}

/** Eleştiriden düşen görselin tek düzeltme denemesi: aynı girdiler, prompt'a eleştirmenin düzeltmesi eklenir. */
function enqueueRepair(gen: Generation, critique: CampaignCritique): void {
  db.insert(generations)
    .values({
      projectId: gen.projectId,
      campaignId: gen.campaignId,
      kind: gen.kind,
      mode: gen.mode,
      request: gen.request,
      prompt: repairPrompt(gen.prompt, critique),
      sourceImage: gen.sourceImage,
      references: gen.references,
      concept: gen.concept,
      repairOf: gen.id,
      modelKey: gen.modelKey,
      modelId: gen.modelId,
      status: 'queued',
    })
    .run();
}

/**
 * Hattın son aşaması (server/pipelines): videoya Türkçe kanca yazısı ve bitiş kartı bindirilir. Başarısız olursa iş
 * düşmez, yazısız video teslim edilir ve neden loglanır (ffmpeg yoksa ya da dosya bozuksa).
 */
async function finishIfNeeded(
  gen: Generation,
  saved: { relPath: string; mimeType: string },
): Promise<{ relPath: string; mimeType: string } | null> {
  const overlay = gen.videoOptions?.overlay;
  if (!isVideoKind(gen.kind) || !overlay || !saved.mimeType.startsWith('video/')) return null;
  const relPath = `generated/${gen.projectId}/${gen.id}-final.mp4`;
  try {
    const done = await finishVideo({
      input: absMediaPath(saved.relPath),
      output: absMediaPath(relPath),
      spec: finishSpecFor(overlay),
      ffmpeg: env.FFMPEG_PATH,
      ffprobe: env.FFPROBE_PATH,
    });
    if (!done) return null;
    // Ham (yazısız) video silinmez: video düzenleme (services/video-edit.service) yazıyı yeniden basmak için onu kullanır.
    return { relPath, mimeType: 'video/mp4' };
  } catch (err) {
    console.warn(`[worker] generation ${gen.id}: video finishing failed, delivering the raw video: ${errorMessage(err)}`);
    await removeMedia(relPath);
    return null;
  }
}

const failedChecks = (critique: CampaignCritique | null | undefined) =>
  critique ? Object.values(critique.checks).filter((ok) => !ok).length : 0;

/**
 * Kampanya görseli seçimi: denetlenmemiş görsel seçilir; kapılardan geçen görsel, seçili görsel geçmemişse ya da kreatif
 * skoru daha yüksekse seçilir. Takılan görsel yalnızca seçili görsel de takıldıysa ve daha az kapıdan kaldıysa seçilir:
 * hiçbiri geçmezse sahip boş ekran yerine en iyisini görür (2026-11-28 canlı test: 4 görselin 4'ü takıldı).
 */
/**
 * feast kampanya kartı 1200x896 gösterir (GPT_IMAGE_SIZE['4:3']); başka ölçüde üretilmiş görsel orada kesilir.
 * Ölçü fal'a giden girdiden okunur: açık boyut, hazır boyut adı ya da (Nano Banana gibi) aspect_ratio.
 */
function fitsFeastCampaignCard(falInput: Record<string, unknown> | null): boolean {
  const size = falInput?.image_size;
  if (size && typeof size === 'object') {
    const { width, height } = size as { width?: number; height?: number };
    return width === 1200 && height === 896;
  }
  if (typeof size === 'string') return false;
  const ratio = falInput?.aspect_ratio;
  return ratio === undefined || ratio === '4:3';
}

function shouldSelectCampaignImage(gen: Generation, critique: CampaignCritique | null): boolean {
  const campaign = db.select().from(campaigns).where(eq(campaigns.id, gen.campaignId!)).get();
  const current = campaign?.selectedImageGenerationId
    ? db.select().from(generations).where(eq(generations.id, campaign.selectedImageGenerationId)).get()
    : undefined;
  if (!current || current.status !== 'completed') return true;
  // feast ölçüsü skordan önce gelir: kartta kesilecek eski ölçüdeki görsel, skoru yüksek olsa da seçili kalmaz
  // (2026-11-28: 4:5'ten 1200x896'ya geçince eski dikey görsel seçili kaldı ve önizlemede kesildi).
  const fitsNew = fitsFeastCampaignCard(gen.falInput);
  const fitsCurrent = fitsFeastCampaignCard(current.falInput);
  if (fitsNew !== fitsCurrent) return fitsNew;
  if (!critique || !current.critique) return true;
  // Kapılardan geçen görseller arasında kreatif skoru yüksek olan seçili kalır (kreatif matris, campaign-creative.service).
  // Puanlanmamış görsel (puan çağrısı yanıt vermedi) puanlıların gerisinde kalır.
  if (critique.pass) return !current.critique.pass || (critique.score ?? -1) > (current.critique.score ?? -1);
  if (current.critique.pass) return false;
  return failedChecks(critique) < failedChecks(current.critique);
}

function complete(
  gen: Generation,
  output: { relPath: string; mimeType: string; remoteUrl: string | null },
  critique: CampaignCritique | null = null,
): boolean {
  const stored = db.transaction(() => {
    const { changes } = db
      .update(generations)
      .set({
        status: 'completed',
        outputPath: output.relPath,
        mimeType: output.mimeType,
        remoteUrl: output.remoteUrl,
        critique,
        error: null,
        completedAt: new Date(),
      })
      .where(eq(generations.id, gen.id))
      .run();
    // İş sürerken ürünü feast senkronunda silinmiş olabilir (satır cascade ile gider).
    if (changes === 0) return false;

    // En son tamamlanan üretim otomatik seçilir; kullanıcı geçmişten başka birini seçebilir.
    if (gen.kind === 'product_image' && gen.productId) {
      db.update(products).set({ selectedGenerationId: gen.id }).where(eq(products.id, gen.productId)).run();
    }
    if (gen.kind === 'campaign_image' && gen.campaignId && shouldSelectCampaignImage(gen, critique)) {
      db.update(campaigns).set({ selectedImageGenerationId: gen.id }).where(eq(campaigns.id, gen.campaignId)).run();
    }
    return true;
  });
  if (!stored) void removeMedia(output.relPath);
  return stored;
}

// ---------------------------------------------------------------------------
// Silme
// ---------------------------------------------------------------------------

/** Ürünün / kampanyanın en yeni tamamlanmış görsel üretimi (seçim boşa düşünce yerine geçer). */
function newestCompletedImage(kind: GenerationKind, owner: { productId: string } | { campaignId: string }): string | null {
  const ownerFilter =
    'productId' in owner ? eq(generations.productId, owner.productId) : eq(generations.campaignId, owner.campaignId);
  const row = db
    .select({ id: generations.id })
    .from(generations)
    .where(and(ownerFilter, eq(generations.kind, kind), eq(generations.status, 'completed')))
    .orderBy(desc(generations.createdAt))
    .limit(1)
    .get();
  return row?.id ?? null;
}

/**
 * Yalnızca üretimi ve çıktı dosyasını siler; ürün / kampanya yerinde kalır.
 * Silinen üretim seçiliyse en yeni tamamlanmış üretim seçilir. Süren işler silinemez
 * (fal'daki iş zaten başlamıştır ve worker satırı güncellemeye devam eder).
 */
export async function deleteGeneration(gen: Generation): Promise<void> {
  if (isGenerationPending(gen.status)) {
    throw new HttpError(409, 'GENERATION_IN_PROGRESS', 'A generation in progress cannot be deleted');
  }
  db.transaction(() => {
    db.delete(generations).where(eq(generations.id, gen.id)).run();
    if (gen.kind === 'product_image' && gen.productId) {
      const product = db.select().from(products).where(eq(products.id, gen.productId)).get();
      if (product?.selectedGenerationId === gen.id) {
        db.update(products)
          .set({ selectedGenerationId: newestCompletedImage(gen.kind, { productId: gen.productId }) })
          .where(eq(products.id, gen.productId))
          .run();
      }
    }
    if (gen.kind === 'campaign_image' && gen.campaignId) {
      const campaign = db.select().from(campaigns).where(eq(campaigns.id, gen.campaignId)).get();
      if (campaign?.selectedImageGenerationId === gen.id) {
        db.update(campaigns)
          .set({ selectedImageGenerationId: newestCompletedImage(gen.kind, { campaignId: gen.campaignId }) })
          .where(eq(campaigns.id, gen.campaignId))
          .run();
      }
    }
  });
  await removeMedia(gen.outputPath);
  await removeMedia(gen.composedPath);
  // Video düzenlemesinin sakladığı ham video ve sınır kareleri de silinir.
  await Promise.all(editArtifacts(gen).map((relPath) => removeMedia(relPath)));
}
