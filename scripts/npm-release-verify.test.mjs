import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { assertArtifact, assertReleaseInputs, assertRuntime, assertWorkflowPolicy } from './npm-release-verify.mjs'

const commit = 'a'.repeat(40)
const pkg = { name: '@komalang/koma', version: '0.1.1' }
const valid = { repository: 'komalang/koma', commit, version: '0.1.1', packageJson: pkg }
const rejects = (fn, text) => assert.throws(fn, new RegExp(text))

test('positive release inputs and runtime', () => {
  assertReleaseInputs(valid)
  assertRuntime({ node: '22.14.0', npm: '11.5.1' })
})
test('rejects non-canonical repository', () => rejects(() => assertReleaseInputs({ ...valid, repository: 'someone/koma' }), 'repository'))
test('rejects non-40-hex and mismatched commit', () => {
  rejects(() => assertReleaseInputs({ ...valid, commit: 'A'.repeat(40) }), 'lowercase')
  rejects(() => assertReleaseInputs({ ...valid, stage: true, tag: 'b'.repeat(40) }), 'tag')
})
test('rejects package version mismatch and staging tag mismatch', () => {
  rejects(() => assertReleaseInputs({ ...valid, version: '0.1.2' }), 'version')
  rejects(() => assertReleaseInputs({ ...valid, stage: true, tag: 'b'.repeat(40) }), 'tag')
})
test('rejects tampered tarball', () => {
  const dir = mkdtempSync(join(tmpdir(), 'koma-release-test-'))
  const tarball = join(dir, 'komalang-koma-0.1.1.tgz')
  const sums = join(dir, 'SHA256SUMS')
  const info = join(dir, 'build-info.json')
  writeFileSync(tarball, 'original')
  writeFileSync(sums, `${'0'.repeat(64)}  ${tarball}\n`)
  writeFileSync(info, JSON.stringify({ commit, version: '0.1.1', packageName: '@komalang/koma', repository: 'komalang/koma' }))
  rejects(() => assertArtifact({ tarball, sums, buildInfo: info, commit, version: '0.1.1' }), 'SHA-256')
})
test('rejects unsupported Node and npm versions', () => {
  rejects(() => assertRuntime({ node: '22.13.9', npm: '11.5.1' }), 'Node')
  rejects(() => assertRuntime({ node: '22.14.0', npm: '11.5.0' }), 'npm')
})
test('workflow static policy is fail-closed', () => {
  const workflow = readFileSync(new URL('../.github/workflows/npm-publish.yml', import.meta.url), 'utf8')
  assertWorkflowPolicy(workflow)
  rejects(() => assertWorkflowPolicy(workflow.replace('workflow_dispatch:', 'push:')), 'workflow_dispatch')
  rejects(() => assertWorkflowPolicy(workflow.replace('npm stage publish', 'npm publish')), 'forbidden')
})
