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

  // Give each match its own clock. Typing the next word must not postpone
  // a finished phrase. Allow a little longer for a word still at the caret.
  function plan(text, rules, pending, now) {
    const previous = new Map(pending.map((edit) => [edit.start, edit]));
    const phrases = rules.map(({ from }) => from);
    const longest = phrases.reduce((max, phrase) => Math.max(max, phrase.length), 0);
    return changes(text, rules).map((edit) => {
      const last = previous.get(edit.start);
      const seen =
        last && last.end === edit.end && last.replacement === edit.replacement ? last.seen : now;
      // Don't turn "web s" into "online s" while "web site" can still match.
      if (text.length - edit.start < longest) {
        const tail = text.slice(edit.start).replace(/[‘’]/g, "'");
        if (phrases.some((phrase) => phrase.length > tail.length && phrase.startsWith(tail))) {
          return { ...edit, seen, due: now + 760 };
        }
      }
      const unfinished = edit.end === text.length && /[\p{L}\p{N}]$/u.test(text);
      return { ...edit, seen, due: seen + (unfinished ? 760 : 440) };
    });
  }

  // Move old corrections with a user edit. A correction that was itself
  // changed must lose its underline and cannot be restored over new text.
  function rebase(ranges, before, after) {
    if (!ranges.length || before === after) return ranges;
    const delta = after.length - before.length;
    let left = 0,
      right = before.length;
    while (left < Math.min(before.length, after.length) && before[left] === after[left]) left++;
    while (right > left && right + delta > left && before[right - 1] === after[right + delta - 1])
      right--;
    return ranges.flatMap((range) => {
      if (range.end <= left) return [range];
      if (range.start >= right)
        return [{ ...range, start: range.start + delta, end: range.end + delta }];
      return [];
    });
  }

  function attach(field, toggle, undo, feedback) {
    let timer, expiry;
    let rules = [],
      pending = [],
      history = [],
      ignored = [];
    let before = field.value;
    let originalCaret;
    const now = () => performance.now();

    function sync() {
      if (!feedback.hasChildNodes()) return;
      feedback.style.width = field.clientWidth + 'px';
      feedback.scrollTop = field.scrollTop;
      feedback.scrollLeft = field.scrollLeft;
    }
    field.addEventListener('scroll', sync);
    new ResizeObserver(sync).observe(field);

    function paint() {
      clearTimeout(expiry);
      undo.hidden = !history.length;
      feedback.replaceChildren();
      const time = now();
      const visible = history.filter((item) => item.until > time);
      if (!visible.length) return;
      feedback.style.fontFamily = field.style.fontFamily;
      let cursor = 0,
        next = Infinity;
      const text = field.value;
      for (const { start, end, until } of visible) {
        const span = document.createElement('span');
        span.textContent = text.slice(start, end);
        feedback.append(text.slice(cursor, start), span);
        cursor = end;
        next = Math.min(next, until);
      }
      feedback.append(text.slice(cursor));
      sync();
      expiry = setTimeout(paint, Math.ceil(next - time));
    }

    function reset() {
      clearTimeout(timer);
      pending = [];
      history = [];
      ignored = [];
      originalCaret = undefined;
      before = field.value;
      paint();
    }

    function arm() {
      clearTimeout(timer);
      if (!pending.length) return;
      const due = pending.reduce((t, e) => Math.min(t, e.due), Infinity);
      timer = setTimeout(correct, Math.max(0, Math.ceil(due - now())));
    }

    function correct() {
      if (field.selectionStart !== field.selectionEnd || field.value !== before) return;
      const time = now();
      const ready = pending.filter((e) => e.due <= time);
      pending = pending.filter((e) => e.due > time);
      if (!ready.length) return arm();
      if (!history.length) originalCaret = field.selectionStart;
      replace(ready, true);
      arm();
    }

    function replace(edits, forward) {
      const caret = field.selectionStart;
      let position = caret,
        cursor = 0,
        text = '';
      const reverse = [];
      // Preserve offsets of later matches and the user's caret even when
      // the replacement is a different length from the original phrase.
      const tracking = [...pending, ...history, ...ignored].sort((a, b) => a.start - b.start);
      let index = 0;
      function moveThrough(limit) {
        const shift = text.length - cursor;
        while (index < tracking.length && tracking[index].start < limit) {
          const item = tracking[index++];
          item.start += shift;
          item.end += shift;
        }
      }
      const until = now() + 2000;
      for (const edit of edits) {
        moveThrough(edit.start);
        text += before.slice(cursor, edit.start);
        const start = text.length;
        text += edit.replacement;
        cursor = edit.end;
        if (caret >= cursor) position = text.length + caret - cursor;
        else if (caret > edit.start) position = text.length;
        reverse.push({
          start,
          end: text.length,
          replacement: before.slice(edit.start, edit.end),
          until,
        });
      }
      moveThrough(Infinity);
      before = text + before.slice(cursor);
      const scroll = field.scrollTop;
      field.value = before;
      field.scrollTop = scroll;
      field.setSelectionRange(position, position);
      if (forward) history = history.concat(reverse).sort((a, b) => a.start - b.start);
      else ignored = ignored.concat(reverse);
      paint();
    }

    function schedule(event) {
      if (!event) reset();
      if (event?.isComposing || !toggle.checked || !rules.length) return;
      const text = field.value;
      if (text !== before) originalCaret = undefined;
      pending = rebase(pending, before, text);
      history = rebase(history, before, text);
      ignored = rebase(ignored, before, text);
      before = text;
      // Neither a correction nor an undo should be rewritten on the next keystroke.
      const protectedRanges = [...history, ...ignored].sort((a, b) => a.start - b.start);
      let index = 0;
      pending = plan(text, rules, pending, now()).filter((edit) => {
        while (protectedRanges[index]?.end <= edit.start) index++;
        return !protectedRanges[index] || protectedRanges[index].start >= edit.end;
      });
      paint();
      arm();
    }

    function restore() {
      if (!history.length) return;
      clearTimeout(timer);
      pending = [];
      const edits = history;
      history = [];
      replace(edits, false);
      if (originalCaret !== undefined) field.setSelectionRange(originalCaret, originalCaret);
      originalCaret = undefined;
      field.focus();
    }

    field.addEventListener('input', schedule);
    field.addEventListener('compositionstart', reset);
    field.addEventListener('compositionend', schedule);
    field.addEventListener('keydown', (event) => {
      if (
        history.length &&
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z'
      ) {
        event.preventDefault();
        restore();
      }
    });
    toggle.onchange = () => schedule();
    undo.onclick = restore;
    return {
      schedule,
      setRules(pairs) {
        reset();
        rules = pairs;
        toggle.disabled = !rules.length;
      },
    };
  }
  return { changes, plan, rebase, attach };
})();
if (typeof module !== 'undefined') module.exports = RecallCorrect;
