'use strict';

const { compile, checkTemplate, validate, limit } = RecallFont;
const { learn } = RecallLearn;
const $ = (id) => document.getElementById(id);
const examples = {
  writing: "I'll email the map tonight.\nThanks,\n\nI'll email a copy tomorrow.\nThanks,",
  guide: 'Use colour instead of color.\nPrefer email over e-mail.\nWrite GitHub instead of Github.',
};
const proof = 'I will e-mail you the details.\nThank you,';
const hints = {
  writing:
    'Paste your own writing here. Use the same wording in two different sentences to suggest a rule.',
  guide: 'Use one instruction per line. Try “Prefer email over e-mail” or “Use British English”.',
};
const blank = (text = '') => ({ text, manual: [], choices: new Map() });
const drafts = { writing: blank(examples.writing), guide: blank(examples.guide) };
const kindly = { from: 'Kindly', to: 'Please', manual: true };
drafts.writing.manual.push(kindly);
let template;
let mode = 'writing';
let rules = [];
let build;
let face;
let revision = 0;
let timer;
let previewEdited = false;
const corrections = RecallCorrect.attach($('preview'), $('auto'), $('undo'), $('feedback'));

$('open').hidden = false;
$('open').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  $('file').value = '';
  $('open').disabled = true;
  try {
    if (file.size > 1_000_000) throw Error('Choose the original Recall.ttf from the downloaded folder.');
    const buffer = await file.arrayBuffer();
    await checkTemplate(buffer);
    template = buffer;
    $('intro').hidden = true;
    $('builder').hidden = false;
    switchMode('writing');
    $('source').focus();
    $('source').select();
  } catch (error) {
    $('loadError').textContent = error.message;
  } finally {
    $('open').disabled = false;
  }
};

const key = (rule) => JSON.stringify([rule.from, rule.to]);
const enabled = (rule) => drafts[mode].choices.get(key(rule)) ?? !rule.custom;
const selected = () => rules.filter(enabled);
const isExample = () =>
  mode === 'writing' &&
  drafts.writing.text === examples.writing &&
  drafts.writing.manual.length === 1 &&
  drafts.writing.manual[0] === kindly;

function resetPreview() {
  previewEdited = false;
  $('preview').value = isExample()
    ? proof
    : selected()
        .slice(0, 4)
        .map((rule) => rule.from)
        .join('   ') || ($('starter').checked ? 'I spent a hour fixing the the link.' : '');
}
$('reset').onclick = () => {
  resetPreview();
  corrections.schedule();
};
$('preview').oninput = () => {
  previewEdited = true;
};

function invalidate() {
  revision++;
  build = null;
  corrections.setRules([]);
  $('save').disabled = true;
  $('status').classList.remove('error');
  $('status').textContent = 'Preparing font…';
  if (face) document.fonts.delete(face);
  face = null;
  $('preview').style.removeProperty('font-family');
}

async function render() {
  // Never re-enable download while changes to the sample are still pending.
  if (timer) return;
  invalidate();
  const current = revision;
  const picked = selected();
  $('toggle').textContent = picked.length ? 'Deselect all' : 'Select all';
  if (!previewEdited) resetPreview();
  try {
    const font = compile(template, picked, $('starter').checked);
    // The font supplies the blue marks. Green lines show edits made by the preview.
    const loaded = await new FontFace('Preview' + current, font.bytes).load();
    if (current !== revision) return;
    document.fonts.add(loaded);
    face = loaded;
    $('preview').style.fontFamily = face.family;
    build = font;
    corrections.setRules(font.rules);
    $('status').textContent = font.family + ' · ' + Math.ceil(font.bytes.length / 1024) + ' KB';
    $('save').disabled = false;
  } catch (error) {
    if (current !== revision) return;
    $('status').classList.add('error');
    $('status').textContent = error.message;
  }
}

function element(tag, text = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function showRules() {
  $('rules').replaceChildren();
  $('toggle').hidden = rules.length === 0;
  for (const rule of rules) {
    const row = element('div');
    row.className = 'rule';
    const label = element('label');
    const checkbox = element('input');
    checkbox.type = 'checkbox';
    checkbox.checked = enabled(rule);
    checkbox.setAttribute('aria-label', 'Flag ' + rule.from + ', prefer ' + rule.to);
    checkbox.onchange = () => {
      drafts[mode].choices.set(key(rule), checkbox.checked);
      render();
    };
    label.append(checkbox, element('span', rule.from), element('span', '→'), element('span', rule.to));
    row.append(label);
    if (rule.manual) {
      const remove = element('button', 'Remove');
      remove.setAttribute('aria-label', 'Remove rule for ' + rule.from);
      remove.onclick = () => {
        const draft = drafts[mode];
        draft.manual = draft.manual.filter((other) => other !== rule);
        update();
      };
      row.append(remove);
    } else {
      label.title = rule.reason;
      const note = rule.custom ? 'Review' : mode === 'writing' ? rule.count + ' uses' : 'Guide';
      row.append(element('small', note));
    }
    $('rules').append(row);
  }
  render();
}

function update() {
  clearTimeout(timer);
  timer = undefined;
  const draft = drafts[mode];
  const { rules: suggestions, notes } = learn(draft.text, mode);
  const overrides = new Set(draft.manual.map((r) => r.from));
  const combined = [...draft.manual, ...suggestions.filter((r) => !overrides.has(r.from))];
  if (combined.length > limit) notes.push('Only the first 24 rules are shown.');
  rules = combined.slice(0, limit);
  $('notes').textContent = draft.text.trim()
    ? notes.join(' ')
    : rules.length
      ? ''
      : 'Paste text or add a rule below.';
  $('ruleError').textContent = '';
  showRules();
}

function switchMode(next) {
  mode = next;
  const data = drafts[mode];
  $('source').value = data.text;
  $('source').placeholder = mode === 'writing' ? 'Paste a few paragraphs…' : 'Paste a style guide…';
  $('hint').textContent = hints[mode];
  document.querySelectorAll('[data-mode]').forEach((button) => {
    button.setAttribute('aria-pressed', button.dataset.mode === mode);
  });
  $('manual').reset();
  previewEdited = false;
  update();
}
document.querySelectorAll('[data-mode]').forEach((button) => {
  button.onclick = () => switchMode(button.dataset.mode);
});
$('clear').onclick = () => {
  drafts[mode] = blank();
  switchMode(mode);
  $('source').focus();
};
$('example').onclick = () => {
  drafts[mode] = blank(examples[mode]);
  if (mode === 'writing') drafts.writing.manual.push(kindly);
  $('starter').checked = false;
  switchMode(mode);
  $('source').select();
};

$('source').oninput = () => {
  const draft = drafts[mode];
  // The example's hand-written rule should never carry over into real writing.
  draft.manual = draft.manual.filter((rule) => rule !== kindly);
  draft.text = $('source').value;
  invalidate();
  clearTimeout(timer);
  timer = setTimeout(update, 120);
};
$('toggle').onclick = () => {
  const select = !selected().length;
  for (const rule of rules) drafts[mode].choices.set(key(rule), select);
  showRules();
};
$('starter').onchange = render;
$('manual').onsubmit = (event) => {
  event.preventDefault();
  const clean = (id) => $(id).value.trim().replace(/ +/g, ' ').replace(/[‘’]/g, "'");
  const rule = { from: clean('from'), to: clean('to'), manual: true };
  const issue = validate(rule);
  if (issue) {
    $('ruleError').textContent = issue;
    return;
  }
  const draft = drafts[mode];
  const rest = draft.manual.filter((r) => r.from !== rule.from);
  if (rest.length >= limit) {
    $('ruleError').textContent = 'Remove a manual rule to make room.';
    return;
  }
  draft.manual = [rule, ...rest];
  draft.choices.set(key(rule), true);
  $('manual').reset();
  $('rules').scrollTop = 0;
  update();
  $('from').focus();
};

$('save').onclick = () => {
  if (!build) return;
  const url = URL.createObjectURL(new Blob([build.bytes], { type: 'font/ttf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = build.family.replace(' ', '-') + '.ttf';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
};
