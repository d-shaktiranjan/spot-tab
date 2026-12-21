# Spot Tab website

A static product website using Tailwind CSS. The extension remains independently packaged by the root build script.

## Local development

From the repository root:

```sh
pnpm --dir website install --frozen-lockfile
pnpm --dir website dev
```

Open http://127.0.0.1:4321. Restart the command after editing source files to regenerate the static output. For a production build, run `pnpm --dir website build` and `pnpm --dir website check`.

Run the optional browser checks with `pnpm install --frozen-lockfile` and `pnpm exec playwright install chromium --no-shell` from the root, then `pnpm --dir website check:browser`.

The site reads the installed version from `manifest.json`, the complete feature guide from `src/html/about.html`, release information from `CHANGELOG.md`, and the privacy policy from `PRIVACY.md`. The demo uses isolated, in-memory sample tabs and the extension's palette HTML, CSS, result renderer and search helpers in isolated frames; it never accesses real tabs or sends data to a server.

## Source structure

- `src/pages/` renders individual pages and their shared layout.
- `src/content.mjs` contains website content and links; `src/markdown.mjs` renders repository documents.
- `src/demo-model.mjs` manages isolated sample tabs and actions; `src/demo.mjs` handles rendering and interaction; `src/demo-host.mjs` manages the modal and preview frames.
- `build.mjs` renders the pages and prepares styles and assets. `check.mjs` validates the output, and `test/` contains demo session tests.

## Contributor credits

The Contributors page loads contributor avatars from the public GitHub contributors API and links to GitHub’s contributor history. The verified avatars in the `contributors` array in `src/content.mjs` are a fallback when the API is unavailable.

## Deploy

In GitHub, open **Settings → Pages**, then select **GitHub Actions** as the source. The Spot Tab website workflow builds on pull requests and deploys from main when relevant files change. It can also be run manually from the Actions tab. No additional secrets are required.

The expected default address is https://d-shaktiranjan.github.io/spot-tab/ once Pages is enabled and the first deployment succeeds.
