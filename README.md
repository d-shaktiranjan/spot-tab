# Spot Tab

Spot Tab is a keyboard-first palette for finding, opening, closing, and grouping browser tabs.

## Install locally

Open `brave://extensions` in Brave or `chrome://extensions` in Chrome. Enable **Developer mode**, select **Load unpacked**, and choose the folder containing `manifest.json`. If Spot Tab is already loaded, click **Reload** on its extension card.

Open Spot Tab from the toolbar or press **⌘ Shift P** on macOS or **Ctrl Shift P** on Windows and Linux. If the shortcut is unassigned or conflicts with another command, open **Keyboard shortcuts** from the browser’s extensions page. You can also search `settings` in the palette.

## Use the palette

- Search by title or URL. Use **↑**, **↓**, and **Enter**, or click a result.
- Type `new`, a URL, or a launch keyword such as `yt ambient music`. Search `settings` to edit keywords.
- Search `close` or `group` to find tab commands. **Close other tabs** and **Close tabs to the right** run immediately from the tab marked **Current**, the one that opened Spot Tab. Both keep pinned tabs and stay within that window. For actions on a specific result, highlight it and press **Shift Enter**, or right-click it.
- Press **Esc** or press **Backspace** with an empty search field to go back one step. Press **Esc** at the top level to dismiss.
- Regular webpages use an in-page overlay. Browser pages and sites that block the overlay use a small separate window with the browser’s title bar.

## Brave Nightly Containers on macOS

Enable **Containers** in Brave and load Spot Tab. Copy its extension ID from `brave://extensions`. From this project folder, run the following using Python 3.8 or later:

```sh
python3 -B native/brave_containers.py YOUR_EXTENSION_ID
```

Keep the helper running while you use Containers. It listens only on your Mac and prints a connection code. The helper defaults to Brave Nightly’s `Default` profile. If **Profile Path** on `brave://version` ends in a different folder, add `--profile 'Profile 1'` with that folder’s name. The helper reads container names from the configured profile and asks Brave to open a blank local page in the chosen container. You can type a URL in that tab and stay in the container.

Open Spot Tab, search `settings`, enter the helper’s connection code, and choose **Connect helper**. If you restart the helper, enter the new code. Then type `container` in the palette and pick a container. Search for a group or select **Open without a group**. To send a website or keyword search to a container, highlight its new-tab result, press **Shift Enter**, and choose **Open in Brave container**.

Press **Ctrl C** in the helper’s Terminal window to stop it.
