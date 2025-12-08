import { useEffect, useRef } from 'react'
import './App.css'

const PLAYER_RADIUS = 18
const PLAYER_SPEED = 220 // pixels per second

class Player {
  constructor({ name, color, controls, start }) {
    this.name = name
    this.color = color
    this.controls = controls
    this.position = { ...start }
    this.velocity = { x: 0, y: 0 }
  }

  handleInput(keys) {
    const { up, down, left, right } = this.controls
    const vy = (keys.has(up) ? -1 : 0) + (keys.has(down) ? 1 : 0)
    const vx = (keys.has(left) ? -1 : 0) + (keys.has(right) ? 1 : 0)
    const length = Math.hypot(vx, vy) || 1
    this.velocity.x = (vx / length) * PLAYER_SPEED
    this.velocity.y = (vy / length) * PLAYER_SPEED
  }

  update(dt, bounds, keys) {
    this.handleInput(keys)
    this.position.x += this.velocity.x * dt
    this.position.y += this.velocity.y * dt
    this.position.x = Math.max(PLAYER_RADIUS, Math.min(bounds.width - PLAYER_RADIUS, this.position.x))
    this.position.y = Math.max(PLAYER_RADIUS, Math.min(bounds.height - PLAYER_RADIUS, this.position.y))
  }

  draw(ctx) {
    ctx.save()
    ctx.beginPath()
    ctx.fillStyle = this.color
    ctx.shadowColor = this.color
    ctx.shadowBlur = 16
    ctx.arc(this.position.x, this.position.y, PLAYER_RADIUS, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.fillStyle = '#0d1117'
    ctx.font = '12px Inter, system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(this.name, this.position.x, this.position.y - PLAYER_RADIUS - 8)
    ctx.restore()
  }
}

class GameWorld {
  constructor(canvas) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.players = []
    this.keys = new Set()
    this.lastTime = performance.now()
    this.background = null
  }

  addPlayer(config) {
    this.players.push(new Player(config))
  }

  setSize(width, height) {
    this.canvas.width = width
    this.canvas.height = height
    this.background = null
  }

  handleKey(key, isDown) {
    const normalized = key.toLowerCase()
    const handled = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(normalized)
    if (!handled) return false
    if (isDown) {
      this.keys.add(normalized)
    } else {
      this.keys.delete(normalized)
    }
    return true
  }

  drawBackground() {
    const { width, height } = this.canvas
    const ctx = this.ctx
    if (!this.background) {
      const gradient = ctx.createLinearGradient(0, 0, width, height)
      gradient.addColorStop(0, '#0c1524')
      gradient.addColorStop(1, '#0b1b2e')
      this.background = gradient
    }
    ctx.fillStyle = this.background
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = 'rgba(255,255,255,0.05)'
    ctx.lineWidth = 1
    const grid = 40
    for (let x = grid; x < width; x += grid) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
      ctx.stroke()
    }
    for (let y = grid; y < height; y += grid) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
      ctx.stroke()
    }
  }

  updateAndRender(timestamp) {
    const dt = Math.min((timestamp - this.lastTime) / 1000, 0.04)
    this.lastTime = timestamp

    this.drawBackground()
    const bounds = { width: this.canvas.width, height: this.canvas.height }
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
      const parent = canvas.parentElement
      const width = Math.min(parent?.clientWidth || 960, 960)
      const height = Math.round(width * 0.6)
      world.setSize(width, height)
    }

    resize()
    window.addEventListener('resize', resize)

    world.addPlayer({
      name: 'Player 1',
      color: '#3b82f6',
      controls: { up: 'w', down: 's', left: 'a', right: 'd' },
      start: { x: canvas.width * 0.3, y: canvas.height * 0.5 },
    })
    world.addPlayer({
      name: 'Player 2',
      color: '#22c55e',
      controls: { up: 'arrowup', down: 'arrowdown', left: 'arrowleft', right: 'arrowright' },
      start: { x: canvas.width * 0.7, y: canvas.height * 0.5 },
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
    <div className="page">
      <header className="hero">
        <div>
          <p className="eyebrow">Sandbox build</p>
          <h1>Two Player Circles</h1>
          <p className="lede">
            Player 1 is the blue circle (WASD). Player 2 is the green circle (arrow keys).
            Move around and feel how the controls handle before adding rules or enemies.
          </p>
        </div>
        <div className="badge">v0.1 mechanics</div>
      </header>

      <div className="canvas-panel">
        <div className="canvas-header">
          <div>
            <div className="label">Arena</div>
            <div className="muted">Free movement. Stay within the grid.</div>
          </div>
          <div className="controls">
            <span className="pill pill-blue">P1 • WASD</span>
            <span className="pill pill-green">P2 • Arrows</span>
          </div>
        </div>
        <div className="canvas-wrap">
          <canvas ref={canvasRef} />
        </div>
      </div>

      <section className="notes">
        <div className="note">
          <h3>What is here?</h3>
          <p>Simple movement on a grid, tuned to feel snappy. Collision with walls is clamped so nobody leaves the arena.</p>
        </div>
        <div className="note">
          <h3>What is next?</h3>
          <p>Add enemy and hazard classes that reuse the same loop, then layer rules/objectives on top.</p>
        </div>
        <div className="note">
          <h3>Quick ideas</h3>
          <ul>
            <li>Dash or sprint per player</li>
            <li>Basic AI chasers or roaming hazards</li>
            <li>Pickups that modify speed/size</li>
          </ul>
        </div>
      </section>
    </div>
  )
}

export default App
