import { Stack, useLocalSearchParams } from 'expo-router';

import { LEGAL } from '@/content/legal';
import { Markdown } from '@/ui/markdown';
import { Screen } from '@/ui/screen';
import { EmptyState } from '@/ui/states';
import { space } from '@/ui/theme';

export default function LegalScreen() {
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const entry = doc === 'privacy' || doc === 'terms' ? LEGAL[doc] : null;
  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <Stack.Screen options={{ title: entry?.title ?? 'Document' }} />
      {entry ? <Markdown source={entry.body} /> : <EmptyState title="Document not found" />}
    </Screen>
  );
}
