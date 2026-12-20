# Live CSDL captures

Raw captures from a real F&O environment belong **outside** the repository (for example in
`.wp0-captures/`, which is git-ignored) until they have been sanitised and reviewed.

Workflow (see `docs/wp0-live-validation.md`):

1. Save the raw `$metadata` capture.
2. Run `npm run wp0:smoke` with `WP0_CAPTURE` set to confirm the real parser handles it.
3. Run `npm run wp0:sanitize` to strip comments, scan for secrets/URLs and write a provenance stub.
4. Curate a representative excerpt if the document is large, complete the provenance, then move the
   committed fixture to `tests/fixtures/csdl/` (and any JSON samples to `tests/fixtures/rest/`).
5. Re-run `npm test`.

Do not commit raw captures, tokens, tenant identifiers or business data.
