import { afterEach, beforeEach, vi } from 'vitest'
import '../index.css'

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})
