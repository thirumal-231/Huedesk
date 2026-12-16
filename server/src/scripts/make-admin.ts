// Usage: npm run make-admin --workspace server -- someone@novac.example
// Sets publicMetadata.role = "admin" in Clerk and updates the local users row.
import { clerkClient } from '@clerk/express';
import { upsertUserFromClerk } from '../auth/clerk.js';
import { pool } from '../db/index.js';

const email = process.argv[2];
if (!email) {
  console.error('Usage: npm run make-admin -- <email>');
  process.exit(1);
}

try {
  const { data } = await clerkClient.users.getUserList({ emailAddress: [email] });
  const user = data[0];
  if (!user) throw new Error(`No Clerk user with email ${email}. Sign in once first.`);
  const updated = await clerkClient.users.updateUserMetadata(user.id, { publicMetadata: { role: 'admin' } });
  await upsertUserFromClerk(updated);
  console.log(`${email} is now an admin`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}
