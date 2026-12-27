/* Turning written money and numbers into plain numbers. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.NUMBERFIX = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Arabic-locale Excel writes digits as U+0660..U+0669, Persian as U+06F0..U+06F9, and uses
  // U+066B, U+066C and U+066A for the decimal point, thousands mark and percent sign.
  // Read them as the ordinary characters so a file straight out of an Arabic spreadsheet works.
  function asciiDigits(text) {
    return String(text == null ? '' : text)
      .replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 0x0660); })
      .replace(/[\u06f0-\u06f9]/g, function (d) { return String(d.charCodeAt(0) - 0x06f0); })
      .replace(/\u066b/g, '.')
      .replace(/\u066c/g, ',')
      .replace(/\u066a/g, '%');
  }


  var SYMBOLS = /[$€£¥₹₽₩₺₪₫฿₴₦₱]|USD|EUR|GBP|JPY|INR|PKR|SAR|AED|CAD|AUD/gi;

  function strip(value) {
    return String(value == null ? '' : value)
      .replace(/\u00A0/g, ' ')
      .replace(SYMBOLS, '')
      .trim();
  }

  function countOf(text, character) {
    var count = 0;
    for (var i = 0; i < text.length; i++) if (text[i] === character) count++;
    return count;
  }

  /**
   * Reads a number however it was written: 1,234.50 / 1.234,50 / (500) / 12% / -1 234,50 €.
   * decimal is 'auto', 'dot' or 'comma' when the file's convention is known.
   */
  function parseNumber(value, options) {
    options = options || {};
    var decimalChoice = options.decimal || 'auto';
    var raw = String(value == null ? '' : value);
    var text = asciiDigits(strip(raw));
    if (text === '') return { number: null, status: 'empty', note: '' };

    var negative = false;
    var note = '';

    if (/^\(.*\)$/.test(text)) {
      negative = true;
      text = text.slice(1, -1).trim();
    }
    if (/-$/.test(text)) {
      negative = true;
      text = text.replace(/-$/, '').trim();
    }
    if (/^-\s*/.test(text)) {
      negative = true;
      text = text.replace(/^-\s*/, '');
    }
    if (/%$/.test(text)) {
      note = 'percent';
      text = text.replace(/%$/, '').trim();
    }
    text = text.replace(/\s/g, '');
    if (text === '') return { number: null, status: 'failed', note: 'no digits' };

    if (!/^[0-9.,]+$/.test(text)) return { number: null, status: 'failed', note: 'has letters or symbols' };

    var dots = countOf(text, '.');
    var commas = countOf(text, ',');
    var decimalMark = null;

    if (dots > 0 && commas > 0) {
      decimalMark = text.lastIndexOf('.') > text.lastIndexOf(',') ? '.' : ',';
    } else if (commas > 0) {
      if (decimalChoice === 'comma') decimalMark = ',';
      else if (decimalChoice === 'dot') decimalMark = null;
      else {
        var commaParts = text.split(',');
        var lastComma = commaParts[commaParts.length - 1];
        decimalMark = (commas === 1 && lastComma.length !== 3) || lastComma.length === 1 || lastComma.length === 2 ? ',' : null;
      }
    } else if (dots > 0) {
      if (decimalChoice === 'dot') decimalMark = '.';
      else if (decimalChoice === 'comma') decimalMark = null;
      else {
        var dotParts = text.split('.');
        var lastDot = dotParts[dotParts.length - 1];
        decimalMark = dots === 1 && lastDot.length !== 3 ? '.' : (lastDot.length <= 2 ? '.' : null);
      }
    }

    var integerPart = text;
    var fractionPart = '';
    if (decimalMark) {
      var cut = text.lastIndexOf(decimalMark);
      integerPart = text.slice(0, cut);
      fractionPart = text.slice(cut + 1);
      if (fractionPart === '') return { number: null, status: 'failed', note: 'ends with the decimal mark' };
      var other = decimalMark === '.' ? ',' : '.';
      integerPart = integerPart.split(other).join('');
      fractionPart = fractionPart.split(other).join('');
    } else {
      // No decimal mark was found, so every dot and comma in the value is a thousands separator.
      integerPart = text.split('.').join('').split(',').join('');
    }

    if (!/^[0-9]*$/.test(integerPart) || !/^[0-9]*$/.test(fractionPart)) {
      return { number: null, status: 'failed', note: 'could not separate the digits' };
    }
    if (integerPart === '' && fractionPart === '') return { number: null, status: 'failed', note: 'no digits' };

    var numeric = Number((integerPart || '0') + (fractionPart ? '.' + fractionPart : ''));
    if (!isFinite(numeric)) return { number: null, status: 'failed', note: 'not a number' };
    if (negative) numeric = -numeric;

    var changed = note || '';
    if (!changed && decimalMark === ',' && text.indexOf(',') !== -1) changed = 'read with a comma decimal';
    return { number: numeric, status: 'ok', note: changed };
  }

  function columnValues(rows, index) {
    var out = [];
    for (var r = 1; r < rows.length; r++) out.push(rows[r][index] == null ? '' : rows[r][index]);
    return out;
  }

  function analyseColumn(rows, index, options) {
    var values = columnValues(rows, index);
    var results = [], counts = { ok: 0, failed: 0, empty: 0 };
    for (var i = 0; i < values.length; i++) {
      var result = parseNumber(values[i], options);
      result.value = values[i];
      results.push(result);
      counts[result.status] = (counts[result.status] || 0) + 1;
    }
    return { results: results, counts: counts };
  }

  // A value that was written as money or with separators is a better hint than a plain digit.
  function looksFormatted(value) {
    return /[$€£¥₹(),%]|^-|\s/.test(String(value == null ? '' : value).trim());
  }

  function guessColumn(rows) {
    if (!rows.length) return 0;
    var width = rows[0].length, best = 0, bestScore = -1;
    for (var c = 0; c < width; c++) {
      var values = columnValues(rows, c), score = 0, readable = 0;
      for (var i = 0; i < values.length; i++) {
        if (parseNumber(values[i], {}).status !== 'ok') continue;
        readable++;
        if (looksFormatted(values[i])) score++;
      }
      var total = score * 1000 + readable;
      if (total > bestScore) { bestScore = total; best = c; }
    }
    return best;
  }

  function buildOutput(rows, index, options) {
    var header = rows[0].slice();
    header[index] = header[index] + ' (number)';
    header.push('numberfix note');
    header.push('numberfix original');
    var out = [header];
    for (var r = 1; r < rows.length; r++) {
      var original = rows[r][index] == null ? '' : String(rows[r][index]);
      var result = parseNumber(original, options);
      var row = rows[r].slice();
      row[index] = result.number === null ? '' : String(result.number);
      row.push(result.status === 'ok' ? (result.note || 'read') : result.status);
      row.push(original);
      out.push(row);
    }
    return out;
  }

  function formatNumber(value, options) {
    options = options || {};
    var decimals = options.decimals === undefined ? 2 : options.decimals;
    if (typeof value !== 'number' || !isFinite(value)) return '';
    var fixed = value.toFixed(decimals);
    if (options.thousands === false) return fixed;
    var parts = fixed.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

    // Reading the bytes of a file the person dropped in. UTF-8 first, then the two byte order
  // marks that mean UTF-16 - which is what Excel's "Unicode Text" export writes, and the export
  // Arabic speakers reach for because it is the one that keeps Arabic intact. Without this the
  // UTF-16 file falls through to the code-page guess and every character arrives as garbage.
  // Scores a decoding: Arabic letters and ordinary printable text count in its favour,
  // control characters and replacement characters count hard against it.
  function badness(text) {
    var bad = 0, good = 0, n = text.length;
    for (var i = 0; i < n; i++) {
      var c = text.charCodeAt(i);
      if (c === 0 || (c < 0x20 && c !== 9 && c !== 10 && c !== 13) || c === 0xFFFD) { bad++; continue; }
      if (c < 0x7F) { good++; continue; }
      if ((c >= 0x0600 && c <= 0x06FF) || (c >= 0xFB50 && c <= 0xFEFF)) { good += 2; continue; }
      if ((c >= 0x00A0 && c <= 0x024F) || (c >= 0x2000 && c <= 0x206F) || (c >= 0x0600 && c <= 0x065F)) { good++; continue; }
      if (c === 0x20AC || c === 0x2018 || c === 0x2019 || c === 0x201C || c === 0x201D || c === 0x2013 || c === 0x2014) { good++; continue; }
      // Anything else - CJK, Hangul, private use, symbols - is what a single-byte Arabic file
      // turns into when it is read as UTF-16, so it counts against the reading.
      bad += 2;
    }
    return { bad: bad, score: good - bad * 4 };
  }

  function decodeBytes(bytes) {
    var b = bytes || new Uint8Array(0);
    if (!b.length) return { text: '', encoding: 'utf-8' };
    if (b.length >= 2 && b[0] === 0xFF && b[1] === 0xFE) {
      return { text: new TextDecoder('utf-16le').decode(b.subarray(2)), encoding: 'utf-16le' };
    }
    if (b.length >= 2 && b[0] === 0xFE && b[1] === 0xFF) {
      return { text: new TextDecoder('utf-16be').decode(b.subarray(2)), encoding: 'utf-16be' };
    }
    // No byte order mark. Excel and several ERP exports write UTF-16 without one, and an
    // Arabic file in that shape is mostly ASCII bytes in the low position plus 0x06 in the
    // high one, so a NUL count alone does not catch it and UTF-8 "succeeds" on the noise.
    // Decode every plausible way and keep the one with the fewest control characters.
    var evenNul = 0, oddNul = 0, pairs = 0;
    for (var i = 0; i + 1 < b.length; i += 2) {
      pairs++;
      if (b[i] === 0) evenNul++;
      if (b[i + 1] === 0) oddNul++;
    }
    if (pairs > 4 && oddNul > pairs * 0.6) return { text: new TextDecoder('utf-16le').decode(b), encoding: 'utf-16le' };
    if (pairs > 4 && evenNul > pairs * 0.6) return { text: new TextDecoder('utf-16be').decode(b), encoding: 'utf-16be' };

    var candidates = [];
    if (pairs > 4 && b.length % 2 === 0) {
      try {
        var le = new TextDecoder('utf-16le').decode(b);
        var sl = badness(le);
        candidates.push({ encoding: 'utf-16le', text: le, bad: sl.bad, score: sl.score });
      } catch (error) { /* ignore */ }
      try {
        var be = new TextDecoder('utf-16be').decode(b);
        var sb = badness(be);
        candidates.push({ encoding: 'utf-16be', text: be, bad: sb.bad, score: sb.score });
      } catch (error) { /* ignore */ }
    }
    var utf8 = null;
    try {
      var u = new TextDecoder('utf-8', { fatal: true }).decode(b);
      var su = badness(u);
      utf8 = { encoding: 'utf-8', text: u, bad: su.bad, score: su.score };
    } catch (error) { /* not UTF-8 */ }
    if (utf8) candidates.push(utf8);

    if (candidates.length) {
      var best = candidates[0];
      for (var k = 1; k < candidates.length; k++) {
        // A UTF-16 reading wins only if it scores strictly better, so ordinary UTF-8 text
        // that happens to be even-length is never pulled into UTF-16 by a tie.
        if (candidates[k].score > best.score) best = candidates[k];
      }
      if (best.bad === 0 || best.encoding === 'utf-8') return { text: best.text, encoding: best.encoding };
      // every reading has control characters: fall through to the legacy single-byte path
    }
    var high = 0, run = 0, longestRun = 0;
    for (var j = 0; j < b.length; j++) {
      if (b[j] < 0x80) { run = 0; continue; }
      high++;
      run++;
      if (run > longestRun) longestRun = run;
    }
    var encoding = high && longestRun >= 2 ? 'windows-1256' : 'windows-1252';
    return { text: new TextDecoder(encoding).decode(b), encoding: encoding };
  }

return {
    parseNumber: parseNumber,
    columnValues: columnValues,
    analyseColumn: analyseColumn,
    guessColumn: guessColumn,
    buildOutput: buildOutput,
    formatNumber: formatNumber,
    decodeBytes: decodeBytes
  };
});
