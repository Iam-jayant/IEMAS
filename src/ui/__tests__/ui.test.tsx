import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppError } from '@/lib/errors';

import { parseBlocks, parseInline } from '../markdown';
import { ErrorState } from '../states';

describe('parseInline', () => {
  it('splits bold, italic and code spans', () => {
    expect(parseInline('a **b** _c_ `d`')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' ' },
      { text: 'c', italic: true },
      { text: ' ' },
      { text: 'd', code: true },
    ]);
  });
  it('leaves links as plain text (no clickable URLs from the LLM)', () => {
    expect(parseInline('[click](https://evil.example)')).toEqual([{ text: '[click](https://evil.example)' }]);
  });
});

describe('model answers', () => {
  it('turns every heading level into a heading, never showing #', () => {
    expect(parseBlocks('#### Peak load\n##Summary')).toEqual([
      { type: 'heading', level: 4, text: 'Peak load' },
      { type: 'heading', level: 2, text: 'Summary' },
    ]);
  });

  it('reads tables, nested lists, rules and fenced code', () => {
    const blocks = parseBlocks('| Meter | kW |\n|---|---:|\n| SPARE | 0 |\n---\n  - nested\n```\n# not a heading\n```');
    expect(blocks).toEqual([
      { type: 'table', header: ['Meter', 'kW'], rows: [['SPARE', '0']] },
      { type: 'rule' },
      { type: 'item', marker: '•', depth: 1, text: 'nested' },
      { type: 'code', text: '# not a heading' },
    ]);
  });

  it('keeps underscores inside identifiers and drops unclosed bold', () => {
    expect(parseInline('CNC_04_A is **high')).toEqual([{ text: 'CNC_04_A is high' }]);
  });
});

describe('ErrorState', () => {
  // RNTL 14: render and fireEvent are async (React 19 concurrent rendering).
  it('shows friendly copy and retries', async () => {
    const onRetry = jest.fn();
    await render(<ErrorState error={new AppError('timeout', 'raw')} onRetry={onRetry} />);
    expect(screen.getByText('Server is slow to respond')).toBeTruthy();
    expect(screen.queryByText('raw')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalled();
  });
});
