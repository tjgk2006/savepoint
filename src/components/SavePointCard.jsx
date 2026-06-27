import React from 'react'

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000)
  if (s < 60) return '방금'
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}분 전`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}시간 전`
  return `${Math.floor(h / 24)}일 전`
}

export default function SavePointCard({ sp, onClick, onDelete, compact }) {
  function handleDelete(e) {
    e.stopPropagation()   // 카드 클릭(이어서 작업) 이벤트와 분리
    onDelete?.(sp)
  }
  return (
    <button className={'sp-card' + (compact ? ' compact' : '')} onClick={onClick} title="여기서 이어서 작업하기">
      <span className="sp-thumb">
        <img src={sp.url} alt={sp.label} />
        <span className="sp-star" aria-hidden>★</span>
        {onDelete && (
          <span className="sp-del" role="button" tabIndex={0} aria-label="세이브 포인트 삭제"
            title="세이브 포인트 삭제" onClick={handleDelete}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleDelete(e) }}>×</span>
        )}
      </span>
      <span className="sp-meta">
        <span className="sp-name">{sp.label}</span>
        <span className="sp-when">{sp.savedAt ? timeAgo(sp.savedAt) : '저장됨'} · 프롬프트 포함</span>
      </span>
    </button>
  )
}
