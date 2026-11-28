import { randomUUID } from 'node:crypto';
import express from 'express';
import multer from 'multer';
import { and, eq, inArray } from 'drizzle-orm';
import { generateProductsSchema, generateSingleSchema, selectGenerationSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { generations, products, type Product } from '../db/schema';
import { HttpError, notFound } from '../lib/http-error';
import { extFromMime, removeMedia, writeMedia } from '../lib/storage';
import { currentUserId } from '../middleware/auth';
import { toGenerationDTO, toProductDTO } from '../services/dto';
import { enqueueProductGeneration } from '../services/generation.service';
import {
  feastClientFor,
  getCompletedGeneration,
  getOwnedProject,
  toFeastMedia,
} from '../services/project.service';

/** /api/projects/:projectId/products/... — requireAuth arkasında. */
export const productsRouter = express.Router();

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) cb(null, true);
    else cb(new HttpError(400, 'UNSUPPORTED_FILE_TYPE', 'Only JPEG, PNG or WEBP images are allowed'));
  },
});

function getProduct(projectId: string, productId: string): Product {
  const product = db
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.projectId, projectId)))
    .get();
  if (!product) throw notFound('Product');
  return product;
}

/** Toplu üretim: seçili (veya tüm) ürünler için aynı ayarlarla görsel üretir. */
productsRouter.post('/:projectId/products/generate', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const input = generateProductsSchema.parse(req.body);

  const where = input.productIds?.length
    ? and(eq(products.projectId, project.id), inArray(products.id, input.productIds))
    : eq(products.projectId, project.id);
  const targets = db.select().from(products).where(where).all();

  const created = targets.map((product) => enqueueProductGeneration(project, product, input.request));
  res.status(202).json({ generations: created.map(toGenerationDTO) });
});

/** Ürün için kaynak fotoğraf yükler (image-to-image üretimde referans olarak kullanılır). */
productsRouter.post('/:projectId/products/:productId/source-image', upload.single('image'), async (req, res) => {
  // multer araya girince Express param tipleri genişliyor; yolu biliyoruz.
  const params = req.params as { projectId: string; productId: string };
  const project = getOwnedProject(params.projectId, currentUserId(req));
  const product = getProduct(project.id, params.productId);
  if (!req.file) throw new HttpError(400, 'UPLOAD_ERROR', 'Image file is required (field: "image")');

  const relPath = `uploads/${project.id}/${product.id}-${randomUUID().slice(0, 8)}.${extFromMime(req.file.mimetype)}`;
  await writeMedia(relPath, req.file.buffer);
  await removeMedia(product.sourceImagePath);

  const updated = db
    .update(products)
    .set({ sourceImagePath: relPath })
    .where(eq(products.id, product.id))
    .returning()
    .get();
  res.json({ product: toProductDTO(updated, []) });
});

productsRouter.post('/:projectId/products/:productId/generate', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const product = getProduct(project.id, req.params.productId);
  const { request } = generateSingleSchema.parse(req.body);
  res.status(202).json({ generation: toGenerationDTO(enqueueProductGeneration(project, product, request)) });
});

/** Geçmiş üretimlerden birini ürünün aktif görseli yapar. */
productsRouter.post('/:projectId/products/:productId/select', (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const product = getProduct(project.id, req.params.productId);
  const { generationId } = selectGenerationSchema.parse(req.body);

  const gen = getCompletedGeneration(generationId, project.id);
  if (gen.productId !== product.id) throw notFound('Generation');

  db.update(products).set({ selectedGenerationId: gen.id }).where(eq(products.id, product.id)).run();
  res.status(204).end();
});

/** Seçili görseli feast-api üzerinden restoranın menüsüne gönderir. */
productsRouter.post('/:projectId/products/:productId/publish', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  const product = getProduct(project.id, req.params.productId);
  const gen = getCompletedGeneration(product.selectedGenerationId, project.id);

  await feastClientFor(project).updateProductImage(product.feastProductId, toFeastMedia(gen));

  db.update(products)
    .set({ publishedGenerationId: gen.id, publishedAt: new Date() })
    .where(eq(products.id, product.id))
    .run();
  const productGens = db.select().from(generations).where(eq(generations.productId, product.id)).all();
  res.json({ product: toProductDTO(getProduct(project.id, product.id), productGens.map(toGenerationDTO)) });
});
