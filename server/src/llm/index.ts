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

// num_ctx is set on purpose: newer Ollama versions otherwise load a model with its full context
// window (hundreds of thousands of tokens), which doesn't fit in memory and runs on the CPU.
// 16k covers the system prompt, six document passages and the recent conversation.
const options = { temperature: 0.2, num_ctx: 16384 };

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

const DESCRIBE_PROMPT = `A store employee sent this photo while asking for help with a Meta Quest VR headset or the Color Ideas VR app.
Describe only what is visible, in English, in at most 6 short lines:
- Copy any error message, dialog title, button labels or codes on screen word for word.
- Name the device, screen or app shown (headset view, PC, Meta Quest Link app, phone, cable, port...).
- If lights, cables or ports are visible, describe them. If they are not in the photo, say nothing about them.
Describe what is there, not what is missing. Do not guess causes or suggest fixes.`;

/**
 * Asks the vision model what a photo shows. The text it returns is what the rest of the
 * pipeline (search and the answer model) works from, so answers still come only from documents.
 */
export async function describeImage(image: Buffer, question: string): Promise<string> {
  const res = await ollama('/api/chat', {
    model: env.VISION_MODEL,
    messages: [{
      role: 'user',
      content: question ? `${DESCRIBE_PROMPT}\n\nTheir message: "${question}"` : DESCRIBE_PROMPT,
      images: [image.toString('base64')], // Ollama takes images as base64 strings
    }],
    stream: false,
    think: false,
    // num_ctx: without it Ollama may load the model with its full 262k-token context, which
    // needs ~45 GB of memory and spills onto the CPU. One photo plus the prompt fits in 8k.
    options: { temperature: 0, num_ctx: 8192 },
    keep_alive: '30m', // stay loaded between photos; the first load takes a while
  });
  const json = (await res.json()) as { message: { content: string } };
  return stripThinking(json.message.content).trim();
}

/** Some reasoning models emit <think>…</think>; never show that to store staff. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '');
}
