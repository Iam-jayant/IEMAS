import { render, screen } from '@testing-library/react-native';

import { LineChart } from '../line-chart';
import { Markdown } from '../markdown';
import { EmptyState } from '../states';

test('Markdown renders headings, lists and paragraphs', async () => {
  await render(<Markdown source={'# Title\n\nSome **bold** text\n\n- one\n- two\n\n1. first'} />);
  expect(screen.getByText('Title')).toBeTruthy();
  expect(screen.getByText('bold')).toBeTruthy();
  expect(screen.getByText('one')).toBeTruthy();
  expect(screen.getByText('1.')).toBeTruthy();
});

test('LineChart exposes an accessible summary', async () => {
  await render(
    <LineChart
      label="Active power"
      format={(v) => `${v} kW`}
      points={[
        { t: 0, v: 1 },
        { t: 1, v: 3 },
      ]}
    />,
  );
  expect(screen.getByLabelText('Active power chart. Latest 3 kW. Range 1 kW to 3 kW.')).toBeTruthy();
});

test('LineChart says when there is no data', async () => {
  await render(<LineChart label="PF" format={String} points={[]} />);
  expect(screen.getByLabelText('PF: no data')).toBeTruthy();
});

test('EmptyState renders its action', async () => {
  await render(<EmptyState title="Nothing" action={{ label: 'Reset', onPress: () => undefined }} />);
  expect(screen.getByRole('button', { name: 'Reset' })).toBeTruthy();
});
