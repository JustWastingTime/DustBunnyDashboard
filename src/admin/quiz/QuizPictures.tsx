import { useEffect, useRef, useState } from 'react'
import { quizApi, errorText, type RescueJob, type RescueUse } from './api'
import './quiz.css'

const TEST = 'testquestions'

function hrefFor(use: RescueUse) {
  return use.categoryId === TEST ? '/admin/quizzes/test' : `/admin/quizzes/edit?key=${use.categoryId}&q=${use.questionIndex}`
}

function UseLink({ use, navigate }: { use: RescueUse; navigate: (to: string) => void }) {
  const href = hrefFor(use)
  return <a href={href} onClick={(event) => { event.preventDefault(); navigate(href) }}>
    {use.categoryName} · Q{use.questionIndex + 1} · entry {use.entryIndex + 1}
  </a>
}

/** Owner page: find quiz pictures on ImgBB, copy the ones that still load to Tazuna's server, list the ones that are gone. */
export function QuizPictures({ navigate }: { navigate: (to: string) => void }) {
  const [job, setJob] = useState<RescueJob | null>(null)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  const poll = () => {
    quizApi.rescueStatus().then((next) => {
      setJob(next)
      if (next.state === 'running') timer.current = window.setTimeout(poll, 1000)
    }).catch((reason) => setError(errorText(reason)))
  }
  useEffect(() => {
    poll()
    return () => window.clearTimeout(timer.current)
  }, [])

  const start = async (apply: boolean) => {
    setError('')
    setConfirming(false)
    try {
      setJob(await quizApi.startRescue(apply))
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(poll, 600)
    } catch (reason) {
      setError(errorText(reason))
    }
  }

  const running = job?.state === 'running'
  const result = job?.state === 'done' ? job.result : null

  return <section className="admin-grid quiz-page">
    <div className="quiz-head">
      <div>
        <p className="crumb"><a href="/admin/quizzes" onClick={(event) => { event.preventDefault(); navigate('/admin/quizzes') }}>Quizzes</a></p>
        <h1>Pictures</h1>
      </div>
    </div>

    <div className="admin-section quiz-pictures">
      <p>Free image hosts like ImgBB delete pictures, and once one is gone the quiz shows a broken image. Pictures uploaded from the quiz editor live on Tazuna’s own server instead.</p>
      <p className="muted">Check finds every ImgBB picture in your quizzes and tries to load it. Moving also copies the ones that still load to Tazuna’s server and points the quiz files at the copies (one commit per category). The ones that are gone need your original file: open the entry and use its Upload button.</p>
      <div className="admin-row">
        <button type="button" disabled={running} onClick={() => void start(false)}>Check ImgBB pictures</button>
        {!confirming && <button type="button" className="primary" disabled={running} onClick={() => setConfirming(true)}>Move working pictures to Tazuna’s server</button>}
        {confirming && <>
          <button type="button" className="primary" onClick={() => void start(true)}>Yes, move them and commit</button>
          <button type="button" onClick={() => setConfirming(false)}>Cancel</button>
        </>}
      </div>
      {error && <p className="notice error">{error}</p>}
      {running && <p className="quiz-pictures-progress" role="status">
        {job?.apply ? 'Moving' : 'Checking'} pictures… {job?.total ? `${job.done || 0} of ${job.total}` : ''}
        <progress max={job?.total || 1} value={job?.done || 0} />
      </p>}
      {job?.state === 'failed' && <p className="notice error">That run failed: {job.error}</p>}
    </div>

    {result && <>
      <div className="quiz-pictures-stats">
        <div className="admin-section"><strong>{result.found}</strong><span>ImgBB pictures</span></div>
        <div className="admin-section ok"><strong>{result.working.length}</strong><span>{job?.apply ? 'moved to Tazuna’s server' : 'still load'}</span></div>
        <div className="admin-section bad"><strong>{result.broken.length}</strong><span>gone</span></div>
      </div>

      {job?.apply && result.moved.length > 0 && <p className="notice">Updated {result.moved.map((m) => `${m.categoryId} (${m.changed})`).join(', ')}.</p>}
      {!job?.apply && result.working.length > 0 && <p className="muted">Nothing changed yet. Press “Move working pictures” to copy these {result.working.length} to Tazuna’s server.</p>}
      {result.failed.map((f) => <p key={f.categoryId} className="notice error">Could not update {f.categoryId}: {f.error}</p>)}

      {result.broken.length > 0 && <div className="admin-section">
        <h2>Gone from ImgBB ({result.broken.length})</h2>
        <p className="muted">Re-upload these from your own files with the Upload button on the entry.</p>
        <div className="table-wrap">
          <table className="data-table quiz-pictures-table">
            <thead><tr><th>Answer</th><th>Used in</th><th>Why</th></tr></thead>
            <tbody>
              {result.broken.map((item) => <tr key={item.url}>
                <td><strong>{item.uses[0]?.answer || '—'}</strong><small className="muted quiz-pictures-url">{item.url}</small></td>
                <td>{item.uses.map((use) => <div key={`${use.categoryId}-${use.questionIndex}-${use.entryIndex}`}><UseLink use={use} navigate={navigate} /></div>)}</td>
                <td className="muted">{item.reason}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </div>}

      {result.working.length > 0 && <details className="admin-section">
        <summary>{job?.apply ? 'Moved' : 'Still loading'} ({result.working.length})</summary>
        <div className="quiz-pictures-grid">
          {result.working.map((item) => <figure key={item.url}>
            <img src={job?.apply ? item.newUrl : item.url} alt="" loading="lazy" />
            <figcaption>{item.uses[0]?.answer}</figcaption>
          </figure>)}
        </div>
      </details>}
    </>}
  </section>
}
