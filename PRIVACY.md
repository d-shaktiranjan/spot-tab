# Spot Tab privacy policy

Spot Tab is a browser extension for finding and managing tabs. It has no backend or analytics. Its executable code is bundled with the extension.

## Data the extension uses

- Open tab titles, URLs, favicons, and browser window and group information are read in the browser to show results and run the actions you choose.
- Preferences and launch keyword templates are saved in this browser profile. Temporary launcher state is held in browser session storage.
- When you choose to open a website or run a search, your browser sends the request to the chosen website or search provider. Search text used to filter open tabs stays in the launcher.
- **Hard reload** clears the browser cache for the current website before reloading its tab. It does not clear cookies or site storage.

Spot Tab does not send open-tab data or preferences to a Spot Tab service or sell or share them for advertising. You can remove the locally stored preferences by uninstalling the extension.

## Browser permissions

| Permission                  | How Spot Tab uses it                                                                             |
| --------------------------- | ------------------------------------------------------------------------------------------------ |
| `tabs`                      | Reads tab titles and URLs for search and identifies the current tab for tab actions.             |
| `storage`                   | Saves local preferences and temporary launcher state.                                            |
| `search`                    | Runs a search through the browser’s default search provider when requested.                      |
| `favicon`                   | Displays browser-provided icons for tab results.                                                 |
| `tabGroups`                 | Lists and edits browser tab groups.                                                              |
| `activeTab` and `scripting` | Displays the launcher overlay on the page where you open it and invokes printing when requested. |
| `browsingData`              | Clears the current website’s browser cache when you choose **Hard reload**.                      |

Spot Tab’s use of information from Chrome APIs follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.
