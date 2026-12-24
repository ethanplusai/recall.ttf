// Package a font and its local editor as one offline HTML document.
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import RecallFont from './font.js';

const [, , input, output] = process.argv;
if (!input || !output || !output.endsWith('.html'))
  throw Error('Usage: node builder/writer.mjs input.ttf output.html');
if (statSync(input).size > 8 * 1024 * 1024) throw Error('Choose a Recall font up to 8 MB.');
const bytes = readFileSync(input);
if (!RecallFont.readRules(bytes).length) throw Error('Choose a font with at least one writing rule.');

function start() {
  const $ = (id) => document.getElementById(id);
  const data = Uint8Array.from(atob($('font').textContent.trim()), (ch) => ch.charCodeAt(0));
  const pairs = RecallFont.readRules(data);
  const field = $('preview');
  const controls = RecallCorrect.attach(field, $('auto'), $('undo'), $('feedback'));
  $('count').textContent = pairs.length === 1 ? '1 writing rule' : pairs.length + ' writing rules';
  for (const pair of pairs) {
    const row = document.createElement('li');
    row.textContent = pair.from + ' → ' + pair.to;
    $('pairs').append(row);
  }
  new FontFace('Writing', data)
    .load()
    .then((face) => {
      document.fonts.add(face);
      field.style.fontFamily = face.family;
      controls.setRules(pairs);
      field.placeholder = 'Start writing…';
      field.disabled = false;
      field.focus();
    })
    .catch(() => {
      field.placeholder = 'Unable to open the embedded font.';
    });
  $('copy').onclick = async () => {
    if (!field.value) return field.focus();
    try {
      await navigator.clipboard.writeText(field.value);
      $('copy').textContent = 'Copied';
    } catch {
      field.focus();
      field.select();
      $('copy').textContent = 'Press ⌘C or Ctrl+C';
    }
    setTimeout(() => {
      $('copy').textContent = 'Copy text';
    }, 1800);
  };
}

const source = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const code = [source('font.js'), source('correct.js'), '(' + start.toString() + ')();'].join('\n');
const hash = createHash('sha256').update(code).digest('base64');
const styles = source('style.css').replace(/@font-face\s*\{[^}]*\}/, '');
const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'">
<title>Recall Type</title>
<!-- ${source('../LICENSE')} -->
<style>${styles}
body { width:min(88%, 840px) }
header, footer { flex-wrap:wrap; gap:12px }
header { padding:24px 0 }
#preview, #feedback { font-size:clamp(21px,3.4vw,29px); line-height:1.65 }
#preview { min-height:48vh; height:55vh; resize:vertical }
#preview:focus { outline:0 }
.preview-area { margin:38px 0 24px }
#preview::placeholder { color:#87878a }
#pairs { margin:18px 0; padding:0; display:grid; grid-template-columns:repeat(auto-fit,minmax(220px,1fr)); gap:10px; list-style:none }
details { padding:16px 0 28px; font-size:15px }
summary { cursor:pointer }
details p { margin:10px 0; color:var(--muted) }
.blue { color:#234cc8; text-decoration:underline dashed; text-underline-offset:3px }
.green { text-decoration:underline 2px #0b985f; text-underline-offset:3px }
</style></head>
<body spellcheck="false" autocorrect="off" autocapitalize="off">
<header><h1>Recall Type</h1>
<div class="preview-actions">
<label><input id="auto" type="checkbox" checked disabled> Auto-correct</label>
<button id="undo" hidden>Undo</button>
<button id="copy" class="primary">Copy text</button>
</div></header>
<main><div class="preview-area">
<textarea id="preview" class="proof" disabled placeholder="Opening font…" aria-label="Write here" autocomplete="off"></textarea>
<div id="feedback" class="proof" aria-hidden="true"></div>
</div></main>
<footer><span><span class="blue">Blue</span> marks a match. <span class="green">Green</span> shows a correction.</span>
<span>Offline · Copy your text before closing.</span></footer>
<details><summary id="count">Writing rules</summary>
<p>These pairs come from the font inside this file. Anyone with the file can read them.</p>
<ul id="pairs"></ul></details>
<script type="application/octet-stream" id="font">${bytes.toString('base64')}</script>
<script>${code}</script>
</body></html>`;
// Never overwrite an existing document or create a world-readable file.
writeFileSync(output, html, { flag: 'wx', mode: 0o600 });
