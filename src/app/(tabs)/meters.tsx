import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { useAlerts, useLatestReadings, useMeters, useThresholds } from '@/data/hooks';
import { stateOf, type MachineState } from '@/domain/history';
import { connectivityOf } from '@/domain/rules';
import { Chips } from '@/features/home-filters';
import { MeterCard } from '@/features/meter-card';
import { formatPower } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { Icon } from '@/ui/icon';
import { Search } from '@/ui/icons';
import { Segmented, TextField } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { space, useTheme } from '@/ui/theme';

type Filter = 'all' | MachineState;
type Sort = 'load' | 'name' | 'alerts';

export default function MetersScreen() {
  const t = useTheme();
  const meters = useMeters();
  const latest = useLatestReadings();
  const alerts = useAlerts({ activeOnly: true });
  const now = useNow();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<Sort>('load');
  const [refreshing, setRefreshing] = useState(false);

  const ids = useMemo(() => meters.data?.map((m) => m.meter_id) ?? [], [meters.data]);
  const limits = useThresholds(ids);

  const all = (meters.data ?? []).map((meter) => {
    const reading = latest.data?.find((r) => r.meter_id === meter.meter_id);
    const online = connectivityOf(reading?.timestamp, now) === 'online';
    const limit = limits.get(meter.meter_id) ?? null;
    const state: MachineState | 'silent' = !online
      ? 'silent'
      : stateOf(reading!.active_power, limit ?? reading!.active_power * 1.3);
    const open = (alerts.data ?? []).filter((a) => a.meter_id === meter.meter_id && !a.acknowledged).length;
    return { meter, reading, limit, state, open, kw: online ? reading!.active_power : 0 };
  });

  const q = query.trim().toLowerCase();
  const rows = all
    .filter((r) => !q || `${r.meter.name} ${r.meter.meter_id} ${r.meter.location ?? ''}`.toLowerCase().includes(q))
    // A silent meter is grouped with "off": neither is doing work.
    .filter((r) => filter === 'all' || r.state === filter || (filter === 'off' && r.state === 'silent'))
    .sort((a, b) => {
      if (sort === 'name') return a.meter.name.localeCompare(b.meter.name);
      if (sort === 'alerts') return b.open - a.open || b.kw - a.kw;
      return b.kw - a.kw;
    });

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([meters.refetch(), latest.refetch(), alerts.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const total = all.reduce((s, r) => s + r.kw, 0);
  const count = (f: MachineState) => all.filter((r) => r.state === f || (f === 'off' && r.state === 'silent')).length;

  return (
    <Screen
      title="Machines"
      subtitle={all.length ? `Drawing ${formatPower(total)} across ${all.length} meters` : undefined}
      scroll={false}
      contentStyle={{ paddingBottom: 0, gap: space.md }}>
      <View style={{ gap: space.md }}>
        <TextField
          left={<Icon as={Search} tone="faint" />}
          placeholder="Search"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        <Segmented
          accessibilityLabel="Filter machines by state"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: `All ${all.length}` },
            { value: 'running', label: `Working ${count('running')}` },
            { value: 'idle', label: `Idle ${count('idle')}` },
            { value: 'off', label: `Off ${count('off')}` },
          ]}
        />
        <Chips
          label="Sort by"
          value={sort}
          onChange={(v) => setSort(v as Sort)}
          options={[
            { value: 'load', label: 'Highest load' },
            { value: 'alerts', label: 'Most alerts' },
            { value: 'name', label: 'Name' },
          ]}
        />
      </View>

      {meters.isPending ? (
        <SkeletonList rows={6} />
      ) : meters.isError && !meters.data ? (
        <ErrorState error={meters.error} onRetry={() => meters.refetch()} retrying={meters.isFetching} />
      ) : (
        <FlashList
          data={rows}
          numColumns={2}
          keyExtractor={(r) => r.meter.meter_id}
          renderItem={({ item, index }) => (
            <View
              style={{
                flex: 1,
                paddingBottom: space.md,
                paddingLeft: index % 2 ? space.md / 2 : 0,
                paddingRight: index % 2 ? 0 : space.md / 2,
              }}>
              <MeterCard
                meter={item.meter}
                reading={item.reading}
                state={item.state}
                limit={item.limit}
                alerts={item.open}
                now={now}
              />
            </View>
          )}
          contentContainerStyle={{ paddingBottom: space.xxxl * 2 }}
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.c.textFaint} />}
          ListEmptyComponent={
            all.length === 0 ? (
              <EmptyState title="No meters registered" body="Meters appear after their first reading" />
            ) : (
              <EmptyState
                title="No matches"
                body="Nothing matches this search and filter"
                action={{
                  label: 'Clear filters',
                  onPress: () => {
                    setQuery('');
                    setFilter('all');
                  },
                }}
              />
            )
          }
        />
      )}
    </Screen>
  );
}
