import { fireEvent, render, screen } from '@testing-library/react-native';

import { AppError } from '@/lib/errors';

import { parseInline } from '../markdown';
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
