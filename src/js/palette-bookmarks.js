import { command, filterRows, label } from './palette-data.js';

export function bookmarkFolderRows(nodes, save, parentPath = '') {
  return nodes.flatMap((node) => {
    if (node.url || node.unmodifiable) return [];
    const title = node.title || 'Untitled folder';
    const path = [parentPath, title].filter(Boolean).join(' / ');
    return [
      command(title, parentPath, () => save(node.id), { icon: '▤' }),
      ...bookmarkFolderRows(node.children ?? [], save, path),
    ];
  });
}

export function collectBookmarks(nodes, folder = '') {
  return nodes.flatMap((node) => {
    if (node.url) return [{ ...node, folder }];
    const path = [folder, node.title].filter(Boolean).join(' / ');
    return collectBookmarks(node.children ?? [], path);
  });
}

export function bookmarkDescription({ url, folder }) {
  return folder ? `${folder} · ${url}` : url;
}

export function createBookmarkActions({ enterStep, status, dismissAfter, openDestination }) {
  async function addBookmark(tab) {
    const tree = await chrome.bookmarks.getTree();
    const folders = tree.flatMap(({ children }) => children ?? []);
    const save = (parentId) => saveBookmark(tab, parentId);
    const rows = [
      command('Save bookmark', 'Other Bookmarks (default)', () => save(), { icon: '★' }),
      ...bookmarkFolderRows(folders, save),
    ];
    enterStep('Add bookmark', 'Find a folder…', (query) => filterRows(rows, query), {
      emptyText: 'No matching folders',
    });
  }

  async function saveBookmark(tab, parentId) {
    const { url } = tab;
    const matches = await chrome.bookmarks.search({ url });
    if (matches.length) {
      status('This URL is already bookmarked.');
      return;
    }
    await dismissAfter(chrome.bookmarks.create({ title: label(tab), url, parentId }));
  }

  async function showBookmarks() {
    const bookmarks = collectBookmarks(await chrome.bookmarks.getTree());
    const rows = bookmarks.map((bookmark) => {
      const { title, url } = bookmark;
      const bookmarklet = /^javascript:/i.test(url);
      const description = bookmarkDescription(bookmark);
      return command(
        title || url,
        bookmarklet ? `Bookmarklet · ${description}` : description,
        () => openDestination({ url }),
        { bookmark, icon: '★', disabled: bookmarklet },
      );
    });
    enterStep('Bookmarks', 'Find a bookmark…', (query) => filterRows(rows, query), {
      emptyText: bookmarks.length ? 'No matching bookmarks' : 'No saved bookmarks',
    });
  }

  async function removeTabBookmark(tab) {
    const matches = await chrome.bookmarks.search({ url: tab.url });
    const editable = matches.filter((bookmark) => !bookmark.unmodifiable);
    if (!editable.length) {
      status(
        matches.length ? 'This bookmark is managed by your browser.' : 'No bookmark for this URL.',
      );
      return;
    }
    if (editable.length === 1) return removeBookmark(editable[0]);

    const ids = new Set(editable.map(({ id }) => id));
    const bookmarks = collectBookmarks(await chrome.bookmarks.getTree()).filter(
      ({ id, url, unmodifiable }) => ids.has(id) && url === tab.url && !unmodifiable,
    );
    const rows = bookmarks.map((bookmark) =>
      command(
        bookmark.title || bookmark.url,
        bookmarkDescription(bookmark),
        () => removeBookmark(bookmark),
        { destructive: true },
      ),
    );
    enterStep(
      'Remove bookmark',
      'Choose a bookmark to remove…',
      (query) => filterRows(rows, query),
      {
        emptyText: 'No matching bookmarks',
      },
    );
  }

  function removeBookmark(bookmark) {
    return dismissAfter(chrome.bookmarks.remove(bookmark.id));
  }

  return { addBookmark, showBookmarks, removeTabBookmark, removeBookmark };
}
