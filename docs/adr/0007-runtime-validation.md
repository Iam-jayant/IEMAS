# 0007: Runtime validation of API responses with zod

**Status:** Accepted

## Context

The backend is a separate service with its own release cadence. It has
already added fields (Multispan `line*_power`) and stores some timestamps
without a timezone. TypeScript types do not exist at runtime.

## Decision

`src/domain/models.ts` defines zod schemas that mirror the Pydantic models;
TypeScript types are inferred from them. The HTTP client validates every
response. Normalisation happens at the edge:

- naive timestamps are read as UTC;
- missing `line*_power` becomes 0;
- unknown enum values fail parsing (`kind: 'parse'`, "update the app") instead of rendering an unhandled case;
- unknown WebSocket message types are dropped.

## Consequences

- A backend contract change shows up as a clear error and a failing contract test, not as `NaN` in a chart.
- Parsing costs a little CPU per response, which is negligible at these sizes.

## Alternatives

- **OpenAPI-generated types:** compile-time only; could be added later to generate the schemas.
