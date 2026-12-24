import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import RecallCorrect from '../correct.js';
import RecallFont from '../font.js';

const { changes, plan, rebase } = RecallCorrect;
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

test('a completed phrase keeps its deadline as the next word is typed', () => {
  const rules = [
    { from: 'I will', to: "I'll" },
    { from: 'e-mail', to: 'email' },
  ];
  const active = plan('I will', rules, [], 0);
  assert.equal(active[0].due, 760);
  const done = plan('I will ', rules, active, 90);
  assert.equal(done[0].due, 440);
  assert.equal(plan('I will e-m', rules, done, 300)[0].due, 440);
  assert.deepEqual(plan('I willingly', rules, active, 350), []);
  const both = plan('I will e-mail ', rules, done, 400);
  assert.deepEqual(
    both.map((edit) => edit.due),
    [440, 840],
  );
});

test('a partial longer rule leaves time to finish the phrase', () => {
  const rules = [
    { from: 'web', to: 'online' },
    { from: 'web site', to: 'website' },
  ];
  const active = plan('web', rules, [], 0);
  const partial = plan('web s', rules, active, 400);
  assert.ok(partial[0].due > 800);
  assert.equal(plan('web site ', rules, partial, 810)[0].replacement, 'website');
});

test('editing before or inside a correction moves or clears the underline', () => {
  const range = { start: 5, end: 10, until: 2000 };
  const before = 'I’ll email';
  assert.deepEqual(rebase([range], before, 'Yes, ' + before), [{ start: 10, end: 15, until: 2000 }]);
  assert.deepEqual(rebase([range], before, 'email'), [{ start: 0, end: 5, until: 2000 }]);
  assert.deepEqual(rebase([range], before, before + ' the map'), [range]);
  assert.deepEqual(rebase([range], before, 'I’ll e-mail'), []);
});

test('a saved font supplies its own rules without any sample or template settings', () => {
  const pairs = [
    { from: 'neighbour', to: 'neighbor' },
    { from: 'we are', to: "we're" },
  ];
  const { bytes } = RecallFont.compile(example, pairs);
  assert.deepEqual(RecallFont.readRules(bytes.buffer), pairs);
  assert.deepEqual(RecallFont.readRules(Buffer.from(bytes)), pairs);
  assert.deepEqual(RecallFont.readRules(RecallFont.compile(example, [], true).bytes), []);
  assert.throws(() => RecallFont.readRules(bytes.slice(0, 56)));
  const changed = Buffer.from(bytes);
  changed.write('NONE', changed.indexOf('RCLL'));
  assert.throws(() => RecallFont.readRules(changed));
  const unsafe = Buffer.from(bytes);
  unsafe.write('n*ighbour', unsafe.indexOf('neighbour'));
  assert.throws(() => RecallFont.readRules(unsafe));
});
