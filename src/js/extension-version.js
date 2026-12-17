const { version } = chrome.runtime.getManifest();
document.getElementById('extension-version').textContent = `Version ${version}`;
