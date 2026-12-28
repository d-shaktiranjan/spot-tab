const macModifiers = { '⌘': 'meta', '⌃': 'ctrl', '⌥': 'alt', '⇧': 'shift' };
const namedKeys = {
  ',': 'comma',
  '.': 'period',
  ' ': 'space',
  '←': 'arrowleft',
  '↑': 'arrowup',
  '→': 'arrowright',
  '↓': 'arrowdown',
  left: 'arrowleft',
  up: 'arrowup',
  right: 'arrowright',
  down: 'arrowdown',
  mediaprevtrack: 'mediatrackprevious',
  medianexttrack: 'mediatracknext',
};

export function parseShortcut(shortcut) {
  if (!shortcut) return;
  const parts = shortcut
    .toLowerCase()
    .replace(/[⌘⌃⌥⇧]/g, (symbol) => `${macModifiers[symbol]}+`)
    .split('+');
  const key = parts.pop().trim();
  if (!key) return;
  const modifiers = new Set(parts.map((part) => part.trim()));
  return {
    key: namedKeys[key] || key,
    meta: ['meta', 'cmd', 'command', 'search'].some((name) => modifiers.has(name)),
    ctrl: modifiers.has('ctrl') || modifiers.has('macctrl'),
    alt: modifiers.has('alt') || modifiers.has('option'),
    shift: modifiers.has('shift'),
  };
}

export function matchesShortcut(shortcut, event) {
  if (!shortcut) return false;
  const key = event.key.toLowerCase();
  const code = event.code.toLowerCase().replace(/^(key|digit)/, '');
  return (
    (shortcut.key === (namedKeys[key] || key) || shortcut.key === code) &&
    shortcut.meta === event.metaKey &&
    shortcut.ctrl === event.ctrlKey &&
    shortcut.alt === event.altKey &&
    shortcut.shift === event.shiftKey
  );
}
