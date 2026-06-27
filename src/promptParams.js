// 프롬프트 텍스트(LLM 또는 규칙 기반 출력) → 3D 렌더 파라미터.
// "이어서 작업"의 핵심: EDIT 가 언급 안 한 속성은 base 를 그대로 유지(merge).

const PALETTE = [
  { key: 'white',  ko: '화이트', hex: 0xEFEDE6, en: ['white', '흰', '하얀', '화이트'] },
  { key: 'navy',   ko: '네이비', hex: 0x39435E, en: ['navy', '네이비', '남색'] },
  { key: 'blue',   ko: '블루',   hex: 0x3F6FD1, en: ['blue', '파란', '파랑', '블루'] },
  { key: 'black',  ko: '블랙',   hex: 0x2C2C30, en: ['black', '검정', '블랙', '까만'] },
  { key: 'red',    ko: '레드',   hex: 0xB94A3B, en: ['red', 'brick', '빨간', '빨강', '레드', '브릭'] },
  { key: 'beige',  ko: '베이지', hex: 0xCBB48E, en: ['beige', 'cream', 'tan', '베이지', '크림'] },
  { key: 'green',  ko: '그린',   hex: 0x4E7D5E, en: ['green', '초록', '녹색', '그린'] },
  { key: 'olive',  ko: '올리브', hex: 0x6B6B45, en: ['olive', 'khaki', '올리브', '카키'] },
  { key: 'gray',   ko: '그레이', hex: 0x9A9AA0, en: ['gray', 'grey', '회색', '그레이'] },
  { key: 'pink',   ko: '핑크',   hex: 0xDDA0AE, en: ['pink', '분홍', '핑크'] },
  { key: 'brown',  ko: '브라운', hex: 0x7A5230, en: ['brown', '갈색', '브라운'] },
  { key: 'mustard',ko: '머스타드', hex: 0xD2A53C, en: ['mustard', 'yellow', '노란', '노랑', '머스타드'] },
]
// 포즈를 좌우 짝으로 정리: 정면 / 왼쪽·오른쪽 측면 / 왼쪽·오른쪽 3/4.
// y 음수 = 왼쪽으로 돌아봄, y 양수 = 오른쪽으로 돌아봄.
const POSES = {
  front:     { y:  0.0,  e: 0.05 },
  leftSide:  { y: -0.95, e: 0.03 },
  rightSide: { y:  0.95, e: 0.03 },
  left34:    { y: -0.5,  e: 0.04 },
  right34:   { y:  0.6,  e: 0.0  },
}
// 좌우 거울 짝 — "반대로/돌려" 가 현재 pose 를 여기로 뒤집는다.
const MIRROR = { front: 'front', leftSide: 'rightSide', rightSide: 'leftSide', left34: 'right34', right34: 'left34' }
// 예전 저장본 호환(left/right/side → 새 키)
const POSE_ALIAS = { left: 'left34', right: 'right34', side: 'leftSide' }
const normPose = (key) => POSE_ALIAS[key] || key || 'front'

// 프레이밍(카메라 거리) — closeup(얼굴 중심) / bust(상반신) / full(전신)
const FRAMINGS = ['closeup', 'bust', 'full']

export const DEFAULT_PARAMS = { color: 'white', hairLong: false, pose: 'front', framing: 'full' }

function findColor(t) {
  const s = t.toLowerCase()
  for (const c of PALETTE) if (c.en.some((w) => s.includes(w.toLowerCase()))) return c.key
  return null
}
function findHair(t) {
  const s = t.toLowerCase()
  if (/long hair|긴 ?머리|머리.*길/.test(s)) return true
  if (/short hair|짧은 ?머리|머리.*짧/.test(s)) return false
  return null
}
// 포즈 파싱: 절대 지정(방향+종류)과 상대 반전("반대로/돌려/flip")을 모두 처리.
// 상대 반전은 현재 pose(basePose)를 거울 짝으로 뒤집으므로 base 가 필요하다.
function findPose(t, basePose) {
  const s = t.toLowerCase()
  const wantsFlip = /반대|뒤집|돌려|돌아|flip|mirror|opposite|other ?way/.test(s)
  const left  = /왼쪽|좌측|왼편|\bleft\b/.test(s)
  const right = /오른쪽|우측|오른편|\bright\b/.test(s)
  const isSide  = /측면|옆모습|옆|profile|\bside\b/.test(s)
  const isThreeQ = /three[- ]?quarter|3\/4|3분의|비스듬|반측면/.test(s)
  const isFront = /정면|앞모습|front|facing forward/.test(s)

  // 1) 방향이 명시되면 절대 지정 (왼쪽/오른쪽 + 측면/3·4)
  if (left || right) {
    const dir = right && !left ? 'right' : 'left'   // 둘 다면 왼쪽 우선(드문 케이스)
    if (isThreeQ) return dir === 'right' ? 'right34' : 'left34'
    if (isSide)   return dir === 'right' ? 'rightSide' : 'leftSide'
    if (isFront)  return 'front'
    // 종류 불명이면 측면으로 해석 ("오른쪽으로 돌려" → 오른쪽 측면)
    return dir === 'right' ? 'rightSide' : 'leftSide'
  }
  // 2) 방향 없이 "반대로/돌려/flip" → 현재 pose 의 좌우를 뒤집음(상대 동작)
  if (wantsFlip) return MIRROR[normPose(basePose)] || normPose(basePose)
  // 3) 방향 없는 종류 지정 (기본 왼쪽 계열)
  if (isThreeQ) return 'left34'
  if (isSide)   return 'leftSide'
  if (isFront)  return 'front'
  return null
}
function findFraming(t) {
  const s = t.toLowerCase()
  // "반측면" 의 "반신" 오인 방지를 위해 close-up → bust → full 순으로 검사
  if (/close[- ]?up|closeup|클로즈업|얼굴 ?중심|얼굴샷|face ?shot/.test(s)) return 'closeup'
  if (/bust|상반신|반신|upper ?body|waist[- ]?up/.test(s)) return 'bust'
  if (/full[- ]?body|fullbody|전신|whole ?body|head[- ]?to[- ]?toe/.test(s)) return 'full'
  return null
}

// 한 텍스트에서 "언급된" 속성만 뽑음(없으면 키 생략).
// base 는 "반대로/돌려" 같은 상대적 회전을 현재 pose 기준으로 풀기 위해 받는다.
export function parseAttrs(text, base = DEFAULT_PARAMS) {
  const out = {}
  const c = findColor(text); if (c) out.color = c
  const h = findHair(text); if (h !== null) out.hairLong = h
  const p = findPose(text, base?.pose); if (p) out.pose = p
  const f = findFraming(text); if (f) out.framing = f
  return out
}

// base 위에 새 속성만 덮음 → 구도/색/프레이밍 등 안 바뀐 건 유지
export function mergeParams(base, attrs) {
  return {
    color: attrs.color ?? base.color,
    hairLong: attrs.hairLong ?? base.hairLong,
    pose: attrs.pose ?? base.pose,
    framing: attrs.framing ?? base.framing ?? 'full',
  }
}

export function colorKo(key) { return (PALETTE.find((c) => c.key === key) || PALETTE[0]).ko }

export function framingKo(key) {
  return ({ closeup: '클로즈업(얼굴 중심)', bust: '상반신', full: '전신' })[key] || '전신'
}

export function poseKo(key) {
  return ({ front: '정면', leftSide: '왼쪽 측면', rightSide: '오른쪽 측면', left34: '왼쪽 3/4', right34: '오른쪽 3/4' })[normPose(key)] || '정면'
}

// 렌더용으로 변환
export function toRender(params) {
  const c = PALETTE.find((x) => x.key === params.color) || PALETTE[0]
  const framing = FRAMINGS.includes(params.framing) ? params.framing : 'full'
  return { shirt: c.hex, hairLong: !!params.hairLong, pose: POSES[normPose(params.pose)] || POSES.front, framing }
}
