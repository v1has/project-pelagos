# Threat model

Scope: the public viewer, the artifacts it shows, the admin workflow that produces and
publishes them, and the local tools. Tests named here are in `tests/test_security.py`,
`tests/test_publish.py`, `tests/test_audit_regressions.py` and the browser suite.

## Design decision: no public server

The public site is static files. It has no API, accounts, upload form, database or job
queue, so a visitor has nothing to call that could spend compute. Admin authority is
GitHub's own: starting a forecast, attaching a release file or approving an artifact
needs write access to the repository, with the owner's GitHub sign-in and second factor.
Pelagos issues, stores and checks no credentials of its own.

This replaces the earlier idea of an upload API with short-lived tokens. Scoping, expiry,
revocation and audit logs then come from GitHub instead of new code that could be wrong.

| Who | Can | Cannot |
|---|---|---|
| Visitor | Read the static site | Start jobs, upload, see anything not published |
| Fork pull request | Run the read-only test workflow | Reach secrets (none exist), start forecast or deploy jobs |
| Repository writer (owner) | Start jobs, attach release files, pin artifacts, deploy | Change what is shown without leaving a commit |
| Colab session | Compute in the owner's own account; the owner downloads the zip | Push to the site: the notebook holds no repository credential and exposes no endpoint |

## Assets

1. The owner's compute and accounts (GitHub Actions minutes, Colab, any cloud).
2. Scientific integrity: what is shown is what was computed, with the right label.
3. Visitors' browsers.

## Threats and controls

| Threat | Control | Check |
|---|---|---|
| A visitor triggers paid or quota-limited compute | No endpoint exists; forecast and deploy workflows start only by `workflow_dispatch` | `test_forecast_and_deploy_jobs_need_a_manual_start…`, `test_the_public_viewer_has_no_way_to_write…` |
| Job parameters carry commands | Inputs are a fixed choice list mapped to fixed commands, passed through `env`, never pasted into a shell line | `test_workflow_inputs_never_reach_a_shell_as_source` |
| Runaway jobs | Time limit on every job; one run per kind at a time; standard runners only | `test_no_workflow_lets_outsiders…` |
| A compromised third-party action | Every action is pinned to a full commit; the default token is read-only | `test_actions_are_pinned_to_commits` |
| Hostile archive (traversal, links, bombs, extra files) | Allow-listed names, one folder, regular files only, size limits enforced while copying | `test_publish.py` |
| Hostile manifest or index (markup, huge numbers, bad grids) | Strict bounded schema in Python and JavaScript, cross-checked; strings rendered as text nodes; Content-Security-Policy | audit and stream browser tests |
| A release file is replaced after approval | `published.json` on `main` pins SHA-256 and size; both are checked before the tar is opened | `test_replaced_bundle_refused` |
| A chunk is altered in transit or on disk | SHA-256 of each chunk is checked before it is inflated, without WebCrypto if necessary | `stream: … tampering is rejected` |
| A feed redirects a job to another or an internal host | https-only host allow-list, re-checked on every redirect; size and total time limits | `test_fetch_refuses…`, `test_redirects_are_rechecked` |
| Credentials leak | None are needed. Any future provider key stays in the user's environment; logs pass through `redact()`; a test scans tracked files | `test_no_credentials…`, `test_secrets_are_redacted…` |
| A past forecast is passed off as live | `mode` is required and shown; kind labels are required per field; publishing requires source and attribution | manifest cases, `test_stage_requires_provenance…` |
| The local server is reached from the network | Binds to 127.0.0.1, GET and HEAD only, no listings | `test_no_write_methods`, `test_no_traversal…` |

## Remaining risks

* **The chain of trust ends at the GitHub account.** Someone with write access can pin any
  artifact. Use a strong second factor; branch protection on `main` would add a review step.
* **Checksums prove integrity, not truth.** A well-formed artifact with wrong numbers passes.
  Scientific validation (the M2 metrics, HYCOM plausibility checks) stays a human step.
* **GitHub Pages cannot send custom headers.** The policy is a `<meta>` tag, which cannot
  forbid framing. The viewer has no sign-in or state-changing action for framing to abuse.
* **Local runs execute third-party Python packages** with the user's rights. The GraphCast
  environment is version-pinned but not hash-pinned.
* **Spending limits** live in account settings that Pelagos cannot read. Keep the GitHub
  Actions spending limit at $0 so that nothing can ever be billed.
* **Bring-your-own-compute adapters are not implemented.** None should ship without a
  provider-specific scope, expiry and budget, with credentials kept in the user's own
  environment.
