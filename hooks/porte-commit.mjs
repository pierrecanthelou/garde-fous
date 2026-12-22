#!/usr/bin/env node
/**
 * Porte de commit : un hook PreToolUse de Claude Code.
 *
 * Il lit la commande que l'agent veut lancer et la refuse si :
 *   - elle ajoute ce qui ressemble à un secret ;
 *   - elle touche une zone sensible sans relecture enregistrée pour la branche ;
 *   - elle contient du code que `verifier.mjs` n'a pas validé dans son état actuel ;
 *   - elle fusionne dans la branche principale du code jamais validé ;
 *   - elle demande `--no-verify`.
 *
 * Contournement : GARDE_BYPASS="une vraie raison" git commit …
 * La raison est écrite dans .claude/state/contournements.jsonl.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import detection from '../src/detection.cjs'
import projet from '../src/projet.cjs'
import secrets from '../src/secrets.cjs'

const TEXT_FILE = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|toml|ya?ml|txt|html|css|env|example)$/i

let payload
try {
	payload = JSON.parse(readFileSync(0, 'utf8'))
} catch {
	payload = null
}
const root = projet.repoRoot(payload?.cwd ?? process.cwd())
const command = payload?.tool_input?.command ?? ''
const stateDir = join(root, '.claude', 'state')

function answer(body) {
	process.stdout.write(JSON.stringify(body))
	process.exit(0)
}

function refuse(reason) {
	answer({
		systemMessage: `✗ Porte de commit : ${reason}`,
		hookSpecificOutput: {
			hookEventName: 'PreToolUse',
			permissionDecision: 'deny',
			permissionDecisionReason: reason,
		},
	})
}

function lines(text) {
	return text.split(/\r?\n/).filter(Boolean)
}

function refuseSecrets(findings) {
	if (findings.length === 0) return
	const where = findings.slice(0, 5).map((f) => `${f.file}:${f.line} (${f.pattern})`)
	refuse(`secret probable dans ${where.join(', ')}. Retirez-le, et changez-le s'il était réel.`)
}

function verifiedHashes() {
	const file = join(stateDir, 'verifications.jsonl')
	if (!existsSync(file)) return new Set()
	return new Set(
		lines(readFileSync(file, 'utf8')).flatMap((line) => {
			try {
				return [JSON.parse(line).hash]
			} catch {
				return []
			}
		}),
	)
}

const isCommit = detection.isCommitInvocation(command)
const isMerge = detection.isMergeInvocation(command)
if (!isCommit && !isMerge) answer({})

const config = projet.loadConfig(root)
const branch = projet.gitText(root, ['symbolic-ref', '--short', '-q', 'HEAD']).trim() || 'HEAD'

const bypass = detection.extractBypassReason(command)
if (bypass !== null) {
	if (!detection.isAcceptableBypassReason(bypass)) {
		refuse('contournement refusé : la raison doit contenir au moins deux mots et douze caractères.')
	}
	mkdirSync(stateDir, { recursive: true })
	const entry = { at: new Date().toISOString(), branch, reason: bypass }
	appendFileSync(join(stateDir, 'contournements.jsonl'), `${JSON.stringify(entry)}\n`)
	answer({ systemMessage: `⚠ Porte de commit contournée : ${bypass}` })
}

if (detection.hasNoVerify(command)) {
	refuse('`--no-verify` est un contournement : donnez la raison avec GARDE_BYPASS="…".')
}

if (isMerge) {
	const onMain =
		config.integrationBranches.includes(branch) || detection.checksOutIntegrationBranch(command)
	const ref = detection.mergeSourceRef(command)
	const exists = projet.gitText(root, ['rev-parse', '--verify', '-q', `${ref}^{commit}`]).trim()
	if (onMain && exists) {
		const target = config.integrationBranches.includes(branch)
			? 'HEAD'
			: config.integrationBranches.find((b) => projet.gitText(root, ['rev-parse', '-q', '--verify', b]))
		const range = `${target}...${ref}`
		refuseSecrets(secrets.scanDiff(projet.gitText(root, ['diff', '-U0', range])))
		const changed = lines(projet.gitText(root, ['diff', '--name-only', range]))
		const touchesCode = changed.some((path) => projet.isCodePath(config, path))
		if (touchesCode && !verifiedHashes().has(projet.hashRef(root, config, ref))) {
			refuse(`le code de ${ref} n'a jamais été validé. Placez-vous dessus et lancez la vérification.`)
		}
	}
	if (!isCommit) answer({})
}

let files = lines(projet.gitText(root, ['diff', '--cached', '--name-only']))
const stagesItself = detection.stagesWithinCommand(command)
if (stagesItself) {
	// L'index ne contient pas encore ce que la commande va ajouter. On contrôle tout ce qui a
	// changé : au pire on vérifie trop, jamais trop peu.
	const changed = [
		...lines(projet.gitText(root, ['diff', '--name-only', 'HEAD'])),
		...lines(projet.gitText(root, ['ls-files', '--others', '--exclude-standard'])),
	]
	files = [...new Set([...files, ...changed])]
}

refuseSecrets(secrets.scanDiff(projet.gitText(root, ['diff', '--cached', '-U0'])))
if (stagesItself) {
	refuseSecrets(
		files
			.filter((path) => TEXT_FILE.test(path) && existsSync(join(root, path)))
			.flatMap((path) => secrets.scanFile(join(root, path)).map((f) => ({ ...f, file: path }))),
	)
}

const sensitive = projet.expensiveFiles(files, config)
if (sensitive.length > 0 && !projet.reviewFor(root, config, branch)) {
	refuse(
		`${sensitive.join(', ')} : zone sensible sans relecture. Attendu : .claude/reviews/${branch.replaceAll('/', '-')}.md`,
	)
}

if (files.some((path) => projet.isCodePath(config, path))) {
	if (!verifiedHashes().has(projet.hashWorkingTree(root, config))) {
		refuse('le code a changé depuis la dernière vérification réussie. Lancez scripts/verifier.mjs, puis recommencez.')
	}
}

answer({})
