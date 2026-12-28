/**
 * 批量添加网站到 data/db.json
 * 用法: node scripts/add-webs.mjs "<分类路径>" <网站清单文件> [--dry-run]
 *   分类路径: 用 / 分隔，如 "实用工具/开发相关/开发神器"（也可只写顶层 "实用工具"）
 *   清单文件: 每行一个网站，格式: name,url 或 name,url,描述 或 只有url
 *             只写 url 时，name/描述/图标会自动从网站抓取
 *   --dry-run: 只预览不写入
 */
import fs from 'fs'
import path from 'path'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const pos = args.filter((a) => !a.startsWith('--'))
const [catPath, listFile] = pos

if (!catPath || !listFile) {
  console.log('用法: node scripts/add-webs.mjs "<分类路径>" <清单文件> [--dry-run]')
  console.log('例:   node scripts/add-webs.mjs "实用工具/开发相关/开发神器" my-sites.txt')
  process.exit(1)
}
if (!fs.existsSync(listFile)) {
  console.error('清单文件不存在: ' + listFile)
  process.exit(1)
}

// ---------- 1. 读取清单 ----------
const lines = fs
  .readFileSync(listFile, 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'))

const entries = lines.map((line) => {
  const parts = line.split(',').map((s) => s.trim())
  // 智能识别: 含 :// 的字段是 url，其余依次是 name、描述（顺序不限）
  const rest = parts.filter((p) => !/^https?:\/\//.test(p))
  const url = parts.find((p) => /^https?:\/\//.test(p)) || parts[0]
  return { name: rest[0] || '', url, desc: rest.slice(1).join(',') }
})
console.log(`清单共 ${entries.length} 条`)

// ---------- 2. 自动抓取缺失的 name/desc/icon ----------
async function fetchInfo(url) {
  const info = { title: '', desc: '', icon: '' }
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'follow' })
    const html = await res.text()
    const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
    if (t) info.title = t[1].replace(/\s+/g, ' ').trim().slice(0, 60)
    const d =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i)
    if (d) info.desc = d[1].trim().slice(0, 120)
    const ic =
      html.match(/<link[^>]+rel=["'][^"']*icon[^"']*["'][^>]+href=["']([^"']+)/i) ||
      html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["'][^"']*icon[^"']*["']/i)
    if (ic) {
      try {
        info.icon = new URL(ic[1], url).href
      } catch {}
    }
  } catch (e) {
    console.log('  抓取失败(' + url + '): ' + e.message)
  }
  return info
}

// ---------- 3. 定位 db.json 中的分类节点 ----------
const dbPath = path.resolve('data/db.json')
const db = JSON.parse(fs.readFileSync(dbPath, 'utf8'))

const titles = catPath.split('/').map((s) => s.trim())
let target = null
let level = db
for (const t of titles) {
  const found = level.find((c) => c.title === t)
  if (!found) {
    console.error(`找不到分类: ${t}（顶层分类: ${db.map((c) => c.title).join('、')}）`)
    process.exit(1)
  }
  target = found
  level = found.nav || []
}
if (!Array.isArray(target.nav)) {
  console.error('目标不是分类节点: ' + catPath)
  process.exit(1)
}

// ---------- 4. 去重 + 分配 id ----------
let maxId = 0
const existUrls = new Set()
;(function walk(ns) {
  for (const it of ns) {
    if (it.url) {
      existUrls.add(it.url)
      if (it.id > maxId) maxId = it.id
    } else if (it.nav) walk(it.nav)
  }
})(db)

const toAdd = []
let skipped = 0
for (const e of entries) {
  if (existUrls.has(e.url)) {
    console.log(`跳过(已存在): ${e.url}`)
    skipped++
    continue
  }
  toAdd.push(e)
}

// ---------- 5. 补全信息并写入 ----------
let added = 0
for (const e of toAdd) {
  let { name, desc, icon } = e
  if (!name || !desc) {
    const info = await fetchInfo(e.url)
    name = name || info.title || e.url
    desc = desc || info.desc
    icon = info.icon
  }
  maxId += 1
  target.nav.push({ name, rate: 0, desc, icon: icon || '', url: e.url, id: maxId })
  added += 1
  console.log(`+ [${maxId}] ${name} -> ${e.url}`)
}

if (dryRun) {
  console.log(`\n[dry-run] 将添加 ${added} 条，跳过 ${skipped} 条，未写入文件`)
} else if (added > 0) {
  fs.writeFileSync(dbPath, JSON.stringify(db))
  console.log(`\n完成: 添加 ${added} 条，跳过 ${skipped} 条，已写入 data/db.json`)
  console.log('提醒: 运行 npm run start 后在页面底部/后台可看到新网站')
} else {
  console.log('\n没有新增内容')
}
