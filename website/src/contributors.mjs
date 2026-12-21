const list = document.querySelector('#github-contributors');

async function loadContributors() {
  try {
    const response = await fetch(list.dataset.api);
    if (!response.ok) return;

    const contributors = await response.json();
    if (!Array.isArray(contributors) || !contributors.length) return;

    const avatars = contributors.map(({ login, avatar_url }) => {
      if (typeof login !== 'string' || !/^[\w-]+$/.test(login)) return null;
      if (typeof avatar_url !== 'string' || new URL(avatar_url).origin !== 'https://avatars.githubusercontent.com') return null;

      const link = list.firstElementChild.cloneNode(true);
      link.href = 'https://github.com/' + login;
      link.title = login;
      const image = link.querySelector('img');
      image.src = avatar_url;
      image.alt = login;
      return link;
    }).filter(Boolean);

    if (avatars.length) list.replaceChildren(...avatars);
  } catch {
    // keep the verified fallback avatars if GitHub is unavailable
  }
}

loadContributors();
