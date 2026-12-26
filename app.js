(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var SAMPLE = [
    'id,invoice,amount,note',
    '1,INV-1001,"$1,240.50",called twice',
    '2,INV-1002,"1.240,50 €",paid in full',
    '3,INV-1003,(500),credit note',
    '4,INV-1004,12%,deposit',
    '5,INV-1005,n/a,waiting on the client',
    '6,INV-1006,"1 234,50",paid in full'
  ].join('\n');

  var state = { rows: null, column: 0, decimal: 'auto', output: null };

  function parse(text) {
    var source = String(text).replace(/^\uFEFF/, '');
    var firstLine = source.split(/\r?\n/)[0] || '';
    var delimiter = ',';
    var best = 0;
    [',', ';', '\t'].forEach(function (candidate) {
      var count = firstLine.split(candidate).length - 1;
      if (count > best) { best = count; delimiter = candidate; }
    });
    var rows = [], row = [], field = '', inQuotes = false, i = 0;
    while (i < source.length) {
      var ch = source[i];
      if (inQuotes) {
        if (ch === '"') {
          if (source[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQuotes = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"' && field === '') { inQuotes = true; i++; continue; }
      if (ch === delimiter) { row.push(field); field = ''; i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function toCSV(rows) {
    return '\uFEFF' + rows.map(function (row) {
      return row.map(function (cell) {
        var s = String(cell == null ? '' : cell);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n') + '\r\n';
  }

  function load(text) {
    var rows = parse(text);
    if (!rows.length) { alert('That file is empty.'); return; }
    state.rows = rows;
    state.column = NUMBERFIX.guessColumn(rows);
    buildColumnPicker();
    $('options').classList.remove('hidden');
    $('result').classList.remove('hidden');
    render();
    $('options').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function buildColumnPicker() {
    var select = $('column');
    select.innerHTML = '';
    state.rows[0].forEach(function (name, index) {
      var option = document.createElement('option');
      option.value = String(index);
      option.textContent = name || 'column ' + (index + 1);
      if (index === state.column) option.selected = true;
      select.appendChild(option);
    });
  }

  function render() {
    var options = { decimal: state.decimal };
    var analysis = NUMBERFIX.analyseColumn(state.rows, state.column, options);
    var counts = analysis.counts;

    var parts = [];
    parts.push('<span class="count">' + counts.ok + '</span> read as numbers');
    if (counts.failed) parts.push('<span class="bad">' + counts.failed + ' could not be read</span>');
    if (counts.empty) parts.push('<span class="count">' + counts.empty + '</span> empty');
    $('summary').innerHTML = parts.join('. ') + '.';

    var header = state.rows[0][state.column] || 'value';
    var html = '<tr><th>' + escapeHtml(header) + '</th><th>Number</th><th>What happened</th></tr>';
    analysis.results.slice(0, 16).forEach(function (result) {
      var shown = result.number === null ? '' : String(result.number);
      var note = result.status === 'ok'
        ? '<span class="good">read</span>' + (result.note ? ' <span class="muted small">' + escapeHtml(result.note) + '</span>' : '')
        : (result.status === 'empty' ? '<span class="muted">empty</span>' : '<span class="bad">' + escapeHtml(result.note || 'could not read') + '</span>');
      html += '<tr><td class="mono">' + escapeHtml(result.value) + '</td><td class="mono">' + escapeHtml(shown) + '</td><td>' + note + '</td></tr>';
    });
    $('preview').innerHTML = html;

    state.output = toCSV(NUMBERFIX.buildOutput(state.rows, state.column, options));
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function save() {
    if (!state.output) return;
    var blob = new Blob([state.output], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'numbers.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  // Reads a file as text. UTF-8 first, and only when the bytes are not valid UTF-8 does it
  // fall back: Windows-1256 when the high bytes look Arabic, Windows-1252 otherwise.
  // Reads a file as text. The sniffing lives in core.js so it can be tested: UTF-8
  // first, then the UTF-16 byte order marks Excel writes, then the code-page guess.
  function readFileText(file, done) {
    var reader = new FileReader();
    reader.onload = function () {
      var result = NUMBERFIX.decodeBytes(new Uint8Array(reader.result));
      done(result.text, result.encoding);
    };
    reader.readAsArrayBuffer(file);
  }

  function showEncoding(encoding) {
    var note = $('encoding-note');
    if (!note) return;
    if (encoding === 'utf-8') {
      note.textContent = '';
      note.classList.add('hidden');
      return;
    }
    note.textContent = 'Read as ' + encoding + '. If the text looks wrong, save the file as CSV UTF-8 and load it again.';
    note.classList.remove('hidden');
  }

  $('drop').addEventListener('click', function () { $('file').click(); });
  $('drop').addEventListener('dragover', function (e) { e.preventDefault(); $('drop').classList.add('hot'); });
  $('drop').addEventListener('dragleave', function () { $('drop').classList.remove('hot'); });
  $('drop').addEventListener('drop', function (e) {
    e.preventDefault();
    $('drop').classList.remove('hot');
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      var file = e.dataTransfer.files[0];
      readFileText(file, function (text, encoding) { showEncoding(encoding); load(text); });
    }
  });
  $('file').addEventListener('change', function () {
    if (!this.files || !this.files[0]) return;
    var file = this.files[0];
    readFileText(file, function (text, encoding) { showEncoding(encoding); load(text); });
  });
  $('sample').addEventListener('click', function () { load(SAMPLE); });
  $('paste-toggle').addEventListener('click', function () { $('paste-wrap').classList.toggle('hidden'); });
  $('paste-go').addEventListener('click', function () {
    if (!$('paste').value.trim()) return;
    load($('paste').value);
  });
  $('column').addEventListener('change', function () {
    state.column = Number(this.value);
    if (state.rows) render();
  });
  $('decimal').addEventListener('change', function () {
    state.decimal = this.value;
    if (state.rows) render();
  });
  $('download').addEventListener('click', save);
  $('reset').addEventListener('click', function () {
    state.rows = null;
    state.output = null;
    $('options').classList.add('hidden');
    $('result').classList.add('hidden');
    $('paste').value = '';
    $('file').value = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
})();
