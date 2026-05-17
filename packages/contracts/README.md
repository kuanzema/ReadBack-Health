# Contracts

Shared TypeScript types, Zod schemas, and JSON examples live here.

Rules:

- Contract changes happen before app-specific changes.
- Do not pass raw model output across service boundaries.
- Every shared payload should have a Zod schema and a JSON example.
- IDs are strings, timestamps are ISO 8601 UTC strings, and currency uses integer cents.
