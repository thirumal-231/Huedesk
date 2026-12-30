// Single gateway for all model calls. Talks to Ollama's native API.
// Swapping to another provider later means changing only this file.
import { env } from '../config.js';

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

async function ollama(pathname: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(`${env.OLLAMA_URL}${pathname}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok) throw new Error(`Ollama ${pathname} failed: ${res.status} ${await res.text()}`);
  return res;
}

export async function embed(texts: string[]): Promise<number[][]> {
  const out: number[][] = [];
  const BATCH = 32;
  for (let i = 0; i < texts.length; i += BATCH) {
    const res = await ollama('/api/embed', { model: env.EMBED_MODEL, input: texts.slice(i, i + BATCH) });
    const json = (await res.json()) as { embeddings: number[][] };
    for (const e of json.embeddings) {
      if (e.length !== env.EMBED_DIM) {
        throw new Error(`Embedding has ${e.length} dims, expected ${env.EMBED_DIM}. Check EMBED_MODEL / EMBED_DIM.`);
      }
      out.push(e);
    }
  }
  return out;
}

const options = { temperature: 0.2 };

/** Non-streaming completion, for small helper calls such as query rewriting. */
export async function chat(messages: ChatMessage[]): Promise<string> {
  const res = await ollama('/api/chat', { model: env.CHAT_MODEL, messages, stream: false, think: false, options });
  const json = (await res.json()) as { message: { content: string } };
  return stripThinking(json.message.content).trim();
}

/** Streams the assistant reply token by token. */
export async function* chatStream(messages: ChatMessage[], signal?: AbortSignal): AsyncGenerator<string> {
  const res = await ollama('/api/chat', { model: env.CHAT_MODEL, messages, stream: true, think: false, options }, signal);
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const evt = JSON.parse(line) as { message?: { content?: string }; done?: boolean; error?: string };
      if (evt.error) throw new Error(evt.error);
      if (evt.message?.content) yield evt.message.content;
      if (evt.done) return;
    }
  }
}

/** Some reasoning models emit <think>…</think>; never show that to store staff. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '');
}
