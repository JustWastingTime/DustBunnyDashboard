import { useRef, useState, type KeyboardEvent } from 'react'
import { isToken } from './model'

/** Chips for a list of answers: type and press Enter or comma to add, Backspace to remove the last. */
export function TagInput({ label, values, disabled, onChange }: { label: string; values: string[]; disabled: boolean; onChange: (next: string[]) => void }) {
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const commit = () => {
    const parts = text.split(',').map((p) => p.trim()).filter(Boolean)
    if (parts.length) onChange([...values, ...parts])
    setText('')
  }
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault()
      commit()
    } else if (event.key === 'Backspace' && !text && values.length) {
      onChange(values.slice(0, -1))
    }
  }
  return <div className="tag-box quiz-tags" onClick={() => input.current?.focus()}>
    {values.map((value, i) => <span key={`${value}-${i}`} className={`tag${isToken(value) ? ' quiz-token' : ''}`}>
      {value}
      {!disabled && <button type="button" aria-label={`Remove ${value}`} onClick={(event) => { event.stopPropagation(); onChange(values.filter((_, j) => j !== i)) }}>×</button>}
    </span>)}
    {!disabled && <input ref={input} aria-label={label} list="quiz-answer-options" value={text} placeholder={values.length ? '' : 'add…'} onChange={(event) => setText(event.target.value)} onKeyDown={onKey} onBlur={commit} />}
  </div>
}
