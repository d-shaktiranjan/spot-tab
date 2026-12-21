const list = document.querySelector('#github-contributors');

function createAvatar({ login, avatar_url: avatarUrl }) {
  if (typeof login !== 'string' || !/^[\w-]+$/.test(login)) return null;
  if (
    typeof avatarUrl !== 'string' ||
    new URL(avatarUrl).origin !== 'https://avatars.githubusercontent.com'
  )
    return null;

  const link = list.firstElementChild.cloneNode(true);
  link.href = 'https://github.com/' + login;
  link.title = login;

  const image = link.querySelector('img');
  image.src = avatarUrl;
  image.alt = login;

  return link;
}

async function loadContributors() {
  try {
    const response = await fetch(list.dataset.api);
    if (!response.ok) return;

    const contributors = await response.json();
    if (!Array.isArray(contributors) || !contributors.length) return;

    const avatars = contributors.map(createAvatar).filter(Boolean);
    if (avatars.length) list.replaceChildren(...avatars);
  } catch {
    // keep the verified fallback avatars if GitHub is unavailable
  }
}

loadContributors();
