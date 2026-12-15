import { useEffect, useState } from 'react'
import { authLoginHref } from '../guild'
import { adminApi, type AdminMe } from './api'
import { AuditLog } from './AuditLog'
import { GambaEventEditor, GambaEventList } from './GambaEvents'
import { ClubsOverview } from './ClubsOverview'
import { DataBrowser } from './DataBrowser'
import { CharacterEditor } from './CharacterEditor'
import { SkillEditor } from './SkillEditor'
import { SupporterEditor } from './SupporterEditor'
import { PremiumServers } from './PremiumServers'
import { RawAssetEditor } from './RawAssetEditor'
import { VisualizerTool } from './tools/VisualizerTool'
import { WheelTool } from './tools/WheelTool'
import { TourneysAdmin } from './Tourneys'
import { QuizLibrary } from './quiz/QuizLibrary'
import { QuizEditor } from './quiz/QuizEditor'
import { QuizCoverage } from './quiz/QuizCoverage'
import { QuizPictures } from './quiz/QuizPictures'
import { QuizAccessPage } from './quiz/QuizAccess'
import { QuizTest } from './quiz/QuizTest'
import { sectionMeta } from '../pageMeta'
import './admin.css'

type NavLink = readonly [href: string, label: string, icon: string]

// Game data: anyone can open these read-only; only the bot owner can save.
const LIBRARY: readonly NavLink[] = [
  ['/admin/skills', 'Skills', 'M12 3l7 4v10l-7 4-7-4V7z M12 12l7-4M12 12v9M12 12L5 8'],
  ['/admin/supporters', 'Supporters', 'M4 7h16v12H4z M8 7V5h8v2'],
  ['/admin/characters', 'Umas', 'M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4z M5 20a7 7 0 0 1 14 0'],
]

// Shown only to the bot owner and people given quiz access.
const QUIZZES: NavLink = ['/admin/quizzes', 'Quizzes', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01']

// Tools that work on the game data but are not data themselves. Open to everyone.
const UTILITY: readonly NavLink[] = [
  ['/admin/tools/visualizer', 'Skill visualizer', 'M4 19V5h4l2 4h10v10z'],
  ['/admin/tools/wheel', 'Wheelspin', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 3v18 M4.2 7.5l15.6 9 M4.2 16.5l15.6-9'],
]

// Bot owner only.
const ADMIN: readonly NavLink[] = [
  ['/admin/gamba', 'Gamba events', 'M4 8h16v10H4z M8 8V6h8v2 M9 13h6'],
  ['/admin/premium', 'Premium servers', 'M12 3l2.2 4.6L19 8.2l-3.5 3.4.8 4.9L12 14.8 7.7 16.5l.8-4.9L5 8.2l4.8-.6z'],
  ['/admin/clubs', 'Clubs', 'M4 20V9l8-5 8 5v11H4z M10 20v-6h4v6'],
  ['/admin/tourneys', 'Tourneys', 'M8 4h8v5a4 4 0 0 1-8 0z M8 6H5a3 3 0 0 0 3 4 M16 6h3a3 3 0 0 1-3 4 M12 13v4 M8 20h8'],
  ['/admin/quiz-access', 'Quiz access', 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'],
  ['/admin/assets', 'Other assets', 'M5 5h6v6H5z M13 5h6v6h-6z M5 13h6v6H5z M13 13h6v6h-6z'],
  ['/admin/audit', 'Audit log', 'M7 4h10v16H7z M10 8h4M10 12h4M10 16h4'],
]

const OWNER_PAGES = ADMIN.map(([href]) => href).filter((href) => href !== '/admin/quiz-access')

function navActive(href: string, name: string) {
  return name === href || name.startsWith(`${href}/`)
}

function pageOf(path: string) {
  const url = new URL(path, 'http://local')
  const key = url.searchParams.get('key') || ''
  const bare = path.replace(/\?.*$/, '').replace(/\/+$/, '')
  // There is no home page any more: /admin opens the first data list.
  const name = bare === '/admin' ? LIBRARY[0][0] : bare
  return { name, key, params: url.searchParams }
}

export function AdminApp({ path, navigate }: { path: string; navigate: (to: string) => void }) {
  const [me, setMe] = useState<AdminMe | null>(null)
  const [error, setError] = useState('')
  const [showOwnerNote, setShowOwnerNote] = useState(false)
  useEffect(() => {
    document.title = sectionMeta.admin.title
  }, [])
  useEffect(() => {
    adminApi.me().then(setMe).catch((reason) => setError(reason instanceof Error ? reason.message : String(reason)))
  }, [])
  const owner = Boolean(me?.isOwner)
  useEffect(() => {
    if (!owner) return
    setShowOwnerNote(true)
    const timer = window.setTimeout(() => setShowOwnerNote(false), 4000)
    return () => window.clearTimeout(timer)
  }, [owner])
  const { name, key, params } = pageOf(path)
  const quiz = me?.quiz || null
  const go = (href: string) => navigate(href)

  const canQuiz = owner || Boolean(quiz)

  let body = <DataBrowser dataset="skills" title="Skills" owner={owner} navigate={go} />
  if (me && !owner && OWNER_PAGES.some((href) => navActive(href, name))) body = <p>Only the bot owner can open this page.</p>
  else if (name.startsWith('/admin/skills/new')) body = <SkillEditor creating owner={owner} navigate={go} />
  else if (name.startsWith('/admin/skills/edit')) body = <SkillEditor entryKey={key} owner={owner} navigate={go} />
  else if (name.startsWith('/admin/skills')) body = <DataBrowser dataset="skills" title="Skills" owner={owner} navigate={go} />
  else if (name.startsWith('/admin/supporters/new')) body = <SupporterEditor creating owner={owner} navigate={go} />
  else if (name.startsWith('/admin/supporters/edit')) body = <SupporterEditor entryKey={key} owner={owner} navigate={go} />
  else if (name.startsWith('/admin/supporters')) body = <DataBrowser dataset="supporters" title="Support cards" owner={owner} navigate={go} />
  else if (name.startsWith('/admin/characters/new')) body = <CharacterEditor creating owner={owner} navigate={go} />
  else if (name.startsWith('/admin/characters/edit')) body = <CharacterEditor entryKey={key} owner={owner} navigate={go} />
  else if (name.startsWith('/admin/characters')) body = <DataBrowser dataset="characters" title="Umas" owner={owner} navigate={go} />
  else if (name.startsWith('/admin/gamba/new')) body = <GambaEventEditor creating owner={owner} navigate={go} />
  else if (name.startsWith('/admin/gamba/edit')) body = <GambaEventEditor eventId={key} owner={owner} navigate={go} />
  else if (name.startsWith('/admin/gamba')) body = <GambaEventList owner={owner} navigate={go} />
  else if (name.startsWith('/admin/tools/visualizer')) body = <VisualizerTool />
  else if (name.startsWith('/admin/tools/wheel')) body = <WheelTool />
  else if (name.startsWith('/admin/premium')) body = <PremiumServers owner={owner} />
  else if (name.startsWith('/admin/clubs')) body = <ClubsOverview owner={owner} />
  else if (name.startsWith('/admin/tourneys')) body = <TourneysAdmin owner={owner} checking={me == null} />
  else if (name.startsWith('/admin/assets')) body = <RawAssetEditor owner={owner} asset={key} navigate={go} />
  else if (name.startsWith('/admin/audit')) body = <AuditLog owner={owner} />
  else if (name.startsWith('/admin/quizzes') || name.startsWith('/admin/quiz-access')) {
    if (!me) body = <p className="muted">Checking Discord login…</p>
    else if (!quiz) body = <p>{me.authenticated ? 'This account does not have quiz editor access. Ask the bot owner to add you.' : 'Log in with Discord to edit quizzes.'}</p>
    else if (name.startsWith('/admin/quiz-access')) body = <QuizAccessPage access={quiz} />
    else if (name.startsWith('/admin/quizzes/edit')) body = <QuizEditor access={quiz} categoryId={key} question={params.get('q') || 'new'} submissionId={params.get('sub') || ''} navigate={go} />
    else if (name.startsWith('/admin/quizzes/coverage')) body = <QuizCoverage navigate={go} />
    else if (name.startsWith('/admin/quizzes/pictures')) body = quiz.role === 'owner' ? <QuizPictures navigate={go} /> : <p>Only the bot owner can move quiz pictures.</p>
    else if (name.startsWith('/admin/quizzes/test') || name.startsWith('/admin/quizzes/reviews')) body = <QuizTest access={quiz} navigate={go} />
    else body = <QuizLibrary access={quiz} selected={key} navigate={go} />
  }

  const link = ([href, label, icon]: NavLink) => (
    <a key={href} href={href} className={navActive(href, name) ? 'active' : ''} onClick={(event) => { event.preventDefault(); go(href) }}>
      <NavIcon d={icon} />{label}
    </a>
  )

  return <div className="admin-shell">
    <nav className="admin-nav">
      <strong>Tazuna admin</strong>
      {LIBRARY.map(link)}
      {canQuiz && link(QUIZZES)}
      <p className="nav-label">Utility</p>
      {UTILITY.map(link)}
      {owner && <>
        <p className="nav-label">Administration</p>
        {ADMIN.map(link)}
      </>}
    </nav>
    <main className="admin-main">
      {error && <p className="notice error">{error}</p>}
      {(me == null || (me && !owner) || showOwnerNote) && <div className="admin-banner">
        {me == null && 'Checking Discord login…'}
        {me && !me.authenticated && <span>Read-only. <a href={authLoginHref(name.startsWith('/admin/quiz') ? '/admin/quizzes' : '/admin')}>Log in with Discord</a> to edit.</span>}
        {me?.authenticated && !owner && <span>Signed in as {me.user?.globalName || me.user?.username}. {quiz ? `You can edit quizzes as ${quiz.role === 'reviewer' ? 'a reviewer' : 'a quiz editor'}.` : 'This account cannot edit.'}</span>}
        {owner && showOwnerNote && <span>Signed in as {me?.user?.globalName || me?.user?.username}. Saves commit to GitHub.</span>}
      </div>}
      {body}
    </main>
  </div>
}

function NavIcon({ d }: { d: string }) {
  return <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" /></svg>
}
