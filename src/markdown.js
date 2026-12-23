'use strict';

/* =========================================================
   Safe Markdown subset for chat messages.
   Builds DOM nodes and puts all message text in through text
   nodes, so a message can never inject HTML.
   Supports: code blocks and spans, headings, lists (nested),
   tables, rules, links, bold and italic.
   ========================================================= */

window.renderMarkdown = (() => {
  const FENCE_OPEN = /^(\s*)```\s*([^`\s]*)[^`]*$/;
  const FENCE_CLOSE = /^\s*```\s*$/;
  const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
  const LIST_ITEM = /^(\s*)(?:([-*+•])|(\d{1,3})[.)])\s+(.*)$/;
  const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
  const TABLE_DIVIDER = /^\s*\|?(\s*:?-+:?\s*\|)+(\s*:?-+:?\s*)?$/;
  // `code` | [text](url) | bare url | **bold** | *italic*
  const INLINE = /(`+)(.+?)\1|\[([^\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)|(https?:\/\/[^\s<>"'`]+)|\*\*(.+?)\*\*(?!\*)|\*([^\s*](?:[^*]*[^\s*])?)\*/g;

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function link(href) {
    const a = element('a');
    a.href = href; // always http(s): both patterns above require it
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  // Drops punctuation that ends the sentence rather than the address.
  function trimUrl(url) {
    let s = url;
    for (;;) {
      const last = s.slice(-1);
      const unmatched = (open) => s.split(open).length < s.split(last).length;
      if (/[.,;:!?*»”]/.test(last) || (last === ')' && unmatched('(')) || (last === ']' && unmatched('['))) {
        s = s.slice(0, -1);
      } else {
        return s;
      }
    }
  }

  function inline(text, parent, inLink = false) {
    const pattern = new RegExp(INLINE);
    let done = 0;
    let match;
    while ((match = pattern.exec(text))) {
      const [whole, , code, label, href, url, bold, italic] = match;
      // "*" right after a letter, digit or "*" is not italics: a*b*c, **/*.xml
      if (italic !== undefined && /[\p{L}\p{N}*]/u.test(text.charAt(match.index - 1))) {
        pattern.lastIndex = match.index + 1;
        continue;
      }
      // Inside a link label, addresses stay plain text: links can't nest.
      if (inLink && (href || url)) continue;
      let node;
      let length = whole.length;
      if (code !== undefined) {
        node = element('code', '', code);
      } else if (href) {
        node = link(href);
        inline(label, node, true);
      } else if (url) {
        const address = trimUrl(url);
        length = address.length;
        node = link(address);
        node.textContent = address;
      } else {
        node = element(bold !== undefined ? 'strong' : 'em');
        inline(bold ?? italic, node, inLink);
      }
      parent.append(text.slice(done, match.index), node);
      done = match.index + length;
      pattern.lastIndex = done;
    }
    parent.append(text.slice(done));
  }

  function codeBlock(code, language, copyLabel) {
    const button = element('button', 'copy-btn');
    button.type = 'button';
    button.title = copyLabel;
    button.setAttribute('aria-label', copyLabel);
    button.innerHTML = window.ICONS?.copy ?? '⧉'; // our own markup, not message text

    const header = element('div', 'code-block-header');
    header.append(element('span', 'code-lang', language), button);

    const pre = element('pre');
    pre.append(element('code', '', code));

    const block = element('div', 'code-block');
    block.append(header, pre);
    return block;
  }

  function table(rows) {
    const cells = (row) => row.trim().replace(/^\||\|$/g, '').split('|');
    const node = element('table');
    rows.forEach((row, i) => {
      const tr = element('tr');
      cells(row).forEach((text) => {
        const cell = element(i === 0 ? 'th' : 'td');
        inline(text.trim(), cell);
        tr.append(cell);
      });
      node.append(tr);
    });
    const wrap = element('div', 'table-wrap');
    wrap.append(node);
    return wrap;
  }

  // Reads a list starting at lines[start], nesting by indentation.
  // Returns the index of the first line after it.
  function list(lines, start, parent) {
    const open = []; // { node, indent }, outermost first
    let item;
    let i = start;
    for (; i < lines.length; i++) {
      const line = lines[i];
      const match = RULE.test(line) ? null : line.match(LIST_ITEM);
      if (!match) {
        // A blank line between two items keeps the list going.
        if (!line.trim() && LIST_ITEM.test(lines[i + 1] || '')) continue;
        // An indented line continues the previous item.
        if (item && /^\s{2,}\S/.test(line) && !FENCE_OPEN.test(line)) {
          item.append(element('br'));
          inline(line.trim(), item);
          continue;
        }
        break;
      }

      const [, space, bullet, number, text] = match;
      const indent = space.length;
      const tag = bullet ? 'UL' : 'OL';
      while (open.length > 1 && indent < open[open.length - 1].indent) open.pop();
      let current = open[open.length - 1];
      const nested = current && indent >= current.indent + 2;

      if (!current || nested || current.node.tagName !== tag) {
        const node = element(tag);
        if (number) node.start = Number(number);
        if (!current) parent.append(node);
        else if (nested) current.node.lastElementChild.append(node);
        else current.node.after(node);
        if (current && !nested) open.pop();
        current = { node, indent };
        open.push(current);
      }

      item = element('li');
      inline(text, item);
      current.node.append(item);
    }
    return i;
  }

  return function renderMarkdown(source, copyLabel) {
    const lines = String(source).replace(/\r\n?/g, '\n').split('\n');
    const root = document.createDocumentFragment();
    let paragraph = [];

    const flush = () => {
      if (!paragraph.length) return;
      const p = element('p');
      paragraph.forEach((line, i) => {
        if (i > 0) p.append(element('br'));
        inline(line, p);
      });
      root.append(p);
      paragraph = [];
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let match;
      if ((match = line.match(FENCE_OPEN))) {
        flush();
        const indent = new RegExp(`^\\s{0,${match[1].length}}`);
        const code = [];
        // An unclosed block (a cut-off answer) runs to the end.
        while (++i < lines.length && !FENCE_CLOSE.test(lines[i])) code.push(lines[i].replace(indent, ''));
        root.append(codeBlock(code.join('\n'), match[2], copyLabel));
      } else if (!line.trim()) {
        flush();
      } else if (RULE.test(line)) {
        flush();
        root.append(element('hr'));
      } else if ((match = line.match(HEADING))) {
        flush();
        const heading = element(`h${Math.min(match[1].length, 3)}`);
        inline(match[2], heading);
        root.append(heading);
      } else if (line.includes('|') && TABLE_DIVIDER.test(lines[i + 1] || '')) {
        flush();
        const rows = [line];
        i++; // the divider
        while (lines[i + 1]?.includes('|')) rows.push(lines[++i]);
        root.append(table(rows));
      } else if (LIST_ITEM.test(line)) {
        flush();
        i = list(lines, i, root) - 1;
      } else {
        paragraph.push(line);
      }
    }
    flush();
    return root;
  };
})();
