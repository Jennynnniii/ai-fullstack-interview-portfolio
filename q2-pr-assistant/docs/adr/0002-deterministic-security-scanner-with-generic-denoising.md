# Deterministic security scanner with generic contextual denoising

Hardcoded secrets, SQL concatenation, command injection, XSS, disabled TLS verification, and sensitive-data logging cannot depend on probabilistic LLM judgment. We implement them as deterministic pattern rules inside `app/`, scanning all added lines in non-binary, non-lockfile files. Contextual denoising operates strictly on structural signals (comment lines, test/doc paths, generic placeholder syntax) and never suppresses high-confidence real credential prefixes or private key blocks.

## Considered Options

- **Block everything including tests and comments**: Rejected because high false-positive rates drive engineers to abuse break-glass waivers.
- **Delegate denoising to an LLM**: Rejected because it makes `Security Gate` non-deterministic and vulnerable to prompt injection or outages.

## Consequences

- Every rule carries explicit severity, rationale, remediation, and denoising policy so UI and CI explain both `blocking` and `suppressed` results.
- Evaluation separates `dev` and `holdout` datasets so denoising rules stay general and never encode benchmark-specific strings.
