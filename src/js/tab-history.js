let tabHistoryQueue = Promise.resolve();

export function updateTabHistory(windowId, update) {
  const key = `recent-tabs:${windowId}`;
  tabHistoryQueue = tabHistoryQueue
    .then(async () => {
      const { [key]: recent = [] } = await chrome.storage.session.get(key);
      const next = update(recent);
      if (next.length) await chrome.storage.session.set({ [key]: next });
      else if (recent.length) await chrome.storage.session.remove(key);
    })
    .catch((error) => console.error('Spot Tab could not update tab history', error));
}

export async function paletteLaunch(launch) {
  await tabHistoryQueue;
  const key = `recent-tabs:${launch.windowId}`;
  const { [key]: recentTabIds = [] } = await chrome.storage.session.get(key);
  return { ...launch, recentTabIds };
}
