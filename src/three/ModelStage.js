import * as THREE from 'three'

// v6 의 3D 피규어를 그대로 가져온 스테이지.
// render(params) 로 셔츠색·머리길이·구도를 적용해 한 장 렌더하고, snapshot() 으로 PNG dataURL 을 뽑습니다.
const W = 600, H = 720
const CAM_R0 = 10.3, CAM_TY = 2.3

// 프레이밍별 카메라 거리(r)와 바라보는 높이(ty)
//  - full   : 전신 (기존 기본값)
//  - bust   : 상반신 — 더 가까이, 가슴 위쪽을 봄
//  - closeup: 얼굴 중심 — 가장 가까이, 머리(≈y3.85)를 봄
const FRAMING_CAM = {
  full:    { r: CAM_R0, ty: CAM_TY },
  bust:    { r: 6.6,    ty: 3.0 },
  closeup: { r: 3.9,    ty: 3.8 },
}

export default class ModelStage {
  constructor(container) {
    const canvas = document.createElement('canvas')
    container.appendChild(canvas)
    this.canvas = canvas

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setSize(W, H, false)

    this.scene = new THREE.Scene()
    this.scene.background = backdrop()

    this.camera = new THREE.PerspectiveCamera(36, W / H, 0.1, 100)

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xD8CFBE, 1.0))
    const key = new THREE.DirectionalLight(0xfff4e6, 0.85); key.position.set(-3, 6, 6); this.scene.add(key)
    const fill = new THREE.DirectionalLight(0xdfe7ee, 0.45); fill.position.set(4, 2, 3); this.scene.add(fill)

    const tt = new THREE.Mesh(
      new THREE.CylinderGeometry(1.45, 1.5, 0.18, 48),
      new THREE.MeshStandardMaterial({ color: 0xDAD3C5, roughness: 0.9 })
    )
    tt.position.y = -0.09; this.scene.add(tt)
    this.scene.add(shadowPlane())

    this.figure = this.makeFigure()
    this.scene.add(this.figure)
  }

  makeFigure() {
    const g = new THREE.Group()
    const skin = new THREE.MeshStandardMaterial({ color: 0xE7B58E, roughness: 0.85 })
    this.shirtMat = new THREE.MeshStandardMaterial({ color: 0xEFEDE6, roughness: 0.7 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x38434B, roughness: 0.8 })
    const hair = new THREE.MeshStandardMaterial({ color: 0x2E2722, roughness: 0.75 })
    const eyeM = new THREE.MeshStandardMaterial({ color: 0x221C18, roughness: 0.5 })
    const cyl = (rt, rb, h, m, y) => { const e = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 40), m); e.position.y = y; return e }

    const lL = cyl(0.13, 0.12, 1.1, skin, 0.55); lL.position.x = -0.18
    const lR = cyl(0.13, 0.12, 1.1, skin, 0.55); lR.position.x = 0.18
    const skirt = cyl(0.46, 0.7, 0.95, dark, 1.47)
    const torso = cyl(0.52, 0.46, 1.3, this.shirtMat, 2.55)
    const aL = cyl(0.11, 0.1, 1.2, skin, 2.5); aL.position.x = -0.62; aL.rotation.z = 0.06
    const aR = cyl(0.11, 0.1, 1.2, skin, 2.5); aR.position.x = 0.62; aR.rotation.z = -0.06
    const neck = cyl(0.15, 0.15, 0.25, skin, 3.32)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 40, 40), skin); head.position.y = 3.85
    const hcap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 36, 36), hair); hcap.position.set(0, 3.95, -0.07); hcap.scale.set(1, 0.92, 1)
    this.hairLongMesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 28, 28), hair)
    this.hairLongMesh.position.set(0, 3.25, -0.2); this.hairLongMesh.scale.set(1.0, 1.8, 0.7); this.hairLongMesh.visible = false
    const eL = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 16), eyeM); eL.position.set(-0.15, 3.9, 0.44)
    const eR = new THREE.Mesh(new THREE.SphereGeometry(0.058, 16, 16), eyeM); eR.position.set(0.15, 3.9, 0.44)
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), skin); nose.position.set(0, 3.78, 0.49)
    ;[lL, lR, skirt, torso, aL, aR, neck, this.hairLongMesh, head, hcap, eL, eR, nose].forEach((m) => g.add(m))
    return g
  }

  // params: { shirt: hex number/string, hairLong: bool, pose: {y, e}, framing: 'closeup'|'bust'|'full' }
  render(params) {
    if (params.shirt != null) this.shirtMat.color.set(params.shirt)
    this.hairLongMesh.visible = !!params.hairLong
    const pose = params.pose || { y: 0, e: 0.05 }
    this.figure.rotation.y = pose.y
    const cam = FRAMING_CAM[params.framing] || FRAMING_CAM.full   // 프레이밍 → 카메라 거리/높이
    this.camera.position.set(0, cam.ty + cam.r * Math.sin(pose.e), cam.r * Math.cos(pose.e))
    this.camera.lookAt(0, cam.ty, 0)
    this.renderer.render(this.scene, this.camera)
  }

  snapshot() { return this.canvas.toDataURL('image/png') }
}

function backdrop() {
  const c = document.createElement('canvas'); c.width = 16; c.height = 256
  const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 256)
  g.addColorStop(0, '#EFEBE2'); g.addColorStop(0.62, '#E6E1D6'); g.addColorStop(1, '#D6CFC2')
  x.fillStyle = g; x.fillRect(0, 0, 16, 256)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t
}

function shadowPlane() {
  const c = document.createElement('canvas'); c.width = c.height = 256
  const x = c.getContext('2d')
  const gr = x.createRadialGradient(128, 128, 8, 128, 128, 124)
  gr.addColorStop(0, 'rgba(40,30,20,.28)'); gr.addColorStop(1, 'rgba(40,30,20,0)')
  x.fillStyle = gr; x.fillRect(0, 0, 256, 256)
  const p = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 2.4),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })
  )
  p.rotation.x = -Math.PI / 2; p.position.y = 0.04; return p
}
