/** Press or drag across a chart to read a moment. Works with touch and mouse. */
import { useState } from 'react';
import type { GestureResponderEvent } from 'react-native';

export function useScrub(width: number) {
  const [x, setX] = useState<number | null>(null);
  const move = (e: GestureResponderEvent) => setX(Math.max(0, Math.min(width, e.nativeEvent.locationX)));
  return {
    x,
    handlers: {
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderGrant: move,
      onResponderMove: move,
      onResponderRelease: () => setX(null),
      onResponderTerminate: () => setX(null),
    },
  };
}
