/**
 * Renders the Markdown subset the assistant produces: paragraphs, #/##
 * headings, "- " and "1. " lists, **bold**, _italic_ and `code`.
 *
 * Deliberately not a full Markdown engine: LLM output is untrusted text, and a
 * minimal renderer has no links, images or HTML, so a prompt-injected answer
 * cannot render a phishing link or load a remote image.
 */
import { Fragment, type ReactNode } from 'react';
import { View } from 'react-native';

import { AppText } from './primitives';
import { font, space, useTheme } from './theme';

export function parseInline(text: string): { text: string; bold?: boolean; italic?: boolean; code?: boolean }[] {
  const out: { text: string; bold?: boolean; italic?: boolean; code?: boolean }[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|_[^_]+_|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index) });
    const tok = m[0];
    if (tok.startsWith('**')) out.push({ text: tok.slice(2, -2), bold: true });
    else if (tok.startsWith('`')) out.push({ text: tok.slice(1, -1), code: true });
    else out.push({ text: tok.slice(1, -1), italic: true });
    last = m.index + tok.length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

function Inline({ text, tone }: { text: string; tone?: 'muted' }) {
  const t = useTheme();
  return (
    <>
      {parseInline(text).map((s, i) => (
        <AppText
          key={i}
          tone={tone}
          style={[
            s.bold && { fontFamily: font.semibold },
            s.italic && { color: t.c.textFaint },
            s.code && { fontFamily: font.mono },
          ]}>
          {s.text}
        </AppText>
      ))}
    </>
  );
}

export function Markdown({ source }: { source: string }) {
  const blocks: ReactNode[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let list: { ordered: boolean; items: string[] } | null = null;

  const flush = () => {
    if (!list) return;
    const l = list;
    blocks.push(
      <View key={`l${blocks.length}`} style={{ gap: space.xs }}>
        {l.items.map((item, i) => (
          <View key={i} style={{ flexDirection: 'row', gap: space.sm }}>
            <AppText tone="muted">{l.ordered ? `${i + 1}.` : '•'}</AppText>
            <AppText style={{ flex: 1 }}>
              <Inline text={item} />
            </AppText>
          </View>
        ))}
      </View>,
    );
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      if (list && list.ordered !== isOrdered) flush();
      list ??= { ordered: isOrdered, items: [] };
      list.items.push((bullet ?? ordered)![1]);
      continue;
    }
    flush();
    if (!line.trim()) continue;
    const heading = /^#{1,3}\s+(.*)$/.exec(line);
    blocks.push(
      heading ? (
        <AppText key={`h${blocks.length}`} variant="heading">
          <Inline text={heading[1]} />
        </AppText>
      ) : (
        <AppText key={`p${blocks.length}`}>
          <Inline text={line} />
        </AppText>
      ),
    );
  }
  flush();
  return (
    <View style={{ gap: space.sm }}>
      {blocks.map((b, i) => (
        <Fragment key={i}>{b}</Fragment>
      ))}
    </View>
  );
}
