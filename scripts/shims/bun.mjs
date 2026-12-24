// The part of Bun's global that the bundled upstream tools use, on Node's own modules.
import { spawn as spawnChild } from 'node:child_process'
import { createHash } from 'node:crypto'
import { accessSync, constants, createReadStream, readdirSync, realpathSync, statSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { delimiter, dirname, extname, join, matchesGlob } from 'node:path'
import { Readable } from 'node:stream'
import { setTimeout as sleep } from 'node:timers/promises'
import { crc32 } from 'node:zlib'

// shortcut: the kinds of file releases carry, any other is sent as plain bytes. Add a row when one matters.
const TYPES = {
  '.7z': 'application/x-7z-compressed',
  '.apk': 'application/vnd.android.package-archive',
  '.asc': 'application/pgp-signature',
  '.bz2': 'application/x-bzip2',
  '.deb': 'application/x-debian-package',
  '.dmg': 'application/x-apple-diskimage',
  '.exe': 'application/x-msdownload',
  '.gz': 'application/gzip',
  '.html': 'text/html;charset=utf-8',
  '.jar': 'application/java-archive',
  '.jpg': 'image/jpeg',
  '.json': 'application/json;charset=utf-8',
  '.md': 'text/markdown',
  '.msi': 'application/x-msdownload',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.rpm': 'application/x-redhat-package-manager',
  '.sig': 'application/pgp-signature',
  '.svg': 'image/svg+xml',
  '.tar': 'application/x-tar',
  '.txt': 'text/plain;charset=utf-8',
  '.wasm': 'application/wasm',
  '.xml': 'application/xml',
  '.xz': 'application/x-xz',
  '.zip': 'application/zip',
}

const isFile = (path) => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

const realFolder = (path) => {
  try {
    return statSync(path).isDirectory() ? realpathSync(path) : undefined
  } catch {
    return undefined
  }
}

/** Expands `*` and `**` below `root`. `trail` holds the folders above, so a link back to one ends there. */
function* expand(root, folder, [segment, ...rest], onlyFiles, trail) {
  if (segment === '**') yield* expand(root, folder, rest, onlyFiles, trail)
  const name = new RegExp(
    `^${segment
      .split('*')
      .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}$`,
    's',
  )
  let entries = []
  try {
    entries = readdirSync(join(root, folder), { withFileTypes: true })
  } catch {}
  for (const entry of entries) {
    if (!name.test(entry.name)) continue
    const path = join(folder, entry.name)
    if (segment !== '**' && rest.length === 0) {
      if (!onlyFiles || entry.isFile() || isFile(join(root, path))) yield path
      continue
    }
    if (entry.isFile()) continue
    const real = entry.isDirectory() ? join(trail.at(-1), entry.name) : realFolder(join(root, path))
    if (real === undefined || trail.includes(real)) continue
    yield* expand(root, path, segment === '**' ? [segment, ...rest] : rest, onlyFiles, [...trail, real])
  }
}

export const Bun = {
  argv: process.argv,
  hash: { crc32: (data) => crc32(data) },
  sleep: (ms) => sleep(ms),
  stdin: { stream: () => Readable.toWeb(process.stdin) },
  file: (path) => ({
    type: TYPES[extname(path).toLowerCase()] ?? 'application/octet-stream',
    text: () => readFile(path, 'utf8'),
    bytes: () => readFile(path),
    arrayBuffer: async () => new Uint8Array(await readFile(path)).buffer,
    stream: () => createReadStream(path),
    exists: async () => isFile(path),
  }),
  async write(path, data) {
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, data)
  },
  which(command) {
    for (const folder of (process.env.PATH ?? '').split(delimiter)) {
      const path = join(folder, command)
      try {
        accessSync(path, constants.X_OK)
        if (isFile(path)) return path
      } catch {}
    }
    return null
  },
  spawn(argv, { cwd, env, timeout, stdout, stderr }) {
    const pipe = (option) => (option === 'pipe' ? 'pipe' : 'ignore')
    const child = spawnChild(argv[0], argv.slice(1), {
      cwd,
      env,
      timeout,
      stdio: ['ignore', pipe(stdout), pipe(stderr)],
    })
    return {
      stdout: child.stdout && Readable.toWeb(child.stdout),
      stderr: child.stderr && Readable.toWeb(child.stderr),
      get signalCode() {
        return child.signalCode
      },
      exited: new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('close', (code) => resolve(code ?? 1))
      }),
    }
  },
  CryptoHasher: class {
    constructor(algorithm) {
      this.hash = createHash(algorithm)
    }
    update(data) {
      this.hash.update(data)
      return this
    }
    digest(encoding) {
      return this.hash.digest(encoding)
    }
  },
  Glob: class {
    constructor(pattern) {
      this.pattern = pattern
    }
    // Node's globSync skips hidden names and linked folders, and upstream's scan asks for both.
    *scanSync({ cwd, onlyFiles }) {
      yield* expand(cwd, '', this.pattern.split('/'), onlyFiles, [realpathSync(cwd)])
    }
    match(path) {
      return matchesGlob(path, this.pattern)
    }
  },
}
