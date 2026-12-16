// Turns an uploaded file into markdown-ish text, keeping headings where the format has them.
import mammoth from 'mammoth';
import { extractText, getDocumentProxy } from 'unpdf';

export const SUPPORTED_MIME: Record<string, string> = {
  'application/pdf': 'pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'text/markdown': 'md',
  'text/x-markdown': 'md',
  'text/plain': 'txt',
};

export function kindFor(mime: string, fileName: string): string | null {
  if (SUPPORTED_MIME[mime]) return SUPPORTED_MIME[mime];
  const ext = fileName.toLowerCase().split('.').pop();
  return ext && ['pdf', 'docx', 'md', 'txt'].includes(ext) ? ext : null;
}

export async function parseToText(buf: Buffer, kind: string): Promise<string> {
  switch (kind) {
    case 'pdf': {
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      const { text } = await extractText(pdf, { mergePages: true });
      return normalize(Array.isArray(text) ? text.join('\n\n') : text);
    }
    case 'docx': {
      const { value: html } = await mammoth.convertToHtml({ buffer: buf });
      return normalize(htmlToMarkdown(html));
    }
    case 'md':
    case 'txt':
      return normalize(buf.toString('utf8'));
    default:
      throw new Error(`Unsupported file type: ${kind}`);
  }
}

/** Just enough HTML → markdown for mammoth output: headings, list items, paragraphs. */
export function htmlToMarkdown(html: string): string {
  return decodeEntities(
    html
      .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, t) => `\n\n${'#'.repeat(Number(n))} ${stripTags(t)}\n\n`)
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, t) => `\n- ${stripTags(t)}`)
      .replace(/<\/(p|ul|ol|table|tr)>/gi, '\n\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  );
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, '').trim();

function decodeEntities(s: string) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalize(s: string) {
  return s.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}
