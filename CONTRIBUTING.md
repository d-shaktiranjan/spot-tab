# Contributing to Spot Tab

Use the [bug report form](.github/ISSUE_TEMPLATE/bug_report.yml) to describe an issue and how to reproduce it. Use the [feature request form](.github/ISSUE_TEMPLATE/feature_request.yml) to explain what you want to do in the launcher and where the current workflow falls short.

## Set up locally

1. Fork and clone the repository, then create a branch for your change.
2. Open `chrome://extensions` in Chrome or `brave://extensions` in Brave.
3. Enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`. Spot Tab runs directly from the repository files.
4. After editing, click **Reload** on the Spot Tab extension card to pick up your changes.

The [source map in the README](README.md#contributing) shows where to find the launcher, browser actions, settings, and shared preferences.

## Check your changes

With Node.js 24 and pnpm 11, run `pnpm install` once to install Husky and enable the pre-commit hook.
Run `pnpm exec playwright install chromium --no-shell` after installation or a Playwright upgrade. On Linux, add `--with-deps` if Chromium needs system libraries.

- `pnpm test` runs both suites natively. Husky uses this command before each commit, so you can commit with Docker stopped.
- `pnpm test:unit` checks search, tab operations, split views, and background messages with simulated Chrome APIs. Node enforces 80% line and 85% branch coverage across modules loaded by these tests. This report excludes execution inside Chromium.
- `pnpm test:browser` loads a temporary copy of the extension in a fresh Chromium profile. It grants the copy access to intercepted loopback pages so tests can open the overlay without a toolbar click. The tests never use your browser profile.

### Reproduce CI with Docker

GitHub Actions runs both suites in Docker for pull requests, merge groups, and releases. To reproduce the check locally, start Docker and run `pnpm test:docker` from the repository root. You can also run `sh scripts/test-docker.sh` with only Docker and a POSIX shell installed.

The first build downloads the Playwright image and installs the locked dependencies. Later builds reuse those layers until the image or dependency files change. The container runs against a copy of the working tree and is removed on exit. No host browser installation is needed for this command.

When upgrading Playwright, update the image tag and multi-platform digest in `Dockerfile.test` to match the version in `pnpm-lock.yaml`. Run both `pnpm test` and `pnpm test:docker` to verify the upgrade.

### Manual checks

Add regression tests for changed behavior. For browser-specific features, also check the following manually.

- Try the affected flow in Chrome or Brave. For launcher changes, check both a regular webpage and the browser’s New Tab page, since they use different launcher surfaces.
- For tab actions, open Spot Tab with more than one tab and confirm the action targets the intended tab. For close actions, use tabs you can safely close.
- Format supported files from the repository root with `pnpm dlx prettier@3.10.2 --write .`. Use `pnpm dlx prettier@3.10.2 --check .` to check formatting without changing files.
- Run `git diff --check` to catch whitespace issues.

## Open a pull request

Keep the pull request focused on one change. Use a short Conventional Commit message such as `fix: restore launcher focus` or `docs: clarify shortcut setup`. In the pull request, describe what changed, list the browser and version you tried, and link any related issue. Screenshots are helpful for visible changes.
