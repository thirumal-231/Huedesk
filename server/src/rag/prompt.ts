import type { ChatMessage } from '../llm/index.js';
import type { RetrievedChunk } from './retrieve.js';

// 'hinglish' = Hindi written in English letters ("USB connect nahi ho raha").
export type Lang = 'en' | 'hi' | 'hinglish';

// Common Hindi words as people type them in English letters. Words that are also
// English ("me", "to", "the") are left out so English sentences aren't mistaken for Hinglish.
const HINGLISH_WORDS = new Set([
  'nahi', 'nahin', 'nhi', 'hai', 'hain', 'h', 'ho', 'hota', 'hoti', 'raha', 'rahi', 'rahe', 'tha', 'thi',
  'kaise', 'kaisa', 'kya', 'kyu', 'kyun', 'kyon', 'kab', 'kahan', 'kaun', 'kitna', 'mera', 'meri', 'mere',
  'mujhe', 'humko', 'hum', 'aap', 'apna', 'apne', 'karna', 'karo', 'kare', 'karein', 'karen', 'kar', 'karte',
  'karta', 'ko', 'ka', 'ki', 'ke', 'se', 'mein', 'mai', 'main', 'par', 'pe', 'aur', 'bhi', 'abhi', 'gaya',
  'gayi', 'gaye', 'chahiye', 'batao', 'bataiye', 'bata', 'dikh', 'dikha', 'chal', 'chalu', 'band', 'wala',
  'wali', 'ji', 'haan', 'nai', 'kuch', 'sab', 'kaam', 'kese', 'krna', 'kro', 'hua', 'hui', 'jab', 'tab',
]);

/** Devanagari script → 'hi'; mostly-Hindi words in Latin letters → 'hinglish'; otherwise 'en'. */
export function detectLang(text: string): Lang {
  const deva = (text.match(/[ऀ-ॿ]/g) ?? []).length;
  const letters = (text.match(/\p{L}/gu) ?? []).length;
  if (letters && deva / letters > 0.3) return 'hi';

  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const hits = words.filter((w) => HINGLISH_WORDS.has(w)).length;
  // Two Hindi words, or a quarter of the message, is enough ("USB nahi chal raha" → 2 of 4).
  return hits >= 2 || (words.length > 0 && hits / words.length >= 0.25) ? 'hinglish' : 'en';
}

// Added to the end of the user's message: small models follow the last instruction they read
// much more reliably than a rule buried in the system prompt.
// The same format rule goes in every language, because translating made the model drop steps.
const FORMAT = 'Use numbered steps (1., 2., 3.) and include every relevant step from the passages, without adding steps of your own.';
const KEEP_NAMES = 'Keep the names Color Ideas VR, Meta Quest, Quest Link, Link, USB, Quick Settings, Allow and Launch exactly as written in English letters; never translate them.';
const LANGUAGE_INSTRUCTION: Record<Lang, string> = {
  en: `Reply in English. ${FORMAT}`,
  hi: `Reply in Hindi, written in Devanagari script. ${FORMAT} ${KEEP_NAMES}`,
  hinglish:
    'Reply in Hinglish: Hindi sentences written in English (Latin) letters, NOT Devanagari and NOT plain English. ' +
    `Example style: "1. USB-C cable ko PC ke USB 3.0 port mein lagayein." ${FORMAT} ${KEEP_NAMES}`,
};

export const SYSTEM_PROMPT = `You are the support assistant for Novac's Color Ideas VR app, used by paint-store staff across India to show customers paint colors in virtual reality on Meta Quest headsets.

Rules:
- Answer ONLY from the numbered context passages below. If they don't cover the question, say you're not sure and suggest tapping "Talk to support". Never invent steps, settings, menu names or phone numbers.
- Store staff are not technical. Give short, numbered steps, one action per step. Mention what they should see on screen after a step when the context says so.
- Cite the passages you used like [1] or [2] at the end of the relevant step.
- Reply in the same language and script the user wrote in: English → English; Hindi in Devanagari → Hindi in Devanagari; Hindi in Latin letters (Hinglish) → Hinglish. Keep product and button names (Link, USB, Meta Quest, Settings) in English.
- If the problem might need hardware replacement or the steps didn't help, suggest talking to support.
- If the user attached a photo, you get a description of it in [Photo: ...]. Use it to understand the problem (for example the exact error text), but still answer only from the passages.
- Be polite and brief. No greetings or sign-offs beyond one short line.`;

/** The user's text plus what their photo shows, as one message the text-only models can read. */
export function withPhoto(text: string, photo?: string | null): string {
  if (!photo) return text;
  return `${text || '(The user sent only a photo.)'}\n\n[Photo: ${photo}]`;
}

export function buildContext(chunks: RetrievedChunk[]): string {
  return chunks
    .map((c, i) => `[${i + 1}] ${c.title}${c.heading ? ` > ${c.heading}` : ''}\n${c.content}`)
    .join('\n\n---\n\n');
}

export function buildAnswerMessages(
  history: { role: 'user' | 'assistant'; content: string }[],
  question: string,
  chunks: RetrievedChunk[],
  photo?: string | null, // what the attached photo shows, from describeImage()
): ChatMessage[] {
  return [
    { role: 'system', content: `${SYSTEM_PROMPT}\n\nContext passages:\n\n${buildContext(chunks)}` },
    ...history.slice(-6),
    // language is decided from what the user typed, not the (English) photo description
    { role: 'user', content: `${withPhoto(question, photo)}\n\n(${LANGUAGE_INSTRUCTION[detectLang(question)]})` },
  ];
}

/** Turns a follow-up ("still not working") into a standalone search query. */
export function buildRewriteMessages(
  history: { role: 'user' | 'assistant'; content: string }[],
  question: string,
  photo?: string | null,
): ChatMessage[] {
  const transcript = history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 600)}`)
    .join('\n');
  return [
    {
      role: 'system',
      content:
        'Rewrite the user\'s last message as one standalone English search query about the Color Ideas VR app or Meta Quest headset, using the conversation for missing details. Output only the query, nothing else.',
    },
    { role: 'user', content: `Conversation:\n${transcript || '(none)'}\n\nLast message: ${withPhoto(question, photo)}` },
  ];
}

export function notSureMessage(lang: Lang): string {
  const messages: Record<Lang, string> = {
    en: 'Sorry, I don\'t have a reliable answer for this yet. Please tap "Talk to support" and our team will help you.',
    hi: 'माफ़ कीजिए, इस सवाल का पक्का जवाब मेरे पास नहीं है। कृपया "Talk to support" दबाएँ, हमारी टीम आपकी मदद करेगी।',
    hinglish: 'Maaf kijiye, is sawaal ka pakka jawab mere paas abhi nahi hai. Kripya "Talk to support" dabayein, hamari team aapki madad karegi.',
  };
  return messages[lang];
}
