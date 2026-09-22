import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { env, execPath, platform } from 'node:process'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tauriRoot = join(root, 'src-tauri')
const config = JSON.parse(readFileSync(join(tauriRoot, 'tauri.conf.json'), 'utf8')) as { bundle: { icon: string[] } }
// Keep configured desktop assets plus the default icon used by desktop development.
const required = [...new Set([...config.bundle.icon, 'icons/icon.png', 'icons/icon.ico'])]
const missing = required.filter(file => !existsSync(join(tauriRoot, file)))

if (missing.length === 0) {
  console.info('Desktop icons already exist; skipping icon generation.')
} else {
  const tempRoot = resolve(tmpdir())
  const output = mkdtempSync(join(tempRoot, 'bongocat-dev-icons-'))
  if (dirname(resolve(output)) !== tempRoot || !basename(output).startsWith('bongocat-dev-icons-')) {
    throw new Error('Unexpected temporary icon directory')
  }
  try {
    const require = createRequire(import.meta.url)
    const cli = require.resolve('@tauri-apps/cli/tauri.js')
    const isMac = env.PLATFORM?.startsWith('macos') ?? platform === 'darwin'
    const logo = join(tauriRoot, 'assets', isMac ? 'logo-mac.png' : 'logo.png')
    // The CLI has no desktop-only mode. Generate in temporary storage, copying
    // only missing desktop assets so existing icons are never overwritten.
    execFileSync(execPath, [cli, 'icon', logo, '--output', output], { cwd: root, stdio: 'inherit' })
    for (const file of missing) {
      const destination = resolve(tauriRoot, file)
      if (dirname(destination) !== join(tauriRoot, 'icons')) throw new Error(`Unexpected icon path: ${file}`)
      mkdirSync(dirname(destination), { recursive: true })
      copyFileSync(join(output, basename(file)), destination)
    }
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
}
