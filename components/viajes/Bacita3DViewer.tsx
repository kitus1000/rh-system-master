'use client'

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export type Bacita3DMood = 'idle' | 'saludo' | 'pensando' | 'hablando'

interface Bacita3DViewerProps {
  mood: Bacita3DMood
  className?: string
  closeup?: boolean
  onLoadSuccess?: () => void
  onLoadError?: (reason?: string) => void
}

type BoneState = {
  bone: any
  restLocalQ: any
  restWorldQ: any
  parentRestWorldQInv: any
}

const ANIM_BONES = [
  'Hips',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
] as const

export default function Bacita3DViewer({
  mood,
  className = '',
  closeup = false,
  onLoadSuccess,
  onLoadError,
}: Bacita3DViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const moodRef = useRef<Bacita3DMood>(mood)
  const pointerRef = useRef({ x: 0, y: 0 })
  const onLoadSuccessRef = useRef(onLoadSuccess)
  const onLoadErrorRef = useRef(onLoadError)

  useEffect(() => {
    moodRef.current = mood
  }, [mood])

  useEffect(() => {
    onLoadSuccessRef.current = onLoadSuccess
    onLoadErrorRef.current = onLoadError
  }, [onLoadSuccess, onLoadError])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    let disposed = false
    let rafId = 0

    let renderer: any
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch (e: any) {
      onLoadErrorRef.current?.(e?.message || 'WebGL unavailable')
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.88
    renderer.setClearColor(0x000000, 0)

    const width = Math.max(container.clientWidth, 120)
    const height = Math.max(container.clientHeight, 120)
    renderer.setSize(width, height)
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    container.innerHTML = ''
    container.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = envTex
    scene.environmentIntensity = 0.45

    // Camera framed cleanly on full-body free-standing Bacita with room for waving hand
    const camera = new THREE.PerspectiveCamera(closeup ? 28 : 28, width / height, 0.05, 50)
    if (closeup) {
      camera.position.set(0, 0.72, 1.08)
      camera.lookAt(0, 0.70, 0)
    } else {
      camera.position.set(0, 0.56, 2.38)
      camera.lookAt(0, 0.49, 0)
    }

    // Balanced cinematic lighting (rich colors, no blown-out highlights on shirt/logo)
    const hemi = new THREE.HemisphereLight(0xfff8f0, 0x1e293b, 0.55)
    scene.add(hemi)
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.15)
    keyLight.position.set(1.6, 2.2, 2.4)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.48)
    fillLight.position.set(-1.8, 1.1, 1.6)
    scene.add(fillLight)
    const rimLight = new THREE.DirectionalLight(0xffedd5, 0.55)
    rimLight.position.set(0, 1.9, -2.0)
    scene.add(rimLight)

    // Subtle soft ground shadow ellipse so she looks grounded on the screen
    const shadowCanvas = document.createElement('canvas')
    shadowCanvas.width = 128
    shadowCanvas.height = 128
    const sCtx = shadowCanvas.getContext('2d')
    if (sCtx) {
      const grad = sCtx.createRadialGradient(64, 64, 6, 64, 64, 58)
      grad.addColorStop(0, 'rgba(0,0,0,0.42)')
      grad.addColorStop(0.55, 'rgba(0,0,0,0.18)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      sCtx.fillStyle = grad
      sCtx.fillRect(0, 0, 128, 128)
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas)
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.34),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    )
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.set(0, 0.002, 0)
    scene.add(shadowPlane)

    const rootGroup = new THREE.Group()
    scene.add(rootGroup)

    const boneMap: Record<string, BoneState> = {}
    const currentQuats: Record<string, any> = {}
    let mixer: any = null
    let embeddedActions: Record<string, any> = {}
    let activeEmbeddedName = ''

    const tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ')
    const tmpDeltaWorldQ = new THREE.Quaternion()
    const tmpTargetWorldQ = new THREE.Quaternion()
    const tmpTargetLocalQ = new THREE.Quaternion()

    const applyGoal = (name: string, rx: number, ry: number, rz: number, blend: number) => {
      const state = boneMap[name]
      if (!state) return
      tmpEuler.set(rx, ry, rz, 'XYZ')
      tmpDeltaWorldQ.setFromEuler(tmpEuler)
      tmpTargetWorldQ.copy(tmpDeltaWorldQ).multiply(state.restWorldQ)
      tmpTargetLocalQ.copy(state.parentRestWorldQInv).multiply(tmpTargetWorldQ)

      if (!currentQuats[name]) {
        currentQuats[name] = state.restLocalQ.clone()
      }
      currentQuats[name].slerp(tmpTargetLocalQ, blend)
      state.bone.quaternion.copy(currentQuats[name])
    }

    const loader = new GLTFLoader()
    loader.load(
      '/bacita/bacita.glb?v=2',
      (gltf: any) => {
        if (disposed) return
        const model = gltf.scene

        const box = new THREE.Box3().setFromObject(model)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)

        const scale = size.y > 0 ? 1.0 / size.y : 1
        model.scale.setScalar(scale)
        model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)

        model.traverse((obj: any) => {
          if (obj.isMesh && obj.material) {
            obj.frustumCulled = false
            if (obj.material.map) {
              obj.material.map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4)
            }
          }
        })

        rootGroup.add(model)
        rootGroup.updateMatrixWorld(true)

        // Ensure Bacita faces the camera (+Z)
        let leftArmNode: any = null
        let rightArmNode: any = null
        model.traverse((obj: any) => {
          const clean = String(obj.name || '').replace(/[:_\s]/g, '')
          if (clean.endsWith('LeftArm')) leftArmNode = obj
          if (clean.endsWith('RightArm')) rightArmNode = obj
        })
        if (leftArmNode && rightArmNode) {
          const lp = new THREE.Vector3()
          const rp = new THREE.Vector3()
          leftArmNode.getWorldPosition(lp)
          rightArmNode.getWorldPosition(rp)
          if (lp.x < rp.x) {
            rootGroup.rotation.y = Math.PI
            rootGroup.updateMatrixWorld(true)
          }
        }

        // Capture rest quaternions (NOTE: Three.js GLTFLoader strips ':' from 'mixamorig:Bone'!)
        model.traverse((obj: any) => {
          const clean = String(obj.name || '').replace(/[:_\s]/g, '')
          for (const boneKey of ANIM_BONES) {
            if (clean === `mixamorig${boneKey}` || clean === boneKey) {
              const restWorldQ = new THREE.Quaternion()
              obj.getWorldQuaternion(restWorldQ)
              const parentWorldQ = new THREE.Quaternion()
              if (obj.parent) {
                obj.parent.getWorldQuaternion(parentWorldQ)
              }
              boneMap[boneKey] = {
                bone: obj,
                restLocalQ: obj.quaternion.clone(),
                restWorldQ,
                parentRestWorldQInv: parentWorldQ.clone().invert(),
              }
              currentQuats[boneKey] = obj.quaternion.clone()
            }
          }
        })

        if (gltf.animations && gltf.animations.length > 0) {
          mixer = new THREE.AnimationMixer(model)
          for (const clip of gltf.animations) {
            embeddedActions[clip.name.toLowerCase()] = mixer.clipAction(clip)
          }
          const first = Object.keys(embeddedActions)[0]
          if (first) {
            embeddedActions[first].play()
            activeEmbeddedName = first
          }
        }

        onLoadSuccessRef.current?.()
      },
      undefined,
      (err: any) => {
        const msg = err?.message || String(err)
        console.warn('Error loading Bacita 3D GLB:', msg)
        if (!disposed) onLoadErrorRef.current?.(msg)
      }
    )

    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1
      pointerRef.current.x = Math.max(-1, Math.min(1, nx))
      pointerRef.current.y = Math.max(-1, Math.min(1, ny))
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    const resizeObserver = new ResizeObserver(() => {
      if (!container || disposed) return
      const w = Math.max(container.clientWidth, 100)
      const h = Math.max(container.clientHeight, 100)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    })
    resizeObserver.observe(container)

    let lastTime = performance.now()
    let elapsed = 0

    const animate = (now: number) => {
      if (disposed) return
      rafId = requestAnimationFrame(animate)

      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now
      elapsed += dt

      const m = moodRef.current
      const blend = 1 - Math.exp(-7.0 * dt)

      // Subtle breathing bob
      rootGroup.position.y = Math.sin(elapsed * 2.2) * 0.008

      if (mixer && Object.keys(embeddedActions).length > 0) {
        const matchKey =
          Object.keys(embeddedActions).find((k) => k.includes(m)) ||
          Object.keys(embeddedActions)[0]
        if (matchKey && matchKey !== activeEmbeddedName) {
          const prev = embeddedActions[activeEmbeddedName]
          const next = embeddedActions[matchKey]
          next.reset().fadeIn(0.35).play()
          prev?.fadeOut(0.35)
          activeEmbeddedName = matchKey
        }
        mixer.update(dt)
      } else if (Object.keys(boneMap).length > 0) {
        const px = pointerRef.current.x
        const py = pointerRef.current.y
        const breath = Math.sin(elapsed * 2.2)
        const sway = Math.sin(elapsed * 1.15)
        const lookYaw = THREE.MathUtils.clamp(-px * 0.16, -0.18, 0.18)
        const lookPitch = THREE.MathUtils.clamp(py * 0.08, -0.09, 0.09)

        if (m === 'saludo') {
          // Verified Pixar-style open friendly wave!
          const wave = Math.sin(elapsed * 7.0)
          applyGoal('Hips', 0, 0.04, sway * 0.015, blend)
          applyGoal('Spine', 0, 0.02, 0, blend)
          applyGoal('Spine1', 0.01 + breath * 0.015, 0.03, 0, blend)
          applyGoal('Spine2', 0.01, 0.03, 0.01, blend)
          applyGoal('Neck', 0.01, lookYaw * 0.35, -0.03, blend)
          applyGoal('Head', lookPitch * 0.5 - 0.02, lookYaw * 0.5 + 0.04, -0.05 + wave * 0.025, blend)

          // Left arm relaxed naturally outside hip
          applyGoal('LeftShoulder', 0, 0, 0.02, blend)
          applyGoal('LeftArm', 0.02, 0, -0.34 + breath * 0.02, blend)
          applyGoal('LeftForeArm', -0.10, 0, -0.04, blend)
          applyGoal('LeftHand', 0, 0, 0, blend)

          // Right arm raised cleanly OUT and waving!
          applyGoal('RightShoulder', 0, 0, -0.14, blend)
          applyGoal('RightArm', -0.12, 0, -0.68 + wave * 0.06, blend)
          applyGoal('RightForeArm', -0.22, 0, -1.25 + wave * 0.25, blend)
          applyGoal('RightHand', 0, 0, -0.18 + wave * 0.22, blend)
        } else if (m === 'pensando') {
          // Thoughtful pose: right hand neatly raised near chin, left arm across waist
          const ponder = Math.sin(elapsed * 1.9)
          applyGoal('Hips', 0, -0.05, sway * 0.012, blend)
          applyGoal('Spine', 0.02, -0.02, 0.015, blend)
          applyGoal('Spine1', 0.02 + breath * 0.012, -0.02, 0.02, blend)
          applyGoal('Spine2', 0.02, 0, 0.015, blend)
          applyGoal('Neck', 0.03, -0.04 + ponder * 0.025, 0.05, blend)
          applyGoal('Head', 0.05 + ponder * 0.025, -0.08 + lookYaw * 0.35, 0.11, blend)

          applyGoal('LeftShoulder', 0, 0, 0.02, blend)
          applyGoal('LeftArm', -0.22, 0, -0.12, blend)
          applyGoal('LeftForeArm', -0.45, 0, -0.95, blend)
          applyGoal('LeftHand', 0.05, 0, -0.08, blend)

          applyGoal('RightShoulder', 0, 0, -0.06, blend)
          applyGoal('RightArm', -0.68, 0.15, 0.12, blend)
          applyGoal('RightForeArm', -1.05, -0.10, 0.55 + ponder * 0.04, blend)
          applyGoal('RightHand', -0.20, 0.10, 0.10, blend)
        } else if (m === 'hablando') {
          // Expressive executive talking gestures + gentle nodding!
          const g1 = Math.sin(elapsed * 4.8)
          const g2 = Math.cos(elapsed * 3.9)
          applyGoal('Hips', 0, sway * 0.045, sway * 0.015, blend)
          applyGoal('Spine', 0.01, sway * 0.02, 0, blend)
          applyGoal('Spine1', 0.015 + breath * 0.015, g1 * 0.025, 0, blend)
          applyGoal('Spine2', 0.01, g2 * 0.03, 0, blend)
          applyGoal('Neck', 0.01 + g1 * 0.025, lookYaw * 0.4, g2 * 0.03, blend)
          applyGoal('Head', lookPitch * 0.45 + g1 * 0.05, lookYaw * 0.5 + g2 * 0.045, g2 * 0.035, blend)

          applyGoal('LeftShoulder', 0, 0, 0.03, blend)
          applyGoal('LeftArm', -0.28 + g2 * 0.07, 0, -0.20 + g1 * 0.08, blend)
          applyGoal('LeftForeArm', -0.65 + g1 * 0.16, 0, -0.18 + g2 * 0.12, blend)
          applyGoal('LeftHand', g1 * 0.14, 0, g2 * 0.1, blend)

          applyGoal('RightShoulder', 0, 0, -0.03, blend)
          applyGoal('RightArm', -0.32 + g1 * 0.08, 0, 0.22 + g2 * 0.08, blend)
          applyGoal('RightForeArm', -0.70 + g2 * 0.18, 0, 0.18 + g1 * 0.12, blend)
          applyGoal('RightHand', g2 * 0.14, 0, g1 * 0.1, blend)
        } else {
          // Relaxed natural standing idle: arms outside hips, gentle breathing & sway
          applyGoal('Hips', 0, sway * 0.04, sway * 0.015, blend)
          applyGoal('Spine', 0, sway * 0.02, -sway * 0.01, blend)
          applyGoal('Spine1', breath * 0.018, 0, 0, blend)
          applyGoal('Spine2', breath * 0.016, 0, 0, blend)
          applyGoal('Neck', lookPitch * 0.35, lookYaw * 0.35, 0, blend)
          applyGoal('Head', lookPitch * 0.55 + breath * 0.015, lookYaw * 0.55, sway * 0.03, blend)

          applyGoal('LeftShoulder', 0, 0, 0.02 + breath * 0.015, blend)
          applyGoal('LeftArm', 0.02, 0, -0.36 + breath * 0.025, blend)
          applyGoal('LeftForeArm', -0.12, 0, 0.04, blend)
          applyGoal('LeftHand', 0, 0, 0, blend)

          applyGoal('RightShoulder', 0, 0, -0.02 - breath * 0.015, blend)
          applyGoal('RightArm', 0.02, 0, 0.36 - breath * 0.025, blend)
          applyGoal('RightForeArm', -0.12, 0, -0.04, blend)
          applyGoal('RightHand', 0, 0, 0, blend)
        }
      }

      renderer.render(scene, camera)
    }

    rafId = requestAnimationFrame(animate)

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      window.removeEventListener('pointermove', onPointerMove)
      resizeObserver.disconnect()
      envTex?.dispose?.()
      shadowTex?.dispose?.()
      pmrem?.dispose?.()
      renderer?.dispose?.()
    }
  }, [closeup])

  return (
    <div
      ref={containerRef}
      className={`w-full h-full select-none ${className}`}
      aria-label="Bacita animada"
    />
  )
}
