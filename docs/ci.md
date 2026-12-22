# CI, and where tests run

Tests run in GitHub Actions, not on the author's machine by default.
A change is pushed to its branch, Actions judges it, and a fix is
pushed over the same branch (`git push --force-with-lease` when the
commit itself is rewritten). Local runs stay available for the test
being written - a verified RED is still a local, single-file act -
but the whole suite, coverage, and the browser smoke are Actions'
job. Done is claimed from a green run, never from having pushed.

Three jobs run in parallel: static (typecheck, lint, English guard),
test (the whole suite with coverage thresholds), and build (static
export, CLI round trip, browser smoke). A gate job named `verify`
needs all three, so the required check keeps its name however jobs
are split later. Tests are not sharded: coverage thresholds state
something about the whole suite, Vitest already parallelizes files
across the runner, and report merging would be machinery bought
with a minute. If the test job ever becomes the long pole by a wide
margin, sharding is revisited with that measurement in hand.

Deploy calls the CI workflow instead of restating it, so main is
verified once per push. Pull requests run CI directly; a new push
to the same branch cancels the run it supersedes.

`pnpm verify` remains the local equivalent of the three jobs, serial,
for anyone who wants it before pushing.

A green run is not a deployment, and a deployment is not a release.
Releases wait for the Deploy run green at the exact SHA, then
`pnpm check:deployed` and a real browser on the live page, before any
tag exists ([releasing.md](releasing.md)).

Every build states its revision to the page: the build step sets
`NEXT_PUBLIC_KVADRAT_REVISION` from the commit being built
(`github.sha`; the page shortens it to seven characters), so the
header's build stamp names the exact commit a deployed page came
from. A build without the variable falls back to the checkout's own
`.git`, and a build with neither states `dev`. The variable belongs
in both workflows' build steps - the CI `build` job and the Deploy
workflow's build - and adding it there is a maintainer step, because
workflow files are placed by hand, not by the snapshot push.
