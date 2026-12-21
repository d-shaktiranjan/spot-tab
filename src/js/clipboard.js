export async function copyCleanUrl(rawUrl) {
  const url = new URL(rawUrl);
  url.search = '';

  try {
    await navigator.clipboard.writeText(url.href);
  } catch {
    // Some host pages block the Clipboard API inside the overlay.
    const copy = (event) => {
      event.clipboardData.setData('text/plain', url.href);
      event.preventDefault();
    };
    document.addEventListener('copy', copy);
    try {
      if (!document.execCommand('copy')) throw new Error('Could not copy the URL.');
    } finally {
      document.removeEventListener('copy', copy);
    }
  }
}
