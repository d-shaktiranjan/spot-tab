# Changelog

## 1.6.0

### Added

- The centered palette now slightly blurs the background on regular webpages. Blur is on by default. Toggle **Blur page background** under **Settings → Palette appearance**. Browser pages such as New Tab and browser settings use the toolbar popup.

### Fixed

- Scrolling the centered palette keeps the underlying webpage in place, even when the results reach the end of the list.
- Pressing the assigned launch shortcut again closes the top-right toolbar popup.

## 1.5.2

### Changed

- Added a **Visit the Spot Tab website** link to the extension’s About, Settings, and What’s New pages.

### Fixed

- Type a search keyword such as `yt` followed by a space and press **Enter** to open the site’s homepage without entering a search term.

## 1.5.1

### Changed

- Standardized the appearance of filter pills, destination pills, buttons, and keyboard shortcuts with consistent, slightly rounded corners.

### Fixed

- Typing `:tab`, `:act`, `:ref`, or `:gref` followed by a space now activates the corresponding filter pill and keeps subsequent searches scoped to that filter.
- Active search filters remain intact when navigating back from batch selection. Press **Backspace** at the start of the search field to remove the filter without clearing the query.

## 1.5.0

### Added

- **What’s New** opens after an extension update and shows the release notes for the installed version. Search `What’s New` in the palette to open it anytime.
- The **About** and **Settings** pages show the installed Spot Tab version.
- Type a launch keyword followed by a space to see the destination site beside your query.

### Changed

- In the group picker, type a name and press **Enter** to use an exact match or create a new group with that name. This works for single tabs and batch selections.

### Fixed

- Centered the checkmark in the multi-select checkbox.

## 1.4.0

### Added

- Select multiple tabs and press **Shift Enter** to close, reload, duplicate, pin, mute, or group them. Selections stay checked as you search.
- Pin or unpin individual tabs, spot pinned tabs by their pin icon, or use **Unpin all tabs** across windows.
- Type `:prev` and press **Enter** to switch to the previously active tab.
- Search saved bookmarks, choose a folder when saving a bookmark, and remove individual bookmarks from the palette.
- Use **Copy clean URL** to copy a tab’s URL without query parameters.
- Close duplicate tabs in a window or reopen the most recently closed tab.

### Changed

- Spot Tab now requests the `bookmarks` and `sessions` permissions to manage bookmarks and reopen closed tabs.
- Automated tests now run on pull requests and before publishing. The release workflow checks the manifest version against the release branch and supports manual recovery for missed releases.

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
