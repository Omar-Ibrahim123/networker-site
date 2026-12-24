// "By company" table for the host report: how many of a company's people were there and how many connections they made.
// Worked out when the report is opened, from what guests typed as their company, so taps write nothing extra.
// Totals only: a company with fewer than MIN_PEOPLE people gets no connection count, because it would show what one person did.
export const MIN_PEOPLE = 3;

// Words that don't tell two companies apart ("Acme Inc." is "Acme").
const ENDINGS = new Set(['inc', 'incorporated', 'ltd', 'limited', 'llc', 'llp', 'corp', 'corporation', 'co', 'company', 'gmbh', 'plc', 'com', 'ca', 'and']);
const NOT_A_COMPANY = new Set(['na', 'none', 'nil', 'no', 'nothing', 'tbd', 'self', 'selfemployed', 'freelance', 'freelancer', 'independent', 'unemployed', 'student', 'retired']);

// Same key = same company: ignores capitals, accents, punctuation, spaces, a leading "the" and endings like "Inc."
export function companyKey(s) {
  const words = String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/['\u2019.](?=\p{L}\b)/gu, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ');
  if (words.length > 1 && words[0] === 'the') words.shift();
  while (words.length > 1 && ENDINGS.has(words[words.length - 1])) words.pop();
  const key = words.join('');
  return NOT_A_COMPANY.has(key) ? '' : key;
}

const tidy = (s) => String(s).replace(/\s+/g, ' ').trim();
const lines = (s) => String(s || '').split('\n').map(tidy).filter(Boolean);

// people: [{ code, org }], pairs: [{ a, b }], sponsors and names: the host's text (see migrations/0003_companies.sql).
export function companyTotals(people, pairs, sponsors, names) {
  // The host's joined spellings: "Name = other, another".
  const joined = new Map(), chosen = new Map();
  const find = (k) => { while (joined.has(k)) k = joined.get(k); return k; };
  lines(names).forEach((line) => {
    const at = line.indexOf('=');
    if (at < 0) return;
    const name = tidy(line.slice(0, at)), key = companyKey(name);
    if (!key) return;
    chosen.set(key, name);
    line.slice(at + 1).split(',').forEach((other) => {
      const from = find(companyKey(other)), to = find(key);
      if (from && from !== to) joined.set(from, to);
    });
  });

  const groups = new Map(), of = new Map();
  let noCompany = 0;
  people.forEach((p) => {
    const key = find(companyKey(p.org));
    if (!key) { noCompany++; return; }
    if (!groups.has(key)) groups.set(key, { people: 0, connections: 0, spellings: new Map(), sponsor: false });
    const g = groups.get(key), typed = tidy(p.org);
    g.people++;
    g.spellings.set(typed, (g.spellings.get(typed) || 0) + 1);
    of.set(p.code, g);
  });
  // A pair counts once for a company, also when both people work there.
  pairs.forEach((p) => {
    const a = of.get(p.a), b = of.get(p.b);
    if (a) a.connections++;
    if (b && b !== a) b.connections++;
  });

  const sponsorsNotFound = [];
  lines(sponsors).forEach((name) => {
    const key = find(companyKey(name));
    if (!key) return;
    const g = groups.get(key);
    if (g) { g.sponsor = true; g.name = g.name || name; } else sponsorsNotFound.push(name);
  });

  // Most common spelling wins, then one with normal capitals ("Acme" over "acme" or "ACME").
  const plain = (s) => (s === s.toLowerCase() || s === s.toUpperCase() ? 1 : 0);
  const spelling = (g) => [...g.spellings].sort((x, y) => y[1] - x[1] || plain(x[0]) - plain(y[0]) || (x[0] < y[0] ? -1 : 1))[0][0];
  const rows = [], small = [];
  let smallPeople = 0;
  groups.forEach((g, key) => {
    const name = g.name || chosen.get(key) || spelling(g), enough = g.people >= MIN_PEOPLE;
    if (enough || g.sponsor) rows.push({ name, people: g.people, connections: enough ? g.connections : null, sponsor: g.sponsor });
    else { small.push(name); smallPeople += g.people; }
  });
  rows.sort((x, y) => y.people - x.people || (y.connections || 0) - (x.connections || 0) || (x.name < y.name ? -1 : 1));
  small.sort((x, y) => x.localeCompare(y));
  return { minPeople: MIN_PEOPLE, rows, small, smallPeople, noCompany, sponsorsNotFound };
}
