// Ranked symbol search over mathsym.json. No dependencies; used by the Obsidian plugin and the CLI.
//
// Every row has names from four kinds of source, weighted by how much they are trusted:
//   command name without backslash ("bot")  1.0    official names (Unicode, W3C, unicode-math)  1.0
//   LLM names (with a field)                 0.85   Wikipedia/Wikidata names                       0.7
// Score of one name for query q (tokens t1..tn, "compact" = lowercase, letters/digits only):
//   100  compact(q) == compact(name)                 "uptack" == "up tack", "forall" == "for all"
//    85  compact(name) starts with compact(q)         as-you-type: "emptys" -> "empty set"
//  ≤70  every token matches a word of the name: exact word 1, word prefix 0.85 ("absurd" -> "absurdity"),
//        typo of a word 0.7 (query words of >= 5 letters that match nothing: edit distance 1, 2 from
//        8 letters, swaps count 1, also against word prefixes while typing: "caligraphic" -> calligraphic),
//        word of the name's field 0.6, word of any field of the row 0.5 ("perpendicular geometry"),
//        substring of the name 0.4 (tokens >= 4 chars only); score = 70 * mean.
//        A token matching nothing -> the name does not match.
//   minus 3 per name word beyond the query's words (max 15): "not" beats "not sign" beats "not equal to";
//   minus 1 per position in the official name list (max 6): position 0 is the symbol's own name
//     (unicode-math short name, Unicode name); later ones are descriptions from other sources;
//   times the source weight.
// Row score = best name score
//   + agreement: for each OTHER source kind (cmd/official/LLM/wiki), 5% of its best name scoring >= 50
//     whose text differs from the winning name. Counted per kind, so one verbose source (W3C's
//     "intersection operator", "intersection of classes" on ⋂) counts once; \not's command "not" and LLM
//     "not" are the same text and count once; ∘'s Wikipedia "composition of functions" backs its LLM
//     "composition", which ∙ lacks.
//   + popularity, up to 3: log2(1 + LLM + Wikipedia names) / 2. External names only: the count of
//     official names measures Unicode/W3C verbosity, not use (it ranked ⊣ above ⊢ for "turnstile").
// Mid-word substrings of short tokens never match: that was the noise in "iff" (difference) and "not" (knot).

const compact = s => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
const words = s => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const W = { cmd: 1.0, official: 1.0, llm: 0.85, wiki: 0.7 };

// optimal string alignment distance (adjacent swaps count 1), stops early above max
function osa(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = [], p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let lo = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
      c.push(v); lo = Math.min(lo, v);
    }
    if (lo > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}

// words the query token probably meant, if it matches no word exactly or as a prefix
function typoWords(vocab, t) {
  if (t.length < 5) return null;
  for (const w of vocab) if (w.startsWith(t)) return null;
  const max = t.length >= 8 ? 2 : 1, hits = new Set();
  for (const w of vocab)
    if (osa(t, w, max) <= max || (w.length > t.length && osa(t, w.slice(0, t.length), 1) <= 1)) hits.add(w);
  return hits.size ? hits : null;
}

export function buildIndex(rows) {
  const index = rows.map(r => {
    const names = [];
    const add = (text, src, field, pos) => {
      const ws = words(text);
      if (ws.length) names.push({ text, src, c: compact(text), ws, fws: field ? words(field) : [], pos });
    };
    r.cmds.forEach(c => add(c.replace(/^\\/, ''), 'cmd', null, 0));
    r.names.forEach((n, i) => add(n, 'official', null, i));
    (r.llm || []).forEach(a => add(a.name, 'llm', a.field, 0));
    (r.wiki || []).forEach(n => add(n, 'wiki', null, 0));
    const prior = Math.min(3, Math.log2(1 + (r.llm || []).length + (r.wiki || []).length) / 2);
    const rowFields = [...new Set(names.flatMap(n => n.fws))];
    return { row: r, names, prior, rowFields };
  });
  index.vocab = [...new Set(index.flatMap(e => e.names.flatMap(n => n.ws)))];
  return index;
}

function scoreName(n, qc, qt, rowFields, typos) {
  let s;
  if (n.c === qc) s = 100;
  else if (qc.length >= 2 && n.c.startsWith(qc)) s = 85;
  else {
    let sum = 0;
    for (const t of qt) {
      let c = 0;
      if (n.ws.includes(t)) c = 1;
      else if (t.length >= 2 && n.ws.some(w => w.startsWith(t))) c = 0.85;
      else if (typos[t] && n.ws.some(w => typos[t].has(w))) c = 0.7;
      else if (t.length >= 3 && n.fws.some(w => w.startsWith(t))) c = 0.6;
      else if (t.length >= 3 && qt.length > 1 && rowFields.some(w => w.startsWith(t))) c = 0.5;
      else if (t.length >= 4 && n.c.includes(t)) c = 0.4;
      if (!c) return 0;
      sum += c;
    }
    s = 70 * sum / qt.length;
  }
  s -= Math.min(15, 3 * Math.max(0, n.ws.length - qt.length));
  if (n.src === 'official') s -= Math.min(6, n.pos);
  return s * W[n.src];
}

// returns [{row, cmd, score, match, src}] best first.
// cmd = the command to insert: the matched command when the query hit a command name ("hbar" on ℏ gives
// \hbar, not ℏ's first command \hslash), else the row's first command. Results inserting the same cmd
// are collapsed to the best one (■ and ▪ both insert \blacksquare).
// distinct(row, cmd): optional, the row's other commands that look different from cmd (∅: \emptyset and
// \varnothing); each is listed as its own result right after cmd. Without it only cmd is listed.
export function search(index, query, limit = 50, distinct = null) {
  const q = query.trim().replace(/^\\/, '');
  const qc = compact(q), qt = words(q);
  if (!qc) return [];
  const typos = {};
  for (const t of qt) typos[t] = index.vocab ? typoWords(index.vocab, t) : null;
  const out = [];
  for (const e of index) {
    let best = 0, match = null;
    const scored = [];
    for (const n of e.names) {
      const s = scoreName(n, qc, qt, e.rowFields, typos);
      if (s > 0) scored.push([n, s]);
      if (s > best) { best = s; match = n; }
    }
    if (best > 0) {
      const perKind = {};                          // other source kinds: best score of a different text
      for (const [n, s] of scored)
        if (n.src !== match.src && n.c !== match.c && s >= 50) perKind[n.src] = Math.max(perKind[n.src] || 0, s);
      const agree = 0.05 * Object.values(perKind).reduce((a, b) => a + b, 0);
      const cmd = match.src === 'cmd' ? e.row.cmds.find(c => c.slice(1) === match.text) : e.row.cmds[0];
      const score = best + agree + e.prior;
      out.push({ row: e.row, cmd, score, match: match.text, src: match.src });
      if (distinct) {
        // a match on cmd's own name ("emptyset") says nothing about the others: show their best real name
        let alt = match;
        if (match.src === 'cmd') for (const [n, sc] of scored) if (n.src !== 'cmd' && (alt === match || sc > alt.sc)) alt = { ...n, sc };
        distinct(e.row, cmd).forEach((c, i) =>
          out.push({ row: e.row, cmd: c, score: score - 1e-3 * (i + 1), match: alt.text, src: alt.src }));
      }
    }
  }
  out.sort((a, b) => b.score - a.score);
  const seen = new Set(), floor = 0.4 * (out[0]?.score || 0);   // weak hits are noise next to a strong one
  return out.filter(r => r.score >= floor && !seen.has(r.cmd) && seen.add(r.cmd)).slice(0, limit);
}
