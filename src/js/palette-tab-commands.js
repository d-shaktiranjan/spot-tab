import { copyCleanUrl } from './clipboard.js';
import { command, filterRows, label } from './palette-data.js';
import { getTabHost } from './search.js';
import { canPairWith, splitId, splitPanes, supportsSplitView } from './split-view.js';
import { batchTabActions, closeDuplicateTabs, closeTabsFrom } from './tab-actions.js';

export function createTabCommands({
  getTabs,
  sourceTabId,
  tabRows,
  enterStep,
  completeBrowserAction,
  dismissAfter,
  addBookmark,
  removeTabBookmark,
  moveSelectedTab,
  runPageAction,
  changeZoom,
  chooseGroupForTab,
  renameTabGroup,
  chooseTabGroupColor,
  foldTabGroup,
  ungroupTabGroup,
  deleteTabGroup,
  ungroupTab,
}) {
  function tabCommands(tabId) {
    const tab = getTabs().find((tab) => tab.id === tabId);
    if (!tab) return [];

    const referred = tabId !== sourceTabId;
    const tabName = referred ? 'Referred tab' : 'Current tab';
    const grouped = tab.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE;
    const noGroup = `${tabName} is not in a group`;
    const muted = Boolean(tab.mutedInfo?.muted);
    const pinAction = tab.pinned ? batchTabActions.unpin : batchTabActions.pin;
    const isWebsite = /^https?:\/\//i.test(tab.url ?? '');
    const canScript = isWebsite || tab.url?.startsWith('file://');
    return [
      ...splitCommands(tab),
      command(
        referred ? 'Close tab' : 'Close current tab',
        referred ? label(tab) : 'Close the tab that opened Spot Tab',
        () => dismissAfter(chrome.tabs.remove(tabId)),
        { destructive: true },
      ),
      command(tab.pinned ? 'Unpin tab' : 'Pin tab', tabName, () =>
        dismissAfter(pinAction.run(tab)),
      ),
      command('Add bookmark', tabName, () => addBookmark(tab), { disabled: !tab.url }),
      command('Remove bookmark', tabName, () => removeTabBookmark(tab), {
        disabled: !tab.url,
        destructive: true,
      }),
      command(
        'Copy clean URL',
        tab.url ? 'Remove query parameters' : 'This tab has no URL yet',
        () => dismissAfter(copyCleanUrl(tab.url)),
        { disabled: !tab.url },
      ),
      command(
        'Close other tabs',
        `Keep the ${tabName.toLowerCase()} and pinned tabs`,
        () => dismissAfter(closeTabsFrom(tabId, tab.windowId, false)),
        { destructive: true },
      ),
      command(
        'Close tabs to the right',
        `From the ${tabName.toLowerCase()}`,
        () => dismissAfter(closeTabsFrom(tabId, tab.windowId, true)),
        { destructive: true },
      ),
      command(
        'Close duplicate tabs',
        'Match exact URLs in this window and keep active, selected and pinned tabs',
        () => dismissAfter(closeDuplicateTabs(tabId, tab.windowId)),
        { destructive: true },
      ),
      command('Move tab left', tabName, () => moveSelectedTab(tab, -1), { icon: '←' }),
      command('Move tab right', tabName, () => moveSelectedTab(tab, 1), { icon: '→' }),
      command('Move tab to leftmost position', tabName, () => moveSelectedTab(tab, -1, true), {
        icon: '⇤',
      }),
      command('Move tab to rightmost position', tabName, () => moveSelectedTab(tab, 1, true), {
        icon: '⇥',
      }),
      command(
        'Scroll to top',
        canScript ? '' : 'Available on webpages',
        () => runPageAction(tab, { type: 'palette-scroll', toBottom: false }),
        { disabled: !canScript },
      ),
      command(
        'Scroll to bottom',
        canScript ? '' : 'Available on webpages',
        () => runPageAction(tab, { type: 'palette-scroll', toBottom: true }),
        { disabled: !canScript },
      ),
      command(
        'Print',
        canScript ? tabName : 'Available on webpages',
        () => runPageAction(tab, { type: 'palette-print' }),
        { disabled: !canScript },
      ),
      command('Zoom in', tabName, () => changeZoom(tabId, 1)),
      command('Zoom out', tabName, () => changeZoom(tabId, -1)),
      command('Reset zoom', tabName, () => changeZoom(tabId, 0)),
      command(
        'Hard reload',
        isWebsite ? 'Clear site cache and reload' : 'Available on websites',
        () => completeBrowserAction({ type: 'palette-hard-reload', targetTabId: tabId }),
        { disabled: !isWebsite },
      ),
      command('Duplicate', 'Open a copy in a new tab', () =>
        dismissAfter(chrome.tabs.duplicate(tabId)),
      ),
      command(muted ? 'Unmute' : 'Mute', tabName, () =>
        dismissAfter(chrome.tabs.update(tabId, { muted: !muted })),
      ),
      command(
        'Add tab to group',
        tab.pinned ? `${tabName} is pinned` : tabName,
        () => chooseGroupForTab(tab),
        { disabled: tab.pinned },
      ),
      command(
        'Rename group',
        grouped ? `${tabName}’s group` : noGroup,
        () => renameTabGroup(tabId),
        {
          disabled: !grouped,
        },
      ),
      command(
        'Change group color',
        grouped ? `${tabName}’s group` : noGroup,
        () => chooseTabGroupColor(tabId),
        { disabled: !grouped },
      ),
      command(
        'Fold group',
        grouped ? `Collapse the ${tabName.toLowerCase()}’s group` : noGroup,
        () => foldTabGroup(tabId),
        { disabled: !grouped },
      ),
      command(
        'Ungroup tabs',
        grouped ? 'Keep every tab in the group open' : noGroup,
        () => ungroupTabGroup(tabId),
        { disabled: !grouped },
      ),
      command(
        'Delete group',
        grouped ? 'Close every tab in the group' : noGroup,
        () => deleteTabGroup(tabId),
        { disabled: !grouped, destructive: true },
      ),
      command('Remove tab from group', grouped ? tabName : noGroup, () => ungroupTab(tabId), {
        disabled: !grouped,
      }),
    ];
  }

  function splitCommands(current) {
    if (!supportsSplitView()) return [];
    const expectedSplitId = splitId(current);
    const tabName = current.id === sourceTabId ? 'current tab' : 'referred tab';
    if (expectedSplitId === -1) {
      return [command('Split', `Pair the ${tabName}`, () => chooseSplitTab(current, 'split'))];
    }
    const [left, right] = splitPanes(current, getTabs());
    const commands = [
      command('Replace', `Replace the ${tabName} in the split`, () =>
        chooseSplitTab(current, 'replace'),
      ),
      command('Swap', 'Reverse the split panes', () =>
        runSplitAction(current.id, 'swap', expectedSplitId),
      ),
      command('Unsplit', 'Keep both tabs open', () =>
        runSplitAction(current.id, 'unsplit', expectedSplitId),
      ),
    ];
    if (left && right) {
      commands.push(
        command(
          'Close left',
          `Split · ${label(left)}`,
          () => runSplitAction(current.id, 'close-left', expectedSplitId, left.id),
          { destructive: true },
        ),
        command(
          'Close right',
          `Split · ${label(right)}`,
          () => runSplitAction(current.id, 'close-right', expectedSplitId, right.id),
          { destructive: true },
        ),
      );
    }
    return commands;
  }

  function chooseSplitTab(current, operation) {
    const expectedSplitId = splitId(current);
    const tabName = current.id === sourceTabId ? 'current tab' : 'referred tab';
    enterStep(
      operation === 'split' ? 'Split' : `Replace ${tabName}`,
      'Find a tab…',
      (query) => {
        const rows = tabRows(query, (tab) =>
          command(
            label(tab),
            getTabHost(tab),
            () => runSplitAction(current.id, operation, expectedSplitId, tab.id),
            { tab },
          ),
        ).filter((row) => canPairWith(current, row.tab));
        if (operation === 'split') {
          rows.push(
            ...filterRows(
              [
                command(
                  'New tab',
                  `Open beside the ${tabName}`,
                  () => runSplitAction(current.id, operation, expectedSplitId),
                  { icon: '+' },
                ),
              ],
              query,
            ),
          );
        }
        return rows;
      },
      { emptyText: 'No matching tabs in the same group and pinned section' },
    );
  }

  function runSplitAction(targetTabId, operation, expectedSplitId, otherTabId) {
    return completeBrowserAction({
      type: 'palette-split-view',
      targetTabId,
      operation,
      expectedSplitId,
      otherTabId,
    });
  }

  return tabCommands;
}
