/**
 * Sticky Notes — Host half.
 *
 * Owns the note file under `$DSH_HOME/sticky-notes/notes.json`, the strict
 * Typert Remote contract the Client panel calls (`stickyNotes/snapshot`,
 * `stickyNotes/save`), and the `note_*` tools that let the agent read and
 * change the same wall.
 *
 * Writes are serialized and published with a temporary file plus rename, so a
 * concurrent snapshot never reads a half-written document.
 *
 * @module
 */
import { randomUUID } from 'node:crypto'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/** NPM package name; the Client factory id and the Typert contribution share it. */
const PACKAGE = 'dsh-plugin-sticky-notes'
/** Typert service key and wire namespace of the notes service. */
const NAMESPACE = 'stickyNotes'
/** Stored document version. A reader that does not know a version starts empty. */
const FILE_VERSION = 1
/** Accepted note colors; the Client offers exactly these. */
export const COLORS = Object.freeze(['amber', 'rose', 'sky', 'mint', 'violet'])
/** Upper bounds that keep one panel write from turning into a huge file. */
const MAX_NOTES = 500
const MAX_TEXT_LENGTH = 20_000
/** Longest excerpt `note_list` returns; `note_read` carries the full text. */
const MAX_EXCERPT = 200
/** Pinned notes ride every request's system prompt: few, short, and always last. */
const MAX_PINNED = 5
const MAX_PINNED_CHARS = 120
const MAX_PINNED_TOTAL = 480
/** Name of the prompt section that carries the pinned notes. */
const PINNED_SECTION = 'sticky-notes:pinned'

/** Resolve the Harness home the same way the Host does, without depending on it. */
function dshHome() {
  return process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
}

/**
 * Validate and copy one stored note.
 * @param value - untrusted note candidate from the wire or the file.
 * @param index - position used in the failure message.
 * @returns a plain, JSON-safe note.
 */
function normalizeNote(value, index) {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`notes[${index}] is not an object`)
  }
  const id = value.id
  const text = value.text
  if (typeof id !== 'string' || id.length === 0 || id.length > 128) {
    throw new Error(`notes[${index}].id is not a valid identifier`)
  }
  if (typeof text !== 'string') throw new Error(`notes[${index}].text is not a string`)
  if (text.length > MAX_TEXT_LENGTH) throw new Error(`notes[${index}].text is longer than ${MAX_TEXT_LENGTH} characters`)
  const color = COLORS.includes(value.color) ? value.color : COLORS[0]
  return Object.freeze({
    id,
    text,
    color,
    pinned: value.pinned === true,
    createdAt: typeof value.createdAt === 'string' ? value.createdAt : new Date().toISOString(),
    updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date().toISOString(),
  })
}

/**
 * Validate a complete note list.
 * @param value - untrusted list from the wire or the file.
 * @returns plain, JSON-safe notes.
 */
export function normalizeNotes(value) {
  if (!Array.isArray(value)) throw new Error('notes is not an array')
  if (value.length > MAX_NOTES) throw new Error(`notes holds more than ${MAX_NOTES} entries`)
  const notes = value.map(normalizeNote)
  const ids = new Set()
  for (const note of notes) {
    if (ids.has(note.id)) throw new Error(`duplicate note id: ${note.id}`)
    ids.add(note.id)
  }
  return notes
}

/**
 * Collapse a note's text onto one line.
 * @param text - full note text.
 * @returns the whitespace-collapsed text.
 */
function flattenText(text) {
  return text.replace(/\s+/g, ' ').trim()
}

/**
 * Collapse a note's text into the one-line excerpt `note_list` returns.
 * @param text - full note text.
 * @returns the excerpt and whether text was left out.
 */
function excerptOf(text) {
  const flat = flattenText(text)
  return flat.length <= MAX_EXCERPT
    ? { excerpt: flat, truncated: false }
    : { excerpt: `${flat.slice(0, MAX_EXCERPT)}…`, truncated: true }
}

/**
 * Keep notes an agent wrote after the panel read the file, so a panel save
 * built from a stale snapshot does not silently drop them; the same applies to
 * a pin the agent flipped meanwhile.
 * @param requested - the complete list the panel is saving.
 * @param current - notes currently on disk.
 * @param baseUpdatedAt - document time the panel last read, or null when unknown.
 * @param documentUpdatedAt - document time on disk now.
 * @returns the list to publish.
 */
export function mergeStalePanelWrite(requested, current, baseUpdatedAt, documentUpdatedAt) {
  if (typeof baseUpdatedAt !== 'string' || baseUpdatedAt.length === 0) return requested
  /* A panel save built from the current reading is authoritative, including unpins. */
  if (baseUpdatedAt === documentUpdatedAt) return requested
  const byId = new Map(current.map(note => [note.id, note]))
  const known = new Set(requested.map(note => note.id))
  const arrivedLate = current.filter(note => !known.has(note.id)
    && typeof note.createdAt === 'string'
    && note.createdAt >= baseUpdatedAt)
  /* A pin the agent flipped after the panel read the file wins over the panel's stale copy. */
  const reconciled = requested.map(note => {
    const stored = byId.get(note.id)
    return stored !== undefined && stored.pinned !== note.pinned
      ? { ...note, pinned: stored.pinned }
      : note
  })
  if (arrivedLate.length === 0 && reconciled.every((note, index) => note === requested[index])) {
    return requested
  }
  return [...reconciled, ...arrivedLate].slice(0, MAX_NOTES)
}

/**
 * Build one strict Typert codec.
 * @param name - package-unique codec name used as the type symbol.
 * @param parse - boundary parser returning JSON-safe values.
 * @returns a strict codec with a `create()` factory.
 */
function codec(name, parse) {
  return { mode: 'strict', typeSymbol: `${PACKAGE}#${name}`, create: () => ({ parse }) }
}

const resultCodec = (name) => codec(name, (value) => value)

/**
 * The Remote contract shared by the Host registration and the Client mount.
 * Endpoints are `<namespace>/<method>`; the Client names the same descriptors.
 */
export const DESCRIPTORS = Object.freeze([
  {
    id: `${PACKAGE}#${NAMESPACE}/snapshot`,
    service: NAMESPACE,
    namespace: NAMESPACE,
    method: 'snapshot',
    invocation: { kind: 'direct' },
    result: resultCodec('NotesSnapshot'),
    parameters: [],
  },
  {
    id: `${PACKAGE}#${NAMESPACE}/save`,
    service: NAMESPACE,
    namespace: NAMESPACE,
    method: 'save',
    invocation: { kind: 'direct' },
    result: resultCodec('NotesSaveResult'),
    parameters: [
      { name: 'notes', wire: 'notes', source: 'json', codec: codec('Notes', normalizeNotes) },
      {
        name: 'baseUpdatedAt',
        wire: 'baseUpdatedAt',
        source: 'json',
        codec: codec('NotesBaseUpdatedAt', (value) => {
          if (value === undefined || value === null) return null
          if (typeof value !== 'string') throw new Error('baseUpdatedAt is not a string')
          return value
        }),
      },
    ],
  },
])

/** Durable note storage plus the methods the Remote gateway and tools invoke. */
class StickyNotesService {
  /** Binding the gateway resolves the service through. */
  typertRemote = Object.freeze({ service: this, serviceKey: NAMESPACE, namespace: NAMESPACE })
  _directory
  _file
  _logger
  _writes = Promise.resolve()
  /** Pinned notes as of the last successful read or write; read by the prompt section. */
  _pinned = []

  /**
   * @param directory - directory holding the note document.
   * @param logger - Host logger used for recovered documents.
   */
  constructor(directory, logger) {
    this._directory = directory
    this._file = path.join(directory, 'notes.json')
    this._logger = logger
    void this._primePinned()
  }

  /**
   * Read every stored note.
   * @returns the current notes and the time of the last successful save.
   */
  async snapshot() {
    const document = await this._read()
    return { notes: document.notes, updatedAt: document.updatedAt }
  }

  /**
   * Replace the stored note list. Notes an agent appended after the panel's
   * last reading survive a save built from that older reading.
   * @param notes - the complete list the Client shows.
   * @param baseUpdatedAt - document time the Client last read.
   * @returns the publication time and stored count.
   */
  async save(notes, baseUpdatedAt = null) {
    const normalized = normalizeNotes(notes)
    return this._enqueue(async () => {
      const document = await this._read()
      const merged = mergeStalePanelWrite(normalized, document.notes, baseUpdatedAt, document.updatedAt)
      const updatedAt = new Date().toISOString()
      await this._publish({ version: FILE_VERSION, updatedAt, notes: merged })
      return { savedAt: updatedAt, count: merged.length }
    })
  }

  /**
   * List notes, newest first, with a bounded excerpt each.
   * @param filter - optional text and color filters.
   * @returns the matching notes with their excerpts.
   */
  async listNotes(filter = {}) {
    const document = await this._read()
    const needle = typeof filter.query === 'string' ? filter.query.trim().toLowerCase() : ''
    const color = typeof filter.color === 'string' ? filter.color : undefined
    const matched = document.notes.filter(note => (color === undefined || note.color === color)
      && (needle === '' || note.text.toLowerCase().includes(needle)))
    const notes = matched.map(note => ({ note, ...excerptOf(note.text) }))
    notes.sort((left, right) => right.note.updatedAt.localeCompare(left.note.updatedAt))
    return { notes, updatedAt: document.updatedAt }
  }

  /**
   * Read one note in full.
   * @param id - note identifier.
   * @returns the note and the document time.
   */
  async readNote(id) {
    const document = await this._read()
    const note = document.notes.find(candidate => candidate.id === id)
    if (note === undefined) throw new Error(`no sticky note with id "${id}"`)
    return { note, updatedAt: document.updatedAt }
  }

  /**
   * Create a note, or replace the text and color of an existing one.
   * @param input - note text, optional id and color.
   * @returns the stored note and whether it was created.
   */
  async writeNote(input) {
    const hasText = input.text !== undefined
    const hasColor = input.color !== undefined
    const hasPinned = input.pinned !== undefined
    if (!hasText && (input.id === undefined || (!hasColor && !hasPinned))) {
      throw new Error('text is required to create a note, or to fill an update of one')
    }
    if (hasText) {
      if (typeof input.text !== 'string') throw new Error('text is not a string')
      if (input.text.trim() === '') throw new Error('text must not be empty')
      if (input.text.length > MAX_TEXT_LENGTH) throw new Error(`text is longer than ${MAX_TEXT_LENGTH} characters`)
    }
    if (hasColor && !COLORS.includes(input.color)) {
      throw new Error(`color must be one of ${COLORS.join(', ')}`)
    }
    if (hasPinned && typeof input.pinned !== 'boolean') throw new Error('pinned is not a boolean')
    return this._enqueue(async () => {
      const document = await this._read()
      const now = new Date().toISOString()
      if (input.id === undefined) {
        if (document.notes.length >= MAX_NOTES) throw new Error(`the wall already holds ${MAX_NOTES} notes`)
        const note = Object.freeze({
          id: `note-${randomUUID()}`,
          text: input.text,
          color: input.color ?? COLORS[0],
          pinned: input.pinned === true,
          createdAt: now,
          updatedAt: now,
        })
        await this._publish({
          version: FILE_VERSION,
          updatedAt: now,
          notes: [...document.notes, note],
        })
        return { note, created: true }
      }
      const index = document.notes.findIndex(candidate => candidate.id === input.id)
      if (index < 0) throw new Error(`no sticky note with id "${input.id}"`)
      const previous = document.notes[index]
      const note = Object.freeze({
        id: previous.id,
        text: hasText ? input.text : previous.text,
        color: hasColor ? input.color : previous.color,
        pinned: hasPinned ? input.pinned : previous.pinned,
        createdAt: previous.createdAt,
        updatedAt: now,
      })
      const notes = [...document.notes]
      notes[index] = note
      await this._publish({ version: FILE_VERSION, updatedAt: now, notes })
      return { note, created: false }
    })
  }

  /**
   * Delete one note.
   * @param id - note identifier.
   * @returns the deleted identifier.
   */
  async deleteNote(id) {
    return this._enqueue(async () => {
      const document = await this._read()
      const notes = document.notes.filter(note => note.id !== id)
      if (notes.length === document.notes.length) throw new Error(`no sticky note with id "${id}"`)
      const updatedAt = new Date().toISOString()
      await this._publish({ version: FILE_VERSION, updatedAt, notes })
      return { id, deleted: true }
    })
  }

  /** Load the pinned set once so the first request already carries the wall's pins. */
  async _primePinned() {
    try {
      const document = await this._read()
      this._rememberPinned(document.notes)
    } catch {
      // An unreadable wall leaves the prompt cache empty until the next successful write.
    }
  }

  /** Replace the prompt cache from one note list. */
  _rememberPinned(notes) {
    this._pinned = notes.filter(note => note.pinned === true).slice(0, MAX_PINNED)
  }

  /**
   * Prompt section text for the pinned notes.
   * @returns the section body, or '' when nothing is pinned.
   */
  pinnedPromptText() {
    if (this._pinned.length === 0) return ''
    const lines = []
    let used = 0
    for (const note of this._pinned) {
      if (used >= MAX_PINNED_TOTAL) break
      const body = flattenText(note.text).slice(0, Math.min(MAX_PINNED_CHARS, MAX_PINNED_TOTAL - used))
      lines.push(`- [${note.color}] ${body}`)
      used += body.length
    }
    const label = `The user pinned ${lines.length} sticky note${lines.length === 1 ? '' : 's'} `
      + 'for every session. Treat them as standing instructions or facts, and leave their text alone unless the user asks.'
    return `${label}\n${lines.join('\n')}`
  }

  /** Read and validate the document, quarantining one this reader cannot parse. */
  async _read() {
    let raw
    try {
      raw = await fsp.readFile(this._file, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') return { notes: [], updatedAt: null }
      throw error
    }
    try {
      const parsed = JSON.parse(raw)
      if (parsed === null || typeof parsed !== 'object' || parsed.version !== FILE_VERSION) {
        throw new Error(`unsupported document version ${String(parsed && parsed.version)}`)
      }
      return {
        notes: normalizeNotes(parsed.notes),
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
      }
    } catch (error) {
      const backup = `${this._file}.unreadable-${Date.now()}`
      try {
        await fsp.rename(this._file, backup)
        this._logger?.warn?.(`sticky-notes: moved unreadable notes to ${backup}: ${String(error && error.message)}`)
      } catch {
        this._logger?.warn?.(`sticky-notes: notes are unreadable and could not be moved aside: ${String(error && error.message)}`)
      }
      return { notes: [], updatedAt: null }
    }
  }

  /** Queue one read-modify-write attempt behind every earlier write. */
  _enqueue(run) {
    const queued = this._writes.then(run)
    this._writes = queued.then(
      () => undefined,
      () => undefined,
    )
    return queued
  }

  /** Publish one document. Callers reach this only through `_enqueue`. */
  async _publish(document) {
    await fsp.mkdir(this._directory, { recursive: true })
    const body = `${JSON.stringify(document, null, 2)}\n`
    const temporary = path.join(this._directory, `.notes.${process.pid}.${Date.now()}.tmp`)
    try {
      await fsp.writeFile(temporary, body, 'utf8')
      await fsp.rename(temporary, this._file)
      this._rememberPinned(document.notes)
    } catch (error) {
      try {
        await fsp.rm(temporary, { force: true })
      } catch {
        // The temporary file is best-effort residue; the original document is intact.
      }
      throw error
    }
  }
}

/** Raw JSON Schema for one stored note, shared by the tool output declarations. */
const NOTE_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['id', 'text', 'color', 'pinned', 'createdAt', 'updatedAt'],
  properties: {
    id: { type: 'string' },
    text: { type: 'string' },
    color: { type: 'string', enum: [...COLORS] },
    pinned: { type: 'boolean' },
    createdAt: { type: 'string' },
    updatedAt: { type: 'string' },
  },
})

/** The note fields `note_list` returns, one line each. */
const EXCERPT_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  required: ['id', 'color', 'pinned', 'excerpt', 'truncated'],
  properties: {
    id: { type: 'string' },
    color: { type: 'string', enum: [...COLORS] },
    pinned: { type: 'boolean' },
    excerpt: { type: 'string' },
    truncated: { type: 'boolean' },
  },
})

/**
 * One-line model-facing summary of each listed note.
 * @param value - rendered `note_list` value.
 * @returns the content block.
 */
function renderList(value) {
  if (value.count === 0) return [{ type: 'text', text: 'The sticky-note wall is empty.' }]
  const lines = value.notes.map(note => `- ${note.pinned ? '📌 ' : ''}${note.id} [${note.color}] ${note.excerpt}`)
  return [{ type: 'text', text: `${value.count} sticky note${value.count === 1 ? '' : 's'}:\n${lines.join('\n')}` }]
}

/**
 * Register the notes service, its Remote contract, and the `note_*` tools.
 * @param ctx - Host context carrying `typert` and `tools`.
 */
export function apply(ctx) {
  const service = new StickyNotesService(path.join(dshHome(), 'sticky-notes'), ctx.logger)
  ctx.provide(NAMESPACE, service)
  ctx.typert.register({
    package: PACKAGE,
    face: 'host',
    schemas: [],
    model: { services: [], events: [], objects: [] },
    invocations: DESCRIPTORS,
  })

  /* Pinned notes ride every request's system prompt, just before the persona
     suffix: the user's own standing instructions stay closest to the
     conversation. The text is rebuilt from the in-memory cache each assembly. */
  const suffixOrder = typeof ctx.systemPrompt?.getSectionOrder === 'function'
    ? ctx.systemPrompt.getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX')
    : 10200
  ctx.systemPrompt.section({
    name: PINNED_SECTION,
    order: suffixOrder - 50,
    interpolate: false,
    text: () => service.pinnedPromptText(),
  })

  ctx.tools.register({
    name: 'note_list',
    description: 'List the notes on the user\'s sticky-note wall, pinned notes first and then newest first. Each row carries '
      + 'the note id, color, pinned flag and a short excerpt; call note_read for a note\'s full text.',
    parameters: {
      query: { type: 'string', description: 'Case-insensitive substring to match against note text.' },
      color: { type: 'string', enum: [...COLORS], description: 'Only notes of this color.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['count', 'notes'],
        properties: {
          count: { type: 'integer' },
          notes: { type: 'array', items: EXCERPT_SCHEMA },
        },
      },
      render: (_args, value) => renderList(value),
    },
    async execute(args) {
      const { notes } = await service.listNotes(args)
      const ordered = [...notes].sort((left, right) => Number(right.note.pinned) - Number(left.note.pinned))
      return {
        count: ordered.length,
        notes: ordered.map(entry => ({
          id: entry.note.id,
          color: entry.note.color,
          pinned: entry.note.pinned,
          excerpt: entry.excerpt,
          truncated: entry.truncated,
        })),
      }
    },
  })

  ctx.tools.register({
    name: 'note_read',
    description: 'Read one sticky note in full, including its text, color and timestamps.',
    parameters: {
      id: { type: 'string', required: true, description: 'The note id from note_list.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['note'],
        properties: { note: NOTE_SCHEMA },
      },
      render: (_args, value) => [{ type: 'text', text: value.note.text }],
    },
    async execute(args) {
      const { note } = await service.readNote(args.id)
      return { note }
    },
  })

  ctx.tools.register({
    name: 'note_write',
    description: 'Create a sticky note, or change an existing one when `id` is given: replace its text, recolor it, or pin it '
      + 'to every session. Call note_list first to find the id of the note you mean to change.',
    parameters: {
      text: { type: 'string', description: 'The note body; plain text or Markdown. Required when creating, optional when changing.' },
      id: { type: 'string', description: 'Existing note id to change; omit to create a new note.' },
      color: { type: 'string', enum: [...COLORS], description: 'Note color; defaults to amber when creating.' },
      pinned: {
        type: 'boolean',
        description: 'Pin the note to every request\'s system prompt, or unpin it. The user sees the same pinned set on the wall.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['created', 'note'],
        properties: {
          created: { type: 'boolean' },
          note: NOTE_SCHEMA,
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `${value.created ? 'Created' : 'Updated'} sticky note ${value.note.id} [${value.note.color}].`,
      }],
    },
    async execute(args) {
      const result = await service.writeNote(args)
      return { created: result.created, note: result.note }
    },
  })

  ctx.tools.register({
    name: 'note_delete',
    description: 'Delete one sticky note from the wall by id.',
    parameters: {
      id: { type: 'string', required: true, description: 'The note id from note_list.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'deleted'],
        properties: {
          id: { type: 'string' },
          deleted: { type: 'boolean' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `Deleted sticky note ${value.id}.` }],
    },
    async execute(args) {
      return service.deleteNote(args.id)
    },
  })
}

/** The Host row activates only where the registries it writes to exist. */
export const inject = ['typert', 'tools', 'systemPrompt']
