/**
 * Liste de clés autorisées pour un Worker Cloudflare.
 *
 * Le secret CLES_AUTORISEES contient des empreintes SHA-256, jamais les clés. Sans secret, ou avec un
 * secret mal formé, tout est refusé.
 */

const HEX_SHA256 = /^[0-9a-f]{64}$/

export async function sha256(text) {
	const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
	return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export function parseAllowlist(secret) {
	return (secret ?? '')
		.split(/[\s,]+/)
		.map((entry) => entry.toLowerCase())
		.filter((entry) => HEX_SHA256.test(entry))
}

/** Compare sans s'arrêter à la première différence. */
export function constantTimeEqual(a, b) {
	if (a.length !== b.length) return false
	let diff = 0
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
	return diff === 0
}

export async function isAllowedKey(key, secret) {
	const digest = await sha256(key)
	let allowed = false
	for (const entry of parseAllowlist(secret)) {
		if (constantTimeEqual(digest, entry)) allowed = true
	}
	return allowed
}

/** À appeler en premier dans le Worker, avant tout accès aux données ou à un modèle. */
export async function requireKey(request, env) {
	const key = request.headers.get('X-Api-Key')
	if (key && (await isAllowedKey(key, env.CLES_AUTORISEES))) return null
	return Response.json({ error: 'unauthorized' }, { status: 401 })
}
