import { Router, raw } from 'express';
import { verifyWebhook } from '@clerk/express/webhooks';
import { eq } from 'drizzle-orm';
import { upsertUserFromClerk } from '../../auth/clerk.js';
import { db, schema } from '../../db/index.js';

// Keeps the local users table in step with Clerk (name, phone, role changes, deletions).
// Mounted before express.json() because signature checks need the raw body.
export const clerkWebhookRouter = Router();

clerkWebhookRouter.post('/', raw({ type: 'application/json' }), async (req, res) => {
  let evt;
  try {
    evt = await verifyWebhook(req);
  } catch {
    return res.status(400).json({ error: 'Invalid signature' });
  }
  switch (evt.type) {
    case 'user.created':
    case 'user.updated': {
      const d = evt.data;
      const primaryEmail = d.email_addresses.find((e) => e.id === d.primary_email_address_id);
      const primaryPhone = d.phone_numbers.find((p) => p.id === d.primary_phone_number_id);
      await upsertUserFromClerk({
        id: d.id,
        firstName: d.first_name,
        lastName: d.last_name,
        primaryEmailAddress: primaryEmail ? { emailAddress: primaryEmail.email_address } : null,
        primaryPhoneNumber: primaryPhone ? { phoneNumber: primaryPhone.phone_number } : null,
        publicMetadata: d.public_metadata as Record<string, unknown>,
      });
      break;
    }
    case 'user.deleted':
      if (evt.data.id) await db.delete(schema.users).where(eq(schema.users.clerkUserId, evt.data.id));
      break;
  }
  res.json({ ok: true });
});
