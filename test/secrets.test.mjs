import assert from 'node:assert/strict'
import { test } from 'node:test'
import secrets from '../src/secrets.cjs'

// Les faux secrets sont assemblés à l'exécution : aucun n'apparaît tel quel dans ce fichier.
const alnum = (n) => 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'.repeat(3).slice(0, n)
const upper = (n) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'.repeat(3).slice(0, n)
const FAKES = {
	'aws-access-key-id': `AKIA${upper(16)}`,
	'github-token': `ghp_${alnum(36)}`,
	'github-fine-grained-token': `github_pat_${alnum(82)}`,
	'anthropic-api-key': `sk-ant-api03-${alnum(40)}`,
	'openai-api-key': `sk-proj-${alnum(40)}`,
	'google-api-key': `AIza${alnum(35)}`,
	'slack-token': `xoxb-${alnum(12)}-${alnum(12)}`,
	'stripe-key': `sk_live_${alnum(24)}`,
	'private-key-block': `-----BEGIN ${'RSA'} PRIVATE KEY-----`,
	jwt: `eyJ${alnum(20)}.eyJ${alnum(20)}.${alnum(20)}`,
	'cloudflare-api-token': `CLOUDFLARE_API_TOKEN=${alnum(40)}`,
	'generic-secret-assignment': `const apiKey = '${alnum(32)}'`,
}

test('chaque motif a son faux secret', () => {
	assert.deepEqual(secrets.PATTERNS.map(([name]) => name).sort(), Object.keys(FAKES).sort())
})

for (const [name, fake] of Object.entries(FAKES)) {
	test(`refuse : ${name}`, () => {
		const [found] = secrets.scanText(`première ligne\nvaleur : ${fake}`)
		assert.equal(found?.pattern, name)
		assert.equal(found.line, 2)
		assert.equal(found.excerpt.includes(fake), false)
	})
}

test('ne lit que les lignes ajoutées d’un diff', () => {
	const fake = FAKES['github-token']
	assert.equal(secrets.scanDiff(`+++ b/a.js\n@@ -1 +0,0 @@\n-${fake}`).length, 0)
	assert.deepEqual(
		secrets.scanDiff(`+++ b/a.js\n@@ -0,0 +7 @@\n+${fake}`).map((f) => [f.file, f.line]),
		[['a.js', 7]],
	)
})
