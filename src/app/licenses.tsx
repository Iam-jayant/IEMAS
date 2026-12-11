import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';

import licenses from '@/content/licenses.json';
import { Icon } from '@/ui/icon';
import { Search } from '@/ui/icons';
import { AppText, GroupItem, ListRow, TextField } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { EmptyState } from '@/ui/states';
import { space } from '@/ui/theme';

interface Entry {
  name: string;
  version: string;
  license: string;
  url?: string;
}

const ALL = licenses as Entry[];

export default function LicensesScreen() {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? ALL.filter((l) => l.name.toLowerCase().includes(s) || l.license.toLowerCase().includes(s)) : ALL;
  }, [q]);

  return (
    <Screen edges={[]} scroll={false} contentStyle={{ paddingTop: space.lg, paddingBottom: 0 }}>
      <View style={{ gap: space.sm }}>
        <AppText tone="muted">
          LEM is built on {ALL.length} open-source packages. Thank you to everyone who maintains them.
        </AppText>
        <TextField
          left={<Icon as={Search} tone="faint" />}
          placeholder="Search packages"
          value={q}
          onChangeText={setQ}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </View>
      <FlashList
        data={rows}
        keyExtractor={(l) => `${l.name}@${l.version}`}
        contentContainerStyle={{ paddingBottom: space.xxxl * 2 }}
        keyboardDismissMode="on-drag"
        renderItem={({ item, index }) => (
          <GroupItem index={index} count={rows.length}>
            <ListRow
              onPress={item.url?.startsWith('http') ? () => void Linking.openURL(item.url!) : undefined}
              title={item.name}
              subtitle={item.version}
              right={
                <AppText variant="mono" tone="faint">
                  {item.license}
                </AppText>
              }
              accessibilityLabel={`${item.name} version ${item.version}, ${item.license} license`}
            />
          </GroupItem>
        )}
        ListEmptyComponent={<EmptyState title="No matching packages" />}
      />
    </Screen>
  );
}
