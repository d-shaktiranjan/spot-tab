import { contributors, feedbackEmail, github, testingEmail } from '../content.mjs';
import { escapeHtml } from '../markdown.mjs';
import { documentPage, external } from './layout.mjs';

function emailHref({ address, subject, body }) {
  return `mailto:${address}?subject=${encodeURIComponent(subject)}&amp;body=${encodeURIComponent(body)}`;
}

function emailTemplate(email, buttonLabel) {
  return `<a class="button button-primary mt-2 no-underline! text-canvas!" href="${emailHref(email)}">${escapeHtml(buttonLabel)} ${external}</a>
      <details class="mt-3">
        <summary class="w-fit cursor-pointer text-sm text-muted hover:text-ink">View email template</summary>
        <div class="mt-3 rounded-control border border-line bg-panel p-4">
          <p class="text-sm"><strong>Subject:</strong> ${escapeHtml(email.subject)}</p>
          <pre class="mt-3 whitespace-pre-wrap wrap-break-word font-sans text-sm leading-relaxed text-ink">${escapeHtml(email.body)}</pre>
        </div>
      </details>`;
}

export function contributorsPage(version) {
  const avatars = contributors
    .map(
      ({
        login,
        avatarUrl,
      }) => `<a class="rounded-full" href="https://github.com/${escapeHtml(login)}" title="${escapeHtml(login)}">
      <img class="rounded-full border border-line bg-panel object-cover" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(login)}" width="48" height="48">
    </a>`,
    )
    .join('');

  return documentPage(
    'Contributors',
    version,
    'Contributors',
    `<p>Spot Tab is open source. Thank you to everyone who helps improve it through code, testing, feedback and documentation.</p>
    <h2>With thanks</h2>
    <div id="github-contributors" class="flex flex-wrap gap-3" data-api="${github.replace('github.com/', 'api.github.com/repos/')}/contributors?per_page=100">${avatars}</div>
    <p><a class="inline-flex items-center gap-2" href="${github}/graphs/contributors">View contributors on GitHub ${external}</a></p>
    <script type="module" src="../assets/contributors.mjs"></script>
    <h2>Ways to contribute</h2>
    <p>For testing and feedback, contact <a class="wrap-break-word" href="mailto:${escapeHtml(testingEmail.address)}">${escapeHtml(testingEmail.address)}</a>.</p>
    <section id="testing" class="border-t border-line py-4">
      <h3 class="mt-0! text-base">Testing</h3>
      <p>We’re looking for active testers to use Spot Tab daily, try new features and report bugs across browsers and operating systems. No coding experience needed.</p>
      ${emailTemplate(testingEmail, 'Join testing')}
    </section>
    <section id="feedback" class="border-t border-line py-4">
      <h3 class="mt-0! text-base">Feedback</h3>
      <p>Share feature requests, design suggestions or bug reports. Screenshots are welcome, but avoid sharing personal information or private tab URLs.</p>
      ${emailTemplate(feedbackEmail, 'Send feedback')}
    </section>
    <section id="development" class="border-t border-line py-4">
      <h3 class="mt-0! text-base">Development</h3>
      <p>Explore the source, report issues or submit a pull request. Start with the <a href="${github}/blob/main/CONTRIBUTING.md">contribution guide</a>.</p>
      <div class="mt-2 flex flex-wrap gap-3">
        <a class="button button-secondary no-underline!" href="${github}">Explore GitHub ${external}</a>
        <a class="button button-secondary no-underline!" href="${github}/issues">View issues ${external}</a>
      </div>
    </section>`,
  );
}
