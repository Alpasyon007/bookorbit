import { describe, expect, it } from 'vitest'
import { effectScope } from 'vue'
import { ScanError } from '../api/cameraScanApi'
import { useScanJob } from './useScanJob'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function setup() {
  const scope = effectScope()
  const job = scope.run(() => useScanJob<string>())!
  return { job, scope }
}

describe('useScanJob', () => {
  it('keeps the answer of the newest run only', async () => {
    const { job } = setup()
    const first = deferred<string>()
    const firstRun = job.run(() => first.promise)
    const secondRun = job.run(async () => 'second')
    first.resolve('first')
    await Promise.all([firstRun, secondRun])
    expect(job.result.value).toBe('second')
    expect(job.phase.value).toBe('done')
  })

  it('aborts the run in flight on reset and stays idle', async () => {
    const { job } = setup()
    const signals: AbortSignal[] = []
    const run = job.run(
      (given) =>
        new Promise<string>((_, reject) => {
          signals.push(given)
          given.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    )
    job.reset()
    await run
    expect(signals[0]?.aborted).toBe(true)
    expect(job.phase.value).toBe('idle')
    expect(job.failure.value).toBeNull()
  })

  it('records the failure of a refused scan', async () => {
    const { job } = setup()
    await job.run(async () => {
      throw new ScanError('budget')
    })
    expect(job.phase.value).toBe('failed')
    expect(job.failure.value).toBe('budget')
  })

  it('aborts when its scope ends', () => {
    const { job, scope } = setup()
    const signals: AbortSignal[] = []
    void job.run((given) => {
      signals.push(given)
      return new Promise<string>(() => {})
    })
    scope.stop()
    expect(signals[0]?.aborted).toBe(true)
  })
})
