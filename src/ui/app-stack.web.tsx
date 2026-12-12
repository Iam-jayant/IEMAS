/**
 * Browser build of the root stack. The native stack has no transitions on web,
 * so screens would jump; the JavaScript stack slides them like a phone app.
 */
import { Stack, TransitionPresets } from 'expo-router/js-stack';
import type { ComponentProps } from 'react';

const MODAL_ROUTES = ['notifications-primer', 'whats-new'];

function WebStack({ screenOptions, ...props }: ComponentProps<typeof Stack>) {
  return (
    <Stack
      {...props}
      screenOptions={(args) => {
        const given = typeof screenOptions === 'function' ? screenOptions(args) : screenOptions;
        const modal = MODAL_ROUTES.includes(args.route.name);
        return {
          ...(modal ? TransitionPresets.ModalSlideFromBottomIOS : TransitionPresets.SlideFromRightIOS),
          animation: 'default',
          headerMode: 'screen',
          ...given,
          // Always flex: 1. Without it a card grows to its content and the
          // screen's own ScrollView never scrolls.
          cardStyle: [{ flex: 1 }, given && 'contentStyle' in given ? (given.contentStyle as object) : null],
        };
      }}
    />
  );
}

export const AppStack = Object.assign(WebStack, { Screen: Stack.Screen, Protected: Stack.Protected });
