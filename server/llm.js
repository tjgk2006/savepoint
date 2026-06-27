// ─────────────────────────────────────────────────────────────
//  LLM (Anthropic) 헬퍼  + 키 없을 때의 규칙 기반 대체
//   1) composePrompt: 자연어 요청 → 이미지 프롬프트
//   2) continuePrompt: 저장된 프롬프트 + 자연어 수정 → 병합 프롬프트 (이어서 작업)
//
//  ANTHROPIC_API_KEY 가 있으면 진짜 LLM, 없으면 규칙 기반으로 동작합니다.
//  → 키 0개로도 앱이 돌아갑니다. 키를 넣으면 자연어 이해가 더 똑똑해집니다.
// ─────────────────────────────────────────────────────────────

const KEY = process.env.ANTHROPIC_API_KEY || ''
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6'

export async function composePrompt(instruction) {
  if (!KEY) return ruleCompose(instruction)
  return callClaude({ system: COMPOSE_SYSTEM, user: instruction })
}
export async function continuePrompt(basePrompt, editInstruction) {
  if (!KEY) return ruleContinue(basePrompt, editInstruction)
  return callClaude({ system: CONTINUE_SYSTEM, user: `BASE:\n${basePrompt}\n\nEDIT:\n${editInstruction}` })
}

// ── 진짜 LLM ────────────────────────────────────────────────
async function callClaude({ system, user, maxTokens = 700 }) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }),
  })
  if (!res.ok) throw new Error(`Anthropic 오류 ${res.status}: ${await res.text()}`)
  const data = await res.json()
  return (data.content || []).map((b) => (b.type === 'text' ? b.text : '')).join('').trim()
}
const COMPOSE_SYSTEM = `너는 이미지 생성 도구의 프롬프트 작성기다.
사용자의 한국어 요청을 받아, 이미지 생성 모델에 바로 넣을 영어 프롬프트 한 단락을 만든다.
의상 색, 프레이밍(close-up / bust / full body), 머리 길이(long/short hair), 조명, 배경을 명시한다.
설명·머리말 없이 프롬프트 본문만 출력한다.`
const CONTINUE_SYSTEM = `너는 이미지 생성 프롬프트를 "이어서 수정"하는 편집기다.
기존 프롬프트(BASE)와 한국어 수정 지시(EDIT)를 받아, EDIT 가 가리킨 부분만 바꾸고 나머지(특히 구도·조명)는 보존한다.
설명·머리말 없이 수정된 영어 프롬프트 본문만 출력한다.`

// ── 규칙 기반 대체 (키 없을 때) ─────────────────────────────
// 한국어/영어 키워드에서 속성을 뽑아 영어 프롬프트로 조립합니다.
// EDIT 가 언급 안 한 속성은 BASE 값을 그대로 유지 → "구도는 그대로"가 코드로 보장됩니다.
const COLOR_KO = {
  '흰':'white','하얀':'white','화이트':'white','검정':'black','블랙':'black','까만':'black',
  '파란':'blue','파랑':'blue','블루':'blue','남색':'navy','네이비':'navy','빨간':'red','빨강':'red','레드':'red',
  '베이지':'beige','크림':'cream','초록':'green','녹색':'green','그린':'green','회색':'gray','그레이':'gray',
  '분홍':'pink','핑크':'pink','갈색':'brown','브라운':'brown','노란':'yellow','노랑':'yellow','옐로':'yellow',
  '보라':'purple','퍼플':'purple','주황':'orange','오렌지':'orange','카키':'khaki','민트':'mint',
}
const COLOR_EN = ['white','black','blue','navy','red','beige','cream','green','gray','grey','pink','brown','yellow','purple','orange','khaki','mint','tan']
function pickColor(t) {
  const s = t.toLowerCase()
  for (const [ko, en] of Object.entries(COLOR_KO)) if (t.includes(ko)) return en
  for (const en of COLOR_EN) if (s.includes(en)) return en
  return null
}
function pickFraming(t) {
  const s = t.toLowerCase()
  // close-up → bust → full 순. 프런트의 findFraming 이 알아듣는 영어 표현으로 출력한다.
  if (/클로즈업|얼굴 ?중심|얼굴샷|close[- ]?up|head[- ]?shot|face ?shot/.test(s)) return 'close-up portrait'
  if (/상반신|반신|bust|portrait|waist[- ]?up/.test(s)) return 'bust'
  if (/전신|full[- ]?(body|length)|whole body/.test(s)) return 'full body'
  if (/측면|옆모습|옆|profile|side/.test(s)) return 'three-quarter, profile'
  return null
}
function pickHair(t) {
  const s = t.toLowerCase()
  if (/긴 ?머리|머리.*길|long hair/.test(s)) return 'long hair'
  if (/짧은 ?머리|머리.*짧|short hair/.test(s)) return 'short hair'
  return null
}
function attrsOf(t) { return { color: pickColor(t), framing: pickFraming(t), hair: pickHair(t) } }
function build({ color, framing, hair }) {
  return `Studio fashion photo of a model wearing a ${color || 'white'} top, ` +
    `${framing || 'three-quarter framing'}, ${hair || 'medium-length hair'}, ` +
    `soft seamless studio backdrop, even diffused lighting, clean lookbook style.`
}
function ruleCompose(instruction) { return build(attrsOf(instruction || '')) }
function ruleContinue(base, edit) {
  const b = attrsOf(base || ''), e = attrsOf(edit || '')
  return build({ color: e.color || b.color, framing: e.framing || b.framing, hair: e.hair || b.hair })
}
