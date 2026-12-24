'use strict';

// Classic scripts work when index.html is opened directly from disk.
const RecallLearn = (() => {
  /**
   * Local English style suggestions. Repeated new compounds are tagged custom
   * for separate opt-in. A guide can additionally supply explicit pairs.
   * Nothing here stores excerpts, uses a network, or changes the author's text.
   */
  const MAX_INPUT = 100_000;
  const MAX_RULES = 24;
  const spelling = [
    'color colour',
    'favorite favourite',
    'center centre',
    'organize organise',
    'behavior behaviour',
    'analyze analyse',
    'colors colours',
    'colorful colourful',
    'favorites favourites',
    'centers centres',
    'organization organisation',
    'organizations organisations',
    'organized organised',
    'organizing organising',
    'analyzed analysed',
    'analyzing analysing',
    'labor labour',
    'neighbor neighbour',
    'neighbors neighbours',
    'neighborhood neighbourhood',
    'flavor flavour',
    'honor honour',
    'humor humour',
    'theater theatre',
    'recognize recognise',
    'recognizing recognising',
    'recognized recognised',
    'optimize optimise',
    'optimized optimised',
    'customize customise',
    'customized customised',
    'prioritize prioritise',
    'realize realise',
    'realized realised',
    'finalize finalise',
    'standardize standardise',
    'traveling travelling',
    'traveled travelled',
    'canceled cancelled',
    'canceling cancelling',
    'labeled labelled',
    'labeling labelling',
    'gray grey',
    'defense defence',
    'catalog catalogue',
    'dialog dialogue',
    'emphasize emphasise',
  ].map((entry) => entry.split(' '));

  // Deliberately omit ambiguous forms such as “he’d” and “it’s”.
  const contractions = [
    ['do not', "don't"],
    ['we are', "we're"],
    ['we will', "we'll"],
    ['cannot', "can't"],
    ['I am', "I'm"],
    ['you are', "you're"],
    ['did not', "didn't"],
    ['does not', "doesn't"],
    ['will not', "won't"],
    ['should not', "shouldn't"],
    ['would not', "wouldn't"],
    ['is not', "isn't"],
    ['are not', "aren't"],
    ['was not', "wasn't"],
    ['were not', "weren't"],
    ['have not', "haven't"],
    ['has not', "hasn't"],
    ['had not', "hadn't"],
    ['could not', "couldn't"],
    ['I will', "I'll"],
    ['I have', "I've"],
    ['you will', "you'll"],
    ['you have', "you've"],
    ['they are', "they're"],
    ['they will', "they'll"],
    ['we have', "we've"],
    ['they have', "they've"],
  ];

  const terms = [
    ['e-mail', 'email'],
    ['e-mails', 'emails'],
    ['web site', 'website'],
    ['web page', 'webpage'],
    ['home page', 'homepage'],
    ['on-line', 'online'],
    ['off-line', 'offline'],
    ['e-commerce', 'ecommerce'],
    ['e-book', 'ebook'],
    ['data set', 'dataset'],
    ['data sets', 'datasets'],
    ['co-founder', 'cofounder'],
    ['non-profit', 'nonprofit'],
    ['co-worker', 'coworker'],
    ['work flow', 'workflow'],
    ['team mate', 'teammate'],
    ['okay', 'OK'],
    ['all right', 'alright'],
  ];

  const names = [
    ['Github', 'GitHub'],
    ['Gitlab', 'GitLab'],
    ['Linkedin', 'LinkedIn'],
    ['Javascript', 'JavaScript'],
    ['Typescript', 'TypeScript'],
    ['Youtube', 'YouTube'],
    ['Wordpress', 'WordPress'],
    ['Powerpoint', 'PowerPoint'],
    ['OpenAi', 'OpenAI'],
    ['ChatGpt', 'ChatGPT'],
    ['MacOS', 'macOS'],
    ['Iphone', 'iPhone'],
    ['Ipad', 'iPad'],
    ['Airpods', 'AirPods'],
    ['Webkit', 'WebKit'],
    ['Postgresql', 'PostgreSQL'],
    ['Mysql', 'MySQL'],
    ['Npm', 'npm'],
  ];

  const ordinary = [...spelling, ...contractions, ...terms];
  const vocab = new Map();
  const exact = new Map();
  for (const pair of ordinary) {
    pair.forEach((word, side) => vocab.set(word.toLowerCase(), { pair, side }));
  }
  for (const pair of names) {
    pair.forEach((word, side) => exact.set(word, { pair, side }));
  }

  const title = (word) => word[0].toUpperCase() + word.slice(1);
  function forms(pair, side, capitalized) {
    const format = capitalized && !names.includes(pair) ? title : (word) => word;
    return { from: format(pair[1 - side]), to: format(pair[side]) };
  }

  function lookup(phrase) {
    return exact.get(phrase) || vocab.get(phrase.toLowerCase());
  }

  const compact = (text) => text.toLowerCase().replace(/[ -]/g, '');
  const reserved = new Set([...ordinary, ...names].flat().map(compact));

  // Require a simple two-part compound. Reject code, name-like contexts and
  // credential labels, even if the same term also appears in clean prose.
  const privateLine =
    /[#={}<>@_\[\]()$\x60]|\b(?:password|passphrase|tokens?|secrets?|credentials?|identifiers?|id|username|account number|login|key|social security|reference number|my name|named|dear|hello|hi|hey|signed|contact|call|met)\b/i;
  const privatePart =
    /\b(?:id|token|secret|password|passphrase|key|auth|credential|login|username|email|address|phone|account|customer|user|client|handle|code|hash|uuid|api|name|ref)\b/i;
  const namePrefix =
    /^(?:Mac|Van|Von|Fitz|Jean|Ann|Anne|Mary|Jane|John|James|David|Michael|Sarah|Tom|Bob)[A-Z]/;
  const titleWord = /^[A-Z][a-z]+$/;
  const introduction =
    /^(?:Try|Open|Launch|Install|Build|Use|Download|Visit|See|With|Using|In|On|At|For|Our|From|The|Test|Explore|Review|Run|Prefer)$/;

  function collectTerm(terms, spellings, word, next, previous, lineId, sensitive) {
    const register = (form) => {
      if (form.length < 6 || form.length > 31) return;
      const key = compact(form);
      if (reserved.has(key)) return;
      if (!spellings.has(key)) spellings.set(key, form);
      else if (spellings.get(key) !== form) spellings.set(key, null);
    };
    register(word);
    if (next) register(word + ' ' + next);
    if (word.length < 6 || word.length > 30 || reserved.has(compact(word))) return;
    const brand = /^[A-Z][a-z]{2,}[A-Z][a-z]{2,}$/.test(word);
    if (!brand && !/^[a-z]{3,}-[a-z]{3,}$/.test(word)) return;
    const parts = word.replace('-', ' ').replace(/([a-z])([A-Z])/g, '$1 $2');
    if (
      sensitive ||
      privatePart.test(parts) ||
      namePrefix.test(brand ? word : word.split('-').map(title).join('')) ||
      (brand && ((titleWord.test(previous) && !introduction.test(previous)) || titleWord.test(next)))
    ) {
      spellings.set(compact(word), null);
      return;
    }
    const from = brand ? title(word.toLowerCase()) : parts;
    if (!terms.has(word)) terms.set(word, { from, lines: 0, count: 0, last: -1 });
    const record = terms.get(word);
    if (record.last !== lineId) record.lines++;
    record.last = lineId;
    record.count++;
  }

  // Only match standalone sign-offs. Identical endings pasted twice count once.
  function closingRule(prose) {
    const variants = new Map([
      ['Thanks,', 'Thank you,'],
      ['Thank you,', 'Thanks,'],
      ['Best regards,', 'Kind regards,'],
      ['Kind regards,', 'Best regards,'],
    ]);
    const contexts = new Set();
    let previous = '';
    let closing = '';
    for (const row of prose.split('\n')) {
      const line = row.trim();
      if (!line) continue;
      if (variants.has(line)) {
        if (closing && closing !== line) return;
        closing = line;
        if (previous && !variants.has(previous)) contexts.add(previous);
      }
      previous = line;
    }
    const count = contexts.size;
    if (count >= 2)
      return {
        from: variants.get(closing),
        to: closing,
        count,
        reason: 'Signed off with “' + closing + '” ' + count + ' times',
      };
  }

  function writing(text, notes) {
    const termsFound = new Map();
    const spellings = new Map();
    const seen = new Set();
    const patterns = new Map();
    // Skip links, addresses and identifiers rather than treating “email” in a
    // hostname, for instance, as evidence of the author's preferred spelling.
    const prose = text.replace(/\S+/g, (value) => {
      if (!/@|:\/\/|www\.|\.[a-z]{2,}\b|\d|_|\//i.test(value)) return value;
      return /[.!?]$/.test(value) ? '#.' : '#';
    });
    for (const sentence of prose.split(/[.!?\n]+/)) {
      const line = sentence.trim().replace(/\s+/g, ' ');
      if (!line || seen.has(line)) continue;
      seen.add(line);
      const sensitive = privateLine.test(line);
      const words = [...line.matchAll(/[\p{L}\p{M}]+(?:['-][\p{L}\p{M}]+)*/gu)];
      for (let i = 0; i < words.length; i++) {
        const word = words[i][0];
        const next = words[i + 1];
        const joined =
          next && next.index === words[i].index + word.length + 1 && line[next.index - 1] === ' '
            ? word + ' ' + next[0]
            : '';
        collectTerm(
          termsFound,
          spellings,
          word,
          joined ? next[0] : '',
          words[i - 1]?.[0] || '',
          seen.size,
          sensitive,
        );
        const longer = joined && lookup(joined);
        const found = longer || lookup(word);
        if (!found) continue;
        const { pair, side } = found;
        const fragment = longer ? joined : word;
        const capitalized = fragment !== pair[side] && fragment === title(pair[side]);
        if (fragment !== pair[side] && !(capitalized && i === 0)) continue;
        if (longer) i++;
        if (!patterns.has(pair)) {
          patterns.set(
            pair,
            pair.map(() => ({ uses: 0, lines: 0, capitals: 0, last: -1 })),
          );
        }
        const stat = patterns.get(pair)[side];
        stat.uses++;
        if (capitalized) stat.capitals++;
        if (stat.last !== seen.size) stat.lines++;
        stat.last = seen.size;
      }
    }
    const rules = [];
    let mixed = false;
    for (const [pair, stats] of patterns) {
      const side = Number(stats[1].uses > stats[0].uses);
      const winner = stats[side];
      if (stats[1 - side].uses) {
        mixed = true;
        continue;
      }
      // Avoid endorsing nonstandard brand capitalization and incidental repeats.
      if (winner.lines < 2 || (names.includes(pair) && !side)) continue;
      const { from, to } = forms(pair, side, winner.capitals > winner.uses / 2);
      rules.push({
        from,
        to,
        reason: 'Used “' + to + '” ' + winner.uses + ' times',
        count: winner.uses,
      });
    }
    const closing = closingRule(prose);
    if (closing) rules.push(closing);
    for (const [to, { from, lines, count }] of termsFound) {
      if (lines < 2 || spellings.get(compact(to)) !== to) continue;
      rules.push({ from, to, count, reason: 'Used “' + to + '” ' + count + ' times', custom: true });
    }
    if (mixed) notes.push('Mixed preferences were left out.');
    if (!rules.length)
      notes.push(
        'Try more writing. Look for a spelling, contraction or name used in two different sentences.',
      );
    return rules.sort((a, b) => b.count - a.count);
  }

  const invalidLine =
    /[@/\\:#_\d<>]|\b(?:password|passphrase|token|secret|api key|address|credentials?)\b/i;
  const validPhrase =
    /^(?:[a-z]+(?:['-][a-z]+)*|(?:[a-z]\.){2,})(?:,? (?:[a-z]+(?:['-][a-z]+)*|(?:[a-z]\.){2,})){0,3}$/i;
  function phrase(s) {
    const value = s
      .trim()
      .replace(/^(['"`])(.+)\1$/, '$2')
      .trim();
    if (value.length > 30 || !validPhrase.test(value) || /[A-Z]{9,}/.test(value)) return '';
    if (/^(?:I|we|you|he|she|it|they)(?:'[a-z]+)? \S+ /i.test(value)) return '';
    return value;
  }

  // Paired instructions are directional. No free-form instruction becomes a
  // literal font trigger unless it names both variants in a recognized form.
  function instruction(line) {
    const forward =
      line.match(/^(?:replace|change|switch) (.+?) (?:with|to) (.+)$/i) ||
      line.match(/^(.+?)\s*(?:->|=>|→)\s*(.+)$/) ||
      line.match(/^(?:avoid|never use|do not use|don't use) (.+?), ?(?:use|write) (.+?)(?: instead)?$/i);
    if (forward) return [forward[1], forward[2]];
    const reverse =
      line.match(
        /^(?:use|prefer|write|say|spell it|choose) (.+?)(?:,? (?:instead of|rather than|not|over|in place of) )(.+)$/i,
      ) || line.match(/^prefer (.+?) to (.+)$/i);
    if (reverse) return [reverse[2], reverse[1]];
  }

  function guide(text, notes) {
    const explicit = [];
    const defaults = new Map();
    const conflicts = new Set();
    let skipped = false;
    const style = (family, side) => {
      if (defaults.has(family) && defaults.get(family) !== side) conflicts.add(family);
      defaults.set(family, side);
    };
    const lines = text
      .replace(/^[ \t]*(?:[-*•]|\d+[.)])[ \t]+/gm, '')
      .split(
        /[;\n]+|(?<=[.!?])\s+(?=(?:always |please )?(?:use|avoid|prefer|replace|write|never|do not|don't|no )\b)/i,
      );
    for (const raw of lines) {
      const line = raw
        .trim()
        .replace(/^(?:please |always )+/i, '')
        .replace(/\s+/g, ' ')
        .replace(/[.!]$/, '');
      if (!line) continue;
      if (line.length > 256) {
        skipped = true;
        continue;
      }
      const pair = instruction(line);
      if (pair) {
        const [from, to] = pair.map(phrase);
        if (from && to && from !== to && !invalidLine.test(from + ' ' + to)) explicit.push({ from, to });
        else skipped = true;
        continue;
      }
      if (invalidLine.test(line)) {
        skipped = true;
        continue;
      }
      const region = line.match(
        /^(?:(?:use|prefer|write in) )?(British|UK|American|US)(?: English)?(?: spellings?)?$/i,
      );
      if (region) {
        style(spelling, Number(/british|uk/i.test(region[1])));
        continue;
      }
      const contract = line.match(
        /^(use|prefer|avoid|never use|do not use|don't use|no) contractions?$/i,
      );
      if (contract) {
        style(contractions, Number(/^(use|prefer)$/i.test(contract[1])));
        continue;
      }
      const single = line.match(/^(use|prefer|write|avoid|never use|do not use|don't use) (.+)$/i);
      const requested = single && phrase(single[2]);
      const match = requested && lookup(requested);
      if (!match) {
        skipped = true;
        continue;
      }
      const desired = /^(use|prefer|write)$/i.test(single[1]) ? match.side : 1 - match.side;
      explicit.push(
        forms(
          match.pair,
          desired,
          requested === title(match.pair[match.side]) && requested !== match.pair[match.side],
        ),
      );
    }
    const byWord = new Map();
    for (const item of explicit) {
      if (byWord.has(item.from) && byWord.get(item.from).to !== item.to) conflicts.add(item.from);
      byWord.set(item.from, item);
    }
    const rules = [];
    const mentioned = new Set();
    for (const { from, to } of byWord.values()) {
      mentioned.add(from.toLowerCase());
      mentioned.add(to.toLowerCase());
      if (byWord.has(to)) conflicts.add(from);
      if (!conflicts.has(from)) rules.push({ from, to, reason: 'Specified in your guide', count: 1 });
    }
    for (const [family, side] of defaults) {
      if (conflicts.has(family)) continue;
      for (const pair of family.slice(0, 8)) {
        if (pair.some((word) => mentioned.has(word.toLowerCase()))) continue;
        const reason =
          family === spelling
            ? ['American spelling', 'British spelling'][side]
            : ['Expanded forms', 'Contractions'][side];
        rules.push({ ...forms(pair, side, false), reason, count: 0 });
      }
    }
    if (conflicts.size) notes.push('Conflicting instructions were left out.');
    if (!rules.length) notes.push('Try “Use colour instead of color” or “Github → GitHub”.');
    else if (skipped) notes.push('Some lines could not be turned into short wording rules.');
    return rules;
  }

  function learn(text, mode = 'writing') {
    const notes = [];
    const input = typeof text === 'string' ? text : '';
    let excerpt = input.slice(0, MAX_INPUT);
    if (input.length > MAX_INPUT) {
      const end = mode === 'guide' ? /[;\n\r]/ : /\s/;
      let length = excerpt.length;
      while (length && !end.test(input[length])) length--;
      excerpt = input.slice(0, length);
      notes.push('Only the first 100,000 characters were checked.');
    }
    const normalized = excerpt.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\r\n?/g, '\n');
    const rules = mode === 'guide' ? guide(normalized, notes) : writing(normalized, notes);
    if (rules.length > MAX_RULES) notes.push('Showing the first 24 suggestions.');
    return { rules: rules.slice(0, MAX_RULES), notes };
  }

  return { learn };
})();
if (typeof module !== 'undefined') module.exports = RecallLearn;
