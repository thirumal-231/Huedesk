-- Photos staff attach to a chat message (e.g. the headset's error screen).
-- Each item: { key, mime, size, description } where key points into object storage and
-- description is what the vision model read from the photo (used for search and follow-ups).
ALTER TABLE messages ADD COLUMN attachments jsonb NOT NULL DEFAULT '[]';
