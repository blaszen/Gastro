// lib/contentFilter.ts
// Keeps GASTRO kitchen-friendly: catches slurs and crude language in names,
// recipes, group names, bios and messages. The same file is copied to
// functions/src/contentFilter.ts so the server enforces what the app checks.
//
// Matching is careful about innocent words ("class", "cocktail", "Scunthorpe"):
// short or ambiguous words only match as whole words; unambiguous slurs match
// anywhere, even with l33t-speak or repeated letters.

// Long, unambiguous slurs: matched anywhere, even split up ("n i g g e r").
const ANYWHERE = [
  "nigger", "nigga", "niglet", "faggot", "sandnigger", "porchmonkey", "jigaboo", "zipperhead",
  "towelhead", "raghead", "wetback", "cocksucker", "motherfucker", "fuck",
];

// Everything else: matched as whole words (plus common endings), so cooking
// words that merely contain them ("cumin", "spicy", "bacon", "Scunthorpe",
// "cocktail", "cock-a-leekie") are never blocked.
const WHOLE_WORDS = [
  // slurs
  "fag", "fagot", "fags", "retard", "retarded", "tranny", "chink", "gook", "spic", "spick", "beaner",
  "kike", "kyke", "coon", "dyke", "shemale", "paki", "heeb", "golliwog", "negroid",
  // crude
  "fuck", "fucker", "fucking", "fucked", "shit", "shitty", "bullshit", "bitch", "bitches", "cunt",
  "dick", "dickhead", "pussy", "asshole", "ass", "arse", "bastard", "whore", "slut", "twat", "wanker",
  "prick", "jizz", "cum", "dildo", "porn", "porno", "nazi", "hitler", "rape", "rapist", "pedo",
  "pedophile", "kys",
  // Spanish / Tagalog (not "puto": a Filipino rice cake)
  "puta", "pendejo", "pendeja", "chinga", "chingada", "verga", "culero", "cabron", "mierda",
  "maricon", "mayate", "putangina", "tangina", "gago", "tarantado", "kantot",
];

const LEET: Record<string, string> = { "0": "o", "1": "i", "!": "i", "3": "e", "4": "a", "@": "a", "5": "s", "$": "s", "7": "t", "8": "b", "+": "t" };

function normalise(text: string) {
  return text
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, "") // drop combining accents
    .replace(/[àáâãäå]/g, "a")
    .replace(/[èéêë]/g, "e")
    .replace(/[ìíîï]/g, "i")
    .replace(/[òóôõö]/g, "o")
    .replace(/[ùúûü]/g, "u")
    .replace(/ñ/g, "n") // coño → cono (no String.normalize: not on every engine)
    .replace(/[01!34@5$78+]/g, (c) => LEET[c] || c);
}

const lettersOnly = (s: string) => s.replace(/[^a-z]/g, "");
const dedupe = (s: string) => s.replace(/(.)\1+/g, "$1"); // fuuuck → fuck

const WORDS = new Set(WHOLE_WORDS.map((w) => lettersOnly(normalise(w))));
// Stretched spellings ("fuuuck", "shiiit") only for words that stay distinctive
// once doubled letters are removed ("ass" → "as" would hit every sentence).
const STRETCHED = new Set([...WORDS].map(dedupe).filter((w) => w.length >= 4));
const ANY = ANYWHERE.map((w) => lettersOnly(normalise(w)));
// Stretched spellings only for slurs with no double letters: "nigger" with its
// doubles removed is "niger", which would block "Nigerian jollof rice".
const ANY_DEDUPED = ANY.map((w) => (dedupe(w) === w ? w : null));
const ENDINGS = ["", "s", "es", "ed", "er", "ers", "ing"];

function badWhole(word: string): string | null {
  for (const end of ENDINGS) {
    if (end && !word.endsWith(end)) continue;
    const stem = end ? word.slice(0, word.length - end.length) : word;
    if (WORDS.has(stem)) return stem;
    if (STRETCHED.has(dedupe(stem))) return dedupe(stem);
  }
  return null;
}

/** Returns the first offending term found, or null when the text is clean. */
export function findBadWord(text: string | null | undefined): string | null {
  if (!text) return null;
  const norm = normalise(String(text));
  // 1) Long slurs anywhere, even split up or stretched.
  const flat = lettersOnly(norm);
  const flatDeduped = dedupe(flat);
  for (let i = 0; i < ANY.length; i++) {
    const d = ANY_DEDUPED[i];
    if (flat.includes(ANY[i]) || (d && flatDeduped.includes(d))) return ANY[i];
  }
  // 2) Whole words.
  for (const w of norm.split(/[^a-z]+/).filter(Boolean)) {
    const hit = badWhole(w);
    if (hit) return hit;
  }
  // 3) Words spelled out with spaces or dots ("s h i t", "c.u.n.t").
  const spelled = norm.match(/(?:\b[a-z]\b[\s.\-_*]*){3,}/g) || [];
  for (const run of spelled) {
    const hit = badWhole(lettersOnly(run));
    if (hit) return hit;
  }
  return null;
}

export const isClean = (text: string | null | undefined) => findBadWord(text) === null;

/** Replaces offending words with asterisks, keeping the rest of the message. */
export function maskBadWords(text: string): string {
  if (!text || isClean(text)) return text;
  return text
    .split(/(\s+)/)
    .map((tok) => (/\s/.test(tok) || isClean(tok) ? tok : tok.charAt(0) + "*".repeat(Math.max(2, tok.length - 1))))
    .join("");
}

export const KITCHEN_FRIENDLY_MESSAGE =
  "Let's keep GASTRO kitchen-friendly. Please remove offensive or crude language and try again.";
