import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useDataSource } from '@/data/data-source-provider';
import { FAQ } from '@/content/faq';
import { deviceSummary, openSupportEmail, supportAvailable } from '@/lib/support';
import { showToast } from '@/state/toasts';
import { Icon } from '@/ui/icon';
import { ChevronDown, ChevronUp, Mail, MessageSquareWarning } from '@/ui/icons';
import { AppText, Group, ListRow, Section, tap } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space, useTheme } from '@/ui/theme';

function FaqItem({ q, a }: { q: string; a: string }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={q}
        onPress={() => {
          tap();
          setOpen((o) => !o);
        }}
        style={({ pressed }) => [styles.q, { backgroundColor: pressed ? t.c.surfacePressed : 'transparent' }]}>
        <AppText variant="label" style={{ flex: 1 }}>
          {q}
        </AppText>
        <Icon as={open ? ChevronUp : ChevronDown} tone="faint" size={16} />
      </Pressable>
      {open ? (
        <AppText tone="muted" style={styles.a}>
          {a}
        </AppText>
      ) : null}
    </View>
  );
}

export default function HelpScreen() {
  // DataSourceProvider wraps the whole navigator, so this works signed out too.
  const kind = useDataSource().kind;

  const contact = async (subject: string, intro: string) => {
    const ok = await openSupportEmail(subject, `${intro}\n\n\n---\n${deviceSummary({ 'Data source': kind })}`);
    if (!ok) showToast({ tone: 'warning', title: 'Could not open mail', body: 'Contact your plant administrator' });
  };

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <Section title="Common questions">
        <Group>
          {FAQ.map((f) => (
            <FaqItem key={f.q} q={f.q} a={f.a} />
          ))}
        </Group>
      </Section>

      <Section
        title="Still stuck?"
        footer={
          supportAvailable()
            ? 'Your app version and phone model are added to the email. No plant data or passwords are included.'
            : 'For this build, support is provided by your plant administrator.'
        }>
        {supportAvailable() ? (
          <Group>
            <ListRow
              onPress={() => void contact('LEM support', 'Describe what you need help with:')}
              left={<Icon as={Mail} />}
              title="Contact support"
              chevron
            />
            <ListRow
              onPress={() =>
                void contact('LEM problem report', 'What happened:\n\nWhat you expected:\n\nSteps to reproduce:\n1.')
              }
              left={<Icon as={MessageSquareWarning} />}
              title="Report a problem"
              chevron
            />
          </Group>
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  q: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, minHeight: 56 },
  a: { paddingHorizontal: space.lg, paddingBottom: space.lg },
});
