import React, { useEffect, useRef, useState } from 'react'
import { api } from './api.js'
import ModelStage from './three/ModelStage.js'
import { DEFAULT_PARAMS, parseAttrs, mergeParams, toRender, colorKo, framingKo, poseKo } from './promptParams.js'
import SavePointCard from './components/SavePointCard.jsx'

let _mid = 0
const mid = () => ++_mid

export default function App() {
  const [savePoints, setSavePoints] = useState([])
  const [thread, setThread] = useState([])
  const [mode, setMode] = useState('compose')      // 'idle' | 'compose' | 'continue'
  const [baseParams, setBaseParams] = useState(DEFAULT_PARAMS)
  const [basePrompt, setBasePrompt] = useState(null)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState(null)
  const [showAll, setShowAll] = useState(false)
  const scroller = useRef(null)
  const inputRef = useRef(null)
  const stageHost = useRef(null)
  const stage = useRef(null)

  useEffect(() => {
    if (!stage.current && stageHost.current) stage.current = new ModelStage(stageHost.current)
    boot()
  }, [])
  useEffect(() => { scroller.current?.scrollTo({ top: 9e9, behavior: 'smooth' }) }, [thread, busy])

  async function boot() {
    const { savePoints: sps = [] } = await api.listSavePoints().catch(() => ({ savePoints: [] }))
    setSavePoints(sps); newChat(sps)
  }
  function flash(m) { setToast(m); clearTimeout(flash._t); flash._t = setTimeout(() => setToast(null), 2600) }
  const push = (m) => setThread((t) => [...t, { id: mid(), ...m }])
  const focusInput = () => setTimeout(() => inputRef.current?.focus(), 40)

  // ── 새 채팅 = 키스크린 ──────────────────────────────────────
  function newChat(sps = savePoints) {
    setShowAll(false); setBasePrompt(null); setBaseParams(DEFAULT_PARAMS); setInput('')
    if (sps.length) {
      setMode('idle')
      setThread([
        { id: mid(), role: 'user', kind: 'text', text: '이미지 생성 작업하고 싶어' },
        { id: mid(), role: 'system', kind: 'proposal' },
      ])
    } else {
      setMode('compose')
      setThread([{ id: mid(), role: 'system', kind: 'text',
        text: '아직 저장된 세이브 포인트가 없어요. 만들고 싶은 이미지를 말로 알려주시면 첫 컷을 만들어 드릴게요. (예: “흰 셔츠 입은 모델, 정면”)' }])
      focusInput()
    }
  }

  function loadSavePoint(sp) {
    push({ role: 'user', kind: 'text', text: `${sp.label}부터 이어서 작업할게` })
    push({ role: 'system', kind: 'restored', sp })
    setBaseParams(sp.settings?.params || DEFAULT_PARAMS); setBasePrompt(sp.prompt)
    setMode('continue'); flash(`${sp.label} 복원 — 프롬프트·설정까지 불러왔어요`); focusInput()
  }
  function startFresh() {
    push({ role: 'system', kind: 'text', text: '좋아요. 어떤 이미지를 만들까요? 원하는 모습을 말로 알려주세요.' })
    setMode('compose'); setBasePrompt(null); setBaseParams(DEFAULT_PARAMS); focusInput()
  }

  // ── 입력 제출: LLM 으로 프롬프트 → 3D 렌더 → 스냅샷 ─────────
  async function submit() {
    const text = input.trim()
    if (!text || busy) return
    push({ role: 'user', kind: 'text', text }); setInput(''); setBusy(true)
    try {
      const continued = mode === 'continue' && basePrompt
      const base = continued ? baseParams : DEFAULT_PARAMS
      const { prompt } = continued ? await api.continue(basePrompt, text) : await api.compose(text)
      const attrs = parseAttrs(prompt, base)
      // 프레이밍·포즈는 사용자가 말로 언급했을 때만 반영(없으면 base 유지). 규칙기반 프롬프트엔
      // 한국어 "클로즈업"·회전("반대로 돌려")이 안 실리므로 원문에서 직접 파싱한다.
      // 특히 "반대로/돌려"는 현재 pose 기준 거울 처리가 필요해 base 를 넘긴다.
      const textAttrs = parseAttrs(text, base)
      attrs.framing = textAttrs.framing
      attrs.pose = textAttrs.pose
      const params = mergeParams(base, attrs)
      stage.current.render(toRender(params))
      const url = stage.current.snapshot()
      const caption = continued ? changeCaption(baseParams, params) : '요청하신 이미지를 만들었어요. 마음에 드시면 저장하세요.'
      push({ role: 'system', kind: 'image', gen: { url, prompt, params }, caption })
      setBaseParams(params); setBasePrompt(prompt); setMode('continue')
    } catch (e) {
      push({ role: 'system', kind: 'error', text: String(e.message || e) })
    } finally { setBusy(false); focusInput() }
  }

  async function saveGen(gen) {
    try {
      const { savePoint } = await api.save({ imageDataUrl: gen.url, prompt: gen.prompt, settings: { params: gen.params } })
      setSavePoints((s) => [savePoint, ...s])
      push({ role: 'system', kind: 'saved', sp: savePoint })
      flash(`⭐ ${savePoint.label} 저장 — 새 채팅에서 다시 불러올 수 있어요`)
    } catch (e) { push({ role: 'system', kind: 'error', text: String(e.message || e) }) }
  }

  async function deleteSavePoint(sp) {
    const prev = savePoints
    setSavePoints((s) => s.filter((x) => x.id !== sp.id))   // 낙관적 제거
    try {
      await api.remove(sp.id)
      flash(`${sp.label} 삭제됨`)
    } catch (e) {
      setSavePoints(prev)                                   // 실패 시 복구
      flash(`삭제 실패 — ${String(e.message || e)}`)
    }
  }

  const recent = savePoints.slice(0, 3)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand"><span className="mark">Save Point Studio</span><span className="kicker">KEY SCREEN</span></div>
        <h1 className="thesis">세이브 포인트 <em>프로토타입</em></h1>
        <button className="newchat" onClick={() => newChat()}>＋ 새 채팅</button>
      </header>

      <main className="thread" ref={scroller}>
        {thread.map((m) => (
          <Bubble key={m.id} m={m}>
            {m.kind === 'proposal' && (
              <Proposal recent={recent} all={savePoints} showAll={showAll}
                onToggle={() => setShowAll((v) => !v)} onPick={loadSavePoint} onFresh={startFresh} onDelete={deleteSavePoint} />
            )}
            {m.kind === 'restored' && <Restored sp={m.sp} />}
            {m.kind === 'image' && <ImageResult gen={m.gen} caption={m.caption} onSave={() => saveGen(m.gen)} />}
            {m.kind === 'saved' && <SavedNote sp={m.sp} onNew={() => newChat()} />}
          </Bubble>
        ))}
        {busy && <Bubble m={{ role: 'system' }}><Busy /></Bubble>}
      </main>

      {mode !== 'idle' && (
        <footer className="composer">
          <input ref={inputRef} value={input} disabled={busy}
            onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder={mode === 'continue'
              ? '말로 이어서 수정 (예: 셔츠를 네이비로, 구도는 그대로)'
              : '만들고 싶은 이미지를 말로 (예: 베이지 셔츠, 측면, 긴 머리)'} />
          <button className="send" onClick={submit} disabled={busy || !input.trim()}>
            {mode === 'continue' ? '이어서 만들기' : '만들기'}
          </button>
        </footer>
      )}

      {toast && <div className="toast">{toast}</div>}
      <div className="stage-host" ref={stageHost} aria-hidden />
    </div>
  )
}

function changeCaption(base, next) {
  const parts = []
  if (next.color !== base.color) parts.push(`셔츠 색을 ${colorKo(next.color)}로`)
  if (next.hairLong !== base.hairLong) parts.push(`머리 길이를 ${next.hairLong ? '길게' : '짧게'}`)
  if (next.pose !== base.pose) parts.push(`구도를 ${poseKo(next.pose)}으로`)
  if (next.framing !== base.framing) parts.push(`프레이밍을 ${framingKo(next.framing)}으로`)
  if (!parts.length) return '요청대로 이어서 만들었어요. 다시 헤맬 필요 없었죠.'
  return `구도·구성은 그대로 두고 ${parts.join(', ')} 바꿨어요. 다시 헤맬 필요 없었죠.`
}

function Proposal({ recent, all, showAll, onToggle, onPick, onFresh, onDelete }) {
  return (
    <div className="proposal">
      <p className="prop-lead">이전 이미지 생성 작업에서 저장된 세이브 포인트가 있어요. <b>이어서 작업하시겠어요?</b></p>
      <div className="prop-card">
        <div className="prop-card-head">
          <span className="prop-title">세이브 포인트부터 이어서 작업하기</span>
          <span className="prop-sub">이미지뿐 아니라 생성에 쓴 <b>프롬프트까지 복원</b>돼서, 0이 아니라 그 지점에서 바로 이어 만들어요.</span>
        </div>
        <div className="sp-row">{recent.map((sp) => <SavePointCard key={sp.id} sp={sp} onClick={() => onPick(sp)} onDelete={() => onDelete(sp)} />)}</div>
        {all.length > 3 && <button className="more" onClick={onToggle}>{showAll ? '접기 ⌃' : `더보기 (${all.length}개 전체) ⌄`}</button>}
        {showAll && <div className="sp-grid">{all.map((sp) => <SavePointCard key={sp.id} sp={sp} onClick={() => onPick(sp)} onDelete={() => onDelete(sp)} compact />)}</div>}
      </div>
      <button className="fresh" onClick={onFresh}>또는 처음부터 새로 만들기</button>
    </div>
  )
}
function Restored({ sp }) {
  return (
    <div className="restored">
      <div className="rest-img"><img src={sp.url} alt={sp.label} /></div>
      <p className="rest-note">✓ <b>{sp.label}</b> 복원됨 — 같은 조건에서 이어 만들 수 있어요. 아래에 <b>말로</b> 수정 지시를 적어보세요.</p>
    </div>
  )
}
function ImageResult({ gen, caption, onSave }) {
  return (
    <div className="result">
      {caption && <p className="res-cap">{caption}</p>}
      <div className="res-img"><img src={gen.url} alt="" /></div>
      <details className="res-prompt"><summary>사용된 프롬프트 보기</summary><p>{gen.prompt}</p></details>
      <div className="res-actions">
        <button className="btn primary" onClick={onSave}>⭐ 세이브 포인트로 저장</button>
        <span className="hint">더 다듬으려면 아래에 이어서 적어요</span>
      </div>
    </div>
  )
}
function SavedNote({ sp, onNew }) {
  return (
    <div className="saved">
      <div className="saved-row"><img src={sp.url} alt="" /><div>✓ <b>{sp.label}</b> 저장됨 — 이미지 + 프롬프트 + 설정이 통째로 보관돼요.</div></div>
      <button className="btn ghost" onClick={onNew}>＋ 새 채팅 — 다시 제안받기</button>
    </div>
  )
}
function Busy() {
  return (
    <div className="busy"><span className="dot" /><span className="dot" /><span className="dot" /><span className="busy-label">설정 정리 중…</span></div>
  )
}
function Bubble({ m, children }) {
  const sys = m.role !== 'user'
  return (
    <div className={'row ' + (sys ? 'sys' : 'me')}>
      {sys && <span className="who">AI</span>}
      <div className="bubble">
        {m.kind === 'text' && <p className="txt">{m.text}</p>}
        {m.kind === 'error' && <p className="txt err">⚠ {m.text}</p>}
        {children}
      </div>
    </div>
  )
}
