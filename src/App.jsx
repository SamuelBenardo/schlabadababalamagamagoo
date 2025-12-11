import { useEffect, useRef } from 'react'
import './App.css'

const PLAYER_RADIUS = 18
const MAX_SPEED = 560 // twice previous top speed
const ACCEL = 3200 // faster acceleration
const DECEL = 2200 // slightly slower deceleration
const VELOCITY_EPS = 1
const DASH_DISTANCE = 220
const DASH_SPEED = 1800
const MAX_FRAME_DT = 1 / 120 // cap delta for snappier response

class Player {
  constructor({ name, color, controls, start, dashKey }) {
    this.name = name
    this.color = color
    this.controls = controls
    this.dashKey = dashKey
    this.position = { ...start }
    this.velocity = { x: 0, y: 0 }
    this.dashRemaining = 0
    this.dashDir = { x: 0, y: 0 }
  }

  getInputVector(keys) {
    const { up, down, left, right } = this.controls
    const y = (keys.has(up) ? -1 : 0) + (keys.has(down) ? 1 : 0)
    const x = (keys.has(left) ? -1 : 0) + (keys.has(right) ? 1 : 0)
    return { x, y }
  }

  attemptDash(keys) {
    const input = this.getInputVector(keys)
    let dirX = input.x
    let dirY = input.y
    const hasInput = dirX !== 0 || dirY !== 0
    if (!hasInput) {
      dirX = this.velocity.x
      dirY = this.velocity.y
    }
    const len = Math.hypot(dirX, dirY)
    if (!len) return
    this.dashDir = { x: dirX / len, y: dirY / len }
    this.dashRemaining = DASH_DISTANCE
  }

  update(dt, bounds, keys) {
    if (this.dashRemaining > 0) {
      const step = Math.min(this.dashRemaining, DASH_SPEED * dt)
      this.position.x += this.dashDir.x * step
      this.position.y += this.dashDir.y * step
      this.dashRemaining -= step
      this.position.x = Math.max(PLAYER_RADIUS, Math.min(bounds.width - PLAYER_RADIUS, this.position.x))
      this.position.y = Math.max(PLAYER_RADIUS, Math.min(bounds.height - PLAYER_RADIUS, this.position.y))
      return
    }

    const input = this.getInputVector(keys)
    const hasInput = input.x !== 0 || input.y !== 0

    const approach = (current, target, maxDelta) => {
      if (current < target) return Math.min(current + maxDelta, target)
      if (current > target) return Math.max(current - maxDelta, target)
      return current
    }

    if (hasInput) {
      const len = Math.hypot(input.x, input.y) || 1
      const dirX = input.x / len
      const dirY = input.y / len
      const targetX = dirX * MAX_SPEED
      const targetY = dirY * MAX_SPEED
      const delta = ACCEL * dt
      this.velocity.x = approach(this.velocity.x, targetX, delta)
      this.velocity.y = approach(this.velocity.y, targetY, delta)
    } else {
      const delta = DECEL * dt
      this.velocity.x = approach(this.velocity.x, 0, delta)
      this.velocity.y = approach(this.velocity.y, 0, delta)
      if (Math.abs(this.velocity.x) < VELOCITY_EPS) this.velocity.x = 0
      if (Math.abs(this.velocity.y) < VELOCITY_EPS) this.velocity.y = 0
    }

    this.position.x += this.velocity.x * dt
    this.position.y += this.velocity.y * dt
    this.position.x = Math.max(PLAYER_RADIUS, Math.min(bounds.width - PLAYER_RADIUS, this.position.x))
    this.position.y = Math.max(PLAYER_RADIUS, Math.min(bounds.height - PLAYER_RADIUS, this.position.y))
  }

  draw(ctx) {
    ctx.beginPath()
    ctx.fillStyle = this.color
    ctx.arc(this.position.x, this.position.y, PLAYER_RADIUS, 0, Math.PI * 2)
    ctx.fill()
  }
}

class GameWorld {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.players = []
    this.keys = new Set()
    this.lastTime = null
  }

  addPlayer(config) {
    this.players.push(new Player(config))
  }

  setSize(width, height) {
    const dpr = window.devicePixelRatio || 1
    this.canvas.width = width * dpr
    this.canvas.height = height * dpr
    this.ctx.scale(dpr, dpr)
  }

  handleKey(key, isDown) {
    const normalized = key.toLowerCase()
    const movementKeys = ['w', 'a', 's', 'd', 'p', 'l', ';', "'"]
    const dashKeys = new Set(this.players.map(p => p.dashKey))
    let handled = false

    if (movementKeys.includes(normalized)) {
      if (isDown) {
        this.keys.add(normalized)
      } else {
        this.keys.delete(normalized)
      }
      handled = true
    }

    if (isDown && dashKeys.has(normalized)) {
      this.players.forEach(p => {
        if (p.dashKey === normalized) {
          p.attemptDash(this.keys)
        }
      })
      handled = true
    }

    return handled
  }

  drawBackground() {
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    this.ctx.fillStyle = '#ffffff'
    this.ctx.fillRect(0, 0, width, height)
  }

  updateAndRender(timestamp) {
    let dt = 0
    if (this.lastTime == null) {
      this.lastTime = timestamp
    } else {
      dt = (timestamp - this.lastTime) / 1000
      if (dt > MAX_FRAME_DT) dt = MAX_FRAME_DT
      this.lastTime = timestamp
    }

    this.drawBackground()
    const bounds = { width: this.canvas.clientWidth, height: this.canvas.clientHeight }
    this.players.forEach(player => player.update(dt, bounds, this.keys))
    this.players.forEach(player => player.draw(this.ctx))
  }
}

function App() {
  const canvasRef = useRef(null)
  const animationRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const world = new GameWorld(canvas)

    const resize = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      world.ctx.setTransform(1, 0, 0, 1, 0, 0)
      world.setSize(width, height)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
    }

    resize()
    window.addEventListener('resize', resize)

    world.addPlayer({
      name: 'Player 1',
      color: '#3b82f6',
      controls: { up: 'w', down: 's', left: 'a', right: 'd' },
      dashKey: 'c',
      start: { x: canvas.clientWidth * 0.3, y: canvas.clientHeight * 0.5 },
    })
    world.addPlayer({
      name: 'Player 2',
      color: '#22c55e',
      controls: { up: 'p', down: ';', left: 'l', right: "'" },
      dashKey: ',',
      start: { x: canvas.clientWidth * 0.7, y: canvas.clientHeight * 0.5 },
    })

    const handleKeyDown = (event) => {
      if (world.handleKey(event.key, true)) {
        event.preventDefault()
      }
    }
    const handleKeyUp = (event) => {
      if (world.handleKey(event.key, false)) {
        event.preventDefault()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('keyup', handleKeyUp)

    const loop = (timestamp) => {
      world.updateAndRender(timestamp)
      animationRef.current = requestAnimationFrame(loop)
    }
    animationRef.current = requestAnimationFrame(loop)

    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('keyup', handleKeyUp)
      if (animationRef.current) cancelAnimationFrame(animationRef.current)
    }
  }, [])

  return (
    <canvas ref={canvasRef} className="game-canvas" />
  )
}

export default App
