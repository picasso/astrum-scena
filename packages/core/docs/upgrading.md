# Upgrading the core

A site pins the exact version of the core while it is `0.x` ([versions](versions.md#versions)), so
an upgrade is always a deliberate move from one pinned version to another. What a move needs is in
`UPGRADING.md` at the root of the core's repository (the one `repository.url` of the package names),
linked from the [package README](../README.md#versions-and-upgrades): one section per breaking
release, keyed by the npm version, newest first. A release without a section needs no action.

Each entry of a section names the breaking changes it covers and has five parts: **Before** and
**After** (the form the site has and the form it must have, with examples), **Order** (where the step
goes relative to the other entries, the build, the image pipeline and the commit), **Writers** (the
commands that regenerate derived files, and the core version they must come from) and **Verify**
(how to confirm the result).

## One release at a time

To skip several releases, walk the chain of the sections between the pinned version and the target
from the oldest to the newest, and finish each before the next:

1. Read the sections between the pinned version and the target, oldest first; note those that
   re-encode image derivatives, since they take the longest.
2. Pin the core at the version of the oldest section not yet applied
   (`pnpm add --save-exact @picasso-ai/astrum-scena@<version>`), with the peers it asks for.
3. Apply its entries in their **Order**, running each **Writers** command from this version of the
   core, not from the target.
4. Re-pin the core's reusable CI workflow to the commit of this version
   (`uses: …/site.yml@<sha> # v<version>`): [`check core-version`](reference/cli.md#check-core-version)
   fails until the reference names the installed core and, in CI, its commit. The commit is in
   `node_modules/@picasso-ai/astrum-scena/dist/build-commit`; the release tag may point to another
   ([CI](tooling.md#ci)).
5. Run each **Verify** step, then `pnpm exec astrum-scena config resolve` and
   `pnpm exec astrum-scena install` ([below](#after-every-upgrade)), `pnpm exec astrum-scena check`
   and `astro build`, and commit.
6. Repeat from step 2 with the next section, then pin the target itself, again with steps 4 and 5.

A transition never needs the image pipeline run again unless its entry says so: the shape of a file
changes without re-encoding the derivatives. A writer run from another version than its entry names
may write a different form, which the next section does not expect.

## A migration in progress

A corpus written by `astrum-scena-migrate-wp normalize` before `0.14.5` does not say which entries the
old site showed only with a password, so `decisions:draft` proposes them as published. Look for posts
with a `post_password` in the WordPress export: leave them out in the decisions, or add
`"protected": true` to their rows of the corpus. Running `normalize --bootstrap` again marks them too,
but it writes the corpus anew, without the corrections made in it by hand.

## A release younger than a day

pnpm may refuse a version published less than a day ago (`minimumReleaseAge`). Wait a day, or name the
exact versions in `pnpm-workspace.yaml`, `astrum-scena-migrate-wp` too while the migration runs:

```yaml
minimumReleaseAgeExclude:
    - '@picasso-ai/astrum-scena@<version>'
```

When the version the lockfile still holds is younger than a day as well, name both for the time of the
install, `@picasso-ai/astrum-scena@<old> || <new>`, then leave the new one.

## After every upgrade

- Rerun `astrum-scena install`: it refreshes the core's skills, agents and the managed block of
  `AGENTS.md`, and a run on the same version changes nothing ([skills and presets](tooling.md#skills-and-presets)).
- Rerun `astrum-scena config resolve`: a new default of the core reaches the site as a diff of
  `site.lock.yaml`, which the site reviews and commits ([the lock](customization.md#the-lock)).
