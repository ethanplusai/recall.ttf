import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import RecallFont from '../font.js';
import RecallLearn from '../learn.js';
const { compile, validate, checkTemplate } = RecallFont;
const { learn } = RecallLearn;

const base = readFileSync(new URL('../../Recall.ttf', import.meta.url));
const demo = [
  { from: 'We will', to: "We'll" },
  { from: 'color', to: 'colour' },
  { from: 'e-mail', to: 'email' },
  { from: "can't", to: 'cannot' },
];
const readTable = (bytes, name) => {
  const data = Buffer.from(bytes);
  for (let i = 0; i < data.readUInt16BE(4); i++) {
    const p = 12 + 16 * i;
    if (data.toString('ascii', p, p + 4) === name) {
      const start = data.readUInt32BE(p + 8);
      return data.subarray(start, start + data.readUInt32BE(p + 12));
    }
  }
  assert.fail('Missing table ' + name);
};
const sum = (array) => {
  const data = Buffer.from(array);
  let n = 0;
  for (let i = 0; i < data.length; i += 4) n = (n + data.readUInt32BE(i)) >>> 0;
  return n;
};

test('compiles deterministically, names each profile and preserves the original', () => {
  const before = Buffer.from(base);
  const result = compile(base, demo);
  assert.deepEqual(result, compile(base, demo));
  assert.deepEqual(base, before);
  assert.notEqual(result.family, compile(base, demo, true).family);
  assert.notEqual(result.family, compile(base, demo.slice(1)).family);
  assert.equal(sum(result.bytes), 0xb1b0afba);
  assert.ok(readTable(result.bytes, 'name').includes(Buffer.from(result.family, 'utf16le').swap16()));
  for (const name of ['CPAL', 'COLR', 'glyf', 'GPOS', 'cmap']) {
    assert.deepEqual(readTable(result.bytes, name), readTable(base, name));
  }
});

test('embeds only the selected pairs, excluding usage evidence and unapproved terms', () => {
  const data = learn(
    'We use PaperTrail. I send email. We like PaperTrail. Prefer email. Entirely private material.',
  );
  const picks = data.rules.filter((r) => !r.custom);
  const { bytes } = compile(base, picks);
  assert.deepEqual(JSON.parse(readTable(bytes, 'RCLL')), {
    version: 1,
    rules: [{ from: 'e-mail', to: 'email' }],
  });
  for (const word of ['PaperTrail', 'Entirely private', 'Used “email”'])
    assert.ok(!Buffer.from(bytes).includes(word));
});

test('rejects unsupported and ambiguous inputs', () => {
  for (const from of ['', '123', 'a b c d e', '☺', 'a'.repeat(31), 'name@example.com', 'test']) {
    assert.ok(validate({ from, to: 'test' }));
  }
  assert.throws(() => compile(base, [], false));
  assert.throws(() => compile(base, [demo[0], demo[0]]));
  assert.throws(() => compile(base, Array(25).fill(demo[0])));
  assert.throws(() => compile(base, [demo[1], { from: 'colour', to: 'color' }]), /conflicting/);
});

const hasHB = spawnSync('hb-shape', ['--version']).status === 0;
const shapeTest = (label, run) =>
  test(label, { skip: hasHB ? false : 'Install hb-shape for rendering tests' }, () => {
    const temp = mkdtempSync(join(tmpdir(), 'recall-tests-'));
    const font = join(temp, 'face.ttf');
    const shape = (bytes, lines) => {
      writeFileSync(font, bytes);
      const { status, stdout, stderr } = spawnSync(
        'hb-shape',
        ['--no-positions', '--no-clusters', font],
        { input: lines.join('\n') + '\n', encoding: 'utf8' },
      );
      assert.equal(status, 0, stderr);
      return stdout
        .trim()
        .split('\n')
        .map((line) =>
          line
            .slice(1, -1)
            .split('|')
            .map((g) => (g.startsWith('flag_') ? 'f' : g.startsWith('brand_') ? 'b' : '.'))
            .join(''),
        );
    };
    try {
      run(shape);
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
shapeTest('all 506 starter masks survive the browser compiler', (shape) => {
  const cases = JSON.parse(readFileSync(new URL('cases.json', import.meta.url)));
  assert.equal(cases.length, 506);
  for (const bytes of [
    compile(base, [], true).bytes,
    compile(base, [{ from: 'Papertrail', to: 'PaperTrail' }], true).bytes,
  ]) {
    const actual = shape(
      bytes,
      cases.map(([s]) => s),
    );
    cases.forEach(([text, mask], i) => assert.equal(actual[i], mask, text));
  }
});
shapeTest('personal-only matches respect boundaries, punctuation, case and apostrophes', (shape) => {
  const { bytes } = compile(base, demo, false);
  const good = ['We will', 'color', 'e-mail', "can't", 'can’t'];
  const bad = [
    'We willingly',
    'Acolor',
    'coloring',
    'colors',
    'Color',
    'écolor',
    'color2',
    'color_x',
    "color's",
    'the the',
    'teh',
    'Github',
    'an hour',
    'a hour',
    'colour',
  ];
  assert.deepEqual(
    shape(bytes, good),
    good.map((s) => s.replace(/[a-z]/gi, 'b').replace(/[^b]/g, '.')),
  );
  assert.deepEqual(
    shape(bytes, bad),
    bad.map((s) => '.'.repeat(s.length)),
  );
  assert.deepEqual(shape(bytes, ['(color), color!']), ['.bbbbb...bbbbb.']);
});
shapeTest('explicit preferences take priority over the brand starter', (shape) => {
  const { bytes } = compile(base, [{ from: 'GitHub', to: 'Github' }], true);
  assert.deepEqual(shape(bytes, ['Github', 'GitHub', 'teh']), ['......', 'bbbbbb', 'fff']);
});
shapeTest('all 24 maximum-length personal rules survive offset and checksum generation', (shape) => {
  const pairs = Array.from({ length: 24 }, (_, i) => ({
    from: String.fromCharCode(65 + i) + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabc',
    to: 'test',
  }));
  const { bytes } = compile(base, pairs, true);
  assert.equal(sum(bytes), 0xb1b0afba);
  assert.deepEqual(
    shape(
      bytes,
      pairs.map((p) => p.from),
    ),
    pairs.map((p) => 'b'.repeat(p.from.length)),
  );
});

shapeTest('two writers see opposite marks in exactly the same sentence', (shape) => {
  const a = compile(base, [{ from: 'color', to: 'colour' }], false);
  const b = compile(base, [{ from: 'colour', to: 'color' }], false);
  assert.deepEqual(shape(a.bytes, ['color or colour']), ['bbbbb..........']);
  assert.deepEqual(shape(b.bytes, ['color or colour']), ['.........bbbbbb']);
});

test('rejects an unrelated font or a changed template', async () => {
  await checkTemplate(base);
  const changed = Buffer.from(base);
  changed[0] ^= 1;
  await assert.rejects(checkTemplate(changed), /Recall.ttf/);
  await assert.rejects(checkTemplate(base.subarray(1)), /Recall.ttf/);
});

test('the example reproduces byte for byte from two messages and one manual rule', () => {
  const sample = "I'll email the map tonight.\nThanks,\n\nI'll email a copy tomorrow.\nThanks,";
  const pairs = [{ from: 'Kindly', to: 'Please' }, ...learn(sample).rules];
  const { bytes } = compile(base, pairs);
  assert.deepEqual(Buffer.from(bytes), base);
  assert.deepEqual(JSON.parse(readTable(bytes, 'RCLL')), {
    version: 1,
    rules: pairs.map(({ from, to }) => ({ from, to })),
  });
});

shapeTest('a new font replaces all four example rules', (shape) => {
  const words = ['Kindly', 'I will', 'e-mail', 'Thank you,', 'color'];
  assert.deepEqual(shape(base, words), ['bbbbbb', 'b.bbbb', 'b.bbbb', 'bbbbb.bbb.', '.....']);
  const { bytes } = compile(base, [{ from: 'color', to: 'colour' }]);
  assert.deepEqual(shape(bytes, words), ['......', '......', '......', '..........', 'bbbbb']);
});
