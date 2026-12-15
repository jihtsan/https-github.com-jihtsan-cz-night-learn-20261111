import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { databasePath } from '../server.mjs'
import { openStore } from '../store.mjs'
import { makeBot } from '../bot.mjs'

function temporaryDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'AI Report 课堂 '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('独立副本使用项目内数据库，原课程升级保留旧库，两个文件并存时优先用项目内的库', (t) => {
  const dir = temporaryDirectory(t)
  const lesson = join(dir, 'learn-06')
  const project = join(lesson, 'AI Report')
  const own = join(project, '.workshop', 'personal.sqlite')
  const old = join(lesson, '.workshop', 'personal.sqlite')
  mkdirSync(join(lesson, '.workshop'), { recursive: true })
  mkdirSync(join(project, '.workshop'), { recursive: true })
  assert.equal(databasePath(project), own)
  openStore(old, makeBot({})).close()
  assert.equal(databasePath(project), old)
  const sibling = join(lesson, '练习副本')
  assert.equal(databasePath(sibling), join(sibling, '.workshop', 'personal.sqlite'))
  mkdirSync(join(dir, '.workshop'))
  openStore(join(dir, '.workshop', 'personal.sqlite'), makeBot({})).close()
  assert.equal(
    databasePath(join(dir, 'AI Report')),
    join(dir, 'AI Report', '.workshop', 'personal.sqlite')
  )
  openStore(own, makeBot({})).close()
  assert.equal(databasePath(project), own)
})

function example(file, language) {
  const text = readFileSync(new URL('../Document/' + file, import.meta.url), 'utf8')
  const block = text.split('```' + language + '\n')[1]
  assert.ok(block, '找不到示例 ' + file)
  return block.split('```')[0].trim()
}

test('技术设计中的任务请求和外部日报 SQL 能在同一临时数据库独立运行', (t) => {
  const file = join(temporaryDirectory(t), 'personal.sqlite')
  const store = openStore(file, makeBot({}))
  const writer = new DatabaseSync(file)
  const day = '2026-12-15'
  try {
    for (const line of example('Architecture.md', 'jsonl').split('\n')) {
      store.save(day, JSON.parse(line))
    }
    const before = store.read(day)
    assert.equal(before.version, 3)
    assert.equal(before.tasks[0].result, '确认 3 个采访问题')
    assert.equal(before.tasks[0].urgency, 0.78)
    const insert = writer.prepare(example('AI日报写入说明.md', 'sql'))
    const body = example('AI日报写入说明.md', 'text')
    insert.run(day, '初稿')
    insert.run(day, body)
    assert.equal(store.aiReport(day).report.body, body)
    assert.deepEqual(store.read(day), before)
  } finally {
    writer.close()
    store.close()
  }
})
