import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { DAY, HOUR, type HistoryPoint } from '@/domain/history';

import { EnergyBars } from '../charts/energy-bars';
import { LoadProfile, niceMax } from '../charts/load-profile';
import { StateStrip } from '../charts/state-strip';
import { LineChart } from '../line-chart';

const layout = { nativeEvent: { layout: { width: 320, height: 200, x: 0, y: 0 } } };

/** Charts draw only once they know their width. */
async function measure() {
  const image = screen.queryByRole('image');
  const node = image ?? screen.root!;
  for (const view of node.queryAll((n) => typeof n.props.onLayout === 'function')) {
    await act(async () => {
      fireEvent(view, 'layout', layout);
    });
  }
}

const load = (hours: number[], v: number) => hours.map((h) => ({ t: h * HOUR, v }));

describe('niceMax', () => {
  it('rounds the axis up to a readable step', () => {
    expect(niceMax(0)).toBe(10);
    expect(niceMax(37)).toBe(50);
    expect(niceMax(180)).toBe(200);
  });
});

describe('LoadProfile', () => {
  it('reads out the latest load and the peak of the day', async () => {
    await render(
      <LoadProfile
        today={[...load([1, 2], 40), ...load([3], 90), ...load([4], 60)]}
        yesterday={load([1, 2, 3, 4], 55)}
        dayStart={0}
        bucketMs={HOUR}
      />,
    );
    await measure();
    expect(screen.getByRole('image').props.accessibilityLabel).toMatch(/Latest 60.*Peak 90/);
    expect(screen.getByText(/Yesterday 55/)).toBeTruthy();
  });

  it('copes with a day that has no data yet', async () => {
    await render(<LoadProfile today={[]} yesterday={[]} dayStart={0} bucketMs={HOUR} />);
    await measure();
    expect(screen.getByRole('image').props.accessibilityLabel).toContain('No data');
  });
});

describe('EnergyBars', () => {
  it('totals working and idle energy', async () => {
    await render(
      <EnergyBars
        bars={[
          { key: 1, label: '10:00', working: 12, idle: 1 },
          { key: 2, label: '11:00', working: 8, idle: 2 },
        ]}
      />,
    );
    await measure();
    expect(screen.getByRole('image').props.accessibilityLabel).toMatch(/20.*working.*3.*idle/);
  });
});

describe('StateStrip and LineChart', () => {
  const point = (hour: number, kw: number): HistoryPoint => ({
    meterId: 'M1',
    t: hour * HOUR,
    kw,
    kwMax: kw,
    pf: 0.9,
    voltage: 415,
    current: 10,
  });

  it('draws a machine day without crashing, including an off gap', async () => {
    const tree = await render(
      <StateStrip
        points={[point(1, 12), point(2, 3), point(3, 0), point(5, 12)]}
        reference={20}
        dayStart={0}
        bucketMs={DAY / 24}
      />,
    );
    await measure();
    expect(tree.toJSON()).toBeTruthy();
  });

  it('summarises a trace for screen readers', async () => {
    await render(<LineChart points={load([1, 2, 3], 5)} format={(v) => `${v} kW`} label="Power" zero />);
    await measure();
    expect(screen.getByRole('image').props.accessibilityLabel).toContain('Latest 5 kW');
  });
});
