import assert from 'node:assert/strict'
import { test } from 'node:test'
import d from '../src/detection.cjs'

test('reconnaît un commit, même enchaîné ou lancé depuis un autre dossier', () => {
	for (const command of [
		'git commit -m "x"',
		'npm test && git commit -m "x"',
		'npm test; if ($?) { git commit -m "x" }',
		'git -C ../autre commit -m "x"',
		'git -c user.name=x commit -m "x"',
	]) {
		assert.equal(d.isCommitInvocation(command), true, command)
	}
})

test('ne confond pas une phrase avec une commande', () => {
	assert.equal(d.isCommitInvocation("cat <<'EOF'\nun texte qui parle de git commit\nEOF"), false)
	assert.equal(d.isCommitInvocation('git status'), false)
})

test('voit une commande qui prépare elle-même ses fichiers', () => {
	assert.equal(d.stagesWithinCommand('git add . && git commit -m x'), true)
	assert.equal(d.stagesWithinCommand('git commit -am x'), true)
	assert.equal(d.stagesWithinCommand('git commit --amend'), false)
})

test('trouve la branche fusionnée malgré les options', () => {
	assert.equal(d.mergeSourceRef('git merge --no-ff -m "fusion x" feat/y'), 'feat/y')
	assert.equal(d.mergeSourceRef('git merge --abort'), null)
})

test('exige une vraie raison pour contourner', () => {
	assert.equal(d.extractBypassReason('GARDE_BYPASS="CI en panne ce matin" git commit'), 'CI en panne ce matin')
	assert.equal(d.extractBypassReason('git commit'), null)
	assert.equal(d.isAcceptableBypassReason('1'), false)
	assert.equal(d.isAcceptableBypassReason(d.extractBypassReason('GARDE_BYPASS= git commit')), false)
	assert.equal(d.isAcceptableBypassReason('CI en panne ce matin'), true)
})
