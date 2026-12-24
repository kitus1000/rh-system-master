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
  onLoadError?: () => void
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

    // Setup renderer with graceful WebGL fallback
    let renderer: any
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      })
    } catch {
      onLoadErrorRef.current?.()
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.08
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

    // Camera framed nicely on Bacita (either waist-up/closeup or full body)
    const camera = new THREE.PerspectiveCamera(closeup ? 28 : 30, width / height, 0.05, 50)
    if (closeup) {
      camera.position.set(0, 0.72, 1.05)
      camera.lookAt(0, 0.70, 0)
    } else {
      camera.position.set(0, 0.62, 2.08)
      camera.lookAt(0, 0.54, 0)
    }

    // Balanced studio lighting so red vest + white shirt + logo look vibrant
    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 0.9)
    scene.add(hemi)
    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.5)
    keyLight.position.set(1.6, 2.4, 2.2)
    scene.add(keyLight)
    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.75)
    fillLight.position.set(-1.8, 1.2, 1.5)
    scene.add(fillLight)
    const rimLight = new THREE.DirectionalLight(0xffedd5, 0.6)
    rimLight.position.set(0, 2.0, -2.0)
    scene.add(rimLight)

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
      // deltaWorld * restWorld rotates around the viewer's anatomical world X/Y/Z axes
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
      '/bacita/bacita.glb',
      (gltf: any) => {
        if (disposed) return
        const model = gltf.scene

        // Center model at origin with feet on y=0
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
            // Make sure textures stay crisp
            if (obj.material.map) {
              obj.material.map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4)
            }
          }
        })

        rootGroup.add(model)
        rootGroup.updateMatrixWorld(true)

        // Ensure Bacita faces the camera (+Z) based on her LeftArm vs RightArm world X
        let leftArmNode: any = null
        let rightArmNode: any = null
        model.traverse((obj: any) => {
          const n = String(obj.name || '')
          if (n.endsWith('LeftArm')) leftArmNode = obj
          if (n.endsWith('RightArm')) rightArmNode = obj
        })
        if (leftArmNode && rightArmNode) {
          const lp = new THREE.Vector3()
          const rp = new THREE.Vector3()
          leftArmNode.getWorldPosition(lp)
          rightArmNode.getWorldPosition(rp)
          // When facing +Z (viewer), character's LEFT arm is at +X and RIGHT arm is at -X
          if (lp.x < rp.x) {
            rootGroup.rotation.y = Math.PI
            rootGroup.updateMatrixWorld(true)
          }
        }

        // Capture rest quaternions for procedural Mixamo animation
        model.traverse((obj: any) => {
          if (!obj.isBone && !String(obj.name || '').startsWith('mixamorig')) return
          for (const boneKey of ANIM_BONES) {
            if (obj.name === `mixamorig:${boneKey}` || obj.name === boneKey) {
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

        // If user later replaces bacita.glb with embedded AnimationClips, support them automatically!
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
        console.warn('Error loading Bacita 3D GLB:', err)
        if (!disposed) onLoadErrorRef.current?.()
      }
    )

    // Pointer tracking for subtle lively head look
    const onPointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1)) * 2 - 1
      const ny = (e.clientY / Math.max(window.innerHeight, 1)) * 2 - 1
      pointerRef.current.x = Math.max(-1, Math.min(1, nx))
      pointerRef.current.y = Math.max(-1, Math.min(1, ny))
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })

    // Resize observer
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
      const blend = 1 - Math.exp(-6.5 * dt)

      // Subtle breathing float on root group
      rootGroup.position.y = Math.sin(elapsed * 2.1) * 0.006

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
        const breath = Math.sin(elapsed * 2.1)
        const sway = Math.sin(elapsed * 1.1)

        // Subtle head follow bias
        const lookYaw = THREE.MathUtils.clamp(-px * 0.16, -0.18, 0.18)
        const lookPitch = THREE.MathUtils.clamp(py * 0.08, -0.09, 0.09)

        if (m === 'saludo') {
          // Warm friendly waving with right hand raised!
          const wave = Math.sin(elapsed * 7.2)
          applyGoal('Hips', 0, 0.04, sway * 0.015, blend)
          applyGoal('Spine', 0, 0.04, 0, blend)
          applyGoal('Spine1', 0.02 + breath * 0.015, 0.04, 0, blend)
          applyGoal('Spine2', 0.02, 0.05, 0.02, blend)
          applyGoal('Neck', 0.02, lookYaw * 0.4, -0.04, blend)
          applyGoal('Head', lookPitch * 0.5 - 0.02, lookYaw * 0.55 + 0.05, -0.06 + wave * 0.03, blend)

          // Lower left arm relaxed
          applyGoal('LeftShoulder', 0, 0, 0.04, blend)
          applyGoal('LeftArm', 0.06, 0, -0.58 + breath * 0.02, blend)
          applyGoal('LeftForeArm', -0.22, 0, -0.08, blend)
          applyGoal('LeftHand', 0, 0, 0, blend)

          // Raise right arm up to shoulder-high wave (character's right is -X; raising sideways uses +Z)
          applyGoal('RightShoulder', 0, 0, -0.18, blend)
          applyGoal('RightArm', -0.18, 0.12, 1.38 + wave * 0.06, blend)
          applyGoal('RightForeArm', -0.25, 0, 1.05 + wave * 0.24, blend)
          applyGoal('RightHand', 0, 0, wave * 0.22, blend)
        } else if (m === 'pensando') {
          // Thoughtful pose: right hand gently near chin, left arm tucked, head tilted
          const ponder = Math.sin(elapsed * 1.8)
          applyGoal('Hips', 0, -0.06, sway * 0.01, blend)
          applyGoal('Spine', 0.03, -0.03, 0.02, blend)
          applyGoal('Spine1', 0.03 + breath * 0.012, -0.02, 0.02, blend)
          applyGoal('Spine2', 0.03, 0, 0.02, blend)
          applyGoal('Neck', 0.04, -0.04 + ponder * 0.03, 0.06, blend)
          applyGoal('Head', 0.06 + ponder * 0.03, -0.08 + lookYaw * 0.35, 0.11, blend)

          // Left arm lightly supporting across chest/waist
          applyGoal('LeftShoulder', 0, 0, 0.03, blend)
          applyGoal('LeftArm', -0.35, -0.25, -0.45, blend)
          applyGoal('LeftForeArm', -0.55, -0.35, -0.55, blend)
          applyGoal('LeftHand', 0.1, 0, -0.1, blend)

          // Right arm bent forward & forearm up toward chin
          applyGoal('RightShoulder', 0, 0, -0.1, blend)
          applyGoal('RightArm', -0.78, 0.28, 0.32, blend)
          applyGoal('RightForeArm', -0.95, -0.12, 0.55 + ponder * 0.04, blend)
          applyGoal('RightHand', -0.25, 0.15, 0.12, blend)
        } else if (m === 'hablando') {
          // Expressive talking gestures + nodding!
          const g1 = Math.sin(elapsed * 4.5)
          const g2 = Math.cos(elapsed * 3.7)
          applyGoal('Hips', 0, sway * 0.04, sway * 0.012, blend)
          applyGoal('Spine', 0.02, sway * 0.02, 0, blend)
          applyGoal('Spine1', 0.02 + breath * 0.015, g1 * 0.025, 0, blend)
          applyGoal('Spine2', 0.02, g2 * 0.03, 0, blend)
          applyGoal('Neck', 0.01 + g1 * 0.025, lookYaw * 0.4, g2 * 0.03, blend)
          applyGoal('Head', lookPitch * 0.4 + g1 * 0.055, lookYaw * 0.5 + g2 * 0.05, g2 * 0.04, blend)

          // Alternating friendly hand gestures
          applyGoal('LeftShoulder', 0, 0, 0.05, blend)
          applyGoal('LeftArm', -0.32 + g2 * 0.08, -0.12, -0.45 + g1 * 0.08, blend)
          applyGoal('LeftForeArm', -0.68 + g1 * 0.16, -0.15, -0.28 + g2 * 0.12, blend)
          applyGoal('LeftHand', g1 * 0.14, 0, -0.08 + g2 * 0.1, blend)

          applyGoal('RightShoulder', 0, 0, -0.05, blend)
          applyGoal('RightArm', -0.36 + g1 * 0.09, 0.14, 0.46 + g2 * 0.09, blend)
          applyGoal('RightForeArm', -0.72 + g2 * 0.18, 0.15, 0.30 + g1 * 0.12, blend)
          applyGoal('RightHand', g2 * 0.14, 0, 0.08 + g1 * 0.1, blend)
        } else {
          // Relaxed executive idle (en espera): arms comfortably lowered at sides + breathing
          applyGoal('Hips', 0, sway * 0.03, sway * 0.012, blend)
          applyGoal('Spine', 0, sway * 0.015, -sway * 0.008, blend)
          applyGoal('Spine1', breath * 0.018, 0, 0, blend)
          applyGoal('Spine2', breath * 0.016, 0, 0, blend)
          applyGoal('Neck', lookPitch * 0.35, lookYaw * 0.35, 0, blend)
          applyGoal('Head', lookPitch * 0.55 + breath * 0.015, lookYaw * 0.55, sway * 0.025, blend)

          applyGoal('LeftShoulder', 0, 0, 0.04 + breath * 0.015, blend)
          applyGoal('LeftArm', 0.06, 0, -0.58 + breath * 0.02, blend)
          applyGoal('LeftForeArm', -0.20, 0, -0.05, blend)
          applyGoal('LeftHand', 0, 0, 0, blend)

          applyGoal('RightShoulder', 0, 0, -0.04 - breath * 0.015, blend)
          applyGoal('RightArm', 0.06, 0, 0.58 - breath * 0.02, blend)
          applyGoal('RightForeArm', -0.20, 0, 0.05, blend)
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
      pmrem?.dispose?.()
      renderer?.dispose?.()
    }
  }, [closeup])

  return (
    <div
      ref={containerRef}
      className={`w-full h-full select-none ${className}`}
      aria-label="Bacita 3D animada"
    />
  )
}
