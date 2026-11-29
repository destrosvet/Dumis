import { useRef, useState } from 'react'
import { apiFetch } from '../../api.js'
import { XIcon } from './Icons.jsx'

const normalize = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

// Classic tag field: type to get suggestions of existing tags; a comma or Enter adds the typed tag
// (creating it if it does not exist yet); Backspace on an empty field removes the last tag.
export default function TagInput({ allTags: loadedTags, selectedIds, onChange, onTagCreated }) {
  // Tags created here are kept locally until the parent's tag list reloads.
  const [created, setCreated] = useState([])
  const allTags = [...loadedTags, ...created.filter((c) => !loadedTags.some((t) => t.id === c.id))]
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [error, setError] = useState(null)
  const inputRef = useRef(null)

  const selected = selectedIds.map((id) => allTags.find((t) => t.id === id)).filter(Boolean)
  const query = normalize(text.trim())
  const suggestions = allTags
    .filter((t) => !selectedIds.includes(t.id) && (!query || normalize(t.name).includes(query)))
    .slice(0, 8)

  async function commit(raw) {
    const name = raw.replace(/,/g, '').trim()
    setText('')
    setActive(0)
    if (!name) return
    setError(null)
    let tag = allTags.find((t) => normalize(t.name) === normalize(name))
    if (!tag) {
      try {
        tag = await apiFetch('document-tags/', { method: 'POST', body: JSON.stringify({ name }) })
        setCreated((current) => [...current, tag])
        onTagCreated(tag)
      } catch (err) {
        setError(err.data?.name?.[0] || 'Štítek se nepodařilo vytvořit.')
        return
      }
    }
    if (!selectedIds.includes(tag.id)) onChange([...selectedIds, tag.id])
  }

  function handleKeyDown(e) {
    if (e.key === ',' || e.key === 'Enter' || e.key === 'Tab') {
      const pick = open && suggestions[active] && text.trim() && normalize(suggestions[active].name).includes(query)
      if (e.key === 'Tab' && !text.trim()) return
      e.preventDefault()
      if (e.key === 'Enter' && pick) commit(suggestions[active].name)
      else if (text.trim()) commit(text)
    } else if (e.key === 'Backspace' && !text && selectedIds.length) {
      onChange(selectedIds.slice(0, -1))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => Math.min(a + 1, suggestions.length - 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => Math.max(a - 1, 0))
    } else if (e.key === 'Escape') {
      setOpen(false)
    }
  }

  const exactExists = allTags.some((t) => normalize(t.name) === query)

  return (
    <div className="doc-tags">
      <div className="doc-tags__box" onClick={() => inputRef.current?.focus()}>
        {selected.map((t) => (
          <span key={t.id} className="doc-tag">
            {t.name}
            <button type="button" aria-label={`Odebrat ${t.name}`} onClick={() => onChange(selectedIds.filter((id) => id !== t.id))}>
              <XIcon width={12} height={12} />
            </button>
          </span>
        ))}
        <input
          ref={inputRef}
          className="doc-tags__input"
          value={text}
          maxLength={30}
          placeholder={selected.length ? '' : 'Pište a potvrďte čárkou…'}
          onChange={(e) => {
            const value = e.target.value
            if (value.includes(',')) commit(value)
            else {
              setText(value)
              setOpen(true)
              setActive(0)
            }
          }}
          onKeyDown={handleKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
        />
      </div>
      {open && (suggestions.length > 0 || (query && !exactExists)) && (
        <ul className="doc-tags__menu" role="listbox">
          {suggestions.map((t, i) => (
            <li
              key={t.id}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : ''}
              onMouseDown={(e) => {
                e.preventDefault()
                commit(t.name)
              }}
            >
              {t.name}
            </li>
          ))}
          {query && !exactExists && (
            <li
              className="doc-tags__create"
              onMouseDown={(e) => {
                e.preventDefault()
                commit(text)
              }}
            >
              Vytvořit štítek „{text.trim()}“ <kbd>,</kbd>
            </li>
          )}
        </ul>
      )}
      {error && <p className="doc-error">{error}</p>}
    </div>
  )
}
