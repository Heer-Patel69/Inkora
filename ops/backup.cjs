// Preserve the current commit and tracked work without changing the index or checkout.
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
const stamp = new Date().toISOString().replace(/[-:.]/g, '')
const head = git('rev-parse', '--short', 'HEAD')
const id = 'printflix-' + stamp + '-' + head
const dir = path.join(root, '..', 'PrintFlix-Backups')
fs.mkdirSync(dir, { recursive: true })
const dest = path.join(dir, id + '.bundle')
const snapshot = git('stash', 'create', 'Local backup ' + id) || git('rev-parse', 'HEAD')
const ref = 'refs/backups/' + id
git('update-ref', ref, snapshot, '')
git('bundle', 'create', dest, '--branches', '--tags', ref)
git('bundle', 'verify', dest)
if (!git('bundle', 'list-heads', dest, ref).startsWith(snapshot + ' ')) {
  throw Error('Missing snapshot in backup')
}
console.log('Verified local backup', dest)
console.log('Restore in a separate checkout with git worktree add --detach <new-folder> ' + ref)
if (git('ls-files', '--others', '--exclude-standard')) {
  console.log('Untracked files are excluded. Preserve any affected new source files separately.')
}
