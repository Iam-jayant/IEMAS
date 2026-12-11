# 0005: Hand-written SVG line chart

**Status:** Accepted

## Context

The app needs one chart type: a time-series line with an optional threshold
line, for up to ~2 000 points, in light and dark themes, with an accessible
summary.

## Decision

`src/ui/line-chart.tsx` (~100 lines) on `react-native-svg`, which is already in
Expo Go. Points are bucket-averaged down to about one per 2 px before drawing.
The component exposes a text summary (latest, min, max) as its accessibility label.

## Consequences

- No extra native dependency; full control of styling and a11y.
- No pan/zoom or crosshair. If those are needed, revisit (Victory Native XL on Skia).

## Alternatives

- **Victory Native XL (Skia):** excellent performance and gestures, adds Skia (~MBs) and its native setup.
- **react-native-gifted-charts:** feature-rich, heavier API, less control over a11y.
