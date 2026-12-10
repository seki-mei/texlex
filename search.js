// Ranked symbol search over mathsym.json. No dependencies; used by the Obsidian plugin and the CLI.
//
// Every row has names from four kinds of source, weighted by how much they are trusted:
//   command name without backslash ("bot")  1.0    official names (Unicode, W3C, unicode-math)  1.0
//   LLM names (with a field)                 0.85   Wikipedia/Wikidata names                       0.7
// Score of one name for query q (tokens t1..tn, "compact" = lowercase, letters/digits only):
//   100  compact(q) == compact(name)                 "uptack" == "up tack", "forall" == "for all"
//    85  compact(name) starts with compact(q)         as-you-type: "emptys" -> "empty set"
//  ≤70  every token matches a word of the name: exact word 1, word prefix 0.85 ("absurd" -> "absurdity"),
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

export function buildIndex(rows) {
  return rows.map(r => {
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
}

function scoreName(n, qc, qt, rowFields) {
  let s;
  if (n.c === qc) s = 100;
  else if (qc.length >= 2 && n.c.startsWith(qc)) s = 85;
  else {
    let sum = 0;
    for (const t of qt) {
      let c = 0;
      if (n.ws.includes(t)) c = 1;
      else if (t.length >= 2 && n.ws.some(w => w.startsWith(t))) c = 0.85;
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
export function search(index, query, limit = 50) {
  const q = query.trim().replace(/^\\/, '');
  const qc = compact(q), qt = words(q);
  if (!qc) return [];
  const out = [];
  for (const e of index) {
    let best = 0, match = null;
    const scored = [];
    for (const n of e.names) {
      const s = scoreName(n, qc, qt, e.rowFields);
      if (s > 0) scored.push([n, s]);
      if (s > best) { best = s; match = n; }
    }
    if (best > 0) {
      const perKind = {};                          // other source kinds: best score of a different text
      for (const [n, s] of scored)
        if (n.src !== match.src && n.c !== match.c && s >= 50) perKind[n.src] = Math.max(perKind[n.src] || 0, s);
      const agree = 0.05 * Object.values(perKind).reduce((a, b) => a + b, 0);
      const cmd = match.src === 'cmd' ? e.row.cmds.find(c => c.slice(1) === match.text) : e.row.cmds[0];
      out.push({ row: e.row, cmd, score: best + agree + e.prior, match: match.text, src: match.src });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const seen = new Set(), floor = 0.4 * (out[0]?.score || 0);   // weak hits are noise next to a strong one
  return out.filter(r => r.score >= floor && !seen.has(r.cmd) && seen.add(r.cmd)).slice(0, limit);
}
