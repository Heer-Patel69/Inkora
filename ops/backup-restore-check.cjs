const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const { DatabaseSync } = require('node:sqlite')
const { runMigrations } = require('../migrations')

function verifyBackupRestore(srcDir = process.env.INKORA_DATA || path.join(__dirname, '..', 'local-data')) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'inkora-restore-check-'))
  try {
    const dbPath = path.join(srcDir, 'inkora.db')
    const checkDbPath = path.join(tmpDir, 'restore-test.db')
    if (fs.existsSync(dbPath)) {
      const srcDb = new DatabaseSync(dbPath)
      srcDb.exec(`VACUUM INTO '${checkDbPath.replace(/'/g, "''")}'`)
      srcDb.close()
    } else {
      const fresh = new DatabaseSync(checkDbPath)
      runMigrations(fresh)
      fresh.close()
    }
    const restored = new DatabaseSync(checkDbPath)
    const integrity = restored.prepare('PRAGMA integrity_check').get()
    assert.equal(integrity.integrity_check, 'ok', 'SQLite integrity_check failed')
    const plansCount = restored.prepare('SELECT COUNT(*) AS n FROM plans').get().n
    const migCount = restored.prepare('SELECT COUNT(*) AS n FROM schema_migrations').get().n
    restored.close()
    return { ok: true, plansCount, migrationsApplied: migCount, integrity: 'ok' }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
}

if (require.main === module) {
  const res = verifyBackupRestore()
  console.log('Backup/restore verification OK:', JSON.stringify(res))
}

module.exports = { verifyBackupRestore }
