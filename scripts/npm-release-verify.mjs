import { createHash } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

export const REPOSITORY = 'komalang/koma'
export const NODE_MIN = [22, 14, 0]
export const NPM_MIN = [11, 15, 0]
export const SHA = /^[0-9a-f]{40}$/
export const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/

function versionParts(value, label) {
  const match = String(value).match(/^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/)
  if (!match) throw new Error(`${label} must be a semantic version, got ${value}`)
  return match.slice(1, 4).map(Number)
}

export function atLeast(actual, minimum, label) {
  const a = versionParts(actual, label)
  for (let i = 0; i < minimum.length; i++) {
    if (a[i] > minimum[i]) return true
    if (a[i] < minimum[i]) throw new Error(`${label} ${actual} is below ${minimum.join('.')}`)
  }
  return true
}

export function assertReleaseInputs({ repository, commit, version, stage = false, packageJson, tag }) {
  if (repository !== REPOSITORY) throw new Error(`repository must be ${REPOSITORY}, got ${repository}`)
  if (!SHA.test(commit)) throw new Error('commit must be an exact 40-character lowercase hex SHA')
  if (!SEMVER.test(version)) throw new Error(`version must be SemVer, got ${version}`)
  if (packageJson.name !== '@komalang/koma') throw new Error(`package name must be @komalang/koma, got ${packageJson.name}`)
  if (packageJson.version !== version) throw new Error(`package version ${packageJson.version} does not match input ${version}`)
  if (stage && tag !== commit) throw new Error(`release tag must point to commit ${commit}, got ${tag ?? 'missing'}`)
  return true
}

export function assertRuntime({ node, npm }) {
  atLeast(node, NODE_MIN, 'Node')
  atLeast(npm, NPM_MIN, 'npm')
  return true
}

export function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

export function assertArtifact({ tarball, sums, buildInfo, commit, version, repository = REPOSITORY }) {
  if (!statSync(tarball).isFile()) throw new Error(`tarball is not a file: ${tarball}`)
  const actual = sha256(tarball)
  const expected = readFileSync(sums, 'utf8').split(/\s+/).find((item) => /^[0-9a-f]{64}$/.test(item))
  if (actual !== expected) throw new Error(`tarball SHA-256 mismatch: expected ${expected}, got ${actual}`)
  const info = JSON.parse(readFileSync(buildInfo, 'utf8'))
  for (const [key, value] of Object.entries({ commit, version, packageName: '@komalang/koma', repository }))
    if (info[key] !== value) throw new Error(`build-info ${key} mismatch: expected ${value}, got ${info[key]}`)
  const packageJson = JSON.parse(execFileSync('tar', ['-xOf', tarball, 'package/package.json'], { encoding: 'utf8' }))
  if (packageJson.name !== '@komalang/koma') throw new Error(`tarball package name mismatch: ${packageJson.name}`)
  if (packageJson.version !== version) throw new Error(`tarball package version mismatch: ${packageJson.version}`)
  return { ...info, sha256: actual, tarball: tarball.split('/').pop() }
}

export function assertNpmViewAbsent({ status, stdout = '', stderr = '' }) {
  if (status === 0) throw new Error('version already exists on npm')
  let parsed
  try { parsed = stdout.trim() ? JSON.parse(stdout) : undefined } catch { throw new Error('npm view returned invalid JSON') }
  const combined = `${stderr}\n${JSON.stringify(parsed ?? '')}`
  if (!/E404/.test(combined) || !/404\s+No match found|404\s+Not Found/i.test(combined))
    throw new Error(`npm view failed closed: ${stderr.trim() || stdout.trim() || `exit ${status}`}`)
  return true
}

export function assertNpmViewCommand({ packageName = '@komalang/koma', version, run = execFileSync }) {
  try {
    const stdout = run('npm', ['view', `${packageName}@${version}`, 'version', '--json', '--registry=https://registry.npmjs.org'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return assertNpmViewAbsent({ status: 0, stdout, stderr: '' })
  } catch (error) {
    if (error?.status === undefined) throw error
    return assertNpmViewAbsent({ status: error.status, stdout: error.stdout?.toString(), stderr: error.stderr?.toString() })
  }
}

export function assertWorkflowPolicy(text) {
  if (!/^\s*on:\s*\n\s+workflow_dispatch:/m.test(text)) throw new Error('workflow must use workflow_dispatch')
  if (/^\s+(push|pull_request|schedule):/m.test(text)) throw new Error('workflow has a forbidden trigger')
  if (!/^permissions:\s*\{\s*\}\s*$/m.test(text)) throw new Error('workflow top-level permissions must be {}')
  if (!/runs-on:\s*ubuntu-latest/.test(text)) throw new Error('workflow must use ubuntu-latest')
  if (!/NPM_VERSION:\s*11\.15\.0/.test(text)) throw new Error('workflow must pin npm 11.15.0')
  const runBlocks = [...text.matchAll(/\n\s+run:\s*\|([\s\S]*?)(?=\n\s+- |\n\s{2}\w|$)/g)].map((match) => match[1]).join('\n')
  if (runBlocks.includes('${{ inputs.')) throw new Error('workflow must not interpolate inputs in shell')
  if (/npm_config_user_agent/.test(text)) throw new Error('workflow must not use npm_config_user_agent')
  if (!/environment:\s*npm-release/.test(text)) throw new Error('stage job must use npm-release')
  for (const match of text.matchAll(/uses:\s*([^\s#]+)/g))
    if (!/^actions\/[\w-]+@[0-9a-f]{40}$/.test(match[1])) throw new Error(`action must use a 40-character commit SHA: ${match[1]}`)
  const verifyJob = text.match(/\n  verify:\n([\s\S]*?)(?=\n  stage:)/)?.[1] ?? ''
  const stageJob = text.match(/\n  stage:\n([\s\S]*)$/)?.[1] ?? ''
  if (!/\n\s+if:\s*\$\{\{\s*inputs\.stage\s*==\s*true\s*\}\}/.test(stageJob) || /\n\s+if:.*\benv\./.test(stageJob))
    throw new Error('stage job must gate on inputs.stage without env context')
  if (!/test ["']\$GITHUB_REPOSITORY["'] = ["']komalang\/koma["']/.test(stageJob) || !/test ["']\$KOMA_REPOSITORY["'] = ["']komalang\/koma["']/.test(stageJob))
    throw new Error('stage must assert the canonical repository')
  if (!/test ["']\$GITHUB_REF["'] = ["']refs\/tags\/v\$INPUT_VERSION["']/.test(verifyJob) || !/test ["']\$GITHUB_REF["'] = ["']refs\/tags\/v\$INPUT_VERSION["']/.test(stageJob))
    throw new Error('verify and stage must assert the protected release tag ref')
  if (!stageJob || (text.match(/id-token:\s*write/g) ?? []).length !== 1 || !/id-token:\s*write/.test(stageJob) || /id-token:\s*write/.test(verifyJob))
    throw new Error('id-token: write must occur only in stage')
  if (/environment:/.test(verifyJob)) throw new Error('verify must not use an environment')
  for (const forbidden of ['NPM_TOKEN', 'NODE_AUTH_TOKEN', 'dist-tag', '@komalang/embed', 'npm publish'])
    if (text.includes(forbidden)) throw new Error(`workflow contains forbidden text: ${forbidden}`)
  if (!/npm stage publish\s+["']?\$tarball/.test(text)) throw new Error('workflow lacks npm stage publish tarball command')
  if ((verifyJob.match(/npm pack\b/g) ?? []).length !== 1 || !/scripts\/koma-pack-check\.mjs --no-build --tarball/.test(verifyJob))
    throw new Error('verify must pack once and clean-consumer check that exact tarball')
  const validation = text.indexOf('name: Validate workflow inputs')
  const checkout = text.indexOf('actions/checkout@')
  if (validation < 0 || checkout < 0 || validation > checkout) throw new Error('workflow inputs must be validated before checkout')
  if (/\n\s+- uses: actions\/checkout@/.test(stageJob)) throw new Error('stage must not checkout candidate')
  if (/scripts\/|(?<!package\/)package\.json|\.npmrc/.test(stageJob)) throw new Error('stage must not execute candidate files')
  if (!/\['view',[\s\S]*'version',[\s\S]*'--json'/.test(text) || !/E404/.test(text)) throw new Error('workflow must use npm view E404-only check')
  if (!/node -p process\.versions\.node|process\.versions\.node/.test(text)) throw new Error('workflow must check process.versions.node')
  return true
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`)
  return i < 0 ? undefined : process.argv[i + 1]
}

if (process.argv[1]?.endsWith('npm-release-verify.mjs')) {
  const mode = process.argv[2]
  try {
    if (mode === 'inputs') {
      const packageJson = JSON.parse(readFileSync(arg('package-json'), 'utf8'))
      assertReleaseInputs({ repository: arg('repository'), commit: arg('commit'), version: arg('version'), stage: arg('stage') === 'true', packageJson, tag: arg('tag') })
      assertRuntime({ node: process.versions.node, npm: execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim() })
    } else if (mode === 'artifact') {
      console.log(JSON.stringify(assertArtifact({ tarball: arg('tarball'), sums: arg('sums'), buildInfo: arg('build-info'), commit: arg('commit'), version: arg('version') })))
    } else if (mode === 'workflow') assertWorkflowPolicy(readFileSync(arg('file'), 'utf8'))
    else throw new Error('usage: inputs|artifact|workflow')
    console.log('npm release verification passed')
  } catch (error) {
    console.error(`npm release verification failed: ${error.message}`)
    process.exitCode = 1
  }
}
