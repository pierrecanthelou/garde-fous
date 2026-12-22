#!/usr/bin/env node
/**
 * Lance les contrôles de garde-fous.config.json, dans l'ordre. Si tous passent, enregistre
 * l'empreinte du code : la porte de commit n'accepte que des empreintes enregistrées ici.
 */
import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import projet from '../src/projet.cjs'

const root = projet.repoRoot(process.cwd())
const config = projet.loadConfig(root)
const before = projet.hashWorkingTree(root, config)

for (const check of config.checks) {
	console.log(`\n▸ ${check}`)
	const res = spawnSync(check, { cwd: root, stdio: 'inherit', shell: true })
	if (res.status !== 0) {
		console.error(`✗ ${check} a échoué. Rien n'est enregistré.`)
		process.exit(1)
	}
}

const hash = projet.hashWorkingTree(root, config)
if (hash !== before) {
	console.error('✗ Le code a changé pendant la vérification. Relancez-la.')
	process.exit(1)
}

const stateDir = join(root, '.claude', 'state')
mkdirSync(stateDir, { recursive: true })
appendFileSync(join(stateDir, 'verifications.jsonl'), `${JSON.stringify({ hash })}\n`)
console.log(`\n✓ Vérifié (${hash.slice(0, 12)})`)
