// Lit la configuration et calcule l'empreinte du code du projet surveillé.
'use strict'

const { createHash } = require('node:crypto')
const { spawnSync } = require('node:child_process')
const { existsSync, readFileSync, readdirSync, statSync } = require('node:fs')
const { join } = require('node:path')

const DEFAULTS = {
	codeDirs: ['src'],
	codeFiles: ['package.json'],
	codeExtensions: ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.json'],
	integrationBranches: ['main', 'master'],
	checks: ['npm test'],
	expensivePaths: [],
}

function loadConfig(root) {
	const file = join(root, 'garde-fous.config.json')
	return existsSync(file) ? { ...DEFAULTS, ...JSON.parse(readFileSync(file, 'utf8')) } : DEFAULTS
}

/** Sortie brute de git, ou null en cas d'échec. */
function git(root, args, input) {
	const res = spawnSync('git', args, { cwd: root, input, maxBuffer: 256 * 1024 * 1024 })
	return res.status === 0 ? res.stdout : null
}

function gitText(root, args) {
	return git(root, args)?.toString('utf8') ?? ''
}

/** La racine du dépôt où la commande s'exécute, même depuis un sous-dossier ou un worktree. */
function repoRoot(cwd) {
	return gitText(cwd, ['rev-parse', '--show-toplevel']).trim() || cwd
}

function isCodePath(config, path) {
	if (config.codeFiles.includes(path)) return true
	if (!config.codeDirs.some((dir) => path.startsWith(`${dir}/`))) return false
	return config.codeExtensions.some((ext) => path.endsWith(ext))
}

/** Git peut convertir les fins de ligne (Windows) : CRLF et LF donnent la même empreinte. */
function normalizeEol(content) {
	return Buffer.from(content.toString('latin1').replaceAll('\r\n', '\n'), 'latin1')
}

function digest(entries) {
	const hash = createHash('sha256')
	for (const { path, content } of entries.sort((a, b) => (a.path < b.path ? -1 : 1))) {
		hash.update(path).update('\0').update(normalizeEol(content)).update('\0')
	}
	return hash.digest('hex')
}

/** Empreinte du code dans le dossier de travail. Le contenu compte, pas la date des fichiers. */
function hashWorkingTree(root, config) {
	const listed = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
	if (listed === null) throw new Error('garde-fous : ce dossier n’est pas un dépôt git')
	const paths = [...new Set(listed.toString('utf8').split('\0'))]
		.filter((path) => path && isCodePath(config, path) && existsSync(join(root, path)))
	return digest(paths.map((path) => ({ path, content: readFileSync(join(root, path)) })))
}

/** La même empreinte, calculée sur une branche : c'est elle qu'on contrôle avant une fusion. */
function hashRef(root, config, ref) {
	const tree = git(root, ['ls-tree', '-r', '-z', ref])
	if (tree === null) throw new Error(`garde-fous : référence inconnue ${ref}`)
	const entries = tree
		.toString('utf8')
		.split('\0')
		.filter(Boolean)
		.map((line) => {
			const [meta, path] = line.split('\t')
			const [, type, sha] = meta.split(' ')
			return { type, sha, path }
		})
		.filter((e) => e.type === 'blob' && isCodePath(config, e.path))
		.map((e) => ({ path: e.path, content: git(root, ['cat-file', 'blob', e.sha]) }))
	return digest(entries)
}

/** `dossier/` couvre un dossier, `prefixe*` un début de chemin, sinon c'est un fichier exact. */
function matchesPath(path, pattern) {
	if (pattern.endsWith('/')) return path.startsWith(pattern)
	if (pattern.endsWith('*')) return path.startsWith(pattern.slice(0, -1))
	return path === pattern
}

function expensiveFiles(paths, config) {
	return paths.filter((path) => config.expensivePaths.some((p) => matchesPath(path, p)))
}

/**
 * Le fichier de relecture qui porte le nom de la branche, ou null.
 * Sur la branche principale, seule une relecture de moins de 24 heures compte.
 */
function reviewFor(root, config, branch, now = Date.now()) {
	const dir = join(root, '.claude', 'reviews')
	const slug = branch.replaceAll('/', '-')
	const file = join(dir, `${slug}.md`)
	if (!existsSync(dir) || !readdirSync(dir).includes(`${slug}.md`)) return null
	const tooOld = now - statSync(file).mtimeMs > 24 * 60 * 60 * 1000
	return config.integrationBranches.includes(branch) && tooOld ? null : `${slug}.md`
}

module.exports = {
	loadConfig,
	gitText,
	repoRoot,
	isCodePath,
	hashWorkingTree,
	hashRef,
	matchesPath,
	expensiveFiles,
	reviewFor,
}
