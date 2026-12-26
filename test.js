/* Run with: node test.js */
const assert = require('assert');
const N = require('./core.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('ok   ' + name);
  } catch (err) {
    console.error('FAIL ' + name);
    console.error('     ' + err.message);
    process.exitCode = 1;
  }
}

const parse = (value, options) => N.parseNumber(value, options || {});

test('reads a plain number', () => {
  assert.strictEqual(parse('1240.50').number, 1240.5);
});

test('reads thousands separators with a dot decimal', () => {
  assert.strictEqual(parse('1,234,567.89').number, 1234567.89);
});

test('reads a European number', () => {
  assert.strictEqual(parse('1.234.567,89').number, 1234567.89);
});

test('reads a single comma as a decimal when it is not a group of three', () => {
  assert.strictEqual(parse('1,23').number, 1.23);
});

test('reads a single comma followed by three digits as thousands', () => {
  assert.strictEqual(parse('1,234').number, 1234);
});

test('reads a single dot with two digits as a decimal', () => {
  assert.strictEqual(parse('1.23').number, 1.23);
});

test('strips a currency symbol in front', () => {
  assert.strictEqual(parse('$1,240.50').number, 1240.5);
});

test('strips a currency symbol behind', () => {
  assert.strictEqual(parse('1.240,50 €').number, 1240.5);
});

test('strips a currency code', () => {
  assert.strictEqual(parse('EUR 99.95').number, 99.95);
});

test('reads brackets as a negative', () => {
  assert.strictEqual(parse('(500)').number, -500);
});

test('reads a trailing minus as a negative', () => {
  assert.strictEqual(parse('500-').number, -500);
});

test('reads a leading minus', () => {
  assert.strictEqual(parse('-1.234,50').number, -1234.5);
});

test('notes a percentage', () => {
  const out = parse('12%');
  assert.strictEqual(out.number, 12);
  assert.strictEqual(out.note, 'percent');
});

test('reads a number with spaces as thousands', () => {
  assert.strictEqual(parse('1 234,50').number, 1234.5);
});

test('reads a non breaking space', () => {
  assert.strictEqual(parse('1\u00A0234.50').number, 1234.5);
});

test('refuses text', () => {
  assert.strictEqual(parse('N/A').status, 'failed');
});

test('refuses an empty cell without calling it a failure', () => {
  assert.strictEqual(parse('   ').status, 'empty');
});

test('can be told the file uses a comma decimal', () => {
  assert.strictEqual(parse('1.234', { decimal: 'comma' }).number, 1234);
});

test('can be told the file uses a dot decimal', () => {
  assert.strictEqual(parse('1,234', { decimal: 'dot' }).number, 1234);
});

test('counts each outcome across a column', () => {
  const rows = [['amount'], ['$1,240.50'], ['(500)'], [''], ['n/a']];
  const out = N.analyseColumn(rows, 0, {});
  assert.strictEqual(out.counts.ok, 2);
  assert.strictEqual(out.counts.failed, 1);
  assert.strictEqual(out.counts.empty, 1);
});

test('picks the column that looks like money', () => {
  const rows = [
    ['id', 'amount', 'note'],
    ['1', '$1,240.50', 'called twice'],
    ['2', '(500)', 'left a message']
  ];
  assert.strictEqual(N.guessColumn(rows), 1);
});

test('builds a table with a number column and the original kept', () => {
  const rows = [['id', 'amount'], ['1', '$1,240.50']];
  const out = N.buildOutput(rows, 1, {});
  assert.deepStrictEqual(out[0], ['id', 'amount (number)', 'numberfix note', 'numberfix original']);
  assert.deepStrictEqual(out[1], ['1', '1240.5', 'read', '$1,240.50']);
});

test('marks a value it could not read', () => {
  const rows = [['amount'], ['n/a']];
  const out = N.buildOutput(rows, 0, {});
  assert.strictEqual(out[1][0], '');
  assert.strictEqual(out[1][1], 'failed');
  assert.strictEqual(out[1][2], 'n/a');
});

test('formats a number back with thousands and two decimals', () => {
  assert.strictEqual(N.formatNumber(1234567.891), '1,234,567.89');
  assert.strictEqual(N.formatNumber(1234.5, { decimals: 0 }), '1,235');
});

test('reads Arabic-Indic digits from an Arabic spreadsheet', () => {
  assert.strictEqual(parse('\u0661\u0662\u0663\u0664\u066b\u0665\u0660').number, 1234.5);
});

test('reads an Arabic thousands mark', () => {
  assert.strictEqual(parse('\u0661\u066c\u0662\u0663\u0664').number, 1234);
});

test('reads a UTF-16 file the way Excel writes one for Arabic', () => {
  const text = '\u0627\u0644\u0627\u0633\u0645';
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xFF; bytes[1] = 0xFE;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xFF;
    bytes[3 + i * 2] = code >> 8;
  }
  const out = N.decodeBytes(bytes);
  assert.strictEqual(out.encoding, 'utf-16le');
  assert.strictEqual(out.text, text);
});

test('still guesses Windows-1256 for a page of Arabic bytes', () => {
  const out = N.decodeBytes(new Uint8Array([0xE3, 0xCD, 0xE3, 0xCF]));
  assert.strictEqual(out.encoding, 'windows-1256');
  assert.strictEqual(out.text, '\u0645\u062D\u0645\u062F');
});

console.log('\n' + passed + ' checks passed');
