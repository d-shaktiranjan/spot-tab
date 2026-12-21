import { command, filterRows, groupColors, groupTitle } from './palette-data.js';

export function createGroupActions({
  sourceTabId,
  getTabs,
  getGroups,
  enterStep,
  dismiss,
  openDestination,
  selectInput,
  updateCachedTab,
}) {
  function chooseGroupForTab({ id: tabId, windowId }) {
    const tabName = tabId === sourceTabId ? 'current tab' : 'referred tab';
    chooseGroupForTabs(() => [tabId], windowId, { tabName });
  }

  function chooseGroupForTabs(getTabIds, windowId, { tabName, batch = false }) {
    const targetName = batch ? 'selected tabs' : tabName;
    const kind = batch ? 'batch-group' : undefined;
    const createGroup = namedGroupCreator(getTabIds, windowId);
    enterStep(
      `Add ${targetName} to group`,
      'Find or create a group…',
      (query) => {
        const ids = new Set(getTabIds());
        const targets = getTabs().filter((tab) => ids.has(tab.id));
        if (!targets.length || targets.some((tab) => tab.pinned || tab.windowId !== windowId)) {
          return [];
        }
        const title = query.trim();
        const normalizedTitle = title.toLowerCase();
        const matchesTitle = (group) =>
          normalizedTitle !== '' && group.title?.trim().toLowerCase() === normalizedTitle;
        const windowGroups = getGroups().filter((group) => group.windowId === windowId);
        const groupRow = (group) =>
          command(
            groupTitle(group),
            batch ? '' : 'Tab’s window',
            () => groupTabs(getTabIds(), windowId, group.id),
            { icon: '▤', swatch: groupColors[group.color] },
          );
        const exactGroups = windowGroups.filter(matchesTitle);
        const otherGroups = windowGroups.filter(
          (group) => !matchesTitle(group) && targets.some((tab) => group.id !== tab.groupId),
        );
        const newGroup = command(
          'New group',
          `Name a group for the ${targetName}`,
          () => nameNewGroup(createGroup, kind),
          { icon: '+' },
        );
        const rows = filterRows([...otherGroups.map(groupRow), newGroup], query);
        if (exactGroups.length) return [...exactGroups.map(groupRow), ...rows];
        if (!title) return rows;
        const create = async () => {
          const existing = (await chrome.tabGroups.query({ windowId })).find(matchesTitle);
          if (existing) return groupTabs(getTabIds(), windowId, existing.id);
          return createGroup(title);
        };
        return [command('Create group', title, create, { icon: '+' }), ...rows];
      },
      { emptyText: `No matching groups for the ${targetName}`, kind },
    );
  }

  async function getGroupableTabs(tabIds, windowId) {
    const targets = await Promise.all(tabIds.map((id) => chrome.tabs.get(id)));
    if (!targets.length || targets.some((tab) => tab.pinned || tab.windowId !== windowId)) {
      throw new Error('Select unpinned tabs from one window.');
    }
    return targets;
  }

  async function groupTabs(tabIds, windowId, groupId) {
    if ((await chrome.tabGroups.get(groupId)).windowId !== windowId) {
      throw new Error('The selected group moved to another window.');
    }
    const targets = await getGroupableTabs(tabIds, windowId);
    const remainingIds = targets.filter((tab) => tab.groupId !== groupId).map((tab) => tab.id);
    if (remainingIds.length) await chrome.tabs.group({ tabIds: remainingIds, groupId });
    await dismiss();
  }

  function namedGroupCreator(getTabIds, windowId) {
    let newGroupId;
    return async (title) => {
      const tabIds = getTabIds();
      const targets = await getGroupableTabs(tabIds, windowId);
      // If saving the name fails, retry it on the group this picker already created.
      if (newGroupId === undefined || targets.some((tab) => tab.groupId !== newGroupId)) {
        newGroupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
      }
      await chrome.tabGroups.update(newGroupId, { title });
      await dismiss();
    };
  }

  function nameNewGroup(createGroup, kind) {
    enterStep(
      'New group',
      'Enter a group name…',
      (query) => {
        const title = query.trim();
        return [
          command('Create group', title || 'Enter a group name', () => createGroup(title), {
            disabled: !title,
            icon: '+',
          }),
        ];
      },
      { kind },
    );
  }

  async function getTabGroup(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE)
      throw new Error('The tab is not in a group.');
    return chrome.tabGroups.get(tab.groupId);
  }

  async function updateGroup(groupId, changes, tabId) {
    if (tabId !== undefined) {
      const tab = await chrome.tabs.get(tabId);
      if (tab.groupId !== groupId) throw new Error('The tab changed groups.');
    }
    await chrome.tabGroups.update(groupId, changes);
    await dismiss();
  }

  async function renameTabGroup(tabId) {
    renameGroup(await getTabGroup(tabId), tabId);
  }

  function renameGroup(group, tabId) {
    enterStep(
      'Rename group',
      'Enter a group name…',
      (query) => {
        const title = query.trim();
        return [
          command('Save group name', title || 'Clear the group name', () =>
            updateGroup(group.id, { title }, tabId),
          ),
        ];
      },
      { initialQuery: group.title ?? '' },
    );
    selectInput();
  }

  async function chooseTabGroupColor(tabId) {
    chooseGroupColor(await getTabGroup(tabId), tabId);
  }

  function chooseGroupColor(group, tabId) {
    const colors = Object.keys(groupColors).sort(
      (a, b) => Number(b === group.color) - Number(a === group.color),
    );
    enterStep(
      'Group color',
      'Find a color…',
      (query) =>
        filterRows(
          colors.map((color) =>
            command(
              color[0].toUpperCase() + color.slice(1),
              color === group.color ? 'Current color' : '',
              () => updateGroup(group.id, { color }, tabId),
              { swatch: groupColors[color] },
            ),
          ),
          query,
        ),
      { emptyText: 'No matching colors' },
    );
  }

  async function foldTabGroup(tabId) {
    const group = await getTabGroup(tabId);
    await updateGroup(group.id, { collapsed: true }, tabId);
  }

  async function groupTabIds(group, tabId) {
    const members = await chrome.tabs.query({ groupId: group.id, windowId: group.windowId });
    const ids = members.map((tab) => tab.id);
    if (tabId !== undefined && !ids.includes(tabId)) throw new Error('The tab changed groups.');
    if (!ids.length) throw new Error('The group has no open tabs.');
    return ids;
  }

  async function ungroupTabGroup(tabId) {
    await ungroupGroup(await getTabGroup(tabId), tabId);
  }

  async function ungroupGroup(group, tabId) {
    await chrome.tabs.ungroup(await groupTabIds(group, tabId));
    await dismiss();
  }

  async function deleteTabGroup(tabId) {
    await deleteGroup(await getTabGroup(tabId), tabId);
  }

  async function deleteGroup(group, tabId) {
    await chrome.tabs.remove(await groupTabIds(group, tabId));
    await dismiss();
  }

  async function ungroupTab(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if (tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE) {
      updateCachedTab(tab);
      return;
    }
    await chrome.tabs.ungroup(tabId);
    await dismiss();
  }

  function groupCommands({ id, collapsed }) {
    return [
      command('Rename group', 'Change the group name', async () =>
        renameGroup(await chrome.tabGroups.get(id)),
      ),
      command('Change group color', 'Choose a group color', async () =>
        chooseGroupColor(await chrome.tabGroups.get(id)),
      ),
      command(
        collapsed ? 'Unfold group' : 'Fold group',
        collapsed ? 'Show its tabs' : 'Hide its tabs',
        () => updateGroup(id, { collapsed: !collapsed }),
      ),
      command('Open new tab in group', 'Add a blank tab to the group', () =>
        openDestination({}, id),
      ),
      command('Ungroup tabs', 'Keep every tab in the group open', async () =>
        ungroupGroup(await chrome.tabGroups.get(id)),
      ),
      command(
        'Delete group',
        'Close every tab in the group',
        async () => deleteGroup(await chrome.tabGroups.get(id)),
        { destructive: true },
      ),
    ];
  }

  return {
    chooseGroupForTab,
    chooseGroupForTabs,
    renameTabGroup,
    chooseTabGroupColor,
    foldTabGroup,
    ungroupTabGroup,
    deleteTabGroup,
    ungroupTab,
    groupCommands,
  };
}
