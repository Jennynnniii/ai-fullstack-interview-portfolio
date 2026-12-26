# PR Smart Assistant

A pull-request review domain that separates mandatory security gating from advisory AI assistance so teams get automated descriptions and code feedback without risking merge deadlocks.

## Language

**Pull Request**:
A proposed set of code changes represented by a unified **Diff**, a target status, an optional generated **PR Description**, **Security Findings**, **AI Review Comments**, and a **Gate Verdict**.
_Avoid_: Merge request, patch, ticket

**Diff**:
The line-level change set submitted for a **Pull Request**, partitioned into **Diff Files** after noise filtering.
_Avoid_: Commit text, source dump

**Diff File**:
A single changed file extracted from a **Diff**, annotated with a risk tier and whether it was filtered out as noise (lockfiles, build artifacts, binaries).
_Avoid_: Patch entry, blob

**Security Gate**:
The mandatory, deterministic check track that fails closed whenever any unwaived blocking **Security Finding** exists.
_Avoid_: AI security check, linter

**AI Review**:
The advisory, LLM-backed check track that generates a **PR Description** and **AI Review Comments** and always fails open on timeout, error, or malformed output.
_Avoid_: Blocking review, AI gate

**Security Finding**:
A deterministic rule match inside added code lines, classified as `blocking` (high-severity risk) or `suppressed` (contextual noise such as comments or test placeholders).
_Avoid_: AI comment, warning

**AI Review Comment**:
An advisory suggestion attached to a **Diff File** and optional line number, which a reviewer can mark `accepted` or `dismissed`.
_Avoid_: Security finding, blocker

**PR Description**:
A structured summary of a **Pull Request** containing overview, file-linked change points, risks, and test plan.
_Avoid_: Commit message, raw summary

**Break-Glass Waiver**:
An explicit, audited override granted with a mandatory justification and actor role that unlocks merging for a specific **Security Finding** or an entire **Pull Request**.
_Avoid_: Ignore rule, silent skip, mute

**Gate Verdict**:
The combined mergeability outcome for a **Pull Request**: `passed` (no blocking findings), `waived` (all blocking findings covered by active **Break-Glass Waivers**), or `blocked` (at least one unwaived blocking **Security Finding**).
_Avoid_: AI score, pass/fail flag

**Trace**:
A structured execution record for one review run capturing per-node latency, provider, model, token usage, guard interceptions, and degradation reasons.
_Avoid_: Console log, debug print
