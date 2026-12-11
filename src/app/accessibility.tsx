import { Linking, Platform, View } from 'react-native';

import { setPreferences, usePreferences } from '@/state/preferences';
import { speak, useReducedMotion } from '@/ui/a11y';
import { Icon } from '@/ui/icon';
import { Contrast, Ear, Settings2, Type, Wind } from '@/ui/icons';
import { AppText, Dot, Group, ListRow, LiveDot, Row, Section, Segmented, Toggle } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { space } from '@/ui/theme';

/** A live sample that reflects every setting on this screen as it changes. */
function Preview() {
  const { verboseLabels } = usePreferences();
  return (
    <Group inset style={{ gap: space.md }}>
      <Row style={{ gap: space.sm }}>
        <LiveDot />
        <AppText variant="caption" tone="faint">
          Preview · PMCC-01 Main Incomer
        </AppText>
      </Row>
      <Row style={{ alignItems: 'baseline', gap: space.sm }}>
        <AppText variant="display" numeric>
          612
        </AppText>
        <AppText variant="heading" tone="faint">
          kW
        </AppText>
      </Row>
      <Row style={{ gap: space.sm }}>
        <Dot tone="warn" />
        <AppText variant="label" tone="muted">
          High power draw, limit 560 kW
        </AppText>
      </Row>
      <AppText variant="caption" tone="faint">
        Screen readers say: “{speak('612 kW, PF 0.85, limit 560 kW', verboseLabels)}”
      </AppText>
    </Group>
  );
}

export default function AccessibilityScreen() {
  const prefs = usePreferences();
  const reduced = useReducedMotion();

  return (
    <Screen edges={[]} contentStyle={{ paddingTop: space.lg }}>
      <Preview />

      <Section
        title="Text size"
        footer="Adds to your phone's text size setting. LEM always follows the system size too.">
        <Segmented
          accessibilityLabel="Text size"
          value={prefs.textScale}
          onChange={(v) => setPreferences({ textScale: v })}
          options={[
            { value: 'default', label: 'Default' },
            { value: 'large', label: 'Large' },
            { value: 'larger', label: 'Larger' },
          ]}
        />
      </Section>

      <Section title="Display">
        <Group>
          <ListRow
            left={<Icon as={Contrast} />}
            title="High contrast"
            subtitle="Stronger text and lines for bright light"
            right={
              <Toggle
                label="High contrast"
                value={prefs.highContrast}
                onChange={(v) => setPreferences({ highContrast: v })}
              />
            }
          />
          <ListRow
            left={<Icon as={Type} />}
            title="Status shown in words"
            subtitle="Always on: colour is never the only signal"
          />
        </Group>
      </Section>

      <Section
        title="Motion"
        footer={
          prefs.reduceMotion === 'system'
            ? `Following your phone: motion is ${reduced ? 'reduced' : 'on'}.`
            : 'Loading placeholders and chart animations stay still when motion is reduced.'
        }>
        <Group>
          <ListRow left={<Icon as={Wind} />} title="Reduce motion" />
        </Group>
        <Segmented
          accessibilityLabel="Reduce motion"
          value={prefs.reduceMotion}
          onChange={(v) => setPreferences({ reduceMotion: v })}
          options={[
            { value: 'system', label: 'System' },
            { value: 'on', label: 'On' },
            { value: 'off', label: 'Off' },
          ]}
        />
      </Section>

      <Section title="Screen reader" footer="Works with VoiceOver and TalkBack.">
        <Group>
          <ListRow
            left={<Icon as={Ear} />}
            title="Spell out units"
            subtitle="“kilowatts” instead of “kW”"
            right={
              <Toggle
                label="Spell out units"
                value={prefs.verboseLabels}
                onChange={(v) => setPreferences({ verboseLabels: v })}
              />
            }
          />
        </Group>
      </Section>

      {Platform.OS !== 'web' ? (
        <View>
          <Group>
            <ListRow
              onPress={() => void Linking.openSettings()}
              left={<Icon as={Settings2} />}
              title="Phone accessibility settings"
              subtitle="Bold text, larger text, screen reader"
              chevron
            />
          </Group>
        </View>
      ) : null}
    </Screen>
  );
}
