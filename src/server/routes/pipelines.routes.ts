import express from 'express';
import { PIPELINES } from '../pipelines/registry';

/** /api/pipelines — requireAuth arkasında. Her içerik biçiminin aşamaları, oranları ve kuralları (salt okunur). */
export const pipelinesRouter = express.Router();

pipelinesRouter.get('/', (_req, res) => {
  res.json({ pipelines: PIPELINES });
});
