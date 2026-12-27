# Session trash

Adds **Move to trash…** to the workspace session menu and a **Trash** page to Settings for DeepSeek Harness 0.4.0-rc.1.

## Installation

Install the published release tarball (no local Git installation is required):

```sh
dsh plugin --profile desktop add https://github.com/nofantasysorry/dsh-session-trash/archive/refs/tags/v2.0.0.tar.gz
```

If Git is installed, the repository shorthand works too:

```sh
dsh plugin --profile desktop add github:nofantasysorry/dsh-session-trash
```

The package is distributed from GitHub rather than npm. It has no build step or runtime dependencies.

Moving a session to the trash hides it with DSH's standard archive. The session remains in that archive until permanent deletion, so it can also be unarchived there; doing so cancels the trash record and any requested deletion. The default retention is 30 days. DSH then permanently deletes the session, its subagent and side-conversation descendants, and their registry references. Ordinary forks and rewind sessions are not descendants for deletion.

Restore removes the archive marker and returns the original pin state. Workspace membership and position are preserved by DSH while the session is in the trash. A loaded session is never stopped by this plugin: moving and restoring it is allowed, while permanent deletion waits until the session and its deletion set are released.

The plugin works only with a session backend that supports DSH's native permanent deletion. The shipped JSONL backend supports it; SQLite does not. The plugin is available only to the local owner in the UI and is not exposed as an agent tool.

Read [docs/DETAIL.md](docs/DETAIL.md) for lifecycle, safety rules, and limitations.

## Settings

In `cordis.patch.yml`:

- `retentionDays` — retention in days, default `30`;
- `stateDir` — optional directory for the plugin's own index and lock.

The default state directory is `session-trash` inside the current DSH profile directory. It is profile-specific because archive markers and workspace accounting are profile-specific.

## Upgrade from 1.0.0

Version 2.0 uses DSH's native archive and deletion APIs and stores only metadata; it no longer moves or deletes session directories itself. The old `trashRoot` option has no effect.

Existing 1.x trash directories and their `roots.json` pointer are never modified. If such a pointer is found, version 2.0 refuses to start its own index with `LEGACY_TRASH`. Restore or empty the old trash with version 1.0.0 before using 2.0. Version 2.0 does not migrate 1.x items automatically.

## Development

The bundle has no build step or external dependencies. Run:

```sh
npm test
npm run check
```

The tests use temporary directories, a fake clock, and a model of the current DSH services. They never touch a real DSH profile or session log.
