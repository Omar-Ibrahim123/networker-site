// The sample room every section shares: made-up people, made-up companies, and who has met whom so far.
// The room adds to it as the visitor plays; the report draws whatever is in it. Nothing leaves the page.
export const COMPANIES = [
  { name: 'Quillbrook Software', sponsor: true }, { name: 'Bexrook Capital', sponsor: true }, { name: 'Orrinway Robotics' },
  { name: 'Northpell Health', sponsor: true }, { name: 'Tamvole Design' }, { name: 'Harrowfen Energy' },
];
const NAMES = 'Priya Daniel Mei Sam Aisha Leo Nora Grace Ravi Chloe Tomas Hana Jude Farah Marcus Ines Kofi Lena Diego Yuki Amara Felix Zoe Hassan Maya Owen Sofia Tariq Elise Noah Anika Pablo Ruth Kenji Layla Simon Ngozi Clara Imran Tess Viktor Bianca Jamal Freya Arjun Nadia Hugo Mina Elias Rosa Callum Dalia Ivan June Samir Petra Theo Wen Astrid Bilal Cora Emeka Gita Henrik Isla Joao Keiko Liam Marta Nils Olga Paulo Quinn Rania Stefan Tova Umar Vera Will Ximena Yara Zane Alba Boris Celine Dev Esme Finn Gwen Hiro Ilse Jonas Kaya Lars Malik Nell Otto Pia Rafael Suri Timo Una Vince Wanda Yusuf Zara Abel Britt Cyrus Dora Emil Fola Greta Hamid Ida Jack Kira'.split(' ');
const ROLES = ['Designer', 'Analyst', 'Engineer', 'Investor', 'Founder', 'Marketing', 'Data', 'Sales', 'Student', 'Product', 'Research', 'Advisor'];
// Which company the people who have one work for: sizes differ, as they would at a real event.
const SHARE = [0, 0, 0, 0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 5, 5];
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export const ROOM_SMALL = 64;                                        // phones show only these; the companies' people are among them
export const people = NAMES.map((name, i) => { const c = rnd() < .62 ? SHARE[Math.floor(rnd() * SHARE.length)] : -1; return { id: i, name, role: ROLES[(i * 5 + (i >> 2)) % ROLES.length], company: i < ROOM_SMALL ? c : -1 }; });
/** How many of them this visitor's room shows (the visitor is on top of that). */
export const roomSize = matchMedia('(max-width:640px)').matches ? ROOM_SMALL : people.length;
export const YOU = people.length;                                     // the visitor is one more person
people.push({ id: YOU, name: 'You', role: 'Guest', company: -1, you: true });

/** Connections so far: a and b are people, t is when (0 = doors open, 1 = close), mine = made by the visitor's badge. */
export const edges = [];
const met = new Set(), key = (a, b) => a < b ? a * 1000 + b : b * 1000 + a;
export const haveMet = (a, b) => met.has(key(a, b));
const listeners = new Set();
export const onEdge = f => { listeners.add(f); return () => listeners.delete(f); };
/** Records a connection once per pair. Returns it, or null if they had already met. */
export function connect(a, b, t, quiet = false) {
  if (a === b || haveMet(a, b)) return null;
  const e = { a, b, t: t ?? now(), mine: a === YOU || b === YOU };
  met.add(key(a, b)); edges.push(e);
  if (!quiet) listeners.forEach(f => f(e));
  return e;
}
/** The visitor walks in near the end of the evening, so new connections fill its last three tenths, in the order they happen. */
let live = 0;
export function now() { return ([7, 7, 8, 7, 8, 7, 8, 9][live++ % 8] + .5) / 10; }

const SHAPE = [3, 6, 9, 12, 14, 16, 12, 7, 4, 2];                       // connections in each tenth of the evening so far
const evening = pick => SHAPE.forEach((n, q) => { for (let i = 0; i < n; i++) { let a, b, tries = 0; do [a, b] = pick(); while ((a === b || haveMet(a, b)) && tries++ < 50); connect(a, b, (q + rnd()) / 10, true); } });
const upTo = n => Math.floor(rnd() * n);
evening(() => [upTo(ROOM_SMALL), upTo(ROOM_SMALL)]);
if (roomSize > ROOM_SMALL) evening(() => [ROOM_SMALL + upTo(roomSize - ROOM_SMALL), upTo(roomSize)]);   // the bigger room has met as much per person
export const GOAL = roomSize > ROOM_SMALL ? 200 : 110;

/** Per company: people with a badge, and connections any of them made (a pair inside one company counts once). */
export function companyTotals(shown = roomSize) {
  return COMPANIES.map((c, i) => ({ ...c, people: people.filter(p => p.company === i && p.id < shown).length, connections: edges.filter(e => people[e.a].company === i || people[e.b].company === i).length }));
}
