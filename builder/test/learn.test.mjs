import assert from 'node:assert/strict';
import test from 'node:test';
import RecallLearn from '../learn.js';
const { learn } = RecallLearn;

const sample =
  'We’ll send the colour palette by email. We’ll review the colour samples in GitHub. We’ll archive the colour notes in GitHub and share them by email.';
const pairs = (result) => result.rules.map(({ from, to }) => [from, to]);
const guide = (text) => learn(text, 'guide');

test('learns the sample locally with counts and preserves exact source case', () => {
  const result = learn(sample);
  assert.deepEqual(pairs(result), [
    ['We will', "We'll"],
    ['color', 'colour'],
    ['e-mail', 'email'],
    ['Github', 'GitHub'],
  ]);
  assert.deepEqual(
    result.rules.map((rule) => rule.count),
    [3, 3, 2, 2],
  );
  assert.equal(result.rules[1].reason, 'Used “colour” 3 times');
  assert.deepEqual(result.notes, []);
  assert.deepEqual(learn(sample), result);
});

test('accepts the reverse preference and counts two-word forms only when adjacent', () => {
  const text = 'I am on the web site. I am seeing e-mail on that web site. No e-mail arrived.';
  assert.deepEqual(pairs(learn(text)), [
    ["I'm", 'I am'],
    ['website', 'web site'],
    ['email', 'e-mail'],
  ]);
  assert.deepEqual(learn('We, will it work? Shall we, will we ever?').rules, []);
});

test('requires evidence across two different sentences and excludes mixed preferences', () => {
  assert.deepEqual(learn('The colour, colour, colour.').rules, []);
  assert.deepEqual(learn('Try color. Try color. Try color.').rules, []);
  const result = learn('I like colour. Another colour. The word color is also here.');
  assert.deepEqual(result.rules, []);
  assert.match(result.notes.join(' '), /mixed/i);
});

test('handles sentence starts and curly apostrophes without guessing about proper nouns', () => {
  assert.deepEqual(pairs(learn("Don't leave. Don’t go.")), [['Do not', "Don't"]]);
  assert.deepEqual(pairs(learn("We don’t leave. We don't go.")), [['do not', "don't"]]);
  assert.deepEqual(learn('A Color guide. On Color in art. I use Github. Visit Github.').rules, []);
  assert.deepEqual(learn('It’s my turn. It’s been fun.').rules, []);
});

test('writing never promotes names, domains, email addresses, IDs or whole sentences', () => {
  const input =
    'Ada Example at email@site.test. Ada Example at email@other.test. Visit GitHub.com. See https://GitHub.com/a. Open colour_ABC. Try colour123. Use color.io. Check color.net.';
  const result = learn(input);
  assert.deepEqual(result.rules, []);
  assert.doesNotMatch(JSON.stringify(result), /Ada|Example|@|site\.test|colour_ABC|123/);
});

test('reads quoted phrases, bullet lists, common instructions and literal pairs', () => {
  const result = guide(`- Use “work area” instead of “workspace”.
1. Prefer email over e-mail.
Github -> GitHub
Avoid very, use quite instead.
Replace "web site" with "website".
Always write TypeScript.
Use “don’t”, not “do not”.`);
  assert.deepEqual(pairs(result), [
    ['workspace', 'work area'],
    ['e-mail', 'email'],
    ['Github', 'GitHub'],
    ['very', 'quite'],
    ['web site', 'website'],
    ['Typescript', 'TypeScript'],
    ['do not', "don't"],
  ]);
  assert.deepEqual(result.notes, []);
});

test('general instructions offer sample rules, giving explicit exceptions priority', () => {
  const result = guide('Use British English. Use color instead of colour. Avoid contractions.');
  assert.deepEqual(pairs(result)[0], ['colour', 'color']);
  assert.equal(result.rules.filter((rule) => rule.from === 'color').length, 0);
  assert.equal(result.rules.find((rule) => rule.from === 'center').to, 'centre');
  assert.equal(result.rules.find((rule) => rule.from === "don't").to, 'do not');
  assert.equal(result.rules.find((rule) => rule.from === 'center').count, 0);
  const us = guide('Use US spelling. Prefer contractions.');
  assert.equal(us.rules.find((rule) => rule.from === 'colour').to, 'color');
  assert.equal(us.rules.find((rule) => rule.from === 'we will').to, "we'll");
});

test('conflicting instructions and circular replacements cannot create contradictory rules', () => {
  const result = guide(
    'Use British English. Use US spelling.\napp -> tool\napp -> product\nfix -> patch\npatch -> fix\nokay -> OK\nokay -> OK',
  );
  assert.deepEqual(pairs(result), [['okay', 'OK']]);
  assert.match(result.notes.join(' '), /conflicting/i);
});

test('guide input rejects unsupported instructions and sensitive or unsuitable pairs', () => {
  const input = [
    'Use the Oxford comma.',
    'Write naturally.',
    'Switch to all caps.',
    'Use sentence case.',
    'Use email@example.org instead of me@example.org.',
    'random -> https://somewhere.test',
    'letter -> example.com',
    'api key -> secret',
    'token -> random',
    'password -> hunter',
    'user_abc -> staff',
    'ID -> ABC123',
    'key -> ASDFGHJKLQWERTY',
    'I like your idea -> thanks',
    'here is a long phrase -> yes',
    'excessivelylongwordthatwillnotfit -> concise',
    'café -> cafe',
  ].join('\n');
  const result = guide(input);
  assert.deepEqual(result.rules, []);
  assert.doesNotMatch(JSON.stringify(result), /@|somewhere|hunter|ASDF|staff/);
});

test('bounded input and output never split a replacement into a partial word', () => {
  const text = Array.from('abcdefghijklmnopqrstuvwxyz', (c) => 'word' + c + ' -> term' + c).join('\n');
  const result = guide(text);
  assert.equal(result.rules.length, 24);
  assert.match(result.notes.join(' '), /24/);
  assert.deepEqual(learn(undefined).rules, []);
  assert.deepEqual(guide('a'.repeat(100_001)).rules, []);
  assert.deepEqual(guide(' '.repeat(99_990) + 'word -> expected').rules, []);
  assert.match(learn('a'.repeat(100_001)).notes.join(' '), /100,000/);
});

test('novel repeated brands and hyphenated compounds require explicit opt-in', () => {
  const sample = 'PaperTrail keeps drafts ink-ready. We use PaperTrail for ink-ready notes.';
  const result = learn(sample);
  assert.deepEqual(pairs(result), [
    ['Papertrail', 'PaperTrail'],
    ['ink ready', 'ink-ready'],
  ]);
  assert.ok(result.rules.every((rule) => rule.custom === true && rule.count === 2));
  assert.deepEqual(pairs(learn('Try PaperTrail. Open PaperTrail.')), [['Papertrail', 'PaperTrail']]);
  assert.deepEqual(learn('Nice PaperTrail. Nice PaperTrail.').rules, []);
  assert.deepEqual(learn('One ink-ready ink-ready label.').rules, []);
  assert.deepEqual(pairs(learn('I use GitHub. Open GitHub.')), [['Github', 'GitHub']]);
});

test('one conflicting spelling prevents new suggestions, regardless of order', () => {
  const base = 'We use PaperTrail. Open PaperTrail. ';
  for (const alternative of ['Paper Trail', 'papertrail', 'Papertrail', 'paper-trail', 'Paper-TRAIL']) {
    const other = 'Try ' + alternative + ' again. ';
    assert.deepEqual(learn(base + other).rules, []);
    assert.deepEqual(learn(other + base).rules, []);
  }
  const hyphen = 'An ink-ready machine. Load the ink-ready press. Try ink ready paper.';
  assert.deepEqual(learn(hyphen).rules, []);
});

test('never suggests names, links, credentials or obvious identifiers as novel terms', () => {
  const samples = [
    'MaryAnne came. MaryAnne left. John Doe called. John Doe left. Jane MacDonald arrived. Jane MacDonald stayed.',
    'Try jane-doe. Load jane-doe. Jean-Luc arrived. He wrote to Jean-Luc. Jane LilyRose went home. Jane LilyRose visited.',
    'Read someone@PaperTrail.app. Write to us@PaperTrail.app. Open https://ink-ready.test. See ink-ready.test.',
    'Open UserName. View UserName. An AccessToken matters. Hide the AccessToken now.',
    'Reset the secret BlueCloud. My password is BlueCloud. Use key-value here. Use key-value there.',
    'Try HiddenValue(). Run HiddenValue(). Read owner.BadToken. Read my.BadToken now.',
    'Open TeamSpace. Try TeamSpace. The password is TeamSpace.',
    'See order_number-ink-ready. The reference is order_number-ink-ready. Try PaperTrail123. Load PaperTrail123.',
  ];
  for (const text of samples) assert.deepEqual(learn(text).rules, [], text);
});

test('sign-offs require different endings, consistent spelling and a line of their own', () => {
  const text = 'Take care.\nThanks,\nJane Doe\n\nSee you on Friday.\nThanks,\nJane Doe';
  const result = learn(text);
  assert.deepEqual(pairs(result), [['Thank you,', 'Thanks,']]);
  assert.equal(result.rules[0].count, 2);
  assert.doesNotMatch(JSON.stringify(result), /Jane|Doe|Friday/);
  assert.deepEqual(learn(text + '\nGood luck.\nThank you,').rules, []);
  assert.deepEqual(learn('Take care.\nThanks,\nTake care.\nThanks,').rules, []);
  assert.deepEqual(learn('Thanks, everyone.\nThanks, team.').rules, []);
});

test('even high-volume custom suggestions respect the shared cap', () => {
  const text = Array.from(
    'abcdefghijklmnopqrstuvwxyz',
    (c) => 'New fold-' + c + 'ars here. Repeat fold-' + c + 'ars there.',
  ).join(' ');
  const result = learn(text);
  assert.equal(result.rules.length, 24);
  assert.ok(result.rules.every((rule) => rule.custom));
});
