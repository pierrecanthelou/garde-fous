import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'

const HERE = resolve(import.meta.dirname, '..')
let root

function git(...args) {
	const res = spawnSync('git', args, { cwd: root, encoding: 'utf8' })
	assert.equal(res.status, 0, res.stderr)
}

function write(path, content) {
	mkdirSync(join(root, path, '..'), { recursive: true })
	writeFileSync(join(root, path), content)
}

function run(script, input) {
	const env = { ...process.env }
	delete env.NODE_TEST_CONTEXT
	return spawnSync(process.execPath, [join(HERE, script)], { cwd: root, encoding: 'utf8', input, env })
}

/** Ce que la porte répond à une commande : null si elle laisse passer, sinon la raison du refus. */
function gate(command, cwd = root) {
	const res = run('hooks/porte-commit.mjs', JSON.stringify({ cwd, tool_input: { command } }))
	assert.equal(res.status, 0, res.stderr)
	return JSON.parse(res.stdout).hookSpecificOutput?.permissionDecisionReason ?? null
}

function verify() {
	return run('scripts/verifier.mjs').status
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'garde-'))
	git('init', '-q', '-b', 'main')
	git('config', 'user.email', 'test@example.com')
	git('config', 'user.name', 'Test')
	git('config', 'commit.gpgsign', 'false')
	write('.gitignore', '.claude/\n')
	write('garde-fous.config.json', JSON.stringify({ checks: ['node src/a.js'], expensivePaths: ['src/auth/'] }))
	write('src/a.js', 'process.exit(0)\n')
	git('add', '.')
	git('commit', '-qm', 'depart')
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

test('refuse du code non vérifié, puis l’accepte une fois vérifié', () => {
	write('src/a.js', '// nouveau\n')
	git('add', '.')
	assert.match(gate('git commit -m x'), /a changé/)
	assert.equal(verify(), 0)
	assert.equal(gate('git commit -m x'), null)
})

test('un contrôle en échec n’enregistre rien', () => {
	write('src/a.js', 'process.exit(1)\n')
	git('add', '.')
	assert.equal(verify(), 1)
	assert.match(gate('git commit -m x'), /a changé/)
})

test('ne se laisse pas contourner par « git add && git commit »', () => {
	write('src/a.js', '// nouveau\n')
	assert.match(gate('git add . && git commit -m x'), /a changé/)
	assert.match(gate('git commit -am x'), /a changé/)
})

test('laisse passer la documentation seule', () => {
	write('README.md', 'bonjour\n')
	git('add', '.')
	assert.equal(gate('git commit -m x'), null)
})

test('refuse un secret, même dans un fichier pas encore ajouté', () => {
	write('notes.md', `cle ghp_${'a1B2'.repeat(9)}\n`)
	assert.match(gate('git add . && git commit -m x'), /secret probable/)
	git('add', '.')
	assert.match(gate('git commit -m x'), /secret probable/)
})

test('exige une relecture sur une zone sensible', () => {
	git('switch', '-qc', 'feat/x')
	write('src/auth/cle.js', '// auth\n')
	git('add', '.')
	assert.equal(verify(), 0)
	assert.match(gate('git commit -m x'), /zone sensible/)
	write('.claude/reviews/feat-x.md', 'relu\n')
	assert.equal(gate('git commit -m x'), null)
})

test('refuse de fusionner une branche jamais vérifiée', () => {
	git('switch', '-qc', 'feat/x')
	write('src/a.js', '// branche\n')
	git('commit', '-qam', 'branche')
	git('switch', '-q', 'main')
	assert.match(gate('git merge feat/x'), /jamais été validé/)
	git('switch', '-q', 'feat/x')
	assert.match(gate('git checkout main && git merge feat/x'), /jamais été validé/)
	assert.equal(verify(), 0)
	git('switch', '-q', 'main')
	assert.equal(gate('git merge feat/x'), null)
})

test('refuse --no-verify et note les contournements motivés', () => {
	write('src/a.js', '// nouveau\n')
	git('add', '.')
	assert.match(gate('git commit --no-verify -m x'), /contournement/)
	assert.match(gate('GARDE_BYPASS=1 git commit -m x'), /raison/)
	assert.equal(gate('GARDE_BYPASS="CI en panne ce matin" git commit -m x'), null)
	const log = readFileSync(join(root, '.claude/state/contournements.jsonl'), 'utf8')
	assert.match(log, /CI en panne ce matin/)
})

test('reste active quand l’agent travaille dans un sous-dossier', () => {
	write('src/a.js', '// nouveau\n')
	assert.match(gate('git add . && git commit -m x', join(root, 'src')), /a changé/)
})

test('ignore les fins de ligne converties par git sous Windows', () => {
	git('config', 'core.autocrlf', 'true')
	git('switch', '-qc', 'feat/x')
	write('src/a.js', '// branche\n')
	git('commit', '-qam', 'branche')
	git('switch', '-q', 'main')
	git('switch', '-q', 'feat/x')
	assert.match(readFileSync(join(root, 'src/a.js'), 'utf8'), /\r\n/)
	assert.equal(verify(), 0)
	git('switch', '-q', 'main')
	assert.equal(gate('git merge feat/x'), null)
})
