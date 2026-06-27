async function post(url, body) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`)
  return data
}

async function del(url) {
  const res = await fetch(url, { method: 'DELETE' })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`)
  return data
}

export const api = {
  listSavePoints: () => fetch('/api/savepoints').then((r) => r.json()),
  compose: (instruction) => post('/api/prompt/compose', { instruction }),
  continue: (basePrompt, instruction) => post('/api/prompt/continue', { basePrompt, instruction }),
  // 이미지는 브라우저(3D)에서 렌더 → dataURL 을 서버에 보내 저장
  save: ({ imageDataUrl, prompt, settings, label }) => post('/api/savepoints', { imageDataUrl, prompt, settings, label }),
  remove: (id) => del(`/api/savepoints/${id}`),
}
