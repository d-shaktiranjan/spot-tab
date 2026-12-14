# Contributing to Spot Tab

Use the [bug report form](.github/ISSUE_TEMPLATE/bug_report.yml) to describe an issue and how to reproduce it. Use the [feature request form](.github/ISSUE_TEMPLATE/feature_request.yml) to explain what you want to do in the launcher and where the current workflow falls short.

## Set up locally

1. Fork and clone the repository, then create a branch for your change.
2. Open `chrome://extensions` in Chrome or `brave://extensions` in Brave.
3. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. Spot Tab runs directly from the repository files.
4. After editing, click **Reload** on the Spot Tab extension card to pick up your changes.

The [source map in the README](README.md#contributing) shows where to find the launcher, browser actions, settings, and shared preferences.

## Check your changes

Start Docker and use pnpm 11 from the repository root. The host only uses pnpm to launch Docker. The root `Dockerfile` installs the locked test dependencies and provides Chromium. You can skip `pnpm install` on the host.

```sh
pnpm test          # Both suites
pnpm test:unit     # Node tests and coverage
pnpm test:browser  # Chromium extension tests
```

Enable the tracked pre-commit hook once per clone with `git config --local core.hooksPath .githooks`. This replaces any previous hooks path for the checkout. The hook skips tests when all staged paths are Markdown files (`.md`) or under `docs/`. Any other staged change triggers `pnpm test` against the working tree, including unstaged changes.

GitHub Actions runs both suites through `sh scripts/test-docker.sh` for pull requests, merge groups and releases, including documentation-only changes.

Docker builds the `spot-tab-tests` image from the current files and reuses cached layers when possible. Each suite runs in its own container. Docker removes that container on success or failure and keeps the image and build cache for subsequent runs.

Node enforces 80% line and 85% branch coverage across modules loaded by the unit tests. Browser tests use a fresh Chromium profile and a temporary copy of the extension with access to intercepted loopback pages. Browser execution is outside the Node coverage report.

When upgrading Playwright, update the image tag and multi-platform digest in `Dockerfile` to match `pnpm-lock.yaml`.

### Manual checks

Add regression tests for changed behavior. For browser-specific features, also check the following manually.

- Try the affected flow in Chrome or Brave. For launcher changes, check both a regular webpage and the browser’s New Tab page, since they use different launcher surfaces.
- For tab actions, open Spot Tab with more than one tab and confirm the action targets the intended tab. For close actions, use tabs you can safely close.
- Format supported files from the repository root with `pnpm dlx prettier@3.10.2 --write .`. Use `pnpm dlx prettier@3.10.2 --check .` to check formatting without changing files.
- Run `git diff --check` to catch whitespace issues.

## Open a pull request

Keep the pull request focused on one change. Use a short Conventional Commit message such as `fix: restore launcher focus` or `docs: clarify shortcut setup`. In the pull request, describe what changed, list the browser and version you tried, and link any related issue. Screenshots are helpful for visible changes.
