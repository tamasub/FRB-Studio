/* FRB Comment Component (2026-12-19; identification rule 2026-12-30).
   A comment is ordinary Markdown data: a standalone HTML comment block
   inside the document string. Since 2026-12-30 the marker itself carries
   the identification: '<!-- ' (a space right after <!--) is a real
   comment, while '<!--name' with no space is a component block owned by
   the field registry / document flow, never a comment. This component
   owns only the parsing of one comment block and its rendered marker /
   toggle icon. It knows nothing about the editor toolbar, persistence,
   or the document. */
(function (g) {
  'use strict';

  // Parse a block comment starting at lines[0] (already de-indented by the
  // caller). Returns {start:0, end, text, summary} or null when the lines do
  // not form one complete standalone comment block. An unterminated comment
  // is not a comment: broken syntax stays visible as ordinary text.
  function parse(lines) {
    if (!Array.isArray(lines) || !lines.length) return null;
    const head = lines[0].replace(/^[ \t]*/, '');
    // Real comments only: '<!--name' is a component, not a comment.
    if (!head.startsWith('<!-- ')) return null;
    for (let end = 0; end < lines.length; end++) {
      const close = lines[end].indexOf('-->', end === 0 ? lines[end].indexOf('<!--') + 4 : 0);
      if (close < 0) continue;
      // Nothing but whitespace may follow the closing marker on its line.
      if (lines[end].slice(close + 3).trim()) return null;
      const raw = lines.slice(0, end + 1).join('\n');
      const open = raw.indexOf('<!--');
      const text = raw.slice(open + 4, raw.lastIndexOf('-->')).trim();
      const first = text.split('\n').map(s => s.trim()).find(Boolean) || '';
      const summary = first + (text.includes('\n') && first ? ' …' : '');
      return {start: 0, end, text, summary};
    }
    return null;
  }

  const bubbleIcon = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.5 1.5 4.7 3.8 6L5 21l4.4-2.2c.8.2 1.7.2 2.6.2 5.5 0 10-3.6 10-8S17.5 3 12 3z" fill="#bfe0f7" stroke="#7db8e8"/><circle cx="8" cy="11" r="1.4" fill="#4a90d9"/><circle cx="12" cy="11" r="1.4" fill="#4a90d9"/><circle cx="16" cy="11" r="1.4" fill="#4a90d9"/></svg>';

  // Rendered marker for one comment block in Live Preview. The summary is
  // text only; comment content is never interpreted as HTML or Markdown.
  function render(block) {
    const node = document.createElement('span');
    node.className = 'frb-comment-marker';
    const icon = document.createElement('span');
    icon.className = 'frb-comment-marker-icon';
    icon.innerHTML = bubbleIcon;
    const label = document.createElement('span');
    label.className = 'frb-comment-marker-text';
    label.textContent = block.text || 'コメント';
    node.append(icon, label);
    node.title = block.text || 'コメント';
    return node;
  }

  // Presentation of the comment-layer toggle. Placement, visibility of the
  // button itself, and the toggle state belong to the toolbar owner.
  function toggleButton(button, count, visible) {
    button.type = 'button';
    button.classList.add('frb-comment-toggle');
    button.classList.toggle('frb-comment-toggle-off', !visible);
    button.setAttribute('aria-pressed', String(!!visible));
    const label = visible ? 'コメントを隠す' : 'コメントを表示';
    button.title = label + '（' + count + '件）';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = bubbleIcon;
    const badge = document.createElement('span');
    badge.className = 'frb-comment-badge';
    badge.textContent = String(count);
    button.append(badge);
    return button;
  }

  // Canonical source form for edited comment text. The editor owns where
  // this lands in the document; the comment form itself lives here. The
  // space after <!-- is the comment identification, so the multi-line
  // form keeps it too ('<!-- \n...\n-->') and round-trips through parse.
  function serialize(text) {
    const body = String(text).trim();
    return body.includes('\n') ? '<!-- \n' + body + '\n-->' : '<!-- ' + body + ' -->';
  }

  g.FRBCommentComponent = {parse, render, toggleButton, serialize};
})(typeof window !== 'undefined' ? window : globalThis);
