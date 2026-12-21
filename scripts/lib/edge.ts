/**
 * A small driver for a real Edge window, over the DevTools protocol.
 * Uses Node's own WebSocket and fetch, so it needs no extra package.
 *
 * Every launch gets a fresh temporary profile, which is deleted on close. Your own
 * Edge profile is never touched.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

type Json = Record<string, unknown>
type Listener = (params: Json, sessionId: string) => void

interface Pending {
  resolve: (value: Json) => void
  reject: (error: Error) => void
}

const EDGE_PATHS = [
  process.env.EDGE_PATH,
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/microsoft-edge',
]

const BASE_FLAGS = [
  '--remote-debugging-port=0',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-sync',
  '--disable-extensions',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--window-size=1280,860',
]

export interface RequestRecord {
  url: string
  from: 'page' | 'worker'
}

export class Edge {
  readonly version: string
  readonly #process: ChildProcess
  readonly #profile: string
  readonly #socket: WebSocket
  readonly #pending = new Map<number, Pending>()
  readonly #listeners = new Map<string, Set<Listener>>()
  #nextId = 1

  private constructor(process: ChildProcess, profile: string, socket: WebSocket, version: string) {
    this.#process = process
    this.#profile = profile
    this.#socket = socket
    this.version = version
    socket.addEventListener('message', (event) => {
      this.#receive(JSON.parse(String(event.data)) as Json)
    })
  }

  static async launch(flags: string[] = []): Promise<Edge> {
    const exe = EDGE_PATHS.find((path) => path !== undefined && existsSync(path))
    if (exe === undefined) throw new Error('Edge was not found. Set EDGE_PATH to its location.')

    const profile = await mkdtemp(join(tmpdir(), 'stripdown-edge-'))
    const child = spawn(exe, [...BASE_FLAGS, `--user-data-dir=${profile}`, ...flags, 'about:blank'], {
      stdio: 'ignore',
    })

    const portFile = join(profile, 'DevToolsActivePort')
    for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100)
    await sleep(100)
    const port = (await readFile(portFile, 'utf8')).split('\n')[0]?.trim() ?? ''
    const info = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as Record<string, string>

    const socket = new WebSocket(info.webSocketDebuggerUrl ?? '')
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => { resolve() }, { once: true })
      socket.addEventListener('error', () => { reject(new Error('Could not connect to Edge')) }, { once: true })
    })
    return new Edge(child, profile, socket, info.Browser ?? 'unknown')
  }

  send(method: string, params: Json = {}, sessionId?: string): Promise<Json> {
    const id = this.#nextId++
    const result = new Promise<Json>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject })
    })
    this.#socket.send(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) }))
    return result
  }

  on(event: string, listener: Listener): void {
    const set = this.#listeners.get(event) ?? new Set<Listener>()
    set.add(listener)
    this.#listeners.set(event, set)
  }

  async newPage(): Promise<Page> {
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' })
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true })
    const page = new Page(this, String(targetId), String(sessionId))
    await page.prepare()
    return page
  }

  async close(): Promise<void> {
    const exited = new Promise<void>((resolve) => {
      if (this.#process.exitCode !== null) resolve()
      else this.#process.once('exit', () => { resolve() })
    })
    this.send('Browser.close').catch(() => undefined)
    await Promise.race([exited, sleep(5000)])
    if (this.#process.exitCode === null) this.#process.kill()
    this.#socket.close()
    // Windows can hold profile files open for a moment after the exit.
    await rm(this.#profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(() => undefined)
  }

  #receive(message: Json): void {
    if (typeof message.id === 'number') {
      const pending = this.#pending.get(message.id)
      this.#pending.delete(message.id)
      const error = message.error as { message: string } | undefined
      if (error === undefined) pending?.resolve((message.result ?? {}) as Json)
      else pending?.reject(new Error(error.message))
      return
    }
    const sessionId = typeof message.sessionId === 'string' ? message.sessionId : ''
    for (const listener of this.#listeners.get(String(message.method)) ?? []) {
      listener((message.params ?? {}) as Json, sessionId)
    }
  }
}

export class Page {
  /** Console output and uncaught errors, from the page and its workers. */
  readonly log: string[] = []
  /** Every request the page and its workers made. */
  readonly requests: RequestRecord[] = []
  readonly #edge: Edge
  readonly #targetId: string
  readonly #sessionId: string
  readonly #workerSessions = new Set<string>()

  constructor(edge: Edge, targetId: string, sessionId: string) {
    this.#edge = edge
    this.#targetId = targetId
    this.#sessionId = sessionId
  }

  async prepare(): Promise<void> {
    const mine = (sessionId: string): 'page' | 'worker' | undefined => {
      if (sessionId === this.#sessionId) return 'page'
      return this.#workerSessions.has(sessionId) ? 'worker' : undefined
    }

    this.#edge.on('Runtime.consoleAPICalled', (params, sessionId) => {
      const from = mine(sessionId)
      if (from === undefined) return
      const args = params.args as { value?: string | number | boolean; description?: string }[]
      const text = args.map((arg) => String(arg.value ?? arg.description ?? '')).join(' ')
      this.log.push(`[${from} ${String(params.type)}] ${text}`)
    })
    this.#edge.on('Runtime.exceptionThrown', (params, sessionId) => {
      const from = mine(sessionId)
      if (from === undefined) return
      const details = params.exceptionDetails as { text: string; exception?: { description?: string } }
      this.log.push(`[${from} uncaught] ${details.exception?.description ?? details.text}`)
    })
    this.#edge.on('Network.requestWillBeSent', (params, sessionId) => {
      const from = mine(sessionId)
      if (from === undefined) return
      this.requests.push({ url: (params.request as { url: string }).url, from })
    })
    // A worker has its own session. It is paused until we are listening to it, so its
    // first request cannot be missed.
    this.#edge.on('Target.attachedToTarget', (params, sessionId) => {
      if (sessionId !== this.#sessionId) return
      const worker = String(params.sessionId)
      this.#workerSessions.add(worker)
      void (async () => {
        await this.#edge.send('Network.enable', {}, worker).catch(() => undefined)
        await this.#edge.send('Runtime.enable', {}, worker).catch(() => undefined)
        await this.#edge.send('Runtime.runIfWaitingForDebugger', {}, worker).catch(() => undefined)
      })()
    })

    await this.send('Page.enable')
    await this.send('Runtime.enable')
    await this.send('Network.enable')
    await this.send('Performance.enable')
    await this.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })
    await this.send('Page.bringToFront')
  }

  get workerCount(): number {
    return this.#workerSessions.size
  }

  send(method: string, params: Json = {}): Promise<Json> {
    return this.#edge.send(method, params, this.#sessionId)
  }

  /** Runs before any of the page's own scripts, on every later navigation. */
  async addInitScript(source: string): Promise<void> {
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source })
  }

  async goto(url: string): Promise<void> {
    await this.send('Page.navigate', { url })
    await this.waitFor('document.readyState === "complete"')
  }

  async evaluate<T = unknown>(expression: string): Promise<T> {
    const reply = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true,
    })
    const failure = reply.exceptionDetails as { text: string; exception?: { description?: string } } | undefined
    if (failure !== undefined) throw new Error(failure.exception?.description ?? failure.text)
    return (reply.result as { value: T }).value
  }

  async waitFor(condition: string, timeoutMs = 15000): Promise<void> {
    const end = Date.now() + timeoutMs
    for (;;) {
      const met = await this.evaluate<boolean>(`Boolean(${condition})`).catch(() => false)
      if (met) return
      if (Date.now() > end) {
        throw new Error(`Timed out waiting for: ${condition}\nLast log lines:\n${this.log.slice(-12).join('\n')}`)
      }
      await sleep(50)
    }
  }

  async metrics(): Promise<Record<string, number>> {
    const reply = await this.send('Performance.getMetrics')
    return Object.fromEntries((reply.metrics as { name: string; value: number }[]).map((m) => [m.name, m.value]))
  }

  async screenshot(path: string): Promise<void> {
    const reply = await this.send('Page.captureScreenshot', { format: 'png' })
    await writeFile(path, Buffer.from(String(reply.data), 'base64'))
  }

  async close(): Promise<void> {
    await this.#edge.send('Target.closeTarget', { targetId: this.#targetId })
  }
}
