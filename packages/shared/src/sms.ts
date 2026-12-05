/**
 * SMS text helpers (ADR-0013), used by the API (what is sent and charged) and the web app (the
 * live cost preview), so both count the same way.
 *
 * GSM-7: 160 characters in one SMS, 153 per part when longer. Characters of the GSM extension
 * table (`€ [ ] { } ^ ~ | \` and form feed) take two places. Any character outside GSM-7 turns
 * the whole message into UCS-2: 70 characters, 67 per part. One curly apostrophe would more
 * than double the cost, so text is made GSM-safe before it is counted or sent.
 */

const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXTENSION = '\f^{}\\[~]|€';

const BASIC = new Set(GSM_BASIC);
const EXTENSION = new Set(GSM_EXTENSION);

/** Common characters that phones and word processors insert, and their GSM-7 stand-ins. */
const REPLACEMENTS: Record<string, string> = {
  '‘': "'", // ‘
  '’': "'", // ’
  '‚': "'", // ‚
  '‛': "'", // ‛
  '′': "'", // ′
  '´': "'", // ´
  '`': "'",
  '“': '"', // “
  '”': '"', // ”
  '„': '"', // „
  '″': '"', // ″
  '«': '"', // «
  '»': '"', // »
  '–': '-', // –
  '—': '-', // —
  '‒': '-', // ‒
  '―': '-', // ―
  '−': '-', // −
  '‐': '-', // ‐
  '‑': '-', // ‑
  '…': '...', // …
  ' ': ' ', // no-break space
  ' ': ' ',
  ' ': ' ', // thin space
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
  '\t': ' ',
  '​': '', // zero-width space
  '‌': '',
  '‍': '',
  '﻿': '',
  '•': '-', // •
  '₦': 'N', // ₦: not in GSM-7
};

export const GSM_SINGLE_LIMIT = 160;
export const GSM_PART_LIMIT = 153;
export const UCS2_SINGLE_LIMIT = 70;
export const UCS2_PART_LIMIT = 67;

/** Length of a parent results token (ADR-0014): 16 random bytes in base62. */
export const PARENT_TOKEN_LENGTH = 22;
/** Path prefix of a parent results link: `https://{domain}/r/{token}`. */
export const PARENT_LINK_PATH = '/r/';

export type SmsEncoding = 'GSM7' | 'UCS2';

export interface SegmentCount {
  encoding: SmsEncoding;
  /** Characters as the network counts them (GSM extension characters count 2; UCS-2 counts UTF-16 units). */
  characters: number;
  segments: number;
}

/** Replace curly quotes, dashes, ellipsis, odd spaces and similar with GSM-7 characters. */
export function toGsmSafe(text: string): string {
  let out = '';
  for (const char of text.normalize('NFC')) {
    out += REPLACEMENTS[char] ?? char;
  }
  return out;
}

/** The distinct characters `toGsmSafe` would replace, in order of first appearance. */
export function replacedCharacters(text: string): string[] {
  const seen = new Set<string>();
  for (const char of text.normalize('NFC')) {
    if (char in REPLACEMENTS) seen.add(char);
  }
  return [...seen];
}

/** Whether every character can be sent as GSM-7. */
export function isGsm7(text: string): boolean {
  for (const char of text) {
    if (!BASIC.has(char) && !EXTENSION.has(char)) return false;
  }
  return true;
}

/** Encoding, length and number of SMS parts the network will charge for. Empty text is 0 parts. */
export function countSegments(text: string): SegmentCount {
  if (isGsm7(text)) {
    let characters = 0;
    for (const char of text) characters += EXTENSION.has(char) ? 2 : 1;
    return {
      encoding: 'GSM7',
      characters,
      segments: segmentsFor(characters, GSM_SINGLE_LIMIT, GSM_PART_LIMIT),
    };
  }
  const characters = text.length; // UTF-16 code units: an emoji takes 2.
  return {
    encoding: 'UCS2',
    characters,
    segments: segmentsFor(characters, UCS2_SINGLE_LIMIT, UCS2_PART_LIMIT),
  };
}

function segmentsFor(characters: number, single: number, part: number): number {
  if (characters === 0) return 0;
  return characters <= single ? 1 : Math.ceil(characters / part);
}

export interface SmsTemplateValues {
  firstName: string;
  term: string;
  link: string;
}

/**
 * Fill `{firstName}`, `{term}` and `{link}` in a results template (`sms.resultsTemplate`,
 * `sms.resultsUpdatedTemplate`) and make the result GSM-safe. Unknown placeholders stay as typed.
 */
export function renderSmsTemplate(template: string, values: SmsTemplateValues): string {
  const filled = template.replace(
    /\{(firstName|term|link)\}/g,
    (_, key: keyof SmsTemplateValues) => values[key],
  );
  return toGsmSafe(filled);
}

/** `https://school.example/r/<token>` from the web app origin. */
export function parentLinkUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, '')}${PARENT_LINK_PATH}${token}`;
}
