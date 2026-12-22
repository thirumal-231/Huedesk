import { describe, expect, it } from 'vitest';
import { chunkText, embeddingInput, estimateTokens, splitSections } from '../src/ingest/chunk.js';
import { htmlToMarkdown } from '../src/ingest/parse.js';
import { sniffImage } from '../src/lib/image.js';
import { buildAnswerMessages, buildContext, detectLang, notSureMessage, withPhoto } from '../src/rag/prompt.js';
import { keywordQuery, rrfMerge } from '../src/rag/rrf.js';
import type { RetrievedChunk } from '../src/rag/retrieve.js';
import { detectSmallTalk, smallTalkReply } from '../src/rag/smalltalk.js';

describe('chunker', () => {
  it('splits by markdown headings and keeps the heading on each chunk', () => {
    const text = '# USB issues\n\nPlug the cable in.\n\n## Link\n\nOpen Quest Link.';
    expect(splitSections(text)).toEqual([
      { heading: 'USB issues', body: 'Plug the cable in.' },
      { heading: 'Link', body: 'Open Quest Link.' },
    ]);
    const chunks = chunkText(text);
    expect(chunks.map((c) => c.heading)).toEqual(['USB issues', 'Link']);
    expect(chunks.map((c) => c.ordinal)).toEqual([0, 1]);
  });

  it('respects the token limit and overlaps consecutive chunks', () => {
    const paras = Array.from({ length: 30 }, (_, i) => `Step ${i}: ${'tap the button and wait. '.repeat(8)}`);
    const chunks = chunkText(paras.join('\n\n'), { maxTokens: 200, overlapTokens: 60 });
    expect(chunks.length).toBeGreaterThan(3);
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(200);
    // last paragraph of chunk n appears at the start of chunk n+1
    const lastPara = chunks[0]!.content.split('\n\n').at(-1)!;
    expect(chunks[1]!.content.startsWith(lastPara)).toBe(true);
    // every paragraph ends up somewhere
    for (const p of paras) expect(chunks.some((c) => c.content.includes(p.trim()))).toBe(true);
  });

  it('hard-splits a single giant paragraph', () => {
    const giant = 'word '.repeat(5000);
    const chunks = chunkText(giant, { maxTokens: 300, overlapTokens: 50 });
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.tokenCount).toBeLessThanOrEqual(300);
  });

  it('handles empty input and builds embedding input with context', () => {
    expect(chunkText('')).toEqual([]);
    expect(embeddingInput('USB Guide', { heading: 'Cable', content: 'x' })).toBe('USB Guide > Cable\n\nx');
    expect(estimateTokens('abcd')).toBe(1);
  });
});

describe('docx html → markdown', () => {
  it('keeps headings and list items', () => {
    const md = htmlToMarkdown('<h2>Meta account</h2><p>Open the app &amp; sign in.</p><ul><li>Step <b>one</b></li></ul>');
    expect(md).toContain('## Meta account');
    expect(md).toContain('Open the app & sign in.');
    expect(md).toContain('- Step one');
  });
});

describe('rrf', () => {
  it('ranks ids found by both searches first', () => {
    const merged = rrfMerge([['a', 'b', 'c'], ['c', 'd']]);
    expect(merged[0]!.id).toBe('c');
    expect(merged.map((m) => m.id).sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('builds an OR keyword query from Latin words only', () => {
    expect(keywordQuery('USB connect nahi ho raha')).toBe('usb | connect');
    expect(keywordQuery('यूएसबी काम नहीं कर रहा')).toBeNull();
  });
});

describe('prompt', () => {
  const chunk: RetrievedChunk = { id: '1', documentId: 'd', title: 'USB Guide', heading: 'Cable', content: 'Use the USB-C cable.', similarity: 0.8 };

  it('detects Hindi script', () => {
    expect(detectLang('यूएसबी काम नहीं कर रहा')).toBe('hi');
    expect(detectLang('USB not working')).toBe('en');
    expect(detectLang('USB connect nahi ho raha')).toBe('hinglish');
    expect(detectLang('headset chalu nahi hota')).toBe('hinglish');
    expect(detectLang('Meta account kaise banaye')).toBe('hinglish');
    expect(detectLang('How do I connect the headset to the PC?')).toBe('en');
    expect(detectLang('The Link cable is not detected')).toBe('en');
    expect(notSureMessage('hinglish')).toMatch(/Maaf kijiye/);
    expect(notSureMessage('hi')).toMatch(/Talk to support/);
  });

  it('numbers context passages and puts them in the system prompt', () => {
    expect(buildContext([chunk, chunk])).toContain('[2] USB Guide > Cable');
    const msgs = buildAnswerMessages([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }], 'USB?', [chunk]);
    expect(msgs[0]!.role).toBe('system');
    expect(msgs[0]!.content).toContain('[1] USB Guide > Cable');
    expect(msgs.at(-1)!.content).toMatch(/^USB\?\n\n\(Reply in English/);
    const hinglish = buildAnswerMessages([], 'USB nahi chal raha', [chunk]);
    expect(hinglish.at(-1)!.content).toContain('Reply in Hinglish');
    expect(msgs).toHaveLength(4);
  });
});

describe('small talk', () => {
  it('recognises greetings, thanks and identity questions in en / Hinglish / Hindi', () => {
    expect(detectSmallTalk('Hey how are you?')).toEqual({ intent: 'howAreYou', lang: 'en' });
    expect(detectSmallTalk('hiiii there!!')).toEqual({ intent: 'greeting', lang: 'en' });
    expect(detectSmallTalk('Good morning')).toEqual({ intent: 'greeting', lang: 'en' });
    expect(detectSmallTalk('Who are you?')).toEqual({ intent: 'identity', lang: 'en' });
    expect(detectSmallTalk('ok thanks, it worked 👍')).toEqual({ intent: 'thanks', lang: 'en' });
    expect(detectSmallTalk('namaste ji, aap kaun ho')).toEqual({ intent: 'identity', lang: 'hinglish' });
    expect(detectSmallTalk('नमस्ते')).toEqual({ intent: 'greeting', lang: 'hi' });
    expect(detectSmallTalk('धन्यवाद जी')).toEqual({ intent: 'thanks', lang: 'hi' });
  });

  it('leaves real questions to the document search', () => {
    expect(detectSmallTalk('hi, my USB is not detected')).toBeNull();
    expect(detectSmallTalk('USB connect nahi ho raha')).toBeNull();
    expect(detectSmallTalk('how do I create a Meta account')).toBeNull();
    expect(detectSmallTalk('help with Link cable')).toBeNull();
  });

  it('replies in the matching language', () => {
    expect(smallTalkReply({ intent: 'greeting', lang: 'en' })).toMatch(/HueDesk assistant/);
    expect(smallTalkReply({ intent: 'greeting', lang: 'hi' })).toMatch(/नमस्ते/);
    expect(smallTalkReply({ intent: 'identity', lang: 'hinglish' })).toMatch(/Talk to support/);
  });
});

describe('chat photos', () => {
  it('recognises JPEG and PNG by their bytes, whatever the browser claims', () => {
    expect(sniffImage(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
    expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))).toEqual({ mime: 'image/png', ext: 'png' });
    expect(sniffImage(Buffer.from('<svg onload="alert(1)">'))).toBeNull();
    expect(sniffImage(Buffer.alloc(0))).toBeNull();
  });

  it('adds the photo description to the text the models read', () => {
    expect(withPhoto('Link not working', null)).toBe('Link not working');
    expect(withPhoto('Link not working', 'Error: USB not detected')).toBe('Link not working\n\n[Photo: Error: USB not detected]');
    expect(withPhoto('', 'Error: USB not detected')).toMatch(/only a photo[\s\S]*\[Photo: Error: USB not detected\]/);
  });

  it('keeps the reply language from what was typed, not the English photo description', () => {
    const msgs = buildAnswerMessages([], 'USB connect nahi ho raha', [], 'Dialog says: USB device not recognized');
    const last = msgs[msgs.length - 1]!.content;
    expect(last).toMatch(/\[Photo: Dialog says: USB device not recognized\]/);
    expect(last).toMatch(/Hinglish/);
  });
});
