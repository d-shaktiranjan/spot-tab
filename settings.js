import { defaultKeywords, webUrl } from "./search.js";

const byId = (id) => document.getElementById(id);
const fields = byId("keyword-fields");
const { keywords, alwaysTopRight } = await chrome.storage.local.get({
  keywords: defaultKeywords,
  alwaysTopRight: false,
});
const isBrave = await navigator.brave?.isBrave();

const positionCheckbox = byId("always-top-right");
const positionStatus = byId("launcher-position-status");
positionCheckbox.checked = alwaysTopRight;
positionCheckbox.disabled = false;
positionCheckbox.addEventListener("change", async () => {
  const checked = positionCheckbox.checked;
  positionCheckbox.disabled = true;
  positionStatus.hidden = true;
  try {
    await chrome.storage.local.set({ alwaysTopRight: checked });
  } catch {
    positionCheckbox.checked = !checked;
    positionStatus.textContent = "Could not save the launcher position. Try again.";
    positionStatus.hidden = false;
  } finally {
    positionCheckbox.disabled = false;
  }
});

function appendKeyword(keyword = { key: "", url: "" }) {
  const row = document.createElement("div");
  row.className = "keyword-row";
  const key = document.createElement("input");
  key.value = keyword.key;
  key.placeholder = "Keyword";
  key.setAttribute("aria-label", "Keyword");
  key.autocomplete = "off";
  key.spellcheck = false;

  const url = document.createElement("input");
  url.value = keyword.url;
  url.placeholder = "https://example.com/?q={query}";
  url.setAttribute("aria-label", "Destination URL");
  url.autocomplete = "off";
  url.spellcheck = false;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "small-button remove";
  remove.textContent = "×";
  remove.setAttribute("aria-label", `Remove ${keyword.key || "keyword"}`);
  remove.addEventListener("click", () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    (next?.querySelector("input") || byId("add-keyword")).focus();
  });

  row.append(key, url, remove);
  fields.append(row);
  return key;
}

keywords.forEach(appendKeyword);
byId("add-keyword").addEventListener("click", () => appendKeyword().focus());
byId("change-shortcut").addEventListener("click", () => {
  chrome.tabs.create({
    url: isBrave
      ? "brave://extensions/shortcuts"
      : "chrome://extensions/shortcuts",
  });
});
const commands = await chrome.commands.getAll();
if (!commands.find((item) => item.name === "open-spot-tab")?.shortcut) {
  byId("shortcut-status").textContent =
    "No shortcut is assigned. Set one in your browser.";
}

byId("keyword-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = byId("settings-status");
  const updated = [];
  const names = new Set(["new"]);

  for (const row of fields.children) {
    const [keyInput, urlInput] = row.querySelectorAll("input");
    const key = keyInput.value.trim().toLowerCase();
    const url = urlInput.value.trim();
    if (!key && !url) continue;
    if (!/^[a-z0-9-]+$/.test(key) || names.has(key)) {
      status.textContent =
        "Use a unique keyword with letters, numbers, or hyphens. “new” is reserved.";
      keyInput.focus();
      return;
    }
    if (!webUrl(url, "example")) {
      status.textContent =
        "Enter a valid URL starting with https:// or http://.";
      urlInput.focus();
      return;
    }
    updated.push({ key, url });
    names.add(key);
  }

  const save = event.submitter;
  if (save) save.disabled = true;
  try {
    await chrome.storage.local.set({ keywords: updated });
    status.textContent = "Keywords saved.";
  } catch {
    status.textContent = "Could not save keywords. Try again.";
  } finally {
    if (save) save.disabled = false;
  }
});
