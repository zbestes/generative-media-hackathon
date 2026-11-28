import express from 'express';
import { ASSET_KINDS } from '../../shared/schemas';
import { HttpError } from '../lib/http-error';
import { createUpload } from '../lib/upload';
import { currentUserId } from '../middleware/auth';
import { createAsset, deleteAsset, getAsset } from '../services/assets.service';
import { toAssetDTO } from '../services/dto';
import { getOwnedProject } from '../services/project.service';

/** /api/projects/:projectId/assets — içerik kütüphanesi (requireAuth arkasında). */
export const assetsRouter = express.Router();

const upload = createUpload(ASSET_KINDS);

/** Bir veya birden fazla görsel / video / ses dosyası yükler (multipart alanı: "files"). */
assetsRouter.post('/:projectId/assets', upload.array('files'), async (req, res) => {
  const { projectId } = req.params as { projectId: string };
  const project = getOwnedProject(projectId, currentUserId(req));
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  if (files.length === 0) throw new HttpError(400, 'UPLOAD_ERROR', 'At least one file is required (field: "files")');

  const created = [];
  for (const file of files) created.push(await createAsset(project.id, file));
  res.status(201).json({ assets: created.map(toAssetDTO) });
});

assetsRouter.delete('/:projectId/assets/:assetId', async (req, res) => {
  const project = getOwnedProject(req.params.projectId, currentUserId(req));
  await deleteAsset(getAsset(project.id, req.params.assetId));
  res.status(204).end();
});
