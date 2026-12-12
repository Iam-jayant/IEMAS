/**
 * Root stack. iOS and Android use the platform's own stack, so transitions,
 * swipe-back and modals behave exactly as users expect. See app-stack.web.tsx
 * for the browser build.
 */
export { Stack as AppStack } from 'expo-router';
