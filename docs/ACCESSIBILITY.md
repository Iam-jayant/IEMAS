# Accessibility

Target: WCAG 2.2 AA where it applies to native apps, Apple's and Google's
accessibility guidelines, and the realities of the shop floor (bright light,
gloves, safety glasses, noise).

## What the app always does

| Area                  | Behaviour                                                                                                                                                                                                 | Where                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| Screen readers        | Every control has a role and label; charts expose a text summary (latest, min, max); toasts are announced as alerts; offline/demo strip is a polite live region; onboarding pages hide off-screen content | `ui/primitives.tsx`, `ui/line-chart.tsx`, `ui/screen.tsx` |
| OS text size          | Text scales with Dynamic Type / Android font size up to 160 %                                                                                                                                             | `AppText maxFontSizeMultiplier`                           |
| Touch targets         | ≥ 44 pt (buttons 48, rows 60, steppers 40 + 8 pt hit slop)                                                                                                                                                | `ui/theme.ts HIT`                                         |
| Colour is never alone | Every status has words: "Offline", "Silent 47 min", "Critical", "Acknowledged"                                                                                                                            | domain components                                         |
| Contrast              | Body text ≥ 7:1 on dark; accent and status colours ≥ 4.5:1 on their surfaces                                                                                                                              | `ui/theme.ts`                                             |
| Reduce motion         | OS setting respected by default; skeleton pulse, onboarding page animation, boot trace and button press scale all stop                                                                                    | `ui/a11y.ts useReducedMotion`                             |
| Adjustable controls   | Quiet-hour steppers support VoiceOver/TalkBack increment/decrement                                                                                                                                        | `notification-settings.tsx`                               |
| Units                 | Values always include units; tabular figures keep numbers from jumping                                                                                                                                    | `lib/format.ts`                                           |

## What users can change (Settings > Accessibility)

| Setting                             | Effect                                                                                       | Default |
| ----------------------------------- | -------------------------------------------------------------------------------------------- | ------- |
| Text size: Default / Large / Larger | Multiplies all text by 1 / 1.15 / 1.3 on top of the OS size; rows wrap instead of truncating | Default |
| High contrast                       | Brighter secondary text, stronger borders and chart grid                                     | Off     |
| Reduce motion: System / On / Off    | Overrides the OS setting for this app only                                                   | System  |
| Spell out units                     | Screen readers hear "612 kilowatts, power factor 0.85" instead of "612 kW, PF 0.85"          | Off     |
| Haptics (Notifications page)        | Vibration on taps and new alerts                                                             | On      |

A live preview on the same screen shows the effect of each change.

## Testing

- Unit: `speak()` unit expansion (`release.test.ts`).
- Manual: TEST_PLAN rows TP-13 (screen reader end to end), TP-17 (accessibility settings).
- Before each store release: one full VoiceOver pass and one TalkBack pass (RELEASE_CHECKLIST R13).

## Known gaps

- No right-to-left layout or translations yet; English only (see CHANGELOG, Next).
- Charts are summarised, not explorable point by point with a screen reader.
