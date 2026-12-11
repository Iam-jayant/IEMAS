import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { RefreshControl, View } from 'react-native';

import { MeterRow } from '@/features/components';
import { useLatestReadings, useMeters } from '@/data/hooks';
import { connectivityOf } from '@/domain/rules';
import { useNow } from '@/lib/use-now';
import { Icon } from '@/ui/icon';
import { Search } from '@/ui/icons';
import { GroupItem, Segmented, TextField } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState, ErrorState, SkeletonList } from '@/ui/states';
import { space, useTheme } from '@/ui/theme';

type Filter = 'all' | 'online' | 'offline';

export default function MetersScreen() {
  const t = useTheme();
  const meters = useMeters();
  const latest = useLatestReadings();
  const now = useNow();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [refreshing, setRefreshing] = useState(false);

  const byMeter = useMemo(() => new Map(latest.data?.map((r) => [r.meter_id, r]) ?? []), [latest.data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (
      (meters.data ?? [])
        .filter((m) => {
          if (q && !`${m.name} ${m.meter_id} ${m.location ?? ''}`.toLowerCase().includes(q)) return false;
          if (filter === 'all') return true;
          const online = connectivityOf(byMeter.get(m.meter_id)?.timestamp, now) === 'online';
          return filter === 'online' ? online : !online;
        })
        // Offline first: the thing an operator needs to act on goes on top.
        .sort((a, b) => {
          const ao = connectivityOf(byMeter.get(a.meter_id)?.timestamp, now) === 'online' ? 1 : 0;
          const bo = connectivityOf(byMeter.get(b.meter_id)?.timestamp, now) === 'online' ? 1 : 0;
          return ao - bo || a.name.localeCompare(b.name);
        })
    );
  }, [meters.data, byMeter, query, filter, now]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([meters.refetch(), latest.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const count = meters.data?.length ?? 0;
  const onlineCount = (meters.data ?? []).filter(
    (m) => connectivityOf(byMeter.get(m.meter_id)?.timestamp, now) === 'online',
  ).length;

  return (
    <Screen
      title="Meters"
      subtitle={count ? `${count} registered · ${onlineCount} reporting` : undefined}
      scroll={false}
      contentStyle={{ paddingBottom: 0 }}>
      <View style={{ gap: space.md }}>
        <TextField
          left={<Icon as={Search} tone="faint" />}
          placeholder="Search meters"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        <Segmented
          accessibilityLabel="Filter meters by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'online', label: 'Online' },
            { value: 'offline', label: 'Offline' },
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
          keyExtractor={(m) => m.meter_id}
          renderItem={({ item, index }) => (
            <GroupItem index={index} count={rows.length}>
              <MeterRow meter={item} reading={byMeter.get(item.meter_id)} now={now} />
            </GroupItem>
          )}
          contentContainerStyle={{ paddingBottom: space.xxxl * 2 }}
          keyboardDismissMode="on-drag"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={t.c.textFaint} />}
          ListEmptyComponent={
            count === 0 ? (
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
