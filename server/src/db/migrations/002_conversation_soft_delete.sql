-- Staff can delete a chat from their own list. We keep the row (and its messages) so admins
-- still see escalations and unanswered questions; deleted_at just hides it from the owner.
ALTER TABLE conversations ADD COLUMN deleted_at timestamptz;
