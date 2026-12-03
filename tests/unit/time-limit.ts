import { execFileSync } from 'node:child_process'
import { availableParallelism, loadavg } from 'node:os'

/**
 * How many CPUs run a busy thread at full speed: on Apple silicon the performance cores (read once
 * per process), elsewhere every CPU. Once those are taken, a test's thread waits for one or runs
 * on an efficiency core several times slower, so the load is measured against them. Measured
 * against every CPU, a 4+4-core M1 at a load of 8 kept the 5 s quiet budget while app tests that
 * take 1 to 1.6 s there ran past it (AGE-1047).
 */
function fastCpus(): number {
  const known = Number(process.env.KOMA_FAST_CPUS)
  if (known > 0) return known
  let count = availableParallelism()
  if (process.platform === 'darwin')
    try {
      const fast = Number(
        execFileSync('sysctl', ['-n', 'hw.perflevel0.logicalcpu'], {
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      )
      if (fast > 0) count = Math.min(count, fast)
    } catch {
      // An Intel Mac has no performance levels: every CPU runs at full speed.
    }
  process.env.KOMA_FAST_CPUS = String(count)
  return count
}

/**
 * How many times slower than a quiet machine this one runs now: the busier of the 1- and
 * 5-minute load averages per full-speed CPU (`fastCpus`), never below 1 and at most 20. On a
 * machine with such a CPU to spare it is 1, so every time limit stays the quiet budget it was
 * written as.
 */
function loadScale(): number {
  const [one = 0, five = 0] = loadavg()
  return Math.min(20, Math.max(1, Math.max(one, five) / fastCpus()))
}

/**
 * A wall-clock time limit for a test or a wait, written as its quiet-machine budget and
 * stretched by how loaded the machine is now (`loadScale`). The check and the run count stay the
 * same; only the waiting grows.
 */
export const loaded = (ms: number) => Math.round(ms * loadScale())
