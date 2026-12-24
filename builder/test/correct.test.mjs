import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import RecallCorrect from '../correct.js';
import RecallFont from '../font.js';

const { changes } = RecallCorrect;
const example = readFileSync(new URL('../../Recall.ttf', import.meta.url));

test('the GIF uses the exact rules stored in the example', () => {
  const pairs = [
    { from: 'Kindly', to: 'Please' },
    { from: 'I will', to: "I'll" },
    { from: 'e-mail', to: 'email' },
    { from: 'Thank you,', to: 'Thanks,' },
  ];
  const font = RecallFont.compile(example, pairs);
  assert.deepEqual(Buffer.from(font.bytes), example);
  assert.deepEqual(changes('I will e-mail you the details.\nThank you,', font.rules), [
    { start: 0, end: 6, replacement: 'I’ll' },
    { start: 7, end: 13, replacement: 'email' },
    { start: 31, end: 41, replacement: 'Thanks,' },
  ]);
});

test('corrections respect case, Unicode word boundaries, punctuation and apostrophes', () => {
  const rules = [
    { from: "can't", to: 'cannot' },
    { from: 'web.site', to: 'website' },
  ];
  assert.deepEqual(changes("Can't can'ts can't_ can't1 écan't webXsite", rules), []);
  assert.deepEqual(
    changes("can’t, can't. web.site!", rules).map((edit) => edit.replacement),
    ['cannot', 'cannot', 'website'],
  );
});

test('each match gets one edit, preferring the longest phrase at that position', () => {
  const rules = [
    { from: 'web', to: 'online' },
    { from: 'web site', to: 'website' },
    { from: 'online', to: 'digital' },
  ];
  assert.deepEqual(changes('web site, web', rules), [
    { start: 0, end: 8, replacement: 'website' },
    { start: 10, end: 13, replacement: 'online' },
  ]);
  assert.deepEqual(changes('teh', []), []);
});
