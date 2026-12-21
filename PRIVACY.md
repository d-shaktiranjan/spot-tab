# Spot Tab privacy policy

Last updated December 15, 2026.

Spot Tab is a keyboard-driven browser extension for finding and managing tabs. It processes your tab information in the browser and has no backend, analytics, or advertising. All executable code is packaged with the extension.

## What Spot Tab uses

- **Open tabs.** Spot Tab reads open-tab titles, URLs, and browser-provided icons to show search results. It uses tab, window, and group information to carry out the commands you choose. To identify the previous tab, it keeps the order of recently active tab IDs by window in browser session storage. Text typed to filter open tabs stays in the launcher.
- **Recently closed tabs.** When you choose **Reopen closed tab**, Spot Tab reads recently closed sessions and asks the browser to restore the latest individual tab. Spot Tab does not save this list.
- **Bookmarks.** Spot Tab reads your browser bookmarks when you choose **Show bookmarks**. When you choose **Add bookmark**, it lists your bookmark folders, checks for the tab’s URL, and saves the tab’s title and URL in the folder you choose. **Remove bookmark** deletes the chosen entry from your browser bookmarks. Spot Tab keeps no separate bookmark data.
- **Preferences.** Launcher settings and custom keyword templates are saved locally in the browser profile. Temporary launcher state, such as the ID of the tab that opened Spot Tab, is kept in browser session storage.
- **Hard reload.** When you choose this command, Spot Tab clears the browser cache for the target website’s origin and reloads the selected tab. The command leaves cookies, history, and site storage intact.

## Websites and search providers

When you choose to open a website or run a search, your browser sends the request to the website, the browser’s default search provider, or the provider configured for the selected keyword. A search query can be included in that request. The destination’s privacy policy governs its handling of that request. Spot Tab keeps your list of open tabs and your saved preferences in the browser.

## Retention and controls

You can change your preferences and remove custom keywords in Spot Tab settings. Uninstalling the extension removes its locally saved preferences. Temporary launcher state stays in the browser session.

## Browser permissions

| Permission     | How Spot Tab uses it                                                            |
| -------------- | ------------------------------------------------------------------------------- |
| `activeTab`    | Gets temporary access to the active tab when you invoke the launcher.           |
| `sessions`     | Finds and restores the most recently closed individual tab.                     |
| `bookmarks`    | Lists, saves, or removes browser bookmarks when you choose a bookmark command.  |
| `browsingData` | Clears the selected site’s browser cache when you choose **Hard reload**.       |
| `favicon`      | Displays browser-provided icons for tab results.                                |
| `scripting`    | Runs bundled code for the overlay, page scrolling, and the print dialog.        |
| `search`       | Uses the browser’s default provider when you select **Search the web**.         |
| `storage`      | Saves local preferences and temporary launcher state.                           |
| `tabGroups`    | Lists and edits browser tab groups when you use group commands.                 |
| `tabs`         | Reads titles and URLs for tab search and identifies tabs for the chosen action. |

When you print or scroll on a tab selected with `:ref`, Spot Tab may ask for optional access to that site. You can revoke a grant in the extension’s site-access settings.

Spot Tab’s use of information from Chrome APIs follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

## Contact

For privacy questions, use the [Spot Tab issue tracker](https://github.com/d-shaktiranjan/spot-tab/issues). Leave out private URLs and personal details when filing an issue.
