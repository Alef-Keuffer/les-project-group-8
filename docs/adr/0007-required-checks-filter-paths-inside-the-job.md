# Required checks filter paths inside the job, not with `paths:`

> Updated: [`traceability.yml`](../../.github/workflows/traceability.yml)
> (the AC-to-test matrix, [ADR 0014](0014-generated-views-are-published-never-committed.md))
> is a fourth filtered workflow, and its `traceability` check is required too.
> The decision is unchanged.

We want a red build to stop a merge, so a ruleset on `staging` and `main`
requires the checks from `backend-ci.yml`, `frontend-ci.yml`, `e2e.yml` and
`docs-links.yml`. We also keep CI from running backend, frontend or e2e work on
PRs that don't touch those areas. A workflow skipped by `paths:` leaves its
required checks "Pending" and blocks the PR forever, while a job skipped by
`if:` reports success. So each of the three filtered workflows runs on every PR,
starts with a small `changes` job (`dorny/paths-filter`, no checkout on
`pull_request`), and its real jobs carry `needs: changes` and an `if:` on its
output. Don't move the filter back to `paths:`: every unrelated PR would block.

## Considered options

- **Drop the filters and run everything on every PR:** simplest, but runs e2e
  on docs-only PRs. Rejected to keep CI efficient.
- **Filter as the first step of each existing job, with `if:` on every later
  step:** about 2–3 s instead of about 5–15 s on a relevant PR, but every step
  needs its own `if:`, which a new step can easily miss.
- **A stub workflow with `paths-ignore:` and the same job name:** no extra
  latency, but a PR touching both areas reports two checks with one name, and
  the stub's success can sit next to the real failure.
- **No enforcement, "red is a stop" as a team rule:** free, but not enforced.

## Consequences

- A relevant PR waits for the `changes` job before its real jobs start, about
  5–15 s, mostly runner start-up. An unrelated PR runs only that job.
- The ruleset can require these checks only once the job-level filters are on
  the branch it protects: first `staging`, then `main` after the next promotion.
