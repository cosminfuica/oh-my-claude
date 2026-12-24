#!/usr/bin/env node
// Bundles upstream's TypeScript tools into plain Node modules under plugins/oh-my-claude.
//
//   npm install && node scripts/build-tools.mjs <oh-my-openagent or senpi checkout> [tool...]
//
// Each file in scripts/tools/ names an entry point, an output and exact text patches. A patch that no
// longer matches fails the build, so an upstream change can never slip through half adapted. A checkout
// builds the tools that come from it.
import { execFileSync } from 'node:child_process'
import { mkdir, readdir, readFile, realpath, writeFile } from 'node:fs/promises'
import { basename, dirname, join, relative } from 'node:path'
import { build } from 'esbuild'

const UPSTREAM_COMMITS = {
  'oh-my-openagent': 'b637f603a48290634247d80b38849aa96cfb32f6',
  senpi: 'd04ebecc7577cc31d09d1ae37a2550bae39f18b9',
}
const root = join(import.meta.dirname, '..')
const [folder, ...only] = process.argv.slice(2)
if (!folder) throw new Error('usage: node scripts/build-tools.mjs <oh-my-openagent or senpi checkout> [tool...]')
const checkout = await realpath(folder)

const commit = execFileSync('git', ['-C', checkout, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const upstream = Object.keys(UPSTREAM_COMMITS).find((name) => UPSTREAM_COMMITS[name] === commit)
if (!upstream) throw new Error(`expected one of ${JSON.stringify(UPSTREAM_COMMITS)}, found ${commit}`)

/** Applies `patches` ([file suffix, from, to, count = 1]) and `everywhere` ([from, to]) as files load. */
function patcher({ patches = [], everywhere = [], packages = {} }) {
  const used = new Set()
  return {
    used,
    plugin: {
      name: 'patch',
      setup({ onLoad, onResolve }) {
        onResolve({ filter: /^@oh-my-opencode\// }, ({ path }) => {
          const [, name] = path.split('/')
          return { path: join(checkout, packages[path] ?? `packages/${name}/src/index.ts`) }
        })
        onLoad({ filter: /\.[cm]?[jt]sx?$/ }, async ({ path }) => {
          const name = relative(checkout, path)
          if (name.startsWith('..')) return undefined
          let contents = await readFile(path, 'utf8')
          for (const patch of patches) {
            const [file, from, to, count = 1] = patch
            if (!name.endsWith(file)) continue
            const found = contents.split(from).length - 1
            if (found !== count) throw new Error(`${name}: expected ${count} of ${JSON.stringify(from)}, found ${found}`)
            contents = contents.replaceAll(from, () => to)
            used.add(patch)
          }
          for (const patch of everywhere) {
            if (!contents.includes(patch[0])) continue
            contents = contents.replaceAll(patch[0], () => patch[1])
            used.add(patch)
          }
          return { contents, loader: path.endsWith('.tsx') ? 'tsx' : 'ts' }
        })
      },
    },
  }
}

const names = (await readdir(join(root, 'scripts/tools'))).map((file) => basename(file, '.mjs'))
const tools = await Promise.all(names.map(async (name) => [name, (await import(`./tools/${name}.mjs`)).default]))
await Promise.all(
  tools
    .filter(([name, tool]) => (tool.upstream ?? 'oh-my-openagent') === upstream && (only.length === 0 || only.includes(name)))
    .map(async ([name, tool]) => {
      const { plugin, used } = patcher(tool)
      const shims = join(root, 'scripts/shims')
      const outfile = join(root, 'plugins/oh-my-claude', tool.outfile)
      const { outputFiles, warnings } = await build({
        absWorkingDir: checkout,
        // `exports` picks from the entry's folder what this port needs.
        ...(tool.exports
          ? { stdin: { contents: tool.exports, resolveDir: join(checkout, dirname(tool.entry)), loader: 'ts' } }
          : { entryPoints: [tool.entry] }),
        outfile,
        write: false,
        bundle: true,
        platform: 'node',
        format: 'esm',
        target: 'node22',
        define: {
          'import.meta.main': 'true',
          'import.meta.dir': 'import.meta.dirname',
          'import.meta.path': 'import.meta.filename',
        },
        inject: tool.inject ?? [join(shims, 'bun.mjs')],
        alias: { 'bun:sqlite': join(shims, 'sqlite.mjs'), ...tool.alias },
        external: tool.external,
        banner: { js: `// Built by scripts/build-tools.mjs from ${upstream} ${commit.slice(0, 8)}, ${tool.entry}. Do not edit.` },
        plugins: [plugin],
        logLevel: 'warning',
      })
      const missed = [...(tool.patches ?? []), ...(tool.everywhere ?? [])].filter((patch) => !used.has(patch))
      if (missed.length > 0) throw new Error(`${name}: patches that matched nothing: ${JSON.stringify(missed)}`)
      await mkdir(dirname(outfile), { recursive: true })
      // esbuild labels the shims with their path from the checkout, which would name this machine's folders.
      await writeFile(outfile, outputFiles[0].text.replaceAll(`// ${relative(checkout, root)}/`, '// '))
      console.log(`${name}: ${tool.outfile}${warnings.length ? ` (${warnings.length} warnings)` : ''}`)
    }),
)
