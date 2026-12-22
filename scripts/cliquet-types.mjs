#!/usr/bin/env node
/**
 * Vérifie les types sans exiger zéro erreur dès le premier jour.
 *
 *   node scripts/cliquet-types.mjs tsconfig.tests.json            compare au plancher
 *   node scripts/cliquet-types.mjs tsconfig.tests.json --baisser  enregistre un plancher plus bas
 *
 * Le plancher vit dans cliquet-types.json, à committer. Limite connue : il compte les erreurs par
 * fichier, pas leur identité. Une erreur remplacée par une autre dans le même fichier passe.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import cliquet from '../src/cliquet.cjs'

const root = process.cwd()
const project = process.argv[2]
const lower = process.argv.includes('--baisser')
const floorFile = join(root, 'cliquet-types.json')

function fail(message) {
	console.error(`✗ ${message}`)
	process.exit(1)
}

if (!project || project.startsWith('--')) fail('indiquez le tsconfig à vérifier.')

const tsc = createRequire(join(root, 'package.json')).resolve('typescript/bin/tsc')
function run(...args) {
	return spawnSync(process.execPath, [tsc, '--noEmit', '-p', project, '--pretty', 'false', ...args], {
		cwd: root,
		encoding: 'utf8',
		maxBuffer: 64 * 1024 * 1024,
	})
}

const result = run()
const counts = cliquet.countErrors(result.stdout)
const total = Object.values(counts).reduce((a, b) => a + b, 0)

// tsc peut échouer sans nommer de fichier (configuration cassée). Zéro erreur comptée n'est alors
// pas un succès.
if (result.status !== 0 && total === 0) fail(`tsc n'a pas tourné :\n${result.stdout}${result.stderr}`)

// `exclude` s'hérite par `extends` : un tsconfig peut ne vérifier aucun test sans rien dire.
const tests = run('--listFilesOnly')
	.stdout.split(/\r?\n/)
	.filter((path) => /\.test\.tsx?$/.test(path) && !path.includes('node_modules'))
if (tests.length === 0) fail(`${project} ne contient aucun fichier de test.`)

const known = existsSync(floorFile)
const floor = known ? JSON.parse(readFileSync(floorFile, 'utf8')) : {}
if (!known && !lower) fail('aucun plancher : lancez la commande avec --baisser pour le créer.')

const worse = known ? cliquet.regressions(counts, floor) : []
if (worse.length > 0) {
	fail(worse.map((r) => `${r.file} : ${r.floor} → ${r.count} erreur(s)`).join('\n  '))
}

if (lower) writeFileSync(floorFile, `${JSON.stringify(counts, null, '\t')}\n`)
console.log(`✓ ${total} erreur(s), aucun fichier au-dessus de son plancher (${tests.length} tests lus)`)
