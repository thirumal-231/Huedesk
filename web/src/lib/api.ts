import { useAuth } from '@clerk/react';
import { useCallback } from 'react';

export type Source = { chunkId: string; documentId: string; title: string; heading: string | null; score: number };
/** A photo on a message. The image itself is fetched from /api/messages/:id/attachments/:index. */
export type Attachment = { mime: string; size: number; description: string | null };
export type Message = {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'agent' | 'system';
  content: string;
  sources: Source[];
  attachments: Attachment[];
  localImageUrl?: string; // preview of a photo we're still sending (browser-only, never saved)
  lowConfidence: boolean;
  feedback: 'up' | 'down' | null;
  createdAt: string;
};
export type Conversation = { id: string; title: string; status: 'bot' | 'escalated' | 'resolved'; updatedAt: string };
export type Me = { id: string; name: string | null; email: string | null; role: 'staff' | 'admin' };
export type Doc = {
  id: string; title: string; fileName: string; sizeBytes: number; chunkCount: number;
  status: 'queued' | 'processing' | 'ready' | 'failed'; error: string | null; createdAt: string;
};

/** fetch wrapper that attaches the Clerk session token. */
export function useApi() {
  const { getToken } = useAuth();

  const request = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const token = await getToken();
      const res = await fetch(`/api${path}`, {
        ...init,
        headers: {
          ...(init.body && !(init.body instanceof FormData) ? { 'content-type': 'application/json' } : {}),
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...init.headers,
        },
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      return (res.status === 204 ? undefined : await res.json()) as T;
    },
    [getToken],
  );

  /** Fetches a protected file (such as a chat photo) and returns a local URL an <img> can show. */
  const fetchObjectUrl = useCallback(
    async (path: string): Promise<string> => {
      const token = await getToken();
      const res = await fetch(`/api${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      return URL.createObjectURL(await res.blob());
    },
    [getToken],
  );

  /** POSTs a message (and optional photo) and reads the Server-Sent Events stream of the reply. */
  const sendMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      image: Blob | null,
      on: { user(m: Message): void; status(text: string): void; token(t: string): void; done(m: Message): void },
      signal?: AbortSignal,
    ) => {
      const token = await getToken();
      // With a photo we send multipart form data (the browser sets its content-type); otherwise JSON.
      let body: BodyInit;
      const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
      if (image) {
        const form = new FormData();
        form.append('content', content);
        form.append('image', image, 'photo.jpg');
        body = form;
      } else {
        body = JSON.stringify({ content });
        headers['content-type'] = 'application/json';
      }
      const res = await fetch(`/api/conversations/${conversationId}/messages`, { method: 'POST', headers, body, signal });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
      let finished = false; // saw the final "done" event
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += value;
        let sep: number;
        while ((sep = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          const event = /^event: (.*)$/m.exec(block)?.[1];
          const data = /^data: (.*)$/m.exec(block)?.[1];
          if (!event || !data) continue;
          const payload = JSON.parse(data);
          if (event === 'user') on.user(payload.message);
          else if (event === 'status') on.status(payload.text);
          else if (event === 'token') on.token(payload.t);
          else if (event === 'done') { finished = true; on.done(payload.message); }
          else if (event === 'error') throw new Error(payload.error);
        }
      }
      // the connection closed before the answer finished (server restart, network drop)
      if (!finished) throw new Error('The connection was lost before the answer finished. Please try again.');
    },
    [getToken],
  );

  return { request, sendMessage, fetchObjectUrl };
}
