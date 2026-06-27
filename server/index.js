import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'
import { composePrompt, continuePrompt } from './llm.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
loadEnv(path.join(root, '.env'))

const PORT = process.env.PORT || 8787
// 저장 위치는 환경변수로 덮어쓸 수 있음(클라우드 영구 디스크 마운트 시 DATA_DIR 지정).
const DATA = process.env.DATA_DIR || path.join(root, 'data')
const IMAGES = path.join(DATA, 'images')
const SP_FILE = path.join(DATA, 'savepoints.json')
fs.mkdirSync(IMAGES, { recursive: true })

const app = express()
app.use(express.json({ limit: '8mb' })) // 렌더된 PNG dataURL 을 받으므로 넉넉히
app.use('/data', express.static(DATA))

// 1) 자연어 → 프롬프트 (LLM 또는 규칙 기반)
app.post('/api/prompt/compose', async (req, res) => {
  try {
    const { instruction } = req.body || {}
    if (!instruction?.trim()) return res.status(400).json({ error: 'instruction 이 비어 있습니다.' })
    res.json({ prompt: await composePrompt(instruction.trim()) })
  } catch (e) { fail(res, e) }
})

// 2) 저장된 프롬프트 + 자연어 수정 → 병합 프롬프트 (이어서 작업)
app.post('/api/prompt/continue', async (req, res) => {
  try {
    const { basePrompt, instruction } = req.body || {}
    if (!basePrompt || !instruction?.trim()) return res.status(400).json({ error: 'basePrompt 또는 instruction 이 비어 있습니다.' })
    res.json({ prompt: await continuePrompt(basePrompt, instruction.trim()) })
  } catch (e) { fail(res, e) }
})

// 3) 세이브 포인트 목록 (최근 → 과거)
app.get('/api/savepoints', (_req, res) => res.json({ savePoints: readSavePoints() }))

// 4) 브라우저에서 렌더한 이미지(dataURL) + 프롬프트 + 설정을 세이브 포인트로 저장
app.post('/api/savepoints', (req, res) => {
  try {
    const { imageDataUrl, prompt, settings, label } = req.body || {}
    if (!imageDataUrl || !prompt) return res.status(400).json({ error: 'imageDataUrl 과 prompt 가 필요합니다.' })
    const m = /^data:image\/png;base64,(.+)$/.exec(imageDataUrl)
    if (!m) return res.status(400).json({ error: 'imageDataUrl 형식이 올바르지 않습니다(png dataURL).' })
    const list = readSavePoints()
    const id = randomUUID()
    fs.writeFileSync(path.join(IMAGES, `${id}.png`), Buffer.from(m[1], 'base64'))
    const sp = { id, label: label || `Save point ${String.fromCharCode(65 + list.length)}`,
      url: `/data/images/${id}.png`, prompt, settings: settings || {}, savedAt: Date.now() }
    list.unshift(sp)
    fs.writeFileSync(SP_FILE, JSON.stringify(list, null, 2))
    res.json({ savePoint: sp })
  } catch (e) { fail(res, e) }
})

// 5) 세이브 포인트 삭제 (목록에서 제거 + 이미지 파일 삭제)
app.delete('/api/savepoints/:id', (req, res) => {
  try {
    const { id } = req.params
    const list = readSavePoints()
    const idx = list.findIndex((sp) => sp.id === id)
    if (idx === -1) return res.status(404).json({ error: '해당 세이브 포인트를 찾을 수 없습니다.' })
    const [removed] = list.splice(idx, 1)
    fs.writeFileSync(SP_FILE, JSON.stringify(list, null, 2))
    try { fs.rmSync(path.join(IMAGES, `${id}.png`)) } catch {}   // 이미지 파일은 없어도 무시
    res.json({ ok: true, removed })
  } catch (e) { fail(res, e) }
})

if (process.env.NODE_ENV === 'production') {
  const dist = path.join(root, 'dist')
  app.use(express.static(dist))
  app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')))
}

app.listen(PORT, () => {
  const llm = process.env.ANTHROPIC_API_KEY ? 'Anthropic LLM' : '규칙 기반(키 없음)'
  console.log(`\n  Save Point Studio · API  →  http://localhost:${PORT}`)
  console.log(`  이미지: 브라우저 3D 렌더(무료)   |   프롬프트: ${llm}`)
  console.log(`  웹: http://localhost:5173  (npm run dev 로 함께 실행됩니다)\n`)
})

function readSavePoints() { try { return JSON.parse(fs.readFileSync(SP_FILE, 'utf-8')) } catch { return [] } }
function fail(res, e) { console.error(e); res.status(500).json({ error: String(e.message || e) }) }
function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf-8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
