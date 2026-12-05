// Link preview text for the sections that are not club dashboards.
// Discord and other crawlers read the HTML without running JS, so the build
// writes a copy of index.html per section (gamba.html, admin.html, help.html)
// with these tags, and the server sends that copy for /gamba/*, /admin/* and /help.

export type PageMeta = {
  title: string
  description: string
  themeColor: string
  noindex?: boolean
}

export const sectionMeta = {
  gamba: {
    title: 'Tazuna Paddock',
    description: 'Bet carrots on Uma Musume races, fill in tournament bracket picks and climb the leaderboard. Same carrots as Discord.',
    themeColor: '#fb923c',
  },
  admin: {
    title: 'Tazuna Admin',
    description: 'Admin panel for the Tazuna bot: game data, clubs, premium servers and gamba races.',
    themeColor: '#5ee0a0',
    noindex: true,
  },
  help: {
    title: 'Tazuna guide',
    description: 'Every Tazuna command explained, for players and for club staff. Always matches the bot.',
    themeColor: '#e57a9b',
  },
} satisfies Record<string, PageMeta>

export type Section = keyof typeof sectionMeta

export function sectionForPath(path: string): Section | null {
  for (const section of Object.keys(sectionMeta) as Section[]) {
    if (path === `/${section}` || path.startsWith(`/${section}/`) || path.startsWith(`/${section}?`)) return section
  }
  return null
}

const escapeAttr = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const escapeText = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function setMeta(html: string, attr: 'name' | 'property', key: string, content: string) {
  const tag = new RegExp(`<meta\\s+${attr}="${key}"\\s+content="[^"]*"\\s*/?>`)
  const next = `<meta ${attr}="${key}" content="${escapeAttr(content)}" />`
  if (tag.test(html)) return html.replace(tag, next)
  return html.replace('</head>', `  ${next}\n  </head>`)
}

// Rewrites the preview tags in a built index.html for one section.
export function withPageMeta(html: string, meta: PageMeta) {
  let out = html
    // The description tag is split over several lines in index.html.
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${escapeAttr(meta.description)}" />`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escapeText(meta.title)}</title>`)
  out = setMeta(out, 'property', 'og:title', meta.title)
  out = setMeta(out, 'property', 'og:description', meta.description)
  out = setMeta(out, 'name', 'twitter:title', meta.title)
  out = setMeta(out, 'name', 'twitter:description', meta.description)
  out = setMeta(out, 'name', 'theme-color', meta.themeColor)
  if (meta.noindex) out = setMeta(out, 'name', 'robots', 'noindex, nofollow')
  return out
}
