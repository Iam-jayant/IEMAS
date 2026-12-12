/**
 * Renders the Markdown that language models actually write: headings of any
 * level, bulleted and numbered lists (nested), tables, quotes, rules, fenced
 * code, **bold**, _italic_ and `code`.
 *
 * Deliberately not a full Markdown engine: LLM output is untrusted text, and
 * this renderer has no links, images or HTML, so a prompt-injected answer
 * cannot render a phishing link or load a remote image.
 */
import { Fragment, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from './primitives';
import { font, hairline, radius, space, useTheme } from './theme';

export interface Span {
  text: string;
  bold?: boolean;
  italic?: boolean;
  code?: boolean;
}

export function parseInline(text: string): Span[] {
  const out: Span[] = [];
  // Underscores only mark emphasis at word edges, so ids like VMC_850 survive.
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|(?<![\w])_[^_]+_(?![\w])|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  // A marker that never closes is noise, not content.
  const plain = (s: string) => s.replace(/\*\*/g, '');
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: plain(text.slice(last, m.index)) });
    const tok = m[0];
    if (tok.startsWith('**') || tok.startsWith('__')) out.push({ text: tok.slice(2, -2), bold: true });
    else if (tok.startsWith('`')) out.push({ text: tok.slice(1, -1), code: true });
    else out.push({ text: tok.slice(1, -1), italic: true });
    last = m.index + tok.length;
  }
  if (last < text.length) out.push({ text: plain(text.slice(last)) });
  return out.filter((s) => s.text);
}

export type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string }
  | { type: 'rule' }
  | { type: 'item'; marker: string; depth: number; text: string }
  | { type: 'table'; header: string[]; rows: string[][] };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((c) => c.trim());
const isDivider = (line: string) => /^\s*\|?[\s:|-]+\|?\s*$/.test(line) && line.includes('-');

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trimEnd();
    if (!line.trim()) continue;

    if (/^\s*```/.test(line)) {
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]);
      blocks.push({ type: 'code', text: code.join('\n') });
      continue;
    }
    if (line.includes('|') && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const header = cells(line);
      const rows: string[][] = [];
      i += 1;
      while (i + 1 < lines.length && lines[i + 1].includes('|') && lines[i + 1].trim()) rows.push(cells(lines[++i]));
      blocks.push({ type: 'table', header, rows });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ type: 'rule' });
      continue;
    }
    const heading = /^\s*(#{1,6})\s*(.*?)\s*#*$/.exec(line);
    if (heading) {
      if (heading[2]) blocks.push({ type: 'heading', level: heading[1].length, text: heading[2] });
      continue;
    }
    const item = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      blocks.push({
        type: 'item',
        marker: /\d/.test(item[2]) ? item[2].replace(')', '.') : '•',
        depth: Math.min(2, Math.floor(item[1].length / 2)),
        text: item[3],
      });
      continue;
    }
    const quote = /^\s*>\s?(.*)$/.exec(line);
    if (quote) {
      blocks.push({ type: 'quote', text: quote[1] });
      continue;
    }
    blocks.push({ type: 'paragraph', text: line.trim() });
  }
  return blocks;
}

function Inline({ text }: { text: string }) {
  const t = useTheme();
  return (
    <>
      {parseInline(text).map((s, i) => (
        <AppText
          key={i}
          style={[
            s.bold && { fontFamily: font.semibold },
            s.italic && { color: t.c.textMuted },
            s.code && { fontFamily: font.mono, fontSize: 13 },
          ]}>
          {s.text}
        </AppText>
      ))}
    </>
  );
}

export function Markdown({ source }: { source: string }) {
  const t = useTheme();
  const blocks = parseBlocks(source);

  const render = (b: Block, i: number): ReactNode => {
    switch (b.type) {
      case 'heading':
        return (
          <AppText
            variant="heading"
            accessibilityRole="header"
            style={[b.level <= 2 && { fontSize: 18 }, i > 0 && { marginTop: space.sm }]}>
            <Inline text={b.text} />
          </AppText>
        );
      case 'item':
        return (
          <View style={[styles.item, { paddingLeft: b.depth * space.lg }]}>
            <AppText tone="muted" style={styles.marker}>
              {b.marker}
            </AppText>
            <AppText style={{ flex: 1 }}>
              <Inline text={b.text} />
            </AppText>
          </View>
        );
      case 'quote':
        return (
          <View style={[styles.quote, { borderLeftColor: t.c.surfacePressed }]}>
            <AppText tone="muted">
              <Inline text={b.text} />
            </AppText>
          </View>
        );
      case 'code':
        return (
          <View style={[styles.code, { backgroundColor: t.c.surface }]}>
            <AppText variant="mono">{b.text}</AppText>
          </View>
        );
      case 'rule':
        return <View style={{ height: hairline, backgroundColor: t.c.border }} />;
      case 'table':
        return (
          <View style={[styles.table, { backgroundColor: t.c.surface }]}>
            {[b.header, ...b.rows].map((row, r) => (
              <View
                key={r}
                style={[styles.tableRow, r > 0 && { borderTopWidth: hairline, borderTopColor: t.c.border }]}>
                {b.header.map((_, c) => (
                  <AppText
                    key={c}
                    variant="caption"
                    tone={r === 0 ? 'faint' : 'default'}
                    style={[styles.cell, c > 0 && { textAlign: 'right' }]}>
                    <Inline text={row[c] ?? ''} />
                  </AppText>
                ))}
              </View>
            ))}
          </View>
        );
      default:
        return (
          <AppText>
            <Inline text={b.text} />
          </AppText>
        );
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      {blocks.map((b, i) => (
        <Fragment key={i}>{render(b, i)}</Fragment>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', gap: space.sm },
  marker: { minWidth: 16 },
  quote: { borderLeftWidth: 3, paddingLeft: space.md },
  code: { borderRadius: radius.md, padding: space.md },
  table: { borderRadius: radius.md, paddingHorizontal: space.md },
  tableRow: { flexDirection: 'row', gap: space.sm, paddingVertical: space.sm },
  cell: { flex: 1 },
});
