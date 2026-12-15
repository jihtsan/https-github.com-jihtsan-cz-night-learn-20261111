import { DatabaseSync } from 'node:sqlite'
import { randomBytes } from 'node:crypto'
import workshop from './web/workflow.js'

export function openStore(file, bot) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS members (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE
    );
    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY, job INTEGER NOT NULL REFERENCES members(id),
      title TEXT NOT NULL, output TEXT NOT NULL, checks TEXT NOT NULL, sample TEXT NOT NULL,
      stage INTEGER NOT NULL CHECK(stage BETWEEN 0 AND 3), owner INTEGER REFERENCES members(id),
      version INTEGER NOT NULL, body TEXT NOT NULL, note TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY, taskId INTEGER NOT NULL REFERENCES tasks(id),
      actor INTEGER NOT NULL REFERENCES members(id), label TEXT NOT NULL, time TEXT NOT NULL,
      message TEXT NOT NULL, channel TEXT NOT NULL, delivery TEXT NOT NULL
    );
    UPDATE events SET delivery='unknown' WHERE delivery='sending';
  `)
  function transaction(change) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = change()
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  const add = db.prepare(
    'INSERT INTO tasks (id,job,title,output,checks,sample,stage,owner,version,body,note) VALUES (?,?,?,?,?,?,?,?,?,?,?)'
  )
  function insert(t) {
    add.run(
      t.id,
      t.job,
      t.title,
      t.output,
      JSON.stringify(t.checks),
      t.sample,
      t.stage,
      t.owner,
      t.version,
      t.body,
      t.note
    )
  }
  transaction(() => {
    if (!db.prepare('SELECT id FROM members LIMIT 1').get()) {
      const create = db.prepare('INSERT INTO members VALUES(?,?,?)')
      workshop.people.forEach((p, i) => create.run(i, p.name, randomBytes(8).toString('hex')))
      workshop.initial().forEach(insert)
    }
  })
  function tasks() {
    return db
      .prepare('SELECT * FROM tasks ORDER BY id')
      .all()
      .map((t) => ({ ...t, checks: JSON.parse(t.checks) }))
  }
  function snapshot(me) {
    return {
      me,
      tasks: tasks(),
      events: db.prepare('SELECT * FROM events ORDER BY id DESC').all(),
      channel: bot.name,
    }
  }
  async function dispatch(id, message) {
    const delivery = await bot.send(message)
    db.prepare('UPDATE events SET delivery=? WHERE id=?').run(delivery, id)
  }
  async function change(actor, input) {
    if (input.action === 'retry') {
      const item = db.prepare(`UPDATE events SET delivery='sending' WHERE id=? AND channel=?
        AND delivery IN ('failed','unknown') RETURNING message`)
      const event = actor === 0 && Number.isInteger(input.id) && item.get(input.id, bot.name)
      if (!event) throw new Error('仅负责人可重试当前渠道的失败通知')
      await dispatch(input.id, event.message)
      return input.id
    }
    // 认领、角色校验、状态变更和通知记录在同一个写事务中完成。
    const entry = transaction(() => {
      const { task: t, event: e } = workshop.apply(tasks(), actor, input)
      if (input.action === 'create') insert(t)
      else {
        const result = db
          .prepare(
            `UPDATE tasks SET stage=?,owner=?,body=?,note=?,version=?
          WHERE id=? AND version=?`
          )
          .run(t.stage, t.owner, t.body, t.note, t.version, t.id, input.version)
        if (result.changes !== 1) throw new Error('任务已变更，请刷新后再试')
      }
      const { lastInsertRowid } = db
        .prepare(
          `INSERT INTO events
        (taskId,actor,label,time,message,channel,delivery) VALUES(?,?,?,?,?,?,?)`
        )
        .run(e.taskId, e.actor, e.label, e.time, e.message, bot.name, e.message ? 'sending' : 'log')
      return { id: lastInsertRowid, message: e.message }
    })
    // 网络失败不回滚成果，也不会阻塞其他小组成员写入。
    if (entry.message) await dispatch(entry.id, entry.message)
    return entry.id
  }
  return {
    snapshot,
    change,
    credentials: () => db.prepare('SELECT name,code FROM members ORDER BY id').all(),
    identify: (code) => db.prepare('SELECT id FROM members WHERE code=?').get(code)?.id,
    close: () => db.close(),
  }
}
