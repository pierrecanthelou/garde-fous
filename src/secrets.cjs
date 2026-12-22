// Cherche des secrets dans un texte ou dans les lignes ajoutées d'un diff.
'use strict'

const { readFileSync } = require('node:fs')

const PATTERNS = [
	['aws-access-key-id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
	['github-token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}\b/],
	['github-fine-grained-token', /\bgithub_pat_[A-Za-z0-9_]{80,}\b/],
	['anthropic-api-key', /\bsk-ant-[A-Za-z0-9_-]{20,}/],
	['openai-api-key', /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/],
	['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/],
	['slack-token', /\bxox[abprs]-[0-9A-Za-z-]{10,}\b/],
	['stripe-key', /\b[sr]k_(?:live|test)_[0-9a-zA-Z]{20,}\b/],
	['private-key-block', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY(?: BLOCK)?-----/],
	['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
	['cloudflare-api-token', /\b(?:CF|CLOUDFLARE)_?API_?TOKEN\b\s*[:=]\s*["']?[A-Za-z0-9_-]{40}\b/i],
	[
		'generic-secret-assignment',
		/\b(?:api[_-]?key|secret|password|passwd|token|auth[_-]?key|private[_-]?key)\b\s*[:=]\s*["'][A-Za-z0-9+/=_-]{24,}["']/i,
	],
]

// Valeurs d'exemple qu'une affectation a le droit de contenir.
const PLACEHOLDER_RE =
	/(?:\$\{|process\.env|env\.|import\.meta|<[^>]+>|xxx|example|placeholder|your[_-]|changeme|redacted|dummy|sample|\bTODO\b)/i

function scanText(text, { file = '' } = {}) {
	const findings = []
	const lines = String(text).split(/\r?\n/)
	lines.forEach((line, i) => {
		for (const [name, re] of PATTERNS) {
			const m = line.match(re)
			if (!m) continue
			if (name === 'generic-secret-assignment' && PLACEHOLDER_RE.test(line)) continue
			findings.push({ file, line: i + 1, pattern: name, excerpt: redact(m[0]) })
			break
		}
	})
	return findings
}

// Montre la forme du secret sans jamais le recopier dans un journal.
function redact(token) {
	if (token.length <= 12) return `${token.slice(0, 4)}…`
	return `${token.slice(0, 8)}…(${token.length} chars)`
}

function scanFile(path) {
	let text
	try {
		text = readFileSync(path, 'utf8')
	} catch {
		return []
	}
	return scanText(text, { file: path })
}

// Lignes ajoutées seulement : supprimer un secret est la bonne chose à faire.
function scanDiff(diffText) {
	const findings = []
	let file = ''
	let lineNo = 0
	for (const raw of String(diffText).split(/\r?\n/)) {
		if (raw.startsWith('+++ ')) {
			file = raw.slice(4).replace(/^b\//, '')
			continue
		}
		if (raw.startsWith('@@')) {
			const m = raw.match(/\+(\d+)/)
			lineNo = m ? Number(m[1]) : 0
			continue
		}
		if (raw.startsWith('+') && !raw.startsWith('+++')) {
			for (const f of scanText(raw.slice(1), { file })) findings.push({ ...f, line: lineNo })
			lineNo += 1
		} else if (raw.startsWith(' ')) {
			lineNo += 1
		}
	}
	return findings
}

module.exports = { PATTERNS, scanText, scanFile, scanDiff, redact }
