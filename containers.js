const helperPermission = { origins: ['http://127.0.0.1/*'] };

export function connectPermission() {
  return chrome.permissions.request(helperPermission);
}

export function parseConnection(code) {
  const match = /^(\d{1,5}):([\w-]{43})$/.exec(code.trim());
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 65535) {
    throw new Error('Paste the connection code shown by the helper.');
  }
  return { port: Number(match[1]), token: match[2] };
}

async function connection() {
  const { containerHelper } = await chrome.storage.local.get('containerHelper');
  if (!containerHelper || !await chrome.permissions.contains(helperPermission)) {
    throw new Error('Connect the Brave Containers helper in Spot Tab settings.');
  }
  return { url: `http://127.0.0.1:${containerHelper.port}`, token: containerHelper.token };
}

async function request(helper, message) {
  let response;
  try {
    response = await fetch(helper.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${helper.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(9500),
      redirect: 'error',
      credentials: 'omit'
    });
  } catch {
    throw new Error('Start the Brave Containers helper and check the connection code.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Check the Brave Containers connection code.');
  return data;
}

export async function getContainers(helper) {
  const response = await request(helper ?? await connection(), { type: 'list' });
  return response.containers;
}

export async function saveConnection(code) {
  const { port, token } = parseConnection(code);
  const containers = await getContainers({ url: `http://127.0.0.1:${port}`, token });
  await chrome.storage.local.set({ containerHelper: { port, token } });
  return containers;
}

export async function createContainerTab(container) {
  const helper = await connection();
  const path = `/tab/${crypto.randomUUID()}`;
  const marker = new URL(path, helper.url).href;
  await request(helper, { type: 'open', id: container.id, path });

  for (let i = 0; i < 40; i++) {
    const tabs = await chrome.tabs.query({});
    const tab = tabs.find(item => (item.pendingUrl || item.url) === marker);
    if (tab) return tab;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Brave did not return a tab for this profile.');
}
