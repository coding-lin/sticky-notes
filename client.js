/**
 * Sticky Notes — Client half.
 *
 * Registers the left-sidebar panel entry and the main-column page, and keeps the
 * note list in sync with the Host through the `stickyNotes` Remote namespace.
 * The page renders with the host theme tokens and its own DOM; it imports no
 * Harness Client package.
 *
 * @module
 */
window.__ModuleLoader__.load({
  id: 'dsh-plugin-sticky-notes',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Sidebar entry id and `main` key: they must match for the entry to select the page. */
    const PANEL_ID = 'sticky-notes'
    const PACKAGE = 'dsh-plugin-sticky-notes'
    const NS = 'stickyNotes'
    const BACKUP_KEY = 'dsh.sticky-notes.backup.v1'
    const FAILURE_KEY = 'dsh.sticky-notes.last-failure.v1'
    const COLORS = ['amber', 'rose', 'sky', 'mint', 'violet']
    const SWATCH = {
      amber: '#e0a030',
      rose: '#d9698a',
      sky: '#4a8fd4',
      mint: '#43a881',
      violet: '#8b6fd1',
    }

    const en = {
      'panel.title': 'Sticky Notes',
      count: '{n} notes',
      'status.saved': 'saved',
      'status.saving': 'saving…',
      'status.unsaved': 'not saved',
      'status.loading': 'loading…',
      'action.new': 'New note',
      'action.retry': 'Retry',
      'search.placeholder': 'Search notes',
      'banner.error': 'Could not save to the local notes file.',
      'empty.title': 'No notes yet',
      'empty.hint': 'Write down an idea as it arrives. Notes save automatically.',
      'emptySearch.title': 'No matching notes',
      'emptySearch.hint': 'Try another keyword.',
      'note.placeholder': 'Write something…',
      'note.aria': 'Note text',
      'note.color': 'Note color',
      'note.delete': 'Delete note',
      'note.confirm': 'Delete?',
      'note.pin': 'Pin to every session',
      'note.unpin': 'Unpin from every session',
      'color.amber': 'Amber',
      'color.rose': 'Rose',
      'color.sky': 'Sky',
      'color.mint': 'Mint',
      'color.violet': 'Violet',
      'time.now': 'just now',
      'time.minutes': '{n}m ago',
      'time.hours': '{n}h ago',
      'time.days': '{n}d ago',
    }

    const zh = {
      'panel.title': '便签墙',
      count: '{n} 条便签',
      'status.saved': '已保存',
      'status.saving': '保存中…',
      'status.unsaved': '未保存',
      'status.loading': '读取中…',
      'action.new': '新建便签',
      'action.retry': '重试',
      'search.placeholder': '搜索便签',
      'banner.error': '无法保存到本机便签文件。',
      'empty.title': '还没有便签',
      'empty.hint': '把刚冒出来的想法写下来，会自动保存。',
      'emptySearch.title': '没有匹配的便签',
      'emptySearch.hint': '换个关键词试试。',
      'note.placeholder': '写点什么…',
      'note.aria': '便签内容',
      'note.color': '便签颜色',
      'note.delete': '删除便签',
      'note.confirm': '确认删除',
      'note.pin': '固定到每次会话',
      'note.unpin': '取消固定',
      'color.amber': '琥珀',
      'color.rose': '玫红',
      'color.sky': '天蓝',
      'color.mint': '薄荷',
      'color.violet': '紫罗兰',
      'time.now': '刚刚',
      'time.minutes': '{n} 分钟前',
      'time.hours': '{n} 小时前',
      'time.days': '{n} 天前',
    }

    /**
     * The Host gateway claims every `/api` endpoint its Typert registry knows and
     * dispatches it to the owning Service, so the panel calls the two endpoints
     * directly over the connection carrier — the same path `ctx.remote.$mount()`
     * installs, without a Client-side contribution to validate and keep mounted.
     */
    const ENDPOINTS = { snapshot: `${NS}/snapshot`, save: `${NS}/save` }

    const STYLES = `
.sn-page{width:100%;height:100%;min-width:0;min-height:0;display:flex;overflow:hidden;color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-base);font-size:14px;line-height:1.6}
.sn-scroll{flex:1;min-height:0;overflow:auto;scrollbar-gutter:stable}
.sn-content{max-width:1120px;margin:0 auto;padding:0 clamp(20px,4vw,44px) 56px}
.sn-heading{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:16px;padding-top:28px;margin-bottom:18px}
[data-platform=darwin] .sn-heading{padding-top:calc(28px + var(--dsh-frame-top-clearance,0px))}
.sn-heading-text{min-width:0}
.sn-title{margin:0;font-size:20px;font-weight:500;line-height:28px}
.sn-subtitle{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:13px;line-height:20px}
.sn-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.sn-search{width:190px;height:32px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;outline:none}
.sn-search::placeholder{color:var(--dsw-alias-label-tertiary)}
.sn-search:focus{border-color:var(--dsw-alias-brand-primary)}
.sn-new{height:32px;padding:0 14px;border:0;border-radius:16px;background:var(--dsw-alias-brand-primary);color:#fff;font:inherit;font-size:13px;line-height:20px;cursor:pointer;white-space:nowrap}
.sn-new:hover{opacity:.9}
.sn-banner{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0 0 16px;padding:10px 14px;border:.5px solid var(--dsw-alias-border-l1);border-radius:12px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-secondary);font-size:13px;line-height:20px}
.sn-banner p{flex:1;min-width:0;margin:0}
.sn-banner-error{color:var(--dsw-alias-state-error-primary)}
.sn-link{border:0;border-radius:8px;padding:2px 8px;background:transparent;color:inherit;font:inherit;font-size:13px;cursor:pointer;text-decoration:underline;white-space:nowrap}
.sn-link:hover{background:var(--dsw-alias-interactive-bg-hover)}
.sn-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(228px,1fr));gap:14px;align-items:start}
.sn-note{--sn-accent:${SWATCH.amber};display:flex;flex-direction:column;min-height:140px;padding:14px 14px 6px;border:.5px solid var(--dsw-alias-border-l1);border-radius:14px;background:color-mix(in srgb,var(--sn-accent) 9%,var(--dsw-alias-bg-layer-1))}
.sn-note:focus-within{border-color:color-mix(in srgb,var(--sn-accent) 55%,var(--dsw-alias-border-l2))}
.sn-note[data-color=rose]{--sn-accent:${SWATCH.rose}}
.sn-note[data-color=sky]{--sn-accent:${SWATCH.sky}}
.sn-note[data-color=mint]{--sn-accent:${SWATCH.mint}}
.sn-note[data-color=violet]{--sn-accent:${SWATCH.violet}}
.sn-note-text{flex:1;width:100%;min-height:84px;padding:0;border:0;outline:none;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:14px;line-height:22px;resize:none;overflow:hidden}
.sn-note-text::placeholder{color:var(--dsw-alias-label-tertiary)}
.sn-note-foot{display:flex;align-items:center;gap:8px;padding-top:6px}
.sn-swatches{display:flex;gap:5px}
.sn-swatch{width:13px;height:13px;padding:0;border:.5px solid rgba(0,0,0,.18);border-radius:50%;cursor:pointer;opacity:.4}
.sn-swatch:hover{opacity:.75}
.sn-swatch[aria-pressed=true]{opacity:1;outline:2px solid var(--dsw-alias-label-secondary);outline-offset:1px}
.sn-time{flex:1;min-width:0;text-align:right;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:18px;white-space:nowrap}
.sn-icon-button{display:inline-flex;flex:none;align-items:center;justify-content:center;width:24px;height:24px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.sn-icon-button svg{width:14px;height:14px}
.sn-icon-button:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}
.sn-confirm{flex:none;padding:2px 8px;border:0;border-radius:6px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 14%,transparent);color:var(--dsw-alias-state-error-primary);font:inherit;font-size:12px;line-height:18px;cursor:pointer}
.sn-confirm:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 22%,transparent)}
.sn-note[data-pinned=true]{border-color:color-mix(in srgb,var(--sn-accent) 55%,var(--dsw-alias-border-l2))}
.sn-pin.is-on{color:var(--sn-accent)}
.sn-empty{display:flex;flex-direction:column;align-items:center;gap:6px;padding:72px 20px;text-align:center;color:var(--dsw-alias-label-tertiary)}
.sn-empty svg{width:40px;height:40px;margin-bottom:6px;opacity:.75}
.sn-empty-title{margin:0;color:var(--dsw-alias-label-secondary);font-size:15px;font-weight:500;line-height:24px}
.sn-empty-hint{max-width:340px;margin:0;font-size:13px;line-height:21px}
.sn-empty-action{margin-top:12px}
.sn-page :focus-visible{outline:2px solid var(--dsw-focus-ring-color,var(--dsw-alias-brand-primary));outline-offset:2px}
.sn-page .sn-note-text:focus-visible,.sn-page .sn-search:focus-visible{outline:none}
@media (width<=560px){.sn-search{width:100%}.sn-toolbar{width:100%}}
`

    /** Replace `{name}` placeholders in one dictionary entry. */
    function format(template, values) {
      return String(template).replace(/\{(\w+)\}/g, (match, key) =>
        Object.prototype.hasOwnProperty.call(values, key) ? String(values[key]) : match,
      )
    }

    function describeError(error) {
      if (error && typeof error.message === 'string' && error.message.length > 0) return error.message
      return String(error)
    }

    function newId() {
      const source = globalThis.crypto
      if (source && typeof source.randomUUID === 'function') return source.randomUUID()
      return `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
    }

    function nowIso() {
      return new Date().toISOString()
    }

    /** Local notes backup, used only while the Host storage is unreachable. */
    function readBackup() {
      try {
        const raw = globalThis.localStorage && globalThis.localStorage.getItem(BACKUP_KEY)
        if (!raw) return []
        const parsed = JSON.parse(raw)
        if (!Array.isArray(parsed)) return []
        return parsed.filter((note) => note && typeof note.id === 'string' && typeof note.text === 'string')
      } catch {
        return []
      }
    }

    function writeBackup(notes) {
      try {
        if (globalThis.localStorage) globalThis.localStorage.setItem(BACKUP_KEY, JSON.stringify(notes))
      } catch {
        // Storage can be unavailable (private mode, quota); the Host file stays authoritative.
      }
    }

    /**
     * Keep the last storage failure where a later session (or a maintainer reading
     * the profile's Local Storage) can see why the wall fell back to the browser.
     */
    function recordFailure(phase, message) {
      try {
        globalThis.localStorage?.setItem(FAILURE_KEY, JSON.stringify({ phase, message, at: new Date().toISOString() }))
      } catch {
        // Diagnostics are best-effort; the failure still reaches the banner.
      }
    }

    function clearFailure() {
      try {
        globalThis.localStorage?.removeItem(FAILURE_KEY)
      } catch {
        // Diagnostics are best-effort; stale records never affect note state.
      }
    }

    /** Panel state shared by every mount of the page. */
    function createStore() {
      let state = { notes: [], status: 'loading', failure: null, saving: false, savedAt: null }
      const listeners = new Set()
      let remote
      let timer
      let inFlight = false
      let queued = false
      let dirty = false
      let adopted = false
      let recovery = []

      const getSnapshot = () => state
      const subscribe = (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
      const announce = () => {
        for (const listener of [...listeners]) listener()
      }
      const commit = (next) => {
        state = { ...state, ...next }
        announce()
      }

      function scheduleSave() {
        dirty = true
        if (!remote) {
          writeBackup(state.notes)
          return
        }
        if (timer !== undefined) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = undefined
          writeBackup(state.notes)
          void flush()
        }, 350)
      }

      async function flush() {
        if (!remote) return
        if (inFlight) {
          queued = true
          return
        }
        inFlight = true
        commit({ saving: true })
        try {
          const saved = await remote.save(state.notes, state.savedAt ?? null)
          dirty = false
          clearFailure()
          writeBackup(state.notes)
          commit({ saving: false, status: 'ready', failure: null, savedAt: saved && saved.savedAt })
        } catch (error) {
          const message = describeError(error)
          recordFailure('save', message)
          commit({ saving: false, status: 'error', failure: message })
        } finally {
          inFlight = false
        }
        if (queued) {
          queued = false
          await flush()
        }
      }

      async function refresh() {
        if (!remote) return
        let value
        try {
          value = await remote.snapshot()
        } catch (error) {
          const message = describeError(error)
          recordFailure('snapshot', message)
          /* Keep the wall usable: show the browser copy and offer to write it back once reachable. */
          const backup = readBackup()
          const notes = backup.length > 0 ? backup : state.notes
          dirty = notes.length > 0
          commit({ notes, status: 'error', failure: message })
          return
        }
        const notes = Array.isArray(value && value.notes) ? value.notes : []
        /* First contact with an empty file adopts the browser backup; otherwise the file wins. */
        if (notes.length === 0 && recovery.length > 0) {
          const recovered = recovery
          recovery = []
          dirty = true
          commit({ notes: recovered, status: 'ready', failure: null, saving: false, savedAt: value.updatedAt || null })
          void flush()
          return
        }
        recovery = []
        clearFailure()
        writeBackup(notes)
        dirty = false
        commit({ notes, status: 'ready', failure: null, savedAt: value.updatedAt || null })
      }

      function attach(namespace, failure) {
        if (!namespace) {
          remote = undefined
          const backup = readBackup()
          const notes = backup.length > 0 ? backup : state.notes
          dirty = notes.length > 0
          const message = failure || 'the connection carrier is unavailable'
          recordFailure('transport', message)
          commit({ notes, status: 'error', failure: message, saving: false })
          console.warn(`[sticky-notes] notes storage is unavailable: ${message}`)
          return
        }
        remote = namespace
        if (!adopted) {
          adopted = true
          recovery = readBackup()
        }
        commit({ status: 'loading', failure: null })
      }

      function addNote() {
        const note = { id: newId(), text: '', color: COLORS[state.notes.length % COLORS.length], pinned: false, createdAt: nowIso(), updatedAt: nowIso() }
        commit({ notes: [note, ...state.notes], status: state.status === 'loading' ? 'ready' : state.status })
        scheduleSave()
        return note.id
      }

      function updateNote(id, patch) {
        const notes = state.notes.map((note) =>
          note.id === id ? { ...note, ...patch, updatedAt: nowIso() } : note,
        )
        commit({ notes })
        scheduleSave()
      }

      function removeNote(id) {
        commit({ notes: state.notes.filter((note) => note.id !== id) })
        scheduleSave()
      }

      return {
        getSnapshot,
        subscribe,
        attach,
        refresh,
        flush,
        addNote,
        updateNote,
        removeNote,
        hasRemote: () => remote !== undefined,
        isDirty: () => dirty,
      }
    }

    const store = createStore()

    /** Read one note list slice; effect-free so the page can render without the Host. */
    function useStore() {
      return React.useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
    }

    /** Pushpin glyph for the per-note pin toggle. */
    function PinIcon() {
      return h(
        'svg',
        { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M6.2 2.5h3.6l-.7 3.2 1.6 1.6v1.1H5.3V7.3l1.6-1.6-.7-3.2Z', stroke: 'currentColor', strokeWidth: '1.2', strokeLinejoin: 'round' }),
        h('path', { d: 'M8 8.4v5.1', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }),
      )
    }

    function TrashIcon() {      return h(
        'svg',
        { viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.1a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.1M6.6 7v4M9.4 7v4', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round', strokeLinejoin: 'round' }),
      )
    }

    function NoteGlyph() {
      return h(
        'svg',
        { viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true' },
        h('path', { d: 'M5.5 4.25h13a1.75 1.75 0 0 1 1.75 1.75v8.25L14.5 20H5.5A1.75 1.75 0 0 1 3.75 18.25V6A1.75 1.75 0 0 1 5.5 4.25Z', stroke: 'currentColor', strokeWidth: '1.4', strokeLinejoin: 'round' }),
        h('path', { d: 'M20.25 14.25H16.5a1.75 1.75 0 0 0-1.75 1.75v4', stroke: 'currentColor', strokeWidth: '1.4', strokeLinejoin: 'round' }),
        h('path', { d: 'M7.25 8.5h9M7.25 11.75h6', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }),
      )
    }

    /** Relative time for a card footer; dates older than a week read as a date. */
    function relativeTime(iso, t) {
      const then = Date.parse(iso)
      if (Number.isNaN(then)) return ''
      const diff = Date.now() - then
      const minute = 60_000
      const hour = 60 * minute
      const day = 24 * hour
      if (diff < minute) return t('time.now')
      if (diff < hour) return format(t('time.minutes'), { n: Math.max(1, Math.floor(diff / minute)) })
      if (diff < day) return format(t('time.hours'), { n: Math.floor(diff / hour) })
      if (diff < 7 * day) return format(t('time.days'), { n: Math.floor(diff / day) })
      const date = new Date(then)
      const pad = (value) => String(value).padStart(2, '0')
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    }

    function statusLine(t, snapshot) {
      const count = format(t('count'), { n: snapshot.notes.length })
      if (snapshot.status === 'loading') return `${count} · ${t('status.loading')}`
      if (snapshot.saving) return `${count} · ${t('status.saving')}`
      if (snapshot.status === 'error') return `${count} · ${t('status.unsaved')}`
      return `${count} · ${t('status.saved')}`
    }

    /** One note card: inline text editing, color swatches, pin, two-step delete. */
    function NoteCard(props) {
      const { note, t, focused, confirming, onText, onColor, onDelete, onAskDelete, onCancelDelete, onPin } = props
      const textarea = React.useRef(null)
      const pinned = note.pinned === true

      React.useEffect(() => {
        const element = textarea.current
        if (!element) return
        element.style.height = 'auto'
        element.style.height = `${Math.max(84, element.scrollHeight)}px`
      }, [note.text])

      React.useEffect(() => {
        if (!focused) return
        const element = textarea.current
        if (!element) return
        element.focus()
        const end = element.value.length
        element.setSelectionRange(end, end)
      }, [focused])

      return h(
        'article',
        { className: 'sn-note', 'data-color': note.color, 'data-pinned': pinned ? 'true' : undefined },
        h('textarea', {
          ref: textarea,
          className: 'sn-note-text',
          value: note.text,
          placeholder: t('note.placeholder'),
          maxLength: 20_000,
          'aria-label': t('note.aria'),
          onChange: (event) => onText(note.id, event.target.value),
          onKeyDown: (event) => {
            if (event.key === 'Escape') event.currentTarget.blur()
          },
        }),
        h(
          'footer',
          { className: 'sn-note-foot' },
          h(
            'div',
            { className: 'sn-swatches', role: 'group', 'aria-label': t('note.color') },
            COLORS.map((color) =>
              h('button', {
                key: color,
                type: 'button',
                className: 'sn-swatch',
                style: { background: SWATCH[color] },
                'aria-pressed': note.color === color,
                'aria-label': t(`color.${color}`),
                title: t(`color.${color}`),
                onClick: () => onColor(note.id, color),
              }),
            ),
          ),
          h('span', { className: 'sn-time', title: note.updatedAt }, relativeTime(note.updatedAt, t)),
          h('button', {
            type: 'button',
            className: pinned ? 'sn-icon-button sn-pin is-on' : 'sn-icon-button sn-pin',
            'aria-pressed': pinned,
            'aria-label': t(pinned ? 'note.unpin' : 'note.pin'),
            title: t(pinned ? 'note.unpin' : 'note.pin'),
            onClick: () => onPin(note.id, !pinned),
          }, h(PinIcon)),
          confirming
            ? h('button', {
                type: 'button',
                className: 'sn-confirm',
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => onDelete(note.id),
                onBlur: onCancelDelete,
              }, t('note.confirm'))
            : h('button', {
                type: 'button',
                className: 'sn-icon-button',
                'aria-label': t('note.delete'),
                title: t('note.delete'),
                onClick: () => onAskDelete(note.id),
              }, h(TrashIcon)),
        ),
      )
    }

    /** The main-column page. */
    function StickyNotesPage(props) {
      const t = props.t
      const snapshot = useStore()
      const [query, setQuery] = React.useState('')
      const [focusId, setFocusId] = React.useState(null)
      const [confirmId, setConfirmId] = React.useState(null)

      React.useEffect(() => {
        if (confirmId === null) return undefined
        const timer = setTimeout(() => setConfirmId(null), 3000)
        return () => clearTimeout(timer)
      }, [confirmId])

      const needle = query.trim().toLowerCase()
      const matched = needle === ''
        ? snapshot.notes
        : snapshot.notes.filter((note) => note.text.toLowerCase().includes(needle))
      /* Pinned notes lead the wall; the sort is stable, so each group keeps its order. */
      const visible = [...matched].sort(
        (left, right) => Number(right.pinned === true) - Number(left.pinned === true),
      )

      const create = () => {
        setQuery('')
        const id = store.addNote()
        setFocusId(id)
      }

      const banner = snapshot.status === 'error'
        ? h(
            'div',
            { className: 'sn-banner sn-banner-error', role: 'alert' },
            h('p', null, snapshot.failure ? `${t('banner.error')} ${snapshot.failure}` : t('banner.error')),
            h('button', { type: 'button', className: 'sn-link', onClick: props.onRetry }, t('action.retry')),
          )
        : null

      const empty = snapshot.notes.length === 0
        ? h(
            'div',
            { className: 'sn-empty' },
            h(NoteGlyph),
            h('h2', { className: 'sn-empty-title' }, t('empty.title')),
            h('p', { className: 'sn-empty-hint' }, t('empty.hint')),
            h('button', { type: 'button', className: 'sn-new sn-empty-action', onClick: create }, t('action.new')),
          )
        : h(
            'div',
            { className: 'sn-empty' },
            h(NoteGlyph),
            h('h2', { className: 'sn-empty-title' }, t('emptySearch.title')),
            h('p', { className: 'sn-empty-hint' }, t('emptySearch.hint')),
          )

      return h(
        'div',
        { className: 'sn-page' },
        h(
          'div',
          { className: 'sn-scroll' },
          h(
            'div',
            { className: 'sn-content' },
            h(
              'header',
              { className: 'sn-heading' },
              h(
                'div',
                { className: 'sn-heading-text' },
                h('h1', { className: 'sn-title' }, t('panel.title')),
                h('p', { className: 'sn-subtitle' }, statusLine(t, snapshot)),
              ),
              h(
                'div',
                { className: 'sn-toolbar' },
                snapshot.notes.length > 0
                  ? h('input', {
                      className: 'sn-search',
                      type: 'search',
                      value: query,
                      placeholder: t('search.placeholder'),
                      'aria-label': t('search.placeholder'),
                      onChange: (event) => setQuery(event.target.value),
                    })
                  : null,
                h('button', { type: 'button', className: 'sn-new', onClick: create }, t('action.new')),
              ),
            ),
            banner,
            visible.length === 0
              ? empty
              : h(
                  'div',
                  { className: 'sn-grid' },
                  visible.map((note) =>
                    h(NoteCard, {
                      key: note.id,
                      note,
                      t,
                      focused: focusId === note.id,
                      confirming: confirmId === note.id,
                      onText: (id, text) => store.updateNote(id, { text }),
                      onColor: (id, color) => store.updateNote(id, { color }),
                      onPin: (id, pinned) => store.updateNote(id, { pinned }),
                      onDelete: (id) => {
                        setConfirmId(null)
                        store.removeNote(id)
                      },
                      onAskDelete: (id) => setConfirmId(id),
                      onCancelDelete: () => setConfirmId(null),
                    }),
                  ),
                ),
          ),
        ),
      )
    }

    /** Sidebar entry glyph; the sidebar owns the button, label, and selection. */
    function StickyNotesIcon({ size }) {
      return h(
        'svg',
        { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': 'true', style: { display: 'block' } },
        h('path', { d: 'M5.5 4.25h13a1.75 1.75 0 0 1 1.75 1.75v8.25L14.5 20H5.5A1.75 1.75 0 0 1 3.75 18.25V6A1.75 1.75 0 0 1 5.5 4.25Z', stroke: 'currentColor', strokeWidth: '1.5', strokeLinejoin: 'round' }),
        h('path', { d: 'M20.25 14.25H16.5a1.75 1.75 0 0 0-1.75 1.75v4', stroke: 'currentColor', strokeWidth: '1.5', strokeLinejoin: 'round' }),
        h('path', { d: 'M7.25 8.5h9M7.25 11.75h6', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' }),
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)

        ctx.effect(() => ctx.locale.register(NS, { en, zh }), 'sticky notes: dictionaries')
        ctx.effect(() => {
          const tag = document.createElement('style')
          tag.dataset.plugin = PACKAGE
          tag.textContent = STYLES
          document.head.appendChild(tag)
          return () => tag.remove()
        }, 'sticky notes: styles')

        /** One `/api` call through the connection carrier; failures carry the Host's code. */
        const carrier = () => {
          const connection = ctx.get('connection')
          return connection && connection.rpc
        }
        const call = async (endpoint, args) => {
          const rpc = carrier()
          if (!rpc || typeof rpc.call !== 'function') throw new Error('the connection carrier has no RPC call')
          const result = await rpc.call('/api', endpoint, { args }, undefined)
          if (!result || result.ok !== true) {
            const failure = result && result.error
            throw new Error(failure ? `${failure.code}: ${failure.message}` : 'the Host returned no result')
          }
          return result.value
        }

        let retryTimer
        ctx.effect(
          () => () => {
            if (retryTimer !== undefined) clearTimeout(retryTimer)
          },
          'sticky notes: connection retry',
        )

        const connect = () => {
          const rpc = carrier()
          if (!rpc || typeof rpc.call !== 'function') {
            store.attach(undefined, 'the connection carrier is unavailable')
            /* The carrier can be registered a moment after plugins load; one wake-up keeps the wall self-healing. */
            if (retryTimer === undefined) {
              retryTimer = setTimeout(() => {
                retryTimer = undefined
                connect()
              }, 1000)
            }
            return
          }
          store.attach({
            snapshot: () => call(ENDPOINTS.snapshot, {}),
            save: (notes, baseUpdatedAt) => call(ENDPOINTS.save, { notes, baseUpdatedAt }),
          })
          if (store.isDirty()) void store.flush()
          else void store.refresh()
        }

        const retry = () => {
          if (!store.hasRemote()) {
            connect()
            return
          }
          void (store.isDirty() ? store.flush() : store.refresh())
        }

        ctx.slots.inject('main', () =>
          ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
              locale: NS,
              inject: () => ({ onRetry: retry }),
            },
            StickyNotesPage,
          ),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 20,
              locale: NS,
              label: () => t('panel.title'),
            },
            StickyNotesIcon,
          ),
        )

        /* The agent writes the same wall through its `note_*` tools; pick those
           writes up when the window comes back, and periodically while the wall
           is open. A dirty wall keeps its edits and flushes them instead. */
        ctx.effect(() => {
          const wake = () => {
            if (typeof document.visibilityState === 'string' && document.visibilityState !== 'visible') return
            if (!store.hasRemote() || store.isDirty()) return
            void store.refresh()
          }
          const timer = setInterval(wake, 15_000)
          if (typeof timer === 'object' && timer !== null && typeof timer.unref === 'function') timer.unref()
          const watched = typeof document.addEventListener === 'function'
          if (watched) document.addEventListener('visibilitychange', wake)
          if (typeof window.addEventListener === 'function') window.addEventListener('focus', wake)
          return () => {
            clearInterval(timer)
            if (watched) document.removeEventListener('visibilitychange', wake)
            if (typeof window.removeEventListener === 'function') window.removeEventListener('focus', wake)
          }
        }, 'sticky notes: wall refresh')

        connect()
      },
    }
  },
})
