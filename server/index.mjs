import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

// ============================================================
// StrengthLog 电脑端同步服务
//
// 职责：
// 1. 把构建好的 dist/ 作为静态站点提供（手机可用 Tailscale HTTPS 打开）
// 2. 提供一个带令牌鉴权的 JSON 快照 API，作为唯一数据中心
//
// 数据只保存在这台电脑的 server/data/ 目录，不上传任何云端。
// 客户端之间用「版本号 + 冲突重试」保证不会静默丢数据。
// ============================================================

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA_DIR = path.join(ROOT, 'server', 'data')
const DATA_FILE = path.join(DATA_DIR, 'strengthlog.json')
const TOKEN_FILE = path.join(DATA_DIR, 'token.txt')
const DIST_DIR = path.join(ROOT, 'dist')
const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 8787)

fs.mkdirSync(DATA_DIR, { recursive: true })

function emptyData() {
  return {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    app: 'StrengthLog',
    exercises: [],
    plans: [],
    workouts: [],
  }
}

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
    if (!raw || typeof raw !== 'object') throw new Error('bad state')
    return {
      revision: Number.isFinite(raw.revision) ? raw.revision : 0,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : new Date().toISOString(),
      data: raw.data && typeof raw.data === 'object' ? raw.data : emptyData(),
      tombstones: Array.isArray(raw.tombstones) ? raw.tombstones : [],
    }
  } catch {
    return {
      revision: 0,
      updatedAt: new Date().toISOString(),
      data: emptyData(),
      tombstones: [],
    }
  }
}

function saveState(state) {
  const tmp = `${DATA_FILE}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8')
  fs.renameSync(tmp, DATA_FILE)
}

function loadOrCreateToken() {
  try {
    const token = fs.readFileSync(TOKEN_FILE, 'utf8').trim()
    if (token) return token
  } catch {
    // 首次运行，下面生成
  }
  // 短访问码：仅小写字母与数字，剔除易混淆的 0/1/o/l，方便手机手输。
  // 10 位、字符集 30+ 个，组合数远超暴力破解所需，tailnet 内使用足够安全。
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  const token = Array.from({ length: 10 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('')
  fs.writeFileSync(TOKEN_FILE, `${token}\n`, { encoding: 'utf8', mode: 0o600 })
  return token
}

let state = loadState()
const TOKEN = loadOrCreateToken()

// ---------- 工具 ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function sendJson(res, status, payload, origin) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...corsHeaders(origin),
  })
  res.end(body)
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function isAuthorized(req) {
  const header = req.headers.authorization || ''
  const match = /^Bearer\s+(.+)$/i.exec(header)
  if (!match) return false
  const got = Buffer.from(match[1])
  const want = Buffer.from(TOKEN)
  return got.length === want.length && crypto.timingSafeEqual(got, want)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 40 * 1024 * 1024) {
        reject(new Error('请求体过大（上限 40 MB）'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
      } catch {
        reject(new Error('请求体不是合法 JSON'))
      }
    })
    req.on('error', reject)
  })
}

function isValidPayload(body) {
  if (!body || typeof body !== 'object') return false
  const data = body.data
  if (!data || typeof data !== 'object') return false
  return (
    Number.isFinite(data.schemaVersion) &&
    Array.isArray(data.exercises) &&
    Array.isArray(data.plans) &&
    Array.isArray(data.workouts) &&
    (body.tombstones === undefined || Array.isArray(body.tombstones))
  )
}

function snapshot() {
  return {
    revision: state.revision,
    updatedAt: state.updatedAt,
    data: state.data,
    tombstones: state.tombstones,
  }
}

function commit(data, tombstones) {
  state = {
    revision: state.revision + 1,
    updatedAt: new Date().toISOString(),
    data,
    tombstones: Array.isArray(tombstones) ? tombstones : [],
  }
  saveState(state)
  return snapshot()
}

// ---------- 静态文件 ----------

function serveStatic(req, res, pathname, origin) {
  const rel = decodeURIComponent(pathname).replace(/^\/+/, '')
  let target = path.resolve(DIST_DIR, rel || 'index.html')
  if (!target.startsWith(DIST_DIR + path.sep) && target !== DIST_DIR) {
    res.writeHead(403, corsHeaders(origin))
    res.end('Forbidden')
    return
  }
  if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
    target = path.join(DIST_DIR, 'index.html')
  }
  if (!fs.existsSync(target)) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      ...corsHeaders(origin),
    })
    res.end('尚未构建前端，请先运行 npm run build')
    return
  }
  const ext = path.extname(target).toLowerCase()
  const body = fs.readFileSync(target)
  // 关键：sw.js 与 index.html 必须每次都重新校验，否则手机上的旧 Service Worker
  // 会一直缓存旧页面（引用已被新构建删除的 JS hash）导致白屏。
  const mustRevalidate = target.endsWith('sw.js') || ext === '.html'
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': body.length,
    ...(mustRevalidate ? { 'Cache-Control': 'no-cache, no-store, must-revalidate' } : {}),
    ...corsHeaders(origin),
  })
  res.end(body)
}

// ---------- 路由 ----------

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
  const pathname = url.pathname

  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders(origin))
    res.end()
    return
  }

  try {
    if (pathname === '/api/health' && req.method === 'GET') {
      sendJson(res, 200, {
        ok: true,
        revision: state.revision,
        updatedAt: state.updatedAt,
        needsToken: true,
        counts: {
          exercises: state.data.exercises.length,
          plans: state.data.plans.length,
          workouts: state.data.workouts.length,
        },
      }, origin)
      return
    }

    // 诊断端点：用 ?token=xxx 校验令牌是否正确（仅 tailnet 内可用，便于手机排查）
    if (pathname === '/api/check' && req.method === 'GET') {
      const t = url.searchParams.get('token') || ''
      const got = Buffer.from(t)
      const want = Buffer.from(TOKEN)
      const match = got.length === want.length && crypto.timingSafeEqual(got, want)
      sendJson(res, 200, { ok: match, gotLength: got.length, wantLength: want.length }, origin)
      return
    }

    if (pathname.startsWith('/api/')) {
      if (!isAuthorized(req)) {
        sendJson(res, 401, { error: '令牌无效或缺失' }, origin)
        return
      }

      if (pathname === '/api/snapshot' && req.method === 'GET') {
        sendJson(res, 200, snapshot(), origin)
        return
      }

      if (pathname === '/api/sync' && req.method === 'POST') {
        const body = await readBody(req)
        if (!isValidPayload(body)) {
          sendJson(res, 400, { error: '同步数据格式无效' }, origin)
          return
        }
        if (Number.isFinite(body.baseRevision) && body.baseRevision !== state.revision) {
          sendJson(res, 409, { error: '服务器数据已更新，请重试', snapshot: snapshot() }, origin)
          return
        }
        sendJson(res, 200, commit(body.data, body.tombstones), origin)
        return
      }

      if (pathname === '/api/replace' && req.method === 'POST') {
        const body = await readBody(req)
        if (!isValidPayload(body)) {
          sendJson(res, 400, { error: '同步数据格式无效' }, origin)
          return
        }
        sendJson(res, 200, commit(body.data, body.tombstones), origin)
        return
      }

      sendJson(res, 404, { error: '未知接口' }, origin)
      return
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStatic(req, res, pathname, origin)
      return
    }

    res.writeHead(405, corsHeaders(origin))
    res.end('Method Not Allowed')
  } catch (error) {
    sendJson(res, 500, { error: error instanceof Error ? error.message : String(error) }, origin)
  }
})

server.listen(PORT, HOST, () => {
  console.log(`StrengthLog 同步服务已启动`)
  console.log(`  本机地址: http://${HOST}:${PORT}`)
  console.log(`  数据文件: ${DATA_FILE}`)
  console.log(`  访问令牌: ${TOKEN}`)
  console.log('  请妥善保存令牌，并在应用的「多设备同步」设置中填写。')
})
