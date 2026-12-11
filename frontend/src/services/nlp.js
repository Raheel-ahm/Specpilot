// Client-side stand-in for the NLP engine (7.4) until the FastAPI service is ready.
// Mirrors the real pipeline: sentence split -> vague words -> TF-IDF cosine duplicates
// -> FR/NFR classification -> IEEE 830 style rewrite.

export const VAGUE_WORDS = [
  'fast', 'quick', 'user friendly', 'user-friendly', 'easy', 'simple', 'efficient', 'secure',
  'flexible', 'robust', 'reliable', 'most of the time', 'as soon as possible', 'adequate',
  'appropriate', 'several', 'some', 'many', 'etc', 'and/or', 'should', 'may', 'might',
  'normally', 'usually', 'good', 'better', 'best', 'large', 'small', 'modern', 'intuitive',
];

const NFR_HINTS = [
  'fast', 'performance', 'secure', 'security', 'available', 'availability', 'reliable', 'user friendly',
  'usable', 'usability', 'scalable', 'response time', 'encrypt', 'uptime', 'maintain', 'portable',
];

const STOP = new Set('the a an and or of to be is are by for in on at that this with can will must shall should using'.split(' '));

export function splitSentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+(?=[A-Z])/)
    .map((s) => s.trim())
    .filter((s) => s.split(' ').length >= 4);
}

export function findVague(sentence) {
  const lower = sentence.toLowerCase();
  return VAGUE_WORDS.filter((w) => new RegExp(`\\b${w.replace('/', '\\/')}\\b`).test(lower));
}

const tokens = (s) =>
  s.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t && !STOP.has(t));

function tfidfVectors(sentences) {
  const docs = sentences.map(tokens);
  const df = {};
  docs.forEach((d) => new Set(d).forEach((t) => (df[t] = (df[t] || 0) + 1)));
  const N = docs.length;
  return docs.map((d) => {
    const v = {};
    d.forEach((t) => (v[t] = (v[t] || 0) + 1));
    Object.keys(v).forEach((t) => (v[t] = (v[t] / d.length) * (Math.log((N + 1) / (df[t] + 1)) + 1)));
    return v;
  });
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const k in a) {
    na += a[k] * a[k];
    if (b[k]) dot += a[k] * b[k];
  }
  for (const k in b) nb += b[k] * b[k];
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export function classify(sentence) {
  const lower = sentence.toLowerCase();
  return NFR_HINTS.some((h) => lower.includes(h)) ? 'NFR' : 'FR';
}

const MODAL = '(?:should|must|will|can|may|shall)';

export function rewrite(sentence, vague) {
  let s = sentence.replace(/[.!?]+$/, '');
  let out;
  const sys = s.match(new RegExp(`^(?:the\\s+)?(?:system|application|app)\\s+${MODAL}\\s+(.*)$`, 'i'));
  const actor = s.match(new RegExp(`^([A-Za-z]+(?:\\s[A-Za-z]+)?)\\s+${MODAL}\\s+(?:be able to\\s+)?(.*)$`, 'i'));
  if (sys) out = `The system shall ${sys[1]}`;
  else if (actor) out = `The system shall allow ${actor[1].toLowerCase()} to ${actor[2]}`;
  else out = `The system shall ${s.charAt(0).toLowerCase()}${s.slice(1)}`;
  vague
    .filter((w) => !['should', 'may', 'might'].includes(w))
    .forEach((w) => {
      out = out.replace(new RegExp(`\\b${w}\\b`, 'i'), `${w} [measurable criterion]`);
    });
  return out + '.';
}

export function analyze(text, threshold = 0.6) {
  const sentences = splitSentences(text);
  const vecs = tfidfVectors(sentences);
  const duplicates = [];
  const dupOf = {};
  for (let i = 0; i < sentences.length; i++) {
    for (let j = i + 1; j < sentences.length; j++) {
      const score = cosine(vecs[i], vecs[j]);
      if (score >= threshold) {
        duplicates.push({ a: i, b: j, score });
        if (dupOf[j] === undefined) dupOf[j] = i;
      }
    }
  }
  const items = sentences.map((s, i) => {
    const vague = findVague(s);
    return {
      index: i,
      text: s,
      vague,
      type: classify(s),
      duplicateOf: dupOf[i],
      refined: rewrite(s, vague),
    };
  });
  return { sentences: items, duplicates };
}
