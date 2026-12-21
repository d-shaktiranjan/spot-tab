# Spot Tab

Spot Tab is a keyboard-first palette for finding, opening, closing, and grouping browser tabs.

![Spot Tab search palette over a browser window](banners/spot-tab-store-marquee-1400x560.png)

## Install locally

Open `brave://extensions` in Brave or `chrome://extensions` in Chrome. Enable **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`. If Spot Tab is already loaded, click **Reload** on its extension card.

Open Spot Tab from the toolbar or press **⌘ Shift P** on macOS or **Ctrl Shift P** on Windows and Linux. If the shortcut is unassigned or conflicts with another command, open **Keyboard shortcuts** from the browser’s extensions page. You can also search `settings` in the palette.

## Use the palette

- Search by title or URL. Use **↑** and **↓** (or **Ctrl P** and **Ctrl N**) and **Enter**, or click a result.
- Choose **Select**, then click tabs or press **Enter** to mark them. Your selections stay checked as you search. Choose **Actions** or press **Shift Enter** to close, reload, duplicate, pin, mute, or group selected tabs. **Add to group** lets you choose an existing group or create a new one for unpinned tabs in the same window. Batch actions are on by default. Use **Enable batch tab actions** in Settings to change this.
- Type `:` to see the search filters. Select `:tab` to list open tabs or `:act` to list actions. You can also type a filter and search term together, such as `:tab docs` or `:act scroll top` for **Scroll to top**.
- Use `:ref` to pick a tab and run an action on it without switching to it first. For example, type `:ref docs`, select the tab, and choose **Close tab**. Printing or scrolling on another tab may ask for access to its site.
- Search **Copy clean URL** to copy the current tab’s URL with all query parameters removed. Use `:ref` to copy from another tab.
- Use `:gref` to pick an open tab group and see its group actions. Type `:gref work` to find a group by name. Select it to rename it, change its color, fold or unfold it, ungroup or close its tabs, or open a new tab in it.
- Type `new`, a URL, or a launch keyword such as `yt ambient music`. Search `settings` to edit keywords.
- Search `close` or `group` to manage the tab marked **Current**, the one that opened Spot Tab. **Close current tab** closes it immediately. **Close other tabs** and **Close tabs to the right** keep pinned tabs and stay within that window.
- Search `move tab` to move the current tab one position left or right, or to the leftmost or rightmost position. Pinned tabs move within the pinned section, and grouped tabs move within their group.
- Use **Pin tab** or **Unpin tab** for the current tab, or choose **Pin tabs** or **Unpin tabs** from **Actions** after selecting multiple tabs. Use **Unpin all tabs** to clear pinned tabs across windows in the current browsing context. Pinned tabs have a pin icon in the results.
- Search `split` for native split-view actions on supported browsers. **Split** pairs the current tab with an eligible tab or a new one. **Replace** puts the selected tab in the current pane and keeps the displaced tab open. **Swap** reverses the panes, and **Unsplit** keeps both tabs open as separate tabs.
- **Close left** and **Close right** close one pane and keep the other tab open. In stacked view, they target the top and bottom panes respectively. Use the browser’s split-view menu to switch between stacked and side-by-side layouts.
- Search **History**, **Downloads**, or **New window** to open those browser views. Use **Print**, **Zoom in**, **Zoom out**, **Reset zoom**, **Duplicate**, or **Mute** / **Unmute** for the current tab.
- **Hard reload** clears the current website’s browser cache and reloads the tab. Cookies and site storage stay intact.
- **Add tab to group** opens the group picker for the current tab. **Remove tab from group** is available when the current tab belongs to a group. The palette dismisses after a tab action succeeds.
- In the group picker, select **New group** and enter a name. When the current tab belongs to a group, use **Rename group** or **Change group color** to update it in the browser.
- **Fold group** collapses the current tab’s group. **Ungroup tabs** keeps its tabs open. **Delete group** closes every tab in the open group. Use the browser’s tab group menu to manage saved or synced copies.
- Highlight the current tab or a new-tab result and press **Shift Enter** or right-click to see its actions.
- Press **Esc** or press **Backspace** with an empty search field to go back one step. Press **Esc** at the top level to dismiss.
- Spot Tab opens a centered overlay on regular webpages. On protected pages such as New Tab, it opens a toolbar popup and leaves the page and its address intact. If a browser cannot open the popup from a shortcut, click the Spot Tab toolbar button.
- Enable **Always open in the top-right** in Spot Tab settings to use the toolbar popup on every page. The setting is off by default.
- The total tab count is shown by default. Turn off **Show total tab count** in Spot Tab settings to hide it.

## Website

The dedicated product website lives in [`website/`](website/README.md) and includes an interactive sample palette, the extension guide, changelog, and privacy policy. See its README for local setup and GitHub Pages deployment.

## Contributing

See the [contribution guide](CONTRIBUTING.md) for local setup, testing, and pull requests.

The extension source lives in `src/html/`, `src/css/`, and `src/js/`. Icons live in `src/icons/`. The root `manifest.json` points the browser to its entry points.

| File                                                                                                                  | Purpose                                                        |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `manifest.json`                                                                                                       | Extension entry points, permissions, and the default shortcut  |
| `src/js/background.js`, `src/js/overlay.js`                                                                           | Start the launcher and mount the overlay                       |
| `src/html/palette.html`, `src/js/palette.js`, `src/css/palette.css`                                                   | Search, commands, and navigation in the shared launcher UI     |
| `src/js/browser-actions.js`, `src/js/tab-history.js`                                                                  | Run background browser actions and track recently visited tabs |
| `src/js/palette-data.js`, `src/js/palette-bookmarks.js`, `src/js/palette-groups.js`, `src/js/palette-tab-commands.js` | Prepare palette data and build command workflows               |
| `src/js/palette-results.js`                                                                                           | Render result rows, favicons, and current-tab indicators       |
| `src/js/search.js`                                                                                                    | Filter tab matches and resolve new-tab searches or URLs        |
| `src/js/tab-actions.js`, `src/js/split-view.js`                                                                       | Run browser operations on tabs and native split views          |
| `src/html/settings.html`, `src/js/settings.js`, `src/js/preferences.js`                                               | Preferences UI and defaults                                    |

## Chrome Web Store

Merge a pull request from this repository’s `release/x.x.x` branch into `main` to publish `spot-tab-x.x.x.zip` on the `vx.x.x` GitHub release. For example, merging `release/1.3.0` publishes `spot-tab-1.3.0.zip` on `v1.3.0`.

To recover a missed release, open **Actions → Publish release → Run workflow**, select `main`, and enter the merged pull request number.

### Build the upload ZIP

From the repository root, run the following with Git, `jq`, and `unzip` installed.

```sh
./build.sh          # Latest commit (HEAD)
./build.sh main     # A specific branch, tag, or commit
```

With pnpm installed, you can also run `pnpm build` or `pnpm build main`.

The script reads the version from the selected commit’s `manifest.json`, verifies the ZIP, and prints its path. For version `1.3.0`, upload `dist/spot-tab-1.3.0.zip` to the Chrome Web Store. Commit your changes first. Staged and unstaged edits are excluded.

The release workflow runs the same script on the tested merge commit. Publishing stops if the manifest version differs from the `release/x.x.x` branch version.

The archive contains `manifest.json` at its root, `src/`, `LICENSE`, and `README.md` with the asset credit. The screenshots and promotional tiles in `banners/` are for the store listing.

Use the [privacy policy and permission inventory](PRIVACY.md) to fill in the listing’s Privacy practices section, and enter the public URL of the policy in the dashboard. See the [Chrome Web Store privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy).

## License and asset credits

[MIT](LICENSE) applies to Spot Tab's original code that the project has the rights to license.

The bundled `src/icons/brave-new-tab.png` comes from [Brave’s dark-theme favicon resources](https://github.com/brave/brave-core/blob/master/components/resources/default_200_percent/favicon_ntp_dark.png) and is licensed under [MPL 2.0](https://www.mozilla.org/MPL/2.0/).
