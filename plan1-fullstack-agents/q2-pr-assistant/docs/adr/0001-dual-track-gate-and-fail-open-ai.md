# Dual-track gate with fail-closed security and fail-open AI

We must automate PR descriptions and preliminary code review while guaranteeing two conflicting invariants: AI mistakes must never block merges, and high-severity security defects must always block merges. We split execution into two independent tracks sharing one pipeline: `Security Gate` (deterministic, fail-closed, required CI check) and `AI Review` (LLM-backed, fail-open, advisory CI check with a hard timeout and Zod schema guard).

## Considered Options

- **Single unified LLM check**: Rejected because LLM hallucinations, rate limits, or timeouts would either deadlock PR merges or miss critical secrets/injections.
- **Separate CI pipelines without shared core**: Rejected because Web UI and CI exit codes would drift over time.

## Consequences

- `Security Gate` always runs to completion on all non-noise added lines even when `AI Review` fails, times out, or is disabled by a fault switch.
- `scripts/ci-check.ts` exits `0` whenever `Gate Verdict` is `passed` or `waived`, regardless of `AI Review` state (`ok`, `degraded`, or `failed_open`).
