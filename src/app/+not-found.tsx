import { router, Stack } from 'expo-router';

import { Screen } from '@/ui/screen';
import { EmptyState } from '@/ui/states';

export default function NotFound() {
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Not found' }} />
      <EmptyState
        title="This screen does not exist"
        body="The link may be from an older version of the app."
        action={{ label: 'Go to overview', onPress: () => router.replace('/') }}
      />
    </Screen>
  );
}
