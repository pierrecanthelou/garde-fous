import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import cliquet from '../src/cliquet.cjs'

const HERE = resolve(import.meta.dirname, '..')

test('compte les erreurs par fichier et repère celles qui montent', () => {
	const counts = cliquet.countErrors(
		"src\\a.ts(1,2): error TS2322: x\nsrc/a.ts(3,1): error TS2554: y\nsrc/b.ts(1,1): error TS1: z",
	)
	assert.deepEqual(counts, { 'src/a.ts': 2, 'src/b.ts': 1 })
	assert.deepEqual(cliquet.regressions(counts, { 'src/a.ts': 2 }), [{ file: 'src/b.ts', floor: 0, count: 1 }])
})

test('le cliquet descend, ne remonte pas, et refuse un projet sans test', () => {
	const root = mkdtempSync(join(tmpdir(), 'cliquet-'))
	const put = (name, content) => writeFileSync(join(root, name), content)
	const run = (...args) =>
		spawnSync(process.execPath, [join(HERE, 'scripts/cliquet-types.mjs'), ...args], { cwd: root, encoding: 'utf8' })
	try {
		put('package.json', '{}')
		symlinkSync(join(HERE, 'node_modules'), join(root, 'node_modules'), 'junction')
		const options = { strict: true, types: [], skipLibCheck: true }
		put('tests.json', JSON.stringify({ compilerOptions: options, include: ['*.ts'] }))
		put('vide.json', JSON.stringify({ compilerOptions: options, files: ['b.ts'] }))
		put('b.ts', 'export {}\n')
		const bad = "export const x: number = 'a'\n"
		put('a.test.ts', bad)

		assert.equal(run('tests.json').status, 1, 'sans plancher, il refuse')
		assert.equal(run('tests.json', '--baisser').status, 0)
		assert.equal(run('tests.json').status, 0, 'au plancher, il accepte')
		put('a.test.ts', `${bad}export const y: number = 'b'\n`)
		assert.equal(run('tests.json').status, 1, 'une erreur de plus, il refuse')
		assert.equal(run('tests.json', '--baisser').status, 1, 'il ne remonte pas le plancher')
		put('a.test.ts', 'export const x = 1\n')
		assert.equal(run('tests.json', '--baisser').status, 0)
		put('a.test.ts', bad)
		assert.equal(run('tests.json').status, 1, 'l’erreur corrigée ne peut pas revenir')
		assert.match(run('vide.json').stderr, /aucun fichier de test/)
	} finally {
		rmSync(root, { recursive: true, force: true })
	}
})
