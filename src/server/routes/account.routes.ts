import express from 'express';
import { falKeySchema } from '../../shared/schemas';
import { currentUserId } from '../middleware/auth';
import { toUserDTO } from '../services/dto';
import { clearUserFalKey, setUserFalKey } from '../services/fal/user-key';

/** Hesap ayarları — şimdilik yalnızca kullanıcının kendi fal API anahtarı. */
export const accountRouter = express.Router();

/** Anahtarı kaydeder veya değiştirir. Anahtar şifreli saklanır, yanıtta yalnızca hint döner. */
accountRouter.put('/fal-key', (req, res) => {
  const input = falKeySchema.parse(req.body);
  res.json({ user: toUserDTO(setUserFalKey(currentUserId(req), input.falApiKey)) });
});

/** Anahtarı siler. Kuyruktaki / süren üretimler bir sonraki worker turunda FAL_KEY_REQUIRED ile başarısız olur. */
accountRouter.delete('/fal-key', (req, res) => {
  res.json({ user: toUserDTO(clearUserFalKey(currentUserId(req))) });
});
