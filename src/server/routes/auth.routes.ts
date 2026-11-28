import bcrypt from 'bcryptjs';
import express from 'express';
import { eq } from 'drizzle-orm';
import { loginSchema, registerSchema } from '../../shared/schemas';
import { db } from '../db/client';
import { users } from '../db/schema';
import { HttpError } from '../lib/http-error';
import { clearSession, isNativeClient, issueSession } from '../middleware/auth';
import { authLimiter } from '../middleware/rate-limit';
import { toUserDTO } from '../services/dto';

export const authRouter = express.Router();

authRouter.post('/register', authLimiter, async (req, res) => {
  const input = registerSchema.parse(req.body);
  const existing = db.select({ id: users.id }).from(users).where(eq(users.email, input.email)).get();
  if (existing) throw new HttpError(409, 'EMAIL_TAKEN', 'Email is already registered');

  const user = db
    .insert(users)
    .values({ email: input.email, name: input.name, passwordHash: await bcrypt.hash(input.password, 10) })
    .returning()
    .get();

  const token = issueSession(res, user.id);
  res.status(201).json({ user: toUserDTO(user), ...(isNativeClient(req) && { token }) });
});

authRouter.post('/login', authLimiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = db.select().from(users).where(eq(users.email, input.email)).get();
  const valid = user ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!user || !valid) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

  const token = issueSession(res, user.id);
  res.json({ user: toUserDTO(user), ...(isNativeClient(req) && { token }) });
});

authRouter.post('/logout', (_req, res) => {
  clearSession(res);
  res.status(204).end();
});

/** Oturum yoksa 401 yerine `{ user: null }` döner — istemci tarafında daha sade. */
authRouter.get('/me', (req, res) => {
  const user = req.userId ? db.select().from(users).where(eq(users.id, req.userId)).get() : undefined;
  if (req.userId && !user) clearSession(res);
  res.json({ user: user ? toUserDTO(user) : null });
});
