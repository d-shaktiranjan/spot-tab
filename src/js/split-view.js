export function supportsSplitView() {
  return typeof chrome.tabs.createSplit === 'function' && typeof chrome.tabs.unsplit === 'function';
}

export function splitId(tab) {
  return tab.splitViewId ?? -1;
}

export function canPairWith(current, other) {
  return (
    current.id !== other.id &&
    current.windowId === other.windowId &&
    current.pinned === other.pinned &&
    current.groupId === other.groupId &&
    splitId(other) === -1
  );
}

export function splitPanes(current, tabs) {
  const id = splitId(current);
  if (id === -1) return [];
  const partner = tabs.find(
    (tab) => tab.id !== current.id && tab.windowId === current.windowId && splitId(tab) === id,
  );
  if (!partner) return [];
  return current.index < partner.index ? [current, partner] : [partner, current];
}

export async function manageSplit(
  { tabId, windowId, activate = true },
  { operation, otherTabId, expectedSplitId },
) {
  if (!supportsSplitView()) throw new Error('Split view is unavailable in this browser.');

  const tabs = await chrome.tabs.query({ windowId });
  const current = tabs.find((tab) => tab.id === tabId);
  if (!current || splitId(current) !== expectedSplitId)
    throw new Error('The current tab changed split views.');

  if (operation === 'split' && expectedSplitId === -1) {
    if (otherTabId === undefined) {
      await chrome.tabs.create({ windowId, splitWithTabId: tabId, active: activate });
      return;
    }
    const other = tabs.find((tab) => tab.id === otherTabId);
    if (!other || !canPairWith(current, other))
      throw new Error('That tab can no longer be paired.');
    await pairTabs(current, other, true);
    return;
  }

  const [left, right] = splitPanes(current, tabs);
  if (!left || !right) throw new Error('The current tab is not split.');

  if (operation === 'close-left' || operation === 'close-right') {
    const pane = operation === 'close-left' ? left : right;
    if (pane.id !== otherTabId)
      throw new Error('The split panes changed. Reopen Spot Tab and try again.');
    await chrome.tabs.remove(pane.id);
    return;
  }

  if (operation === 'unsplit') {
    await chrome.tabs.unsplit(expectedSplitId);
    return;
  }

  const partnerIsRight = left.id === current.id;
  const partner = partnerIsRight ? right : left;
  if (operation === 'swap') {
    await pairTabs(current, partner, !partnerIsRight, partner);
  } else if (operation === 'replace') {
    const other = tabs.find((tab) => tab.id === otherTabId);
    if (!other || !canPairWith(current, other))
      throw new Error('That tab can no longer be paired.');
    await pairTabs(partner, other, !partnerIsRight, current);
    if (activate) await chrome.tabs.update(other.id, { active: true });
  } else {
    throw new Error('This split view action is unavailable.');
  }
}

async function pairTabs(anchor, other, toRight, previousPartner) {
  const index = anchor.index - Number(other.index < anchor.index) + Number(toRight);
  let moved = false;
  if (previousPartner) await chrome.tabs.unsplit(splitId(anchor));

  try {
    if (other.index !== index) {
      await chrome.tabs.move(other.id, { index });
      moved = true;
    }
    await chrome.tabs.createSplit(toRight ? [anchor.id, other.id] : [other.id, anchor.id]);
  } catch (error) {
    // Restore the original position and split where possible if pairing fails.
    if (moved) await chrome.tabs.move(other.id, { index: other.index }).catch(() => {});
    if (previousPartner) {
      const originalOrder =
        previousPartner.index < anchor.index
          ? [previousPartner.id, anchor.id]
          : [anchor.id, previousPartner.id];
      await chrome.tabs.createSplit(originalOrder).catch(() => {});
    }
    throw error;
  }
}
