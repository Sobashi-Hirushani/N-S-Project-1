import { readFile } from 'node:fs/promises';
import pages from '../config/pages.json' with { type: 'json' };

const escape = value => value.replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function fallbackForm(basePath, custom) {
  const heading = custom ? 'Request a custom plan' : 'Contact support';
  const company = custom ? '<p><label>Company <input name="company" required maxlength="120"></label></p>' +
    '<p><label>Team members <input name="teamSize" type="number" min="1" max="50000" required></label></p>' : '';
  const consent = custom ? '<p><label><input name="consent" type="checkbox" required> ScribeOps can email me about this request.</label></p>' : '';
  return '<noscript><main><h1>' + heading + '</h1><form method="post" action="' + basePath + '/api/support">' +
    '<input type="hidden" name="topic" value="' + (custom ? 'custom-plan' : 'support') + '">' +
    '<p><label>Name <input name="name" required maxlength="100" autocomplete="name"></label></p>' +
    '<p><label>Work email <input name="email" type="email" required maxlength="254" autocomplete="email"></label></p>' +
    company + '<p><label>What do you need? <textarea name="message" required maxlength="3000" rows="5"></textarea></label></p>' +
    '<div hidden><label>Leave blank <input name="website" tabindex="-1"></label></div>' +
    consent + '<button type="submit">Send message</button></form></main></noscript>';
}

export async function mountPublicPages(app, origin, basePath) {
  let cachedIndex = '';
  let cachedShell = '';

  async function getShell() {
    try {
      const index = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
      if (index !== cachedIndex) {
        cachedIndex = index;
        cachedShell = index.replace('<head>', '<head><meta name="scribeops-base-path" content="' + basePath + '">')
          .replaceAll('="./assets/', '="' + basePath + '/assets/');
      }
      return cachedShell;
    } catch {
      return cachedShell;
    }
  }

  const byPath = new Map(Object.values(pages).map(page => [page.path, page]));
  app.get(['/forgot-password', '/reset-password', '/verify-email', '/invite'], async (_req, res) => {
    const shell = await getShell();
    res.set('X-Robots-Tag', 'noindex').set('Cache-Control', 'no-cache, no-store, must-revalidate').type('html').send(shell);
  });
  app.get([...byPath.keys(), '/index.html'], async (req, res) => {
    const shell = await getShell();
    res.set('Cache-Control', 'no-cache, no-store, must-revalidate');
    if (req.path === '/index.html' || (req.path === '/' && (req.query.workspace !== undefined || req.query.demo !== undefined || req.query._ptxn !== undefined))) {
      return res.type('html').send(shell);
    }
    const requested = typeof req.query.site === 'string' ? req.query.site : '';
    const page = req.path === '/' ? (Object.hasOwn(pages, requested) ? pages[requested] : pages.product) : byPath.get(req.path);
    const title = escape(page.title + ' | ScribeOps');
    const description = escape(page.description);
    const url = escape(new URL(basePath + page.path, origin).href);
    const image = escape(new URL(basePath + '/scribeops-share.png', origin).href);
    const metadata = [
      '<title>' + title + '</title>',
      '<meta name="description" content="' + description + '">',
      '<link rel="canonical" href="' + url + '">',
      '<meta property="og:type" content="website">',
      '<meta property="og:title" content="' + title + '">',
      '<meta property="og:description" content="' + description + '">',
      '<meta property="og:url" content="' + url + '">',
      '<meta property="og:image" content="' + image + '">',
      '<meta property="og:image:alt" content="ScribeOps logo">',
    ].join('\n');
    const form = page.path === '/contact' || page.path === '/pricing' ? fallbackForm(basePath, page.path === '/pricing') : '';
    if (form) res.set('Referrer-Policy', 'same-origin');
    return res.type('html').send(shell.replace(/<title>[^<]*<\/title>/, () => metadata).replace('<div id="root">', form + '<div id="root">'));
  });
  const shell = await getShell();
  return { paths: [...byPath.keys()], shell };
}
