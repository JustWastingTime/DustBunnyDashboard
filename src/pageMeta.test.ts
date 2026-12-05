import { describe, expect, it } from 'vitest'
import index from '../index.html?raw'
import { sectionForPath, sectionMeta, withPageMeta } from './pageMeta'

describe('sectionForPath', () => {
  it('matches gamba, admin and help routes only', () => {
    expect(sectionForPath('/help')).toBe('help')
    expect(sectionForPath('/helpers')).toBeNull()
    expect(sectionForPath('/gamba')).toBe('gamba')
    expect(sectionForPath('/gamba/brackets')).toBe('gamba')
    expect(sectionForPath('/admin/premium')).toBe('admin')
    expect(sectionForPath('/gambaclub')).toBeNull()
    expect(sectionForPath('/g/bunny')).toBeNull()
    expect(sectionForPath('/')).toBeNull()
  })
})

describe('withPageMeta', () => {
  it('replaces every preview tag and leaves no club text behind', () => {
    const html = withPageMeta(index, sectionMeta.gamba)
    expect(html).not.toContain('Club performance')
    expect(html).not.toContain('Tazuna Clubs')
    expect(html).toContain('<title>Tazuna Paddock</title>')
    expect(html).toContain('<meta property="og:title" content="Tazuna Paddock" />')
    expect(html).toContain('<meta name="twitter:description" content="Bet carrots')
    expect(html).toContain('<meta name="theme-color" content="#fb923c" />')
    expect(html).not.toContain('robots')
    expect(html.match(/name="description"/g)).toHaveLength(1)
  })

  it('marks admin as noindex', () => {
    const html = withPageMeta(index, sectionMeta.admin)
    expect(html).toContain('<title>Tazuna Admin</title>')
    expect(html).toContain('<meta name="robots" content="noindex, nofollow" />')
  })

  it('escapes quotes in text', () => {
    const html = withPageMeta(index, { title: 'A "B" <C>', description: 'pick\'em & "more"', themeColor: '#000' })
    expect(html).toContain('<title>A "B" &lt;C&gt;</title>')
    expect(html).toContain('content="pick\'em &amp; &quot;more&quot;"')
  })
})
