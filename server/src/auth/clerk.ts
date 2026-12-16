import type { NextFunction, Request, Response } from 'express';
import { clerkClient, clerkMiddleware, getAuth } from '@clerk/express';
import { eq } from 'drizzle-orm';
import { db, schema } from '../db/index.js';
import type { User } from '../db/schema.js';

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

export { clerkMiddleware };

type ClerkUserLike = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  primaryEmailAddress?: { emailAddress: string } | null;
  primaryPhoneNumber?: { phoneNumber: string } | null;
  publicMetadata?: Record<string, unknown>;
};

/** Upserts the local users row from a Clerk user (used by lazy sync and the webhook). */
export async function upsertUserFromClerk(cu: ClerkUserLike): Promise<User> {
  const values = {
    clerkUserId: cu.id,
    name: [cu.firstName, cu.lastName].filter(Boolean).join(' ') || null,
    email: cu.primaryEmailAddress?.emailAddress ?? null,
    phone: cu.primaryPhoneNumber?.phoneNumber ?? null,
    role: (cu.publicMetadata?.role === 'admin' ? 'admin' : 'staff') as 'admin' | 'staff',
  };
  const [row] = await db
    .insert(schema.users)
    .values(values)
    .onConflictDoUpdate({ target: schema.users.clerkUserId, set: { ...values, updatedAt: new Date() } })
    .returning();
  return row!;
}

/** 401 unless signed in; loads (or lazily creates) the local user into req.user. */
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const { userId } = getAuth(req);
  if (!userId) return res.status(401).json({ error: 'Not signed in' });
  let [user] = await db.select().from(schema.users).where(eq(schema.users.clerkUserId, userId));
  if (!user) {
    // First request from this user and the webhook hasn't arrived yet (or isn't set up in dev).
    user = await upsertUserFromClerk(await clerkClient.users.getUser(userId));
  }
  req.user = user;
  next();
}

export function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}
