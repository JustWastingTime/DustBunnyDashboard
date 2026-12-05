import { Fragment, useEffect, useMemo, useState } from 'react'
import { fetchHelpCatalog, type HelpAudience, type HelpCatalog, type HelpEntry } from './api'
import { audienceForAnchor, countCommands, filterCategories, parseInline } from './logic'
import './help.css'

type AudienceId = HelpAudience['id']

function initialAudience(): AudienceId {
  const param = new URLSearchParams(window.location.search).get('for')
  return param === 'staff' ? 'staff' : 'member'
}

function Inline({ text }: { text: string }) {
  return <>
    {parseInline(text).map((part, i) => {
      if (part.kind === 'code') return <code key={i}>{part.text}</code>
      if (part.kind === 'bold') return <strong key={i}>{part.text}</strong>
      return <Fragment key={i}>{part.text}</Fragment>
    })}
  </>
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1400)
    } catch {
      setCopied(false)
    }
  }
  return <button type="button" className="help-copy" onClick={copy} aria-label={`Copy ${text}`}>
    {copied ? 'Copied' : 'Copy'}
  </button>
}

function optionMeta(option: HelpEntry['options'][number]) {
  const bits = [option.required ? 'required' : 'optional', option.type]
  if (option.min !== undefined && option.max !== undefined) bits.push(`${option.min} to ${option.max}`)
  else if (option.min !== undefined) bits.push(`at least ${option.min}`)
  return bits.join(' · ')
}

function CommandCard({ entry, highlighted }: { entry: HelpEntry; highlighted: boolean }) {
  return <article id={entry.anchor} className={`help-card${highlighted ? ' is-highlighted' : ''}`}>
    <header className="help-card-head">
      <h3><code>{entry.name}</code></h3>
      <div className="help-badges">
        {entry.premium && <span className="help-badge premium">⭐ Premium</span>}
        {entry.staff && <span className="help-badge staff">🛡️ Staff role</span>}
      </div>
      <a className="help-anchor" href={`#${entry.anchor}`} aria-label={`Link to ${entry.name}`}>#</a>
    </header>
    <p className="help-summary">{entry.summary}</p>
    {entry.details.split('\n').filter(Boolean).map((line, i) => <p key={i} className="help-details"><Inline text={line} /></p>)}

    {entry.options.length > 0 && <div className="help-block">
      <h4>Options</h4>
      <dl className="help-options">
        {entry.options.map((option) => <div key={option.name} className="help-option">
          <dt><code>{option.name}</code><span>{optionMeta(option)}</span></dt>
          <dd>
            {option.description}
            {option.choices.length > 0 && <span className="help-choices">
              {option.choices.map((choice) => <span key={choice} className="help-chip">{choice}</span>)}
            </span>}
          </dd>
        </div>)}
      </dl>
    </div>}

    {entry.examples.length > 0 && <div className="help-block">
      <h4>{entry.examples.length > 1 ? 'Examples' : 'Example'}</h4>
      <ul className="help-examples">
        {entry.examples.map((example) => <li key={example}>
          <code>{example}</code>
          <CopyButton text={example} />
        </li>)}
      </ul>
    </div>}

    <p className="help-where">{entry.where}</p>
  </article>
}

export function HelpApp() {
  const [catalog, setCatalog] = useState<HelpCatalog | null>(null)
  const [error, setError] = useState('')
  const [audienceId, setAudienceId] = useState<AudienceId>(initialAudience)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(() => window.location.hash.slice(1))

  useEffect(() => {
    fetchHelpCatalog()
      .then((next) => {
        const linked = audienceForAnchor(next, window.location.hash)
        if (linked) setAudienceId(linked)
        setCatalog(next)
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
  }, [])

  useEffect(() => {
    const onHash = () => {
      const anchor = window.location.hash.slice(1)
      if (catalog) {
        const linked = audienceForAnchor(catalog, anchor)
        if (linked) setAudienceId(linked)
      }
      setQuery('')
      setHighlight(anchor)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [catalog])

  // Scroll to a linked command once it is on the page.
  useEffect(() => {
    if (!catalog || !highlight) return
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(highlight)?.scrollIntoView({ block: 'start' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [catalog, audienceId, highlight])

  const audience = catalog?.audiences.find((item) => item.id === audienceId) ?? catalog?.audiences[0]
  const categories = useMemo(() => (audience ? filterCategories(audience, query) : []), [audience, query])
  const matches = categories.reduce((sum, category) => sum + category.commands.length, 0)

  const switchAudience = (id: AudienceId) => {
    setAudienceId(id)
    setHighlight('')
    const url = id === 'staff' ? '/help?for=staff' : '/help'
    window.history.replaceState({}, '', url)
    window.scrollTo({ top: 0 })
  }

  return <div className="help-page">
    <header className="help-hero">
      <div className="help-hero-inner">
        <p className="help-kicker">Tazuna guide</p>
        <h1>Everything Tazuna can do</h1>
        <p className="help-lede">
          Every command, explained. This page reads the bot's own command list, so it always matches what Discord shows.
          You can also run <code>/help</code> in Discord.
        </p>
        {catalog && <div className="help-switch" role="tablist" aria-label="Who is this for">
          {catalog.audiences.map((item) => <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === audience?.id}
            className={item.id === audience?.id ? 'is-active' : ''}
            onClick={() => switchAudience(item.id)}
          >
            <span aria-hidden="true">{item.emoji}</span> {item.label}
            <span className="help-count">{countCommands(item)}</span>
          </button>)}
        </div>}
      </div>
    </header>

    {error && <p className="help-error">{error}</p>}
    {!catalog && !error && <p className="help-loading">Loading the guide…</p>}

    {audience && <div className="help-layout">
      <nav className="help-nav" aria-label="Categories">
        <label className="help-search">
          <span className="help-sr">Search commands</span>
          <input
            type="search"
            placeholder="Search, e.g. leaderboard"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <ul>
          {categories.map((category) => <li key={category.id}>
            <a href={`#${category.id}`} onClick={() => setHighlight('')}>
              <span aria-hidden="true">{category.emoji}</span> {category.label}
              <span className="help-count">{category.commands.length}</span>
            </a>
          </li>)}
        </ul>
      </nav>

      <main className="help-main">
        {!query && <section className="help-start">
          <p className="help-blurb"><Inline text={audience.blurb} /></p>
          {audience.gettingStarted.length > 0 && <>
            <h2>Getting started</h2>
            <ol>
              {audience.gettingStarted.map((step) => <li key={step}><Inline text={step} /></li>)}
            </ol>
          </>}
        </section>}

        {query && <p className="help-results">
          {matches === 0
            ? <>Nothing matches “{query}” in the {audience.label.toLowerCase()} guide.</>
            : <>{matches} {matches === 1 ? 'command matches' : 'commands match'} “{query}”.</>}
        </p>}

        {categories.map((category) => <section key={category.id} id={category.id} className="help-category">
          <h2><span aria-hidden="true">{category.emoji}</span> {category.label}</h2>
          <div className="help-cards">
            {category.commands.map((entry) => <CommandCard key={entry.path} entry={entry} highlighted={entry.anchor === highlight} />)}
          </div>
        </section>)}

        <p className="help-footnote">⭐ Premium commands work on servers with Tazuna Premium. Run <code>/premium</code> in Discord to see what it adds.</p>
      </main>
    </div>}
  </div>
}
