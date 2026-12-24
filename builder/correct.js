'use strict';

// Only the local preview edits text. The font itself supplies the marks.
const RecallCorrect = (() => {
  function changes(text, rules) {
    if (!rules.length) return [];
    const pairs = new Map(rules.map(({ from, to }) => [from, to.replaceAll("'", '’')]));
    const phrases = [...pairs.keys()]
      .sort((a, b) => b.length - a.length)
      .map((phrase) => phrase.replaceAll('.', '\\.').replaceAll("'", "['‘’]"));
    const word = "[\\p{L}\\p{M}\\p{N}_'‘’]";
    const pattern = new RegExp('(?<!' + word + ')(?:' + phrases.join('|') + ')(?!' + word + ')', 'gu');
    // Plan one pass over the original, so a replacement never triggers another rule.
    return Array.from(text.matchAll(pattern), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
      replacement: pairs.get(match[0].replace(/[‘’]/g, "'")),
    }));
  }

  function attach(field, toggle, undo) {
    let timer;
    let original;
    let rules = [];

    function cancel() {
      clearTimeout(timer);
      original = null;
      undo.hidden = true;
    }

    function correct() {
      const before = field.value;
      const edits = changes(before, rules);
      if (!edits.length || field.selectionStart !== field.selectionEnd) return;
      original = { text: before, caret: field.selectionStart };
      let offset = 0;
      let next = 0;
      function step() {
        if (field.selectionStart !== field.selectionEnd) return;
        const caret = field.selectionStart;
        // Show the first two changes separately, then finish long passages in one edit.
        const batch = next < 2 ? [edits[next]] : edits.slice(next);
        const start = batch[0].start + offset;
        let position = caret;
        let end = start;
        let result = '';
        for (const edit of batch) {
          result += field.value.slice(end, edit.start + offset) + edit.replacement;
          end = edit.end + offset;
          if (caret >= end) position = start + result.length + caret - end;
          else if (caret > edit.start + offset) position = start + result.length;
        }
        field.setRangeText(result, start, end, 'end');
        field.setSelectionRange(position, position);
        undo.hidden = false;
        offset += result.length - (end - start);
        next += batch.length;
        if (next < edits.length) timer = setTimeout(step, 520);
      }
      step();
    }

    function schedule(event) {
      cancel();
      if (toggle.checked && rules.length && !event?.isComposing) timer = setTimeout(correct, 800);
    }

    function restore() {
      if (!original) return;
      field.value = original.text;
      field.setSelectionRange(original.caret, original.caret);
      cancel();
      field.focus();
    }

    field.addEventListener('input', schedule);
    field.addEventListener('compositionstart', cancel);
    field.addEventListener('compositionend', schedule);
    field.addEventListener('keydown', (event) => {
      if (
        original &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z'
      ) {
        event.preventDefault();
        restore();
      }
    });
    toggle.onchange = () => (toggle.checked ? schedule() : clearTimeout(timer));
    undo.onclick = restore;

    return {
      schedule,
      setRules(pairs) {
        cancel();
        rules = pairs;
        toggle.disabled = !rules.length;
      },
    };
  }
  return { changes, attach };
})();
if (typeof module !== 'undefined') module.exports = RecallCorrect;
