// Arabic (MSA) G2P pipeline matching oddadmix/Nabra-82M-Demo & oddadmix/nabra-tts.
// Uses espeak-ng 1.52 compiled to WASM (src/vendor/espeak-ng-ar.mjs) with exact
// misaki / phonemizer punctuation preservation & phoneme cleanup.
import { NABRA_VOCAB } from './vocab';

export const MAX_ARABIC_PHONEMES = 510;
const CHUNK_SIZE = 380;

const ARABIC_PHONEME_FIXUPS: Record<string, string> = {
  '\u032A': '', // combining bridge below (dental)
  'ˤ': '', // pharyngealization marker
  '[': '',
  ']': '',
  '{': '',
  '}': '',
};

const SYLLABLE_DOT = /(?<=\S)\.(?=\S)/g;
const LATIN_RUN = /[A-Za-z]+/g;
const CITATION = /\[[^\]]*\]/g;
const WS = /\s+/g;
const TASHKEEL = /[\u064B-\u0652\u0670]/g;
const ARABIC_LETTER = /[\u0621-\u064A]/g;

// Punctuation preservation matching python phonemizer.punctuation.Punctuation
const DEFAULT_MARKS = ';:,.!?¡¿—…"«»“”(){}[]،؛؟';
const escapeClass = (s: string) => s.replace(/[\\\]\[^-]/g, '\\$&');
const MARKS_RE = new RegExp(`(\\s*[${escapeClass(DEFAULT_MARKS)}]+\\s*)+`, 'gu');

// Map Arabic punctuation to Kokoro-known Latin punctuation before phonemizing
function normalizeArabicPunctuation(text: string): string {
  return text
    .replace(/،/g, ',')
    .replace(/؛/g, ';')
    .replace(/؟/g, '?');
}

type MarkPosition = 'B' | 'E' | 'I' | 'A';
interface MarkIndex {
  index: number;
  mark: string;
  position: MarkPosition;
}

function preserveLine(line: string, num: number): [string[], MarkIndex[]] {
  const matches = [...line.matchAll(MARKS_RE)];
  if (matches.length === 0) return [[line], []];
  if (matches.length === 1 && matches[0][0] === line) {
    return [[], [{ index: num, mark: line, position: 'A' }]];
  }

  const marks: MarkIndex[] = matches.map((m, i) => {
    let position: MarkPosition = 'I';
    if (i === 0 && line.startsWith(m[0])) position = 'B';
    else if (i === matches.length - 1 && line.endsWith(m[0])) position = 'E';
    return { index: num, mark: m[0], position };
  });

  const preserved: string[] = [];
  let rest = line;
  for (const mark of marks) {
    const split = rest.split(mark.mark);
    preserved.push(split[0]);
    rest = split.slice(1).join(mark.mark);
  }
  return [[...preserved, rest], marks];
}

function preserve(lines: string[]): [string[], MarkIndex[]] {
  const text: string[] = [];
  const marks: MarkIndex[] = [];
  lines.forEach((line, num) => {
    const [l, m] = preserveLine(line, num);
    text.push(...l);
    marks.push(...m);
  });
  return [text.filter(Boolean), marks];
}

function restore(textIn: string[], marksIn: MarkIndex[]): string[] {
  const sep = ' ';
  let text = [...textIn];
  let marks = [...marksIn];
  const out: string[] = [];
  let pos = 0;

  while (text.length || marks.length) {
    if (!marks.length) {
      for (let line of text) {
        if (!line.endsWith(sep)) line += sep;
        out.push(line);
      }
      text = [];
    } else if (!text.length) {
      out.push(marks.map((m) => m.mark).join(''));
      marks = [];
    } else {
      const current = marks[0];
      if (current.index === pos) {
        const mark = current.mark;
        marks = marks.slice(1);
        if (text[0].endsWith(sep)) text[0] = text[0].slice(0, -sep.length);
        if (current.position === 'B') {
          text[0] = mark + text[0];
        } else if (current.position === 'E') {
          out.push(text[0] + mark + (mark.endsWith(sep) ? '' : sep));
          text = text.slice(1);
          pos += 1;
        } else if (current.position === 'A') {
          out.push(mark + (mark.endsWith(sep) ? '' : sep));
          pos += 1;
        } else if (text.length === 1) {
          text[0] = text[0] + mark;
        } else {
          const first = text[0];
          text = text.slice(1);
          text[0] = first + mark + text[0];
        }
      } else {
        out.push(text[0]);
        text = text.slice(1);
        pos += 1;
      }
    }
  }
  return out;
}

interface EspeakModule {
  ccall(name: string, ret: 'number' | 'string', argTypes: string[], args: unknown[]): unknown;
}

// IPA output (0x02) | tie char flag (bit 7) | U+0361 tie char in bits 8+
const PHONEME_MODE = 0x02 | (1 << 7) | (0x0361 << 8);

const E2M: [string, string][] = Object.entries({
  'a^ɪ': 'I',
  'a^ʊ': 'W',
  'd^z': 'ʣ',
  'd^ʒ': 'ʤ',
  'e^ɪ': 'A',
  'o^ʊ': 'O',
  'ə^ʊ': 'Q',
  's^s': 'S',
  't^s': 'ʦ',
  't^ʃ': 'ʧ',
  'ɔ^ɪ': 'Y',
}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

let espeakPromise: Promise<EspeakModule> | null = null;

async function loadEspeak(): Promise<EspeakModule> {
  if (!espeakPromise) {
    espeakPromise = import('../vendor/espeak-ng-ar.mjs').then(async ({ default: createEspeak }) => {
      const mod = (await createEspeak()) as EspeakModule;
      const rc = mod.ccall('nabra_init', 'number', ['string', 'string'], ['/espeak-ng-data', 'ar']);
      if (rc !== 0) {
        espeakPromise = null;
        throw new Error(`espeak-ng Arabic init failed (code ${String(rc)})`);
      }
      return mod;
    });
  }
  return espeakPromise;
}

export async function initArabicEspeak(): Promise<void> {
  await loadEspeak();
}

const replaceAll = (s: string, a: string, b: string) => s.split(a).join(b);

function postprocessLine(line: string): string {
  let out = replaceAll(line.trim().replace(/\n/g, ' '), '  ', ' ');
  out = out.replace(/_+/g, '_').replace(/_ /g, ' ');
  out = out.replace(/\(.+?\)/g, '');
  if (!out) return '';
  let result = '';
  for (const word of out.split(' ')) {
    result += replaceAll(word.trim(), '͡', '^') + ' ';
  }
  return result;
}

export function isDiacritized(text: string, minRatio = 0.2): boolean {
  const letters = text.match(ARABIC_LETTER)?.length ?? 0;
  const marks = text.match(TASHKEEL)?.length ?? 0;
  return letters > 0 && marks / letters >= minRatio;
}

export function normalizeArabicText(text: string): string {
  return text.replace(CITATION, ' ').replace(LATIN_RUN, ' ').replace(WS, ' ').trim();
}

export function cleanArabicPhonemes(ps: string): string {
  let out = ps.replace(SYLLABLE_DOT, '');
  for (const [from, to] of Object.entries(ARABIC_PHONEME_FIXUPS)) {
    out = out.split(from).join(to);
  }
  return out;
}

export async function phonemizeArabic(rawText: string): Promise<string> {
  const mod = await loadEspeak();
  let text = normalizeArabicPunctuation(rawText);
  text = text.replace(/«/g, '“').replace(/»/g, '”');
  text = text.replace(/\(/g, '«').replace(/\)/g, '»');

  const [chunks, marks] = preserve([text]);
  const phonemized = chunks.map((chunk) => {
    const raw = mod.ccall(
      'nabra_text_to_phonemes',
      'string',
      ['string', 'number'],
      [chunk, PHONEME_MODE]
    );
    return postprocessLine(typeof raw === 'string' ? raw : '');
  });

  const restored = restore(phonemized, marks);
  if (!restored.length) return '';

  let ps = restored[0].trim();
  for (const [a, b] of E2M) ps = replaceAll(ps, a, b);
  ps = replaceAll(ps, '^', '');
  ps = replaceAll(ps, '-', '');
  ps = ps.replace(/«/g, '(').replace(/»/g, ')');
  return cleanArabicPhonemes(ps);
}

export function tokenizeArabicPhonemes(phonemes: string): number[] {
  const ids: number[] = [0];
  for (const ch of phonemes) {
    const id = NABRA_VOCAB[ch];
    if (id !== undefined) ids.push(id);
  }
  ids.push(0);
  return ids;
}

const cpLength = (s: string) => Array.from(s).length;

export function splitArabicText(text: string): string[] {
  const out: string[] = [];
  for (const graphemes of text.trim().split(/\n+/)) {
    if (!graphemes.trim()) continue;
    const sentences = graphemes.split(/([.!?؟]+)/);
    const chunks: string[] = [];
    let current = '';
    for (let i = 0; i < sentences.length; i += 2) {
      let sentence = sentences[i];
      if (i + 1 < sentences.length) sentence += sentences[i + 1];
      if (cpLength(current) + cpLength(sentence) <= CHUNK_SIZE) {
        current += sentence;
      } else {
        if (current) chunks.push(current.trim());
        current = sentence;
      }
    }
    if (current) chunks.push(current.trim());
    if (!chunks.length) {
      const cps = Array.from(graphemes);
      for (let i = 0; i < cps.length; i += CHUNK_SIZE) {
        chunks.push(cps.slice(i, i + CHUNK_SIZE).join(''));
      }
    }
    out.push(...chunks.filter((c) => c.trim()));
  }
  return out;
}

export interface ArabicChunk {
  graphemes: string;
  phonemes: string;
  inputIds: number[];
  styleIndex: number;
}

export async function prepareArabicChunks(
  text: string,
  normalize = true
): Promise<ArabicChunk[]> {
  const chunks: ArabicChunk[] = [];
  for (let graphemes of splitArabicText(text)) {
    if (normalize) {
      graphemes = normalizeArabicText(graphemes);
    }
    if (!graphemes) continue;
    let cps = Array.from(await phonemizeArabic(graphemes));
    if (!cps.length) continue;
    if (cps.length > MAX_ARABIC_PHONEMES) {
      cps = cps.slice(0, MAX_ARABIC_PHONEMES);
    }
    const phonemes = cps.join('');
    chunks.push({
      graphemes,
      phonemes,
      inputIds: tokenizeArabicPhonemes(phonemes),
      styleIndex: Math.max(0, cps.length - 1),
    });
  }
  return chunks;
}
