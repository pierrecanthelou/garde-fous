import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constantTimeEqual, isAllowedKey, requireKey, sha256 } from '../worker/auth.mjs'

const request = (key) => new Request('https://exemple.test', { headers: key ? { 'X-Api-Key': key } : {} })

test('refuse tout sans secret, ou avec un secret mal formé', async () => {
	for (const secret of [undefined, '', 'pas-une-empreinte']) {
		assert.equal(await isAllowedKey('cle', secret), false)
	}
})

test('accepte seulement les clés dont l’empreinte est listée', async () => {
	const secret = `${await sha256('cle-1')}\n${await sha256('cle-2')}`
	assert.equal(await isAllowedKey('cle-1', secret), true)
	assert.equal(await isAllowedKey('cle-2', secret), true)
	assert.equal(await isAllowedKey('cle-3', secret), false)
})

test('répond 401 sans clé ou avec une clé inventée', async () => {
	const env = { CLES_AUTORISEES: await sha256('cle') }
	assert.equal((await requireKey(request(), env)).status, 401)
	assert.equal((await requireKey(request('autre'), env)).status, 401)
	assert.equal(await requireKey(request('cle'), env), null)
})

test('compare deux empreintes', () => {
	assert.equal(constantTimeEqual('ab', 'ab'), true)
	assert.equal(constantTimeEqual('ab', 'ac'), false)
	assert.equal(constantTimeEqual('ab', 'abc'), false)
})
