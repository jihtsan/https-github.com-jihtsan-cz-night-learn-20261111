import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import Daybook from './web/workflow.js'

export function openStore(file, bot) {
  const db = new DatabaseSync(file)
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS days (
      day TEXT PRIMARY KEY, plan TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tasks (
      day TEXT NOT NULL REFERENCES days(day), id INTEGER NOT NULL,
      title TEXT NOT NULL, result TEXT NOT NULL DEFAULT '', PRIMARY KEY (day,id)
    );
    CREATE TABLE IF NOT EXISTS ai_reports (
      day TEXT PRIMARY KEY NOT NULL CHECK (date(day, '+0 days') IS day),
      body TEXT NOT NULL CHECK (length(trim(body, char(9,10,13,32))) > 0),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    ) STRICT;
    CREATE TABLE IF NOT EXISTS receipts (
      id INTEGER PRIMARY KEY, day TEXT NOT NULL REFERENCES days(day), version INTEGER NOT NULL,
      time TEXT NOT NULL, channel TEXT NOT NULL, delivery TEXT NOT NULL
    );
    UPDATE receipts SET delivery='unknown' WHERE delivery='sending';
  `)
  if (
    !db
      .prepare('PRAGMA table_info(receipts)')
      .all()
      .some((c) => c.name === 'digest')
  ) {
    db.exec('ALTER TABLE receipts ADD COLUMN digest TEXT')
  }
  // 旧任务没有落点。两个字段都为空时仍可在画布中央找到它。
  const columns = db.prepare('PRAGMA table_info(tasks)').all()
  for (const field of ['urgency', 'importance']) {
    if (!columns.some((c) => c.name === field)) {
      db.exec(`ALTER TABLE tasks ADD COLUMN ${field} REAL CHECK (${field} BETWEEN 0 AND 1)`)
    }
  }
  for (const field of ['start_time', 'end_time']) {
    if (!columns.some((c) => c.name === field)) {
      db.exec(`ALTER TABLE tasks ADD COLUMN ${field} TEXT NOT NULL DEFAULT ''`)
    }
  }
  function entry(day) {
    const base = Daybook.empty(day)
    const row = db.prepare('SELECT plan,version FROM days WHERE day=?').get(day)
    return {
      ...base,
      ...row,
      tasks: db
        .prepare(
          `SELECT id,title,result,urgency,importance,start_time AS start,end_time AS "end"
          FROM tasks WHERE day=? ORDER BY id`
        )
        .all(day),
    }
  }
  function read(day) {
    return {
      ...entry(day),
      recent: Daybook.range(day, 7).slice(1).map(entry),
      channel: bot.name,
      receipts: db.prepare('SELECT * FROM receipts WHERE day=? ORDER BY id DESC').all(day),
    }
  }
  // 外部任务可以先写日报，当天不必有待办或 days 记录。
  function aiReport(day) {
    Daybook.validDay(day)
    const report = db.prepare('SELECT body,updated_at FROM ai_reports WHERE day=?').get(day)
    return { day, report: report ?? null, database: file }
  }
  function save(day, input) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const next = Daybook.update(entry(day), input)
      db.prepare(
        `INSERT INTO days(day,plan,version) VALUES (?,?,?)
        ON CONFLICT(day) DO UPDATE SET plan=excluded.plan, version=excluded.version`
      ).run(day, next.plan, next.version)
      if (input.action === 'add') {
        const t = next.tasks.at(-1)
        db.prepare('INSERT INTO tasks(day,id,title,start_time,end_time) VALUES(?,?,?,?,?)').run(
          day,
          t.id,
          t.title,
          t.start || '',
          t.end || ''
        )
      } else if (input.action === 'move') {
        db.prepare('UPDATE tasks SET urgency=?, importance=? WHERE day=? AND id=?').run(
          input.urgency,
          input.importance,
          day,
          input.id
        )
      } else if (input.action === 'delete') {
        db.prepare('DELETE FROM tasks WHERE day=? AND id=?').run(day, input.id)
      } else if (input.action !== 'plan') {
        const t = next.tasks.find((task) => task.id === input.id)
        db.prepare(
          'UPDATE tasks SET title=?, result=?, start_time=?, end_time=? WHERE day=? AND id=?'
        ).run(t.title, t.result, t.start, t.end, day, t.id)
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  async function notify(day, input) {
    const state = read(day)
    const message = Daybook.message(state, input.draft)
    const digest = createHash('sha256').update(message).digest('hex')
    Daybook.check(
      input.confirmed === true &&
        input.version === state.version &&
        input.channel === bot.name &&
        input.message === message,
      '日报或渠道已变化，请重新预览后确认'
    )
    const prior = state.receipts.find(
      (r) => r.channel === bot.name && (r.digest ? r.digest === digest : r.version === state.version)
    )
    Daybook.check(
      !prior ||
        prior.delivery === 'failed' ||
        prior.delivery === 'preview' ||
        (prior.delivery === 'unknown' && input.retry === prior.id),
      '此版本已发出或送达待核对，请先查看记录'
    )
    // 近几天有记录时，截止日也可能尚未创建。
    db.prepare('INSERT OR IGNORE INTO days(day) VALUES (?)').run(day)
    const { lastInsertRowid } = db
      .prepare(
        `INSERT INTO receipts(day,version,time,channel,delivery,digest)
      VALUES (?,?,?,?,'sending',?)`
      )
      .run(day, state.version, new Date().toISOString(), bot.name, digest)
    const delivery = await bot.send(message)
    db.prepare('UPDATE receipts SET delivery=? WHERE id=?').run(delivery, lastInsertRowid)
    return delivery
  }
  return { read, aiReport, save, notify, close: () => db.close() }
}
