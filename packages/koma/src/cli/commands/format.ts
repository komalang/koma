/** `koma format` (CLI-004): whether a source is in the standard form; --write puts it there. */
import { writeText } from '../../io/public/text-format'
import { type Env, type Loaded, load, type PackageSource, standardForm, writeBack } from './common'
import { advised, said } from './findings'

/**
 * CLI-004: whether the file is in the standard form; --write puts it there. Without --write it
 * writes nothing and says 1 when the form would change. The file's endings are kept.
 */
export async function format(
  env: Env,
  file: string,
  { write, json }: { write: boolean; json: boolean },
  packageSource?: PackageSource & Loaded,
) {
  const read = packageSource ?? load(env, file)
  const { text } = read
  const { out, skipped, held } = standardForm(text, true)
  const changed = out !== text
  for (const f of skipped)
    env.stderr(said(file, { ...f, detail: `left as written ${f.detail ?? ''}`.trim() }))
  if (write && changed)
    await writeBack(
      env,
      'format',
      file,
      read,
      writeText(out, read.format),
      packageSource !== undefined,
    )
  if (json)
    env.stdout(
      `${JSON.stringify({ file, digest: read.version, changed, findings: advised(skipped) })}\n`,
    )
  else if (changed)
    env.stdout(
      write
        ? `${file}: formatted\n`
        : `${file}: not in the standard form; koma format --write puts it there\n`,
    )
  return held || (!write && changed) ? 1 : 0
}
