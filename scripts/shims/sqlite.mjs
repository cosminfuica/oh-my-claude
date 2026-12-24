// bun:sqlite's read calls on node:sqlite.
// Older Node versions warn that node:sqlite is experimental when it loads, in front of every answer.
const { emitWarning } = process
process.emitWarning = () => {}
const { DatabaseSync } = process.getBuiltinModule('node:sqlite')
process.emitWarning = emitWarning

export class Database {
  constructor(path, options) {
    this.database = new DatabaseSync(path, { readOnly: options.readonly })
  }
  run(sql) {
    this.database.exec(sql)
  }
  query(sql) {
    const statement = this.database.prepare(sql)
    return { all: (...values) => statement.all(...values) }
  }
  close() {
    this.database.close()
  }
}
