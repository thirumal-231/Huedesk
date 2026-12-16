// Greetings and other small talk ("hi", "thanks", "who are you?") get a fixed, friendly reply.
// They skip the document search: there is nothing to look up, and they shouldn't land in
// the admin's "unanswered questions" list.

export type SmallTalkIntent = 'identity' | 'howAreYou' | 'thanks' | 'bye' | 'greeting';
// 'hinglish' = Hindi written in Latin letters ("aap kaun ho").
export type SmallTalkLang = 'en' | 'hi' | 'hinglish';
export type SmallTalk = { intent: SmallTalkIntent; lang: SmallTalkLang };

// Each group: which intent the phrases mean, and which language they are in.
// Phrases are written already normalized (lowercase, no punctuation; see normalize()).
const PHRASES: { intent: SmallTalkIntent; lang: SmallTalkLang; phrases: string[] }[] = [
  {
    intent: 'identity',
    lang: 'en',
    phrases: [
      'who are you', 'what are you', 'what can you do', 'what do you do', 'how can you help',
      'how can you help me', 'can you help me', 'can you help', 'help me', 'i need help', 'help',
      'are you a bot', 'are you human', 'are you a human', 'what is this', 'what is this app',
    ],
  },
  {
    intent: 'identity',
    lang: 'hinglish',
    phrases: [
      'aap kaun ho', 'aap kaun hai', 'aap kaun hain', 'tum kaun ho', 'kaun ho', 'aap kya kar sakte ho',
      'aap kya kar sakte hain', 'madad', 'madad chahiye', 'madad karo', 'help chahiye', 'help karo',
    ],
  },
  { intent: 'identity', lang: 'hi', phrases: ['आप कौन हैं', 'आप कौन हो', 'तुम कौन हो', 'मदद', 'मदद चाहिए', 'मदद करो', 'मदद कीजिए'] },
  {
    intent: 'howAreYou',
    lang: 'en',
    phrases: [
      'how are you', 'how are you doing', 'how r u', 'how are u', 'how r you', 'how is it going',
      'hows it going', 'how do you do', 'whats up', 'wassup', 'sup',
    ],
  },
  {
    intent: 'howAreYou',
    lang: 'hinglish',
    phrases: ['kaise ho', 'aap kaise ho', 'kaise hain', 'aap kaise hain', 'kya haal hai', 'kaisa hai', 'kya chal raha hai'],
  },
  { intent: 'howAreYou', lang: 'hi', phrases: ['आप कैसे हैं', 'कैसे हो', 'कैसे हैं', 'क्या हाल है'] },
  {
    intent: 'thanks',
    lang: 'en',
    phrases: [
      'thanks', 'thank you', 'thankyou', 'thanks a lot', 'thank you so much', 'thx', 'ty', 'tq',
      'it worked', 'that worked', 'it works', 'working now', 'its working now', 'solved', 'great',
      'awesome', 'perfect', 'nice', 'cool', 'got it',
    ],
  },
  { intent: 'thanks', lang: 'hinglish', phrases: ['dhanyavad', 'dhanyawad', 'shukriya', 'ho gaya', 'chal gaya'] },
  { intent: 'thanks', lang: 'hi', phrases: ['धन्यवाद', 'शुक्रिया', 'हो गया', 'चल गया'] },
  { intent: 'bye', lang: 'en', phrases: ['bye', 'bye bye', 'goodbye', 'good bye', 'see you', 'see ya', 'good night', 'gn'] },
  { intent: 'bye', lang: 'hinglish', phrases: ['alvida', 'phir milenge'] },
  { intent: 'bye', lang: 'hi', phrases: ['अलविदा', 'फिर मिलेंगे'] },
  {
    intent: 'greeting',
    lang: 'en',
    phrases: [
      'hi', 'hii', 'hello', 'helo', 'hey', 'heya', 'hey there', 'hola', 'yo', 'greetings',
      'good morning', 'good afternoon', 'good evening', 'gm',
    ],
  },
  { intent: 'greeting', lang: 'hinglish', phrases: ['namaste', 'namaskar', 'ram ram'] },
  { intent: 'greeting', lang: 'hi', phrases: ['नमस्ते', 'नमस्कार', 'हाय', 'हेलो', 'राम राम'] },
];

// Words that may sit around small talk without changing its meaning ("hi there", "thanks ji").
// Anything left over after removing phrases and fillers means it's a real question.
const FILLERS = [
  'there', 'bot', 'assistant', 'huedesk', 'novac', 'ji', 'sir', 'madam', 'mam', 'maam', 'bhai', 'bro',
  'friend', 'dear', 'ok', 'okay', 'oh', 'so', 'very', 'much', 'a', 'lot', 'again', 'please', 'pls', 'plz',
  'team', 'all', 'everyone', 'and', 'it', 'now', 'जी', 'ठीक', 'है', 'बहुत',
];

// Checked in this order when a message has more than one ("hi, thanks!" → thanks).
const PRIORITY: SmallTalkIntent[] = ['identity', 'howAreYou', 'thanks', 'bye', 'greeting'];

// Longest phrases first, so "thank you so much" is removed before "thank you" gets a chance.
const ALL = PHRASES.flatMap((g) => g.phrases.map((p) => ({ phrase: p, intent: g.intent, lang: g.lang }))).sort(
  (a, b) => b.phrase.length - a.phrase.length,
);

/** Lowercase, drop apostrophes, turn punctuation/emoji into spaces, squash "hiiii" → "hi". */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ') // \p{M} keeps Devanagari vowel signs attached to their letters
    .replace(/([a-z])\1{2,}/g, '$1') // 3+ of the same Latin letter → 1
    .trim();
}

/** Removes every whole-word occurrence of `phrase`; returns the new text and whether it was found. */
function cut(text: string, phrase: string): [string, boolean] {
  const needle = ` ${phrase} `;
  if (!text.includes(needle)) return [text, false];
  while (text.includes(needle)) text = text.split(needle).join(' ');
  return [text, true];
}

/** Returns the small-talk intent if the WHOLE message is small talk, otherwise null. */
export function detectSmallTalk(text: string): SmallTalk | null {
  const norm = normalize(text);
  if (!norm || norm.split(' ').length > 10) return null;

  let rest = ` ${norm} `; // padded so every word has a space on both sides
  const intents = new Set<SmallTalkIntent>();
  let hinglish = false;
  for (const { phrase, intent, lang } of ALL) {
    let found: boolean;
    [rest, found] = cut(rest, phrase);
    if (found) {
      intents.add(intent);
      if (lang === 'hinglish') hinglish = true;
    }
  }
  if (intents.size === 0) return null;
  for (const f of FILLERS) [rest] = cut(rest, f);
  if (rest.trim()) return null; // something else was asked, e.g. "hi, my USB isn't detected"

  const intent = PRIORITY.find((i) => intents.has(i))!; // `!`: we know the set isn't empty
  const lang: SmallTalkLang = /[ऀ-ॿ]/.test(text) ? 'hi' : hinglish ? 'hinglish' : 'en';
  return { intent, lang };
}

// What the assistant can help with, shown in greeting and "who are you" replies.
const HELP_WITH: Record<SmallTalkLang, string> = {
  en: `I can help you with things like:
- Connecting the Meta Quest headset to the PC (Link cable, USB, Air Link)
- Signing in to, or creating, a Meta account
- Installing, opening and using the Color Ideas VR app
- Headset problems such as a black screen, tracking or controllers

Just tell me what's going wrong. If I can't fix it, tap **Talk to support** and our team will help you.`,
  hinglish: `Main in cheezon mein madad kar sakta hoon:
- Meta Quest headset ko PC se connect karna (Link cable, USB, Air Link)
- Meta account mein sign in karna ya naya account banana
- Color Ideas VR app install karna, kholna aur use karna
- Headset ki dikkatein jaise black screen, tracking ya controllers

Bas batayein kya problem hai. Agar main solve na kar paun, to **Talk to support** dabayein, hamari team madad karegi.`,
  hi: `मैं इन चीज़ों में मदद कर सकता हूँ:
- Meta Quest headset को PC से जोड़ना (Link cable, USB, Air Link)
- Meta account में sign in करना या नया account बनाना
- Color Ideas VR app install करना, खोलना और इस्तेमाल करना
- Headset की दिक्कतें जैसे black screen, tracking या controllers

बस बताइए क्या समस्या है। अगर मैं हल न कर पाऊँ, तो **Talk to support** दबाइए, हमारी टीम मदद करेगी।`,
};

const REPLIES: Record<SmallTalkIntent, Record<SmallTalkLang, string>> = {
  greeting: {
    en: `Hi! 👋 I'm the HueDesk assistant, here to help you with Novac's Color Ideas VR app.\n\n${HELP_WITH.en}`,
    hinglish: `Namaste! 👋 Main HueDesk assistant hoon, Novac ke Color Ideas VR app mein aapki madad ke liye.\n\n${HELP_WITH.hinglish}`,
    hi: `नमस्ते! 👋 मैं HueDesk assistant हूँ, Novac के Color Ideas VR app में आपकी मदद के लिए।\n\n${HELP_WITH.hi}`,
  },
  identity: {
    en: `I'm the HueDesk assistant, Novac's support helper for the Color Ideas VR app. I answer from Novac's own troubleshooting guides.\n\n${HELP_WITH.en}`,
    hinglish: `Main HueDesk assistant hoon, Color Ideas VR app ke liye Novac ka support helper. Main Novac ki troubleshooting guides se jawab deta hoon.\n\n${HELP_WITH.hinglish}`,
    hi: `मैं HueDesk assistant हूँ, Color Ideas VR app के लिए Novac का support helper। मैं Novac की troubleshooting guides से जवाब देता हूँ।\n\n${HELP_WITH.hi}`,
  },
  howAreYou: {
    en: "I'm doing well, thanks for asking! 😊 I'm here to help with the Color Ideas VR app and your Meta Quest headset. What can I help you with today?",
    hinglish: 'Main badhiya hoon, poochne ke liye shukriya! 😊 Main Color Ideas VR app aur aapke Meta Quest headset mein madad ke liye hoon. Aaj kya madad karoon?',
    hi: 'मैं बढ़िया हूँ, पूछने के लिए शुक्रिया! 😊 मैं Color Ideas VR app और आपके Meta Quest headset में मदद के लिए हूँ। आज क्या मदद करूँ?',
  },
  thanks: {
    en: "You're welcome! 🙌 If anything else goes wrong with the headset or the app, just ask here.",
    hinglish: 'Koi baat nahi! 🙌 Headset ya app mein aur koi dikkat ho to yahin poochiye.',
    hi: 'कोई बात नहीं! 🙌 Headset या app में और कोई दिक्कत हो तो यहीं पूछिए।',
  },
  bye: {
    en: 'Bye! 👋 Come back anytime you need help with Color Ideas VR.',
    hinglish: 'Bye! 👋 Color Ideas VR mein kabhi bhi madad chahiye ho to wapas aaiye.',
    hi: 'फिर मिलेंगे! 👋 Color Ideas VR में कभी भी मदद चाहिए तो वापस आइए।',
  },
};

export function smallTalkReply({ intent, lang }: SmallTalk): string {
  return REPLIES[intent][lang];
}
