import test from 'node:test';
import assert from 'node:assert/strict';
import { csvCell, neutralizeFormula } from '../src/lib/csv.js';

// SEC-024: spreadsheet formula injection in the admin exports
test('formula starters are neutralised with a leading apostrophe', () => {
  for (const v of ['=1+1', '+SUM(A1)', '-2+3', '@cmd', '\t=1', '\r=1', '=HYPERLINK("http://evil","x")']) assert.equal(neutralizeFormula(v), "'" + v);
});
test('plain numbers, phones and normal text are untouched', () => {
  for (const v of ['Ravi', '12345', '-5', '+919876543210', '3.14', '', 'a=b']) assert.equal(neutralizeFormula(v), v);
});
test('csvCell keeps CSV quoting correct', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=A1,B1'), '"\'=A1,B1"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(42), '42');
});
