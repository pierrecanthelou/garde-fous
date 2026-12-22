// Reconnaît, dans le texte d'une commande, un commit, une fusion ou un contournement.
// Fonctions pures : elles se testent sans dépôt git.
'use strict'

// Un message de commit peut contenir les mots « git commit » : on masque les blocs cités.
function stripQuotedBodies(command) {
	return command
		.replace(/<<-?\s*['"]?(\w+)['"]?[\s\S]*?\n\s*\1\b/g, '<<HEREDOC>>')
		.replace(/@'[\s\S]*?'@/g, '@BLOCK@')
		.replace(/@"[\s\S]*?"@/g, '@BLOCK@')
}

// Les options globales (`git -C dossier commit`) sont acceptées avant la sous-commande.
const GIT_COMMIT_RE = /\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*commit\b/
const GIT_MERGE_RE = /\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*merge\b([^|&;\n]*)/

function isCommitInvocation(command) {
	return GIT_COMMIT_RE.test(stripQuotedBodies(command))
}

function isMergeInvocation(command) {
	return mergeSourceRef(command) !== null
}

function mergeSourceRef(command) {
	const m = stripQuotedBodies(command).match(GIT_MERGE_RE)
	if (!m) return null
	const words = m[1].match(/"[^"]*"|'[^']*'|\S+/g) ?? []
	if (words.some((w) => /^--(abort|continue|quit)$/.test(w))) return null
	const optionWithValue = new Set([
		'-m',
		'-F',
		'-S',
		'--gpg-sign',
		'--strategy',
		'-s',
		'-X',
		'--strategy-option',
		'--into-name',
	])
	for (let i = 0; i < words.length; i += 1) {
		const w = words[i]
		if (optionWithValue.has(w)) {
			i += 1
			continue
		}
		if (w.startsWith('-')) continue
		return w.replace(/^["']|["']$/g, '')
	}
	return null
}

// `git checkout main && git merge x` : au moment du contrôle, on est encore sur l'autre branche.
const CHECKOUT_INTEGRATION_RE = /\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*(?:checkout|switch)\s+(?:master|main)\b/

function checksOutIntegrationBranch(command) {
	return CHECKOUT_INTEGRATION_RE.test(stripQuotedBodies(command))
}

const NO_VERIFY_RE = /\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*(?:commit|merge)\b[^|&;\n]*\s(?:--no-verify|-n)\b/

function hasNoVerify(command) {
	return NO_VERIFY_RE.test(stripQuotedBodies(command))
}

// La raison est une chaîne citée ou un seul mot ; `GARDE_BYPASS= git commit` ne compte pas.
const BYPASS_RE =
	/(?:GARDE_BYPASS=|\$env:GARDE_BYPASS\s*=\s*)(?:"([^"\n]*)"|'([^'\n]*)'|([^\s;|&'"]*))/

function extractBypassReason(command) {
	const m = command.match(BYPASS_RE)
	if (!m) return null
	return (m[1] ?? m[2] ?? m[3] ?? '').trim()
}

const MIN_BYPASS_REASON_CHARS = 12

function isAcceptableBypassReason(reason) {
	if (typeof reason !== 'string') return false
	const trimmed = reason.trim()
	return trimmed.length >= MIN_BYPASS_REASON_CHARS && trimmed.split(/\s+/).length >= 2
}

// `git add … && git commit` : l'index est encore vide quand le contrôle s'exécute.
// Sans ce cas, toute commande composée passe sans être vérifiée.
const STAGES_RE = /\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*(?:add|rm|mv)\b|\bgit\s+(?:-[cC]\s+\S+\s+|--?[\w-]+(?:=\S+)?\s+)*commit\b[^|&;\n]*\s-(?:-all\b|a[a-z]*\b)/

function stagesWithinCommand(command) {
	return STAGES_RE.test(stripQuotedBodies(command))
}

module.exports = {
	stripQuotedBodies,
	isCommitInvocation,
	isMergeInvocation,
	mergeSourceRef,
	checksOutIntegrationBranch,
	hasNoVerify,
	extractBypassReason,
	isAcceptableBypassReason,
	MIN_BYPASS_REASON_CHARS,
	stagesWithinCommand,
}
