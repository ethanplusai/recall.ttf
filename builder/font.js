'use strict';

// Classic scripts work when index.html is opened directly from disk.
const RecallFont = (() => {
  // This compiler targets the glyph IDs and lookup order of the bundled font.
  // Check the seed before interpreting it. Arbitrary TTFs are not templates.
  async function checkTemplate(buffer) {
    const message = 'Choose the original Recall.ttf from the downloaded folder.';
    if (buffer.byteLength !== 139688) throw Error(message);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer));
    const hash = Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join('');
    if (hash !== '4d95d25a82de7fe48fe7dd4c9ae4e49e0a4ebea83fc5a4c1f7d6868bd0a2fb61')
      throw Error(message);
  }

  const encoder = new TextEncoder();
  const tag = (s) => encoder.encode(s);
  const view = (a) => new DataView(a.buffer, a.byteOffset, a.byteLength);
  const read = (a, p) => view(a).getUint16(p);
  const u16 = (...values) => {
    const out = new Uint8Array(values.length * 2);
    const data = view(out);
    values.forEach((n, i) => {
      if (!Number.isInteger(n) || n < 0 || n > 65535) throw Error('Font offset out of range');
      data.setUint16(2 * i, n);
    });
    return out;
  };
  const join = (...chunks) => {
    const out = new Uint8Array(chunks.reduce((n, a) => n + a.length, 0));
    let p = 0;
    for (const chunk of chunks) {
      out.set(chunk, p);
      p += chunk.length;
    }
    return out;
  };
  const normalize = (s) =>
    s
      .trim()
      .replace(/[‘’]/g, "'")
      .replace(/[ \t]+/g, ' ');
  const limit = 24;
  function validate({ from, to }) {
    const valid = (s) =>
      typeof s === 'string' &&
      /^[A-Za-z0-9 .,'’‘-]{1,30}$/.test(s) &&
      /[A-Za-z]/.test(s) &&
      normalize(s).split(' ').length <= 4;
    if (!valid(from) || !valid(to))
      return 'Use 1–4 words and up to 30 characters per side. Include English letters. Numbers, spaces, commas, periods, apostrophes and hyphens are welcome.';
    if (normalize(from) === normalize(to)) return 'Choose two different spellings or phrases.';
    return '';
  }

  // A type 6 chaining contextual lookup with three format 3 subtables.
  // The first two consume matches inside a longer word without drawing a
  // mark. The third dispatches each letter to the blue single substitution.
  function personalLookup(phrase) {
    const letters = Array.from(phrase);
    const coverages = new Map();
    const words = [6, 0, 3, 0, 0, 0];
    function coverage(base, key) {
      if (!coverages.has(key)) coverages.set(key, []);
      coverages.get(key).push([words.length, base]);
      words.push(0);
    }
    for (let i = 0; i < 3; i++) {
      const base = words.length;
      words[3 + i] = base * 2;
      words.push(3, i === 0 ? 1 : 0);
      if (i === 0) coverage(base, 'word');
      words.push(letters.length);
      for (const c of letters) coverage(base, c);
      words.push(i === 1 ? 1 : 0);
      if (i === 1) coverage(base, 'word');
      const records = [];
      if (i === 2)
        letters.forEach((c, index) => {
          if (/[a-z]/i.test(c)) records.push(index, 1);
        });
      words.push(records.length / 2, ...records);
    }
    for (const [key, refs] of coverages) {
      for (const [pos, start] of refs) words[pos] = (words.length - start) * 2;
      const ids =
        key === 'word'
          ? layout.word
          : (key === "'" ? ["'", '‘', '’'] : [key]).map((c) => layout.glyphs[c]).sort((a, b) => a - b);
      words.push(1, ids.length, ...ids);
    }
    return u16(...words);
  }

  function substitutions(gsub, rules, starter) {
    // Keep the starter's scripts, single substitutions and internal offsets.
    // GSUB is last-section packed with its lookup list after the feature list.
    const scripts = gsub.slice(read(gsub, 4), read(gsub, 6));
    const original = gsub.subarray(read(gsub, 8));
    const total = read(original, 0);
    const n = layout.checks.length + 2;
    const first = read(original, 2);
    if (total !== n + 4 || first !== 2 * total + 2) throw Error('Choose the original Recall.ttf.');
    // The last four lookups belong to the example. Remove their data as
    // well as their offsets. Start each build from the same pristine bytes.
    const body = original.subarray(first, read(original, 2 * n + 2));
    const header = 2 + 2 * (n + rules.length);
    const offsets = Array.from({ length: n }, (_, i) => read(original, 2 * i + 2) - first + header);
    const enabled = [];
    if (starter) {
      layout.checks.forEach((check, i) => {
        // Let an explicit preference supersede an identical starter check.
        const matches = (s) => (check === check.toUpperCase() ? s.toUpperCase() === check : s === check);
        if (!rules.some((r) => matches(r.from) || matches(r.to))) enabled.push(i + 2);
      });
    }
    const extra = [];
    let next = header + body.length;
    for (const { from } of [...rules].sort((a, b) => b.from.length - a.from.length)) {
      enabled.push(offsets.length);
      offsets.push(next);
      const lookup = personalLookup(from);
      extra.push(lookup);
      next += lookup.length;
    }
    const features = join(u16(1), tag('rlig'), u16(8, 0, enabled.length, ...enabled));
    const featurePos = 10 + scripts.length;
    return join(
      u16(1, 0, 10, featurePos, featurePos + features.length),
      scripts,
      features,
      u16(offsets.length, ...offsets),
      body,
      ...extra,
    );
  }

  function names(original, family) {
    const ps = family.replaceAll(' ', '') + '-Regular';
    const change = { 1: family, 3: '1.000;RCLL;' + ps, 4: family, 6: ps, 16: family };
    const n = read(original, 2);
    const start = read(original, 4);
    const records = [],
      strings = [];
    let p = 0;
    for (let i = 0; i < n; i++) {
      const pos = 6 + i * 12;
      const id = read(original, pos + 6);
      const from = start + read(original, pos + 10);
      const s = change[id]
        ? u16(...Array.from(change[id], (c) => c.charCodeAt(0)))
        : original.slice(from, from + read(original, pos + 8));
      records.push(original.slice(pos, pos + 8), u16(s.length, p));
      strings.push(s);
      p += s.length;
    }
    return join(u16(0, n, 6 + 12 * n), ...records, ...strings);
  }

  function unpack(bytes) {
    const tables = new Map();
    const data = view(bytes);
    for (let i = 0; i < read(bytes, 4); i++) {
      const p = 12 + 16 * i;
      const name = String.fromCharCode(...bytes.slice(p, p + 4));
      const offset = data.getUint32(p + 8);
      tables.set(name, bytes.slice(offset, offset + data.getUint32(p + 12)));
    }
    return tables;
  }
  const padded = (n) => (n + 3) & ~3;
  function sum(bytes) {
    const data = view(bytes);
    let total = 0;
    for (let i = 0; i < bytes.length; i += 4) total = (total + data.getUint32(i)) >>> 0;
    return total;
  }
  function pack(tables) {
    const tags = [...tables.keys()].sort();
    const n = tags.length;
    const power = Math.floor(Math.log2(n));
    const span = 16 * 2 ** power;
    let offset = 12 + 16 * n;
    const result = new Uint8Array(tags.reduce((p, k) => p + padded(tables.get(k).length), offset));
    result.set(u16(1, 0, n, span, power, 16 * n - span));
    const data = view(result);
    let adjustment;
    view(tables.get('head')).setUint32(8, 0);
    tags.forEach((k, i) => {
      const bytes = tables.get(k);
      const record = 12 + 16 * i;
      result.set(tag(k), record);
      result.set(bytes, offset);
      data.setUint32(record + 4, sum(result.subarray(offset, offset + padded(bytes.length))));
      data.setUint32(record + 8, offset);
      data.setUint32(record + 12, bytes.length);
      if (k === 'head') adjustment = offset + 8;
      offset += padded(bytes.length);
    });
    data.setUint32(adjustment, (0xb1b0afba - sum(result)) >>> 0);
    return result;
  }

  function normalizeRules(pairs) {
    if (pairs.length > limit) throw Error('Choose up to 24 personal rules.');
    const rules = pairs.map((pair) => {
      const issue = validate(pair);
      if (issue) throw Error(issue);
      return { from: normalize(pair.from), to: normalize(pair.to) };
    });
    if (new Set(rules.map((r) => r.from)).size !== rules.length)
      throw Error('Choose one preference per phrase.');
    if (rules.some((a) => rules.some((b) => a.to === b.from)))
      throw Error('A preferred phrase is also flagged. Deselect one of the conflicting rules.');
    return rules;
  }

  // The preview and the offline writer both use the pairs in the TTF.
  function readRules(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    const invalid = () => {
      throw Error('Choose a Recall TTF with valid rules.');
    };
    if (bytes.length < 28 || bytes.length > 8 * 1024 * 1024 || view(bytes).getUint32(0) !== 0x10000)
      invalid();
    const count = read(bytes, 4);
    const directoryEnd = 12 + count * 16;
    if (count > 256 || directoryEnd > bytes.length) invalid();
    const data = view(bytes);
    let profile;
    for (let p = 12; p < directoryEnd; p += 16) {
      if (data.getUint32(p) !== 0x52434c4c) continue; // RCLL
      const offset = data.getUint32(p + 8);
      const length = data.getUint32(p + 12);
      if (
        profile ||
        offset < directoryEnd ||
        offset % 4 ||
        !length ||
        length > 8192 ||
        offset + length > bytes.length
      )
        invalid();
      try {
        profile = JSON.parse(
          new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(offset, offset + length)),
        );
      } catch {
        invalid();
      }
      if (profile?.version !== 1 || !Array.isArray(profile.rules) || profile.rules.some((pair) => !pair))
        invalid();
    }
    if (!profile) invalid();
    return normalizeRules(profile.rules);
  }

  function compile(base, pairs, starter = false) {
    const rules = normalizeRules(pairs);
    if (!starter && !rules.length) throw Error('Choose a rule or enable the starter checks.');
    const tables = unpack(new Uint8Array(base));
    const meta = { version: 1, rules };
    const metadata = tag(JSON.stringify(meta));
    // Give different preferences different family names in the font menu.
    let id = starter ? 1 : 0;
    for (const b of metadata) id = (Math.imul(id, 31) + b) >>> 0;
    const family = 'Recall ' + id.toString(16).padStart(8, '0').toUpperCase();
    tables.set('name', names(tables.get('name'), family));
    tables.set('GSUB', substitutions(tables.get('GSUB'), rules, starter));
    tables.set('RCLL', metadata);
    const bytes = pack(tables);
    return { family, bytes, rules: readRules(bytes) };
  }

  // Glyph IDs from Recall.ttf's cmap, word-boundary coverage (including
  // marked letters) and the 240 built-in checks in GSUB lookup order.
  const layout = {
    // prettier-ignore
    glyphs:{
    " ":461, "!":320, "\"":355, "#":338, "$":253, "%":447, "&":319, "'":354, "(":324, ")":325,
    "*":394, "+":376, ",":362, "-":344, ".":363, "/":340, "0":258, "1":259, "2":260, "3":261,
    "4":262, "5":263, "6":264, "7":265, "8":266, "9":267, ":":365, ";":367, "<":373, "=":375,
    ">":374, "?":322, "@":330, "A":2, "B":16, "C":18, "D":21, "E":23, "F":34, "G":35, "H":38,
    "I":41, "J":51, "K":52, "L":55, "M":58, "N":61, "O":66, "P":84, "Q":86, "R":87, "S":90, "T":93,
    "U":95, "V":109, "W":112, "X":117, "Y":119, "Z":127, "[":326, "\\":343, "]":327, "^":393,
    "_":392, "`":449, "a":130, "b":143, "c":146, "d":149, "e":151, "f":160, "g":161, "h":164,
    "i":167, "j":179, "k":180, "l":183, "m":187, "n":190, "o":195, "p":207, "q":209, "r":210,
    "s":213, "t":217, "u":220, "v":230, "w":233, "x":238, "y":240, "z":248, "{":328, "|":341,
    "}":329, "~":381, "\u00a0":462, "\u00a1":321, "\u00a2":254, "\u00a3":256, "\u00a4":339,
    "\u00a5":255, "\u00a6":342, "\u00a7":405, "\u00a8":450, "\u00a9":397, "\u00aa":400,
    "\u00ab":371, "\u00ac":391, "\u00ae":396, "\u00af":453, "\u00b0":399, "\u00b1":380,
    "\u00b2":407, "\u00b3":408, "\u00b4":448, "\u00b5":223, "\u00b6":404, "\u00b7":368,
    "\u00b8":455, "\u00b9":406, "\u00ba":401, "\u00bb":372, "\u00bc":445, "\u00bd":444,
    "\u00be":446, "\u00bf":323, "\u00c0":5, "\u00c1":6, "\u00c2":7, "\u00c3":4, "\u00c4":3,
    "\u00c5":8, "\u00c6":13, "\u00c7":19, "\u00c8":24, "\u00c9":25, "\u00ca":26, "\u00cb":27,
    "\u00cc":44, "\u00cd":45, "\u00ce":46, "\u00cf":42, "\u00d0":494, "\u00d1":62, "\u00d2":70,
    "\u00d3":71, "\u00d4":72, "\u00d5":68, "\u00d6":67, "\u00d7":378, "\u00d8":69, "\u00d9":96,
    "\u00da":97, "\u00db":98, "\u00dc":99, "\u00dd":120, "\u00de":251, "\u00df":216, "\u00e0":135,
    "\u00e1":131, "\u00e2":132, "\u00e3":139, "\u00e4":133, "\u00e5":138, "\u00e6":140,
    "\u00e7":147, "\u00e8":153, "\u00e9":154, "\u00ea":155, "\u00eb":152, "\u00ec":171,
    "\u00ed":172, "\u00ee":173, "\u00ef":169, "\u00f0":252, "\u00f1":191, "\u00f2":199,
    "\u00f3":200, "\u00f4":201, "\u00f5":197, "\u00f6":196, "\u00f7":379, "\u00f8":198,
    "\u00f9":224, "\u00fa":225, "\u00fb":226, "\u00fc":221, "\u00fd":242, "\u00fe":145,
    "\u00ff":241, "\u0131":168, "\u0152":83, "\u0153":206, "\u02bb":512, "\u02bc":353, "\u02c6":451,
    "\u02da":454, "\u02dc":452, "\u0300":457, "\u0301":456, "\u0303":459, "\u0304":458,
    "\u0308":497, "\u0309":501, "\u0323":460, "\u2002":463, "\u2009":464, "\u200b":465,
    "\u2013":345, "\u2014":346, "\u2018":352, "\u2019":353, "\u201a":359, "\u201c":356,
    "\u201d":357, "\u201e":358, "\u2022":347, "\u2026":364, "\u2032":360, "\u2033":361,
    "\u2039":369, "\u203a":370, "\u2044":409, "\u20ac":257, "\u2122":398, "\u2191":479,
    "\u2193":480, "\u2212":377, "\ufeff":496,
},
    // prettier-ignore
    word:[
    2, 3, 4, 5, 6, 7, 8, 13, 16, 18, 19, 21, 23, 24, 25, 26, 27, 34, 35, 38, 41, 42, 44, 45, 46, 51,
    52, 55, 58, 61, 62, 66, 67, 68, 69, 70, 71, 72, 83, 84, 86, 87, 90, 93, 95, 96, 97, 98, 99, 109,
    112, 117, 119, 120, 127, 130, 131, 132, 133, 135, 138, 139, 140, 143, 145, 146, 147, 149, 151,
    152, 153, 154, 155, 160, 161, 164, 167, 168, 169, 171, 172, 173, 179, 180, 183, 187, 190, 191,
    195, 196, 197, 198, 199, 200, 201, 206, 207, 209, 210, 213, 216, 217, 220, 221, 223, 224, 225,
    226, 230, 233, 238, 240, 241, 242, 248, 251, 252, 258, 259, 260, 261, 262, 263, 264, 265, 266,
    267, 353, 354, 392, 400, 401, 406, 407, 408, 444, 445, 446, 451, 494, 512, 519, 521, 523, 525,
    527, 529, 531, 533, 535, 537, 539, 541, 543, 545, 547, 549, 551, 553, 555, 557, 559, 561, 563,
    565, 567, 569, 571, 573, 575, 577, 579, 581, 583, 585, 587, 589, 591, 593, 595, 597, 599, 601,
    603, 605, 607, 609, 611, 613, 615, 617, 619, 621, 623, 625, 627, 629, 631, 633, 635, 637, 639,
    641, 643, 645, 647, 649, 651, 653, 655, 657, 659, 661, 663, 665, 667, 669, 671, 673, 675, 677,
    679, 681, 683, 685, 687, 689, 691, 693, 695, 697, 699, 701, 703, 705, 707, 709, 711, 713, 715,
    717, 719, 721, 723, 725,
],
    // prettier-ignore
    checks:[
    "A ORGANIZATION", "AN COLLABORATOR", "A APPOINTMENT", "A APPLICATION", "A ALTERNATIVE",
    "A EXPLANATION", "A OPPORTUNITY", "A HONORARIUM", "A EXPERIMENT", "A INVITATION",
    "AN UNIVERSITY", "A APPLICANT", "A AFTERNOON", "A ASSISTANT", "A EXECUTIVE", "A EXCEPTION",
    "A INTERVIEW", "AN COLLEAGUE", "A HONORARY", "A AUDIENCE", "A UMBRELLA", "A ENGINEER",
    "A ESTIMATE", "A EMPLOYEE", "A ENTRANCE", "A INVESTOR", "A ORIGINAL", "AN CALENDAR",
    "AN DOCUMENT", "AN EUROPEAN", "A HEIRESS", "A ARTICLE", "A ADDRESS", "A UNUSUAL", "A UPGRADE",
    "A EXAMPLE", "A EDITION", "A INVOICE", "AN PARTNER", "AN PRIVATE", "AN PROFILE", "AN COMPANY",
    "AN MEETING", "AN QUALITY", "AN UNICORN", "AN UNIFORM", "A HOURLY", "A HONEST", "A HONOUR",
    "A ANSWER", "A ARTIST", "A AGENCY", "A AUTHOR", "A UPDATE", "A URGENT", "A E-MAIL", "A EDITOR",
    "A EFFECT", "A EFFORT", "A OBJECT", "A ONLINE", "A OUTAGE", "AN PERSON", "AN PENCIL",
    "AN CLIENT", "AN COLOUR", "AN FRIEND", "AN FOLDER", "AN NUMBER", "AN WINDOW", "AN TICKET",
    "AN SCREEN", "AN UNIQUE", "AN USEFUL", "A HONOR", "A APPLE", "A AWARD", "A AUDIT", "A EVENT",
    "A EMAIL", "A ERROR", "A EXTRA", "A INPUT", "A ISSUE", "A OFFER", "A OWNER", "A ORDER",
    "AN PAPER", "AN PHOTO", "AN PHONE", "AN COLOR", "AN CLASS", "AN DELAY", "AN GROUP", "AN HOUSE",
    "AN MODEL", "AN MONTH", "AN TABLE", "AN LOCAL", "AN SMALL", "AN UNION", "AN USUAL", "A HOUR",
    "A HEIR", "A IDEA", "A ITEM", "A ICON", "A OPEN", "A HTML", "AN CARD", "AN CALL", "AN DEAL",
    "AN FILE", "AN FONT", "AN HUGE", "AN NAME", "AN WEEK", "AN YEAR", "AN TEAM", "AN ROOM",
    "AN LINK", "AN BOOK", "AN USER", "AN UNIT", "A APP", "A API", "A MRI", "A SSL", "AN CAR",
    "AN DAY", "AN MAC", "AN USB", "A MBA", "A NDA", "AN URL", "A SDK", "A FBI", "AN ONE", "A AI",
    "AN UI", "AN UX", "PLEASE PLEASE", "BEFORE BEFORE", "THEIR THEIR", "ABOUT ABOUT", "AFTER AFTER",
    "WHERE WHERE", "FROM FROM", "WITH WITH", "YOUR YOUR", "THEY THEY", "WILL WILL", "WERE WERE",
    "THIS THIS", "JUST JUST", "OVER OVER", "INTO INTO", "THE THE", "FOR FOR", "AND AND", "OUR OUR",
    "YOU YOU", "SHE SHE", "ARE ARE", "CAN CAN", "WAS WAS", "HAS HAS", "BUT BUT", "NOT NOT", "TO TO",
    "AN AN", "IN IN", "ON ON", "OR OR", "OF OF", "BY BY", "WE WE", "HE HE", "IS IS", "IT IT",
    "AT AT", "AS AS", "MY MY", "DO DO", "A A", "COULD OF", "SHOULD OF", "WOULD OF", "MUST OF",
    "MIGHT OF", "EACHOTHER", "MORE BETTER", "MORE EASIER", "TEH", "RECIEVE", "SEPERATE",
    "DEFINATELY", "OCCURED", "WIERD", "ALOT", "AVAILIBLE", "BECUASE", "ADRESS", "BELEIVE",
    "ACCOMODATE", "UNTILL", "TOMOROW", "SUCESS", "CALENDER", "RECOMEND", "BEGINING", "TOMMOROW",
    "EXISTANCE", "INITAL", "APPLICATON", "FREIND", "MESAGE", "LENGHT", "PROBALY", "SENTANCE",
    "SEPERATELY", "COMMING", "FOWARD", "THIER", "Github", "Gitlab", "Linkedin", "Youtube",
    "Javascript", "Typescript", "MacOS", "Iphone", "Ipad", "OpenAi", "ChatGpt", "Wordpress",
    "Powerpoint", "Airpods", "Webkit", "IOS",
],
  };

  return { compile, validate, limit, checkTemplate, readRules };
})();
if (typeof module !== 'undefined') module.exports = RecallFont;
