import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';

import { useAsk } from '@/data/hooks';
import { ASSISTANT_MAX_QUERY } from '@/domain/models';
import { userMessage } from '@/lib/errors';
import { Icon } from '@/ui/icon';
import { ArrowUp, CornerDownRight } from '@/ui/icons';
import { Markdown } from '@/ui/markdown';
import { AppText, Button, Group, ListRow, Section, tap } from '@/ui/primitives';
import { Screen } from '@/ui/screen';
import { hairline, radius, space, type, useTheme } from '@/ui/theme';

interface Message {
  id: number;
  role: 'user' | 'assistant' | 'error';
  text: string;
  /** For error bubbles: the question to resend. */
  retryOf?: string;
}

const SUGGESTIONS = [
  'Summarize open alerts',
  'Which meters use the most power?',
  'How is our power factor?',
  'What is the plant drawing right now?',
];

/**
 * Conversation is kept in memory only. It is not persisted: questions can
 * contain operational details and the assistant is stateless server-side.
 */
export default function AssistantScreen() {
  const t = useTheme();
  const ask = useAsk();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const nextId = useRef(1);
  const scroll = useRef<ScrollViewInstance>(null);

  const send = (text: string) => {
    const query = text.trim();
    if (!query || ask.isPending) return;
    if (query.length > ASSISTANT_MAX_QUERY) return;
    tap();
    setInput('');
    setMessages((m) => [...m, { id: nextId.current++, role: 'user', text: query }]);
    ask.mutate(
      { query },
      {
        onSuccess: (a) => setMessages((m) => [...m, { id: nextId.current++, role: 'assistant', text: a.response }]),
        onError: (e) => {
          const msg = userMessage(e);
          setMessages((m) => [
            ...m,
            { id: nextId.current++, role: 'error', text: `${msg.title}. ${msg.body}`, retryOf: query },
          ]);
        },
      },
    );
  };

  const over = input.length > ASSISTANT_MAX_QUERY;
  const remaining = ASSISTANT_MAX_QUERY - input.length;
  const canSend = Boolean(input.trim()) && !over && !ask.isPending;

  return (
    <Screen
      title="Assistant"
      subtitle="Questions about load, alerts and power quality"
      scroll={false}
      contentStyle={{ paddingBottom: 0, gap: space.lg }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.xl, paddingBottom: space.lg }}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 ? (
            <Section title="Try asking">
              <Group>
                {SUGGESTIONS.map((s) => (
                  <ListRow
                    key={s}
                    onPress={() => send(s)}
                    left={<Icon as={CornerDownRight} tone="faint" size={16} />}
                    title={s}
                    accessibilityLabel={`Ask: ${s}`}
                  />
                ))}
              </Group>
            </Section>
          ) : null}

          {messages.map((m) =>
            m.role === 'user' ? (
              <View
                key={m.id}
                accessibilityLabel={`You: ${m.text}`}
                style={[styles.userBubble, { backgroundColor: t.c.surfaceRaised, borderColor: t.c.border }]}>
                <AppText>{m.text}</AppText>
              </View>
            ) : m.role === 'assistant' ? (
              <View key={m.id} accessibilityLabel={`Assistant: ${m.text}`} style={styles.answer}>
                <AppText variant="caption" tone="faint">
                  LEM assistant
                </AppText>
                <Markdown source={m.text} />
              </View>
            ) : (
              <View key={m.id} style={[styles.answer, { gap: space.md }]}>
                <AppText tone="critical">{m.text}</AppText>
                <Button compact variant="secondary" label="Ask again" onPress={() => send(m.retryOf!)} />
              </View>
            ),
          )}

          {ask.isPending ? (
            <View style={[styles.answer, { flexDirection: 'row', alignItems: 'center', gap: space.sm }]}>
              <ActivityIndicator size="small" color={t.c.textFaint} />
              <AppText variant="caption" tone="faint" accessibilityLiveRegion="polite">
                Reading plant data
              </AppText>
            </View>
          ) : null}
        </ScrollView>

        <View style={[styles.composer, { borderColor: t.c.border, backgroundColor: t.c.surface }]}>
          <TextInput
            accessibilityLabel="Question for the assistant"
            value={input}
            onChangeText={setInput}
            placeholder="Ask about the plant"
            placeholderTextColor={t.c.textFaint}
            multiline
            onSubmitEditing={() => send(input)}
            style={[
              type.body,
              styles.input,
              { color: t.c.text },
              Platform.OS === 'web' && ({ outlineStyle: 'none' } as never),
            ]}
            editable={!ask.isPending}
          />
          <View style={styles.composerSide}>
            {input.length > ASSISTANT_MAX_QUERY - 100 ? (
              <AppText variant="mono" tone={over ? 'critical' : 'faint'} numeric style={{ fontSize: 11 }}>
                {remaining}
              </AppText>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send"
              hitSlop={6}
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={() => send(input)}
              style={({ pressed }) => [
                styles.send,
                { backgroundColor: canSend ? t.c.accent : t.c.surfaceRaised, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Icon as={ArrowUp} tone={canSend ? 'onAccent' : 'faint'} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.xl,
    borderBottomRightRadius: radius.sm,
    borderWidth: hairline,
  },
  answer: { alignSelf: 'stretch', gap: space.sm, paddingHorizontal: space.xs },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.sm,
    borderWidth: hairline,
    borderRadius: radius.xl,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    paddingVertical: space.sm,
    marginBottom: space.lg,
  },
  input: { flex: 1, minHeight: 36, maxHeight: 120, paddingVertical: space.sm },
  composerSide: { alignItems: 'center', gap: space.xs },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', minHeight: 36 },
});
