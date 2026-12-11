# 0001: Expo managed workflow with Continuous Native Generation

**Status:** Accepted

## Context

One developer must ship iOS and Android, from a Windows machine, and keep
up with OS releases. The team already uses Expo for its other apps.

## Decision

Use Expo SDK 58 with Continuous Native Generation: `ios/` and `android/` are
generated from `app.config.ts` and config plugins, git-ignored, never edited
by hand. Build in the cloud with EAS Build; ship JS-only fixes with EAS Update.

## Consequences

- iOS builds without a Mac. Native config is reviewable code.
- Native modules must have a config plugin or be Expo modules; anything else
  needs a custom plugin.
- Remote push and other native features need a **development build**; Expo Go
  is only for quick JS iteration.
- SDK upgrades are a deliberate yearly-ish task (`npx expo install --fix`,
  `expo-doctor`), not ad-hoc Dependabot bumps.

## Alternatives

- **Bare React Native CLI:** full control, but requires Xcode for iOS and hand-maintained native projects.
- **Flutter / native:** would not share code or skills with the existing React web dashboard.
