# Changelog

## 1.3.0

### Added

- Type `:` in the palette to discover filters. Use `:tab` to search open tabs or `:act` to search actions.
- Use `:ref` to run actions on another tab without switching to it first, or `:gref` to select and manage an open tab group.
- Scroll to the top or bottom of a page from the palette.
- Enable tab group labels in Settings to see group names alongside tab results.

### Changed

- Tab search results follow the browser’s tab order.
- Expanded the About guide and refreshed the Settings layout to match it.
- Merging a versioned release branch into `main` now builds the extension ZIP and publishes it on GitHub.

### Fixed

- The palette overlay waits until its height is measured before appearing, preventing a flash of an oversized empty panel.
