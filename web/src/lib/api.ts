import { useAuth } from '@clerk/react';
import { useCallback } from 'react';

export type Source = { chunkId: string; documentId: string; title: string; heading: string | null; score: number };
export type Message = {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'agent' | 'system';
  content: string;
  sources: Source[];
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

  /** POSTs a message and reads the Server-Sent Events stream of the reply. */
  const sendMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      on: { user(m: Message): void; token(t: string): void; done(m: Message): void },
      signal?: AbortSignal,
    ) => {
      const token = await getToken();
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ content }),
        signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status})`);
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buf = '';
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
          else if (event === 'token') on.token(payload.t);
          else if (event === 'done') on.done(payload.message);
          else if (event === 'error') throw new Error(payload.error);
        }
      }
    },
    [getToken],
  );

  return { request, sendMessage };
}
