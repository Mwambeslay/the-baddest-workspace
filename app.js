const codeEditor = document.querySelector('#code-editor');
const codeOutput = document.querySelector('#code-output');
const languageSelect = document.querySelector('#language');
const grid = document.querySelector('#sheet-grid');
const auditLog = document.querySelector('#audit-log');

const defaults = {
  javascript: `// JavaScript example\nconst numbers = [2, 4, 6, 8];\nconsole.log(numbers.map(n => n * 2).join(', '));`,
  python: `# Python is shown as an example here.\n# Browser execution for Python requires an in-browser runtime.\nprint([n * 2 for n in [2, 4, 6, 8]])`,
  html: `<h1>Welcome</h1>\n<p>Edit this HTML example.</p>`,
  json: `{"numbers": [2, 4, 6, 8]}`
};

codeEditor.value = defaults.javascript;
languageSelect.addEventListener('change', () => {
  codeEditor.value = defaults[languageSelect.value];
  codeOutput.textContent = '';
});

function addAudit(message) {
  const item = document.createElement('li');
  item.textContent = `${new Date().toLocaleTimeString()} — ${message}`;
  auditLog.prepend(item);
}

document.querySelector('#run-code').addEventListener('click', () => {
  const language = languageSelect.value;
  const source = codeEditor.value;

  if (language === 'javascript') {
    try {
      const captured = [];
      const originalLog = console.log;
      console.log = (...values) => captured.push(values.join(' '));
      new Function(source)();
      console.log = originalLog;
      codeOutput.textContent = captured.join('\n') || 'JavaScript completed successfully.';
      addAudit('Ran JavaScript in the code workspace');
    } catch (error) {
      codeOutput.textContent = `Error: ${error.message}`;
      addAudit(`JavaScript run failed: ${error.message}`);
    }
  } else if (language === 'html') {
    codeOutput.textContent = 'HTML preview is not enabled in this static demo. The source remains in the editor.';
    addAudit('Opened an HTML source preview action');
  } else {
    codeOutput.textContent = `${language.toUpperCase()} source is ready. Browser execution for this language is not built in.`;
    addAudit(`Prepared ${language.toUpperCase()} source`);
  }
});

let rows = 12;
let columns = 6;

function buildGrid() {
  grid.innerHTML = '';
  const head = grid.insertRow();
  const corner = document.createElement('th');
  corner.className = 'row-header';
  head.append(corner);
  for (let c = 0; c < columns; c++) {
    const th = document.createElement('th');
    th.textContent = String.fromCharCode(65 + c);
    head.append(th);
  }

  for (let r = 0; r < rows; r++) {
    const tr = grid.insertRow();
    const rh = document.createElement('th');
    rh.className = 'row-header';
    rh.textContent = r + 1;
    tr.append(rh);
    for (let c = 0; c < columns; c++) {
      const td = tr.insertCell();
      const input = document.createElement('input');
      input.setAttribute('aria-label', `Row ${r + 1}, column ${String.fromCharCode(65 + c)}`);
      input.addEventListener('change', () => addAudit(`Edited ${String.fromCharCode(65 + c)}${r + 1}`));
      td.append(input);
    }
  }
}

buildGrid();

document.querySelector('#add-row').addEventListener('click', () => {
  rows++;
  buildGrid();
  addAudit('Added a spreadsheet row');
});

document.querySelector('#add-column').addEventListener('click', () => {
  columns++;
  buildGrid();
  addAudit('Added a spreadsheet column');
});

document.querySelector('#csv-file').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  const text = await file.text();
  const parsed = parseCSV(text);
  rows = Math.max(parsed.length, 1);
  columns = Math.max(...parsed.map(row => row.length), 1);
  buildGrid();
  parsed.forEach((row, r) => row.forEach((value, c) => {
    grid.rows[r + 1].cells[c + 1].querySelector('input').value = value;
  }));
  addAudit(`Imported ${file.name}`);
});

function parseCSV(text) {
  return text.replace(/\r/g, '').split('\n').filter(Boolean).map(line => {
    const values = [];
    let value = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      if (char === '"') {
        if (quoted && line[i + 1] === '"') { value += '"'; i++; }
        else quoted = !quoted;
      } else if (char === ',' && !quoted) {
        values.push(value); value = '';
      } else value += char;
    }
    values.push(value);
    return values;
  });
}

function csvEscape(value) {
  const text = value ?? '';
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

document.querySelector('#export-csv').addEventListener('click', () => {
  const lines = [];
  for (let r = 1; r < grid.rows.length; r++) {
    const values = [];
    for (let c = 1; c < grid.rows[r].cells.length; c++) {
      values.push(csvEscape(grid.rows[r].cells[c].querySelector('input').value));
    }
    lines.push(values.join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'worksheet.csv';
  link.click();
  URL.revokeObjectURL(link.href);
  addAudit('Exported worksheet.csv');
});

document.querySelectorAll('.tab').forEach(tab => tab.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(item => item.classList.remove('active'));
  document.querySelectorAll('.view').forEach(item => item.classList.remove('active'));
  tab.classList.add('active');
  document.querySelector(`#${tab.dataset.view}-view`).classList.add('active');
}));

let automationState = 'idle';
let automationTimer = null;
let automationRow = 0;

function setRunnerStatus(status) {
  automationState = status;
  const badge = document.querySelector('#runner-status');
  badge.textContent = status[0].toUpperCase() + status.slice(1);
  badge.className = `status ${status}`;
  document.querySelector('#pause-automation').disabled = status !== 'running' && status !== 'paused';
  document.querySelector('#stop-automation').disabled = status !== 'running' && status !== 'paused';
  document.querySelector('#pause-automation').textContent = status === 'paused' ? 'Resume' : 'Pause';
}

function automationStep() {
  if (automationState !== 'running') return;
  if (automationRow >= rows) {
    clearInterval(automationTimer);
    setRunnerStatus('idle');
    addAudit('Automation completed all visible rows');
    return;
  }
  const input = grid.rows[automationRow + 1].cells[1].querySelector('input');
  input.value = automationRow + 1;
  grid.rows[automationRow + 1].cells[2].querySelector('input').value = (automationRow + 1) * 2;
  automationRow++;
}

document.querySelector('#run-automation').addEventListener('click', () => {
  automationRow = 0;
  clearInterval(automationTimer);
  setRunnerStatus('running');
  addAudit('Started visible sequence automation');
  automationTimer = setInterval(automationStep, 300);
});

document.querySelector('#pause-automation').addEventListener('click', () => {
  if (automationState === 'running') {
    setRunnerStatus('paused');
    addAudit('Paused automation');
  } else if (automationState === 'paused') {
    setRunnerStatus('running');
    addAudit('Resumed automation');
  }
});

document.querySelector('#stop-automation').addEventListener('click', () => {
  clearInterval(automationTimer);
  setRunnerStatus('stopped');
  addAudit('Stopped automation');
});

document.querySelector('#clear-log').addEventListener('click', () => {
  auditLog.innerHTML = '';
});

addAudit('Workspace opened');
