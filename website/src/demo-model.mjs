import { sampleTabs } from './sample-tabs.mjs';
import { findTabs, getTabHost, newTabAction, searchFilters } from './search.js';
import { defaultPreferences } from './preferences.js';

const emptyMessage = '';
const action = (title, detail, run) => ({ title, detail, run, icon: '→' });

function matches(row, query) {
  const text = (row.title + ' ' + row.detail).toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export class DemoSession {
  constructor({ render, announce, close }) {
    this.render = render;
    this.announce = announce;
    this.close = close;
  }

  reset() {
    this.tabs = structuredClone(sampleTabs);
    this.current = this.tabs[0].id;
    this.previous = this.tabs[1].id;
    this.closed = [];
    this.nextId = Math.max(...this.tabs.map(({ id }) => id)) + 1;
    this.showMain();
    this.announce(emptyMessage);
  }

  showMain(message = emptyMessage) {
    this.scope = '';
    this.target = null;
    this.group = null;
    this.batch = false;
    this.checked = new Set();
    this.query = '';
    this.announce(message);
    this.render();
  }

  setQuery(value) {
    this.query = value;
    this.announce(emptyMessage);

    if (!this.scope && !this.target && !this.batch && !this.group) {
      const prefix = value.match(/^\s*(:tab|:act|:ref|:gref)\s+/i);
      if (prefix) {
        this.scope = prefix[1].slice(1).toLowerCase();
        this.query = value.slice(prefix[0].length);
      }
    }

    this.render();
  }

  get hasContext() {
    return Boolean(this.scope || this.target || this.batch || this.group);
  }

  back() {
    if (this.target || this.group) {
      this.target = null;
      this.group = null;
      this.query = '';
      this.render();
    } else if (this.batch || this.scope) {
      this.batch = false;
      this.scope = '';
      this.checked.clear();
      this.query = '';
      this.render();
    } else {
      this.close();
    }
  }

  clearContext() {
    if (this.scope && !this.target && !this.batch && !this.group) {
      this.scope = '';
      this.render();
    } else {
      this.back();
    }
  }

  batchAction() {
    if (this.batch && this.checked.size) {
      this.target = [...this.checked];
      this.batch = false;
      this.query = '';
      this.render();
    } else if (!this.batch) {
      this.batch = true;
      this.scope = '';
      this.query = '';
      this.render();
    }
  }

  openTabActions(tab) {
    this.target = [tab.id];
    this.query = '';
    this.render();
  }

  switchTab(tab) {
    if (this.current !== tab.id) {
      this.previous = this.current;
      this.current = tab.id;
    }
    this.showMain('Switched to ' + tab.title + ' (sample tab).');
  }

  switchPrevious(message) {
    const tab = this.tabs.find(({ id }) => id === this.previous);
    if (tab) this.switchTab(tab);
    else if (message) this.announce(message);
  }

  closeTabs(ids) {
    const removing = new Set(ids);
    this.closed.push(...this.tabs.filter(({ id }) => removing.has(id)));
    this.tabs = this.tabs.filter(({ id }) => !removing.has(id));

    if (!this.tabs.some(({ id }) => id === this.current)) this.current = this.tabs[0]?.id;
    if (!this.tabs.some(({ id }) => id === this.previous)) {
      this.previous = this.tabs.find(({ id }) => id !== this.current)?.id;
    }
  }

  createTab(title, url, group) {
    const tab = { id: this.nextId++, title, url, icon: 'N' };
    if (group !== undefined) tab.group = group;
    this.tabs.push(tab);
    return tab;
  }

  tabActions(ids) {
    const selectedTabs = this.tabs.filter(({ id }) => ids.includes(id));
    const singleTab = ids.length === 1;

    const run = (message, operation) => () => {
      operation();
      this.showMain(message);
    };

    return [
      action(
        singleTab ? 'Switch to tab' : 'Reload tabs',
        'Sample action',
        run(singleTab ? 'Switched to ' + selectedTabs[0]?.title : 'Reloaded sample tabs.', () => {
          if (singleTab && selectedTabs[0]) {
            this.previous = this.current;
            this.current = ids[0];
          }
        }),
      ),
      action(
        singleTab ? 'Close tab' : 'Close tabs',
        'Remove selected sample tabs',
        run('Closed ' + ids.length + ' sample tab(s).', () => this.closeTabs(ids)),
      ),
      action(
        'Duplicate',
        'Create sample copies',
        run('Duplicated sample tabs.', () => {
          this.tabs.push(...selectedTabs.map((tab) => ({ ...tab, id: this.nextId++ })));
        }),
      ),
      action(
        'Pin tab',
        'Pin selected sample tabs',
        run('Pinned sample tabs.', () => {
          selectedTabs.forEach((tab) => {
            tab.pinned = true;
            tab.group = undefined;
          });
        }),
      ),
      action(
        'Unpin tab',
        'Unpin selected sample tabs',
        run('Unpinned sample tabs.', () => {
          selectedTabs.forEach((tab) => {
            tab.pinned = false;
          });
        }),
      ),
      action(
        'Mute / Unmute',
        'Toggle sample audio state',
        run('Changed sample audio state.', () => {
          selectedTabs.forEach((tab) => {
            tab.muted = !tab.muted;
          });
        }),
      ),
      action(
        'Add to group',
        'Move unpinned sample tabs to Work',
        run('Grouped sample tabs in Work.', () => {
          selectedTabs
            .filter((tab) => !tab.pinned)
            .forEach((tab) => {
              tab.group = 'Work';
            });
        }),
      ),
      action(
        'Remove from group',
        'Keep tabs open',
        run('Removed sample tabs from groups.', () => {
          selectedTabs.forEach((tab) => {
            tab.group = undefined;
          });
        }),
      ),
    ];
  }

  groupActions(name) {
    const members = this.tabs.filter((tab) => tab.group === name);

    return [
      action('Select group tabs', 'Select all tabs in ' + name, () => {
        this.scope = '';
        this.target = null;
        this.group = null;
        this.batch = true;
        this.checked = new Set(members.map(({ id }) => id));
        this.query = '';
        this.render();
      }),
      action('Ungroup tabs', 'Keep sample tabs open', () => {
        members.forEach((tab) => {
          tab.group = undefined;
        });
        this.showMain('Ungrouped ' + name + '.');
      }),
      action('Delete group', 'Close sample group tabs', () => {
        this.closeTabs(members.map(({ id }) => id));
        this.showMain('Deleted ' + name + '.');
      }),
      action('Open new tab in group', 'Create a sample tab', () => {
        this.createTab('New tab', 'https://example.com', name);
        this.showMain('Opened a sample tab in ' + name + '.');
      }),
    ];
  }

  closeDuplicates() {
    const seen = new Set();
    const duplicates = this.tabs.filter((tab) => {
      if (seen.has(tab.url) && !tab.pinned && tab.id !== this.current) return true;
      seen.add(tab.url);
      return false;
    });
    this.closeTabs(duplicates.map(({ id }) => id));
    this.showMain('Closed ' + duplicates.length + ' duplicate sample tab(s).');
  }

  commands() {
    const active = this.tabs.find(({ id }) => id === this.current);

    return [
      ...(active ? this.tabActions([active.id]) : []),
      action('Reopen closed tab', 'Restore the most recently closed sample tab', () => {
        const tab = this.closed.pop();
        if (tab) this.tabs.push(tab);
        this.showMain(tab ? 'Reopened ' + tab.title + '.' : 'No closed sample tabs.');
      }),
      action('Open a new tab', 'Create a blank sample tab', () => {
        this.switchTab(this.createTab('New tab', 'https://example.com'));
      }),
      action('Close duplicate tabs', 'Keep the first sample copy', () => this.closeDuplicates()),
      action('Reset demo', 'Restore the original sample tabs', () => this.reset()),
    ];
  }

  tabRows(query) {
    return findTabs(this.tabs, query, this.previous).map((tab) => ({
      title: tab.title,
      detail: getTabHost(tab),
      icon: tab.icon,
      tab,
      tag: tab.id === this.current ? 'Current' : tab.id === this.previous ? 'Prev' : '',
      run: () => {
        if (this.batch) {
          if (this.checked.has(tab.id)) this.checked.delete(tab.id);
          else this.checked.add(tab.id);
          this.render(this.selected);
        } else if (this.scope === 'ref') {
          this.openTabActions(tab);
        } else {
          this.switchTab(tab);
        }
      },
    }));
  }

  groupRows(query) {
    const names = [...new Set(this.tabs.map((tab) => tab.group).filter(Boolean))];

    return names
      .filter((name) => name.toLowerCase().includes(query.toLowerCase()))
      .map((name) =>
        action(name, 'Sample tab group', () => {
          this.group = name;
          this.query = '';
          this.render();
        }),
      );
  }

  filterRows(query) {
    const normalized = query.toLowerCase();
    const filters = searchFilters
      .filter(({ prefix }) => prefix.startsWith(normalized))
      .map(({ prefix, scope, description }) => ({
        ...action(prefix, description, () => {
          this.scope = scope;
          this.query = '';
          this.render();
        }),
        filterSuggestion: true,
      }));

    if (':prev'.startsWith(normalized)) {
      filters.push({
        ...action(':prev', 'Switch to previous sample tab', () => {
          this.switchPrevious('No previous sample tab.');
        }),
        filterSuggestion: true,
      });
    }

    return filters;
  }

  defaultRows(query) {
    const tabs = this.tabRows(query);
    const commands = query ? this.commands().filter((row) => matches(row, query)) : [];
    const launch = newTabAction(query, defaultPreferences.keywords);
    const launchRow = action(launch.title, launch.description, () => {
      this.switchTab(this.createTab(launch.title, launch.url || 'https://example.com'));
    });

    return [
      ...(launch.preferred ? [launchRow] : []),
      ...tabs,
      ...commands,
      ...(query && !launch.preferred && launch.title !== 'Open a new tab' ? [launchRow] : []),
    ];
  }

  getRows() {
    const query = this.query.trim();
    if (this.target) return this.tabActions(this.target).filter((row) => matches(row, query));
    if (this.group) return this.groupActions(this.group).filter((row) => matches(row, query));
    if (this.batch || this.scope === 'tab' || this.scope === 'ref') return this.tabRows(query);
    if (this.scope === 'act') return this.commands().filter((row) => matches(row, query));
    if (this.scope === 'gref') return this.groupRows(query);
    if (query.startsWith(':')) return this.filterRows(query);
    return this.defaultRows(query);
  }
}
