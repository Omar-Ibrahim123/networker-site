import test from 'node:test';
import assert from 'node:assert';
import { companyKey, companyTotals } from '../src/companies.js';

const people = (orgs) => orgs.map((org, i) => ({ code: 'P' + i, org }));
const pair = (a, b) => ({ a: 'P' + a, b: 'P' + b });

test('spellings of one company match; different companies do not', () => {
  const same = (...s) => assert.strictEqual(new Set(s.map(companyKey)).size, 1, s.map(companyKey).join(' | '));
  same('Acme', ' ACME ', 'Acme, Inc.', 'The Acme Company', 'acme.com', 'Acme Corp. Ltd');
  same('OpenText', 'Open Text', 'open-text');
  same('Johnson & Johnson', 'Johnson and Johnson');
  same('McKinsey', 'McKinsey & Company');
  same('Café Zoé', 'Cafe Zoe');
  same('A.B.C. Labs', 'ABC Labs');
  same("Wendy's", 'Wendys');
  assert.notStrictEqual(companyKey('Google'), companyKey('Google Canada'));
  assert.notStrictEqual(companyKey('University of Waterloo'), companyKey('University of Guelph'));
  assert.strictEqual(companyKey('Co'), 'co');
  assert.ok(companyKey('株式会社日立'));
  ['', null, ' - ', 'N/A', 'n.a.', 'None', 'Self-employed', 'Student'].forEach((s) => assert.strictEqual(companyKey(s), '', String(s)));
});

test('a pair counts once per company, for colleagues too; small companies get no count', () => {
  const r = companyTotals(people(['Acme', 'acme', 'Acme', 'Beta', 'Beta', 'beta', 'Solo', '']),
    [pair(0, 1), pair(0, 3), pair(2, 6), pair(4, 5), pair(6, 7)], '', '');
  assert.deepStrictEqual(r.rows, [
    { name: 'Acme', people: 3, connections: 3, sponsor: false },
    { name: 'Beta', people: 3, connections: 2, sponsor: false },
  ]);
  assert.deepStrictEqual([r.small, r.smallPeople, r.noCompany], [['Solo'], 1, 1]);
});

test('joined spellings chain, and joining in circles or by blank names does no harm', () => {
  const r = companyTotals(people(['UW', 'UWaterloo', 'University of Waterloo', '']), [pair(0, 1)], 'uw',
    'UWaterloo = UW\nUniversity of Waterloo = UWaterloo, , N/A\nUW = University of Waterloo\nno equals sign');
  assert.deepStrictEqual(r.rows, [{ name: 'uw', people: 3, connections: 1, sponsor: true }]);
  assert.strictEqual(r.noCompany, 1);
});
