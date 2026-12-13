import type { SpeechRequest, TalkRequest } from '../io/public/speech/contracts'
import { encodeMedia, mediaError } from '../io/public/speech/media-encoder'
import type { MediaEncodeRequest, MediaProgress } from '../io/public/speech/media-types'
import { SpeechRefusal } from '../io/public/speech/providers'
import { runSpeech, speechError } from '../io/public/speech/service'
import { talkAudio } from '../io/public/speech/talk-audio'

const MAX_REQUEST = 3 * 1024 * 1024

type WorkerRequest = SpeechRequest | TalkRequest | MediaEncodeRequest

function fromStdin(signal: AbortController): Promise<WorkerRequest> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    let read = false
    const complete = () => {
      if (read) return
      read = true
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as WorkerRequest)
      } catch (error) {
        reject(error)
      }
    }

    process.stdin.on('data', (chunk: Buffer) => {
      const boundary = read ? 0 : chunk.indexOf(10)
      const body = boundary < 0 ? chunk : chunk.subarray(0, boundary)
      size += body.length
      if (size > MAX_REQUEST) {
        reject(new SpeechRefusal({ code: 'limit' }))
        return
      }
      if (!read) chunks.push(body)
      if (boundary >= 0) complete()
      if (read && (boundary === 0 || boundary + 1 < chunk.length)) signal.abort()
    })
    process.stdin.once('end', complete)
    process.stdin.once('error', reject)
  })
}

/**
 * A media export's progress, one JSON line on stderr each, which native forwards to the window
 * that asked (EXP-011). Stdout keeps the one reply.
 */
const reportProgress = (progress: MediaProgress) => {
  process.stderr.write(`${JSON.stringify({ progress })}\n`)
}

/** Native sends one JSON line and a second newline on cancellation. EOF-only input also works. */
export async function desktopSpeech(config: string, cache: string) {
  const controller = new AbortController()
  try {
    const request = await fromStdin(controller)
    const dirs = { config, cache }
    const { signal } = controller
    const run = () => {
      if (request.operation === 'encode-media')
        return encodeMedia(request, dirs, signal, reportProgress)
      if (request.operation === 'talk') return talkAudio(request, dirs, signal)
      return runSpeech(request, dirs, signal)
    }
    const result = await run()
    controller.signal.throwIfAborted()
    process.stdout.write(JSON.stringify({ result }))
  } catch (error) {
    const reason = controller.signal.aborted
      ? { code: 'cancelled' }
      : (mediaError(error) ?? speechError(error))
    process.stdout.write(JSON.stringify({ error: reason }))
  } finally {
    process.stdin.destroy()
  }
}
