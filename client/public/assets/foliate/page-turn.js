// BookOrbit++: animated page turns for the app reader. A renderer uses them only while it carries a
// `page-turn` attribute, which the web reader never sets.

const GLIDE_MS = 260
const LEAVE_MS = 120
const ENTER_MS = 180
// Animation frames stop in a hidden page, so every animation also ends on a timer.
const TIMER_SLACK_MS = 150

const easeOutCubic = (x) => 1 - (1 - x) ** 3
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const shift = (sign, vertical) => (vertical ? `translateY(${sign * 100}%)` : `translateX(${sign * 100}%)`)

export const FADE_OUT = [{ opacity: 1 }, { opacity: 0 }]
export const FADE_IN = [{ opacity: 0 }, { opacity: 1 }]
/** `side` is where the next page waits: 1 for right or below, -1 for left or above. */
export const slideOut = (side, vertical = false) => [{ transform: 'none', easing: 'ease-in' }, { transform: shift(-side, vertical) }]
export const slideIn = (side, vertical = false) => [{ transform: shift(side, vertical), easing: 'ease-out' }, { transform: 'none' }]

/** Runs one page turn at a time. Asking for another ends the running animation and follows it. */
export class PageTurner {
  #current = null
  #waiting = false
  #skipped = false
  #finish = null

  get busy() {
    return this.#current !== null
  }

  /** Jumps to the end of the turn that is running, for a reader who is already on to the next page. */
  skip() {
    if (!this.#current) return
    this.#skipped = true
    this.#finish?.()
  }

  async run(turn) {
    if (this.#current) {
      this.skip()
      if (this.#waiting) return
      this.#waiting = true
      await this.#current.catch(() => {})
      this.#waiting = false
    }
    this.#skipped = false
    this.#current = turn()
    try {
      await this.#current
    } finally {
      this.#current = null
      this.#finish = null
    }
  }

  /** Moves a scroll position. `share` is how much of a page is left to travel, 0 to 1. */
  glide(from, to, share, render) {
    if (this.#skipped || document.hidden) {
      render(to)
      return Promise.resolve()
    }
    const duration = GLIDE_MS * Math.max(0.5, Math.min(1, share))
    return new Promise((resolve) => {
      let start
      let done = false
      const finish = () => {
        if (done) return
        done = true
        render(to)
        resolve()
      }
      const frame = (now) => {
        if (done) return
        start ??= now
        const progress = (now - start) / duration
        if (progress >= 1) return finish()
        render(from + (to - from) * easeOutCubic(progress))
        requestAnimationFrame(frame)
      }
      this.#finish = finish
      requestAnimationFrame(frame)
      setTimeout(finish, duration + TIMER_SLACK_MS)
    })
  }

  /** Takes the page away, changes it out of sight, then brings the new one in. */
  async replace(element, leave, enter, change) {
    if (leave) await this.#play(element, leave, LEAVE_MS)
    element.style.opacity = '0'
    try {
      await change()
    } finally {
      element.style.opacity = ''
    }
    await this.#play(element, enter, ENTER_MS)
  }

  async #play(element, keyframes, duration) {
    if (this.#skipped || document.hidden) return
    const animation = element.animate(keyframes, { duration, fill: 'both' })
    this.#finish = () => animation.finish()
    await Promise.race([animation.finished, wait(duration + TIMER_SLACK_MS)])
    // The caller's next style lands in the same frame, so dropping the held end state never shows.
    queueMicrotask(() => animation.cancel())
  }
}
