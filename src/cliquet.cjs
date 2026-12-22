// Cliquet : un nombre d'erreurs par fichier, qui n'a le droit que de descendre.
'use strict'

const ERROR_LINE = /^(.+?)\((\d+),(\d+)\): error TS\d+:/

/** Compte les erreurs par fichier dans une sortie de `tsc --pretty false`. */
function countErrors(output) {
	const counts = {}
	for (const line of output.split(/\r?\n/)) {
		const match = ERROR_LINE.exec(line)
		if (!match) continue
		const file = match[1].replaceAll('\\', '/')
		counts[file] = (counts[file] ?? 0) + 1
	}
	return counts
}

/** Les fichiers qui ont plus d'erreurs que leur plancher. Un fichier inconnu a un plancher de 0. */
function regressions(counts, floor) {
	return Object.entries(counts)
		.filter(([file, count]) => count > (floor[file] ?? 0))
		.map(([file, count]) => ({ file, floor: floor[file] ?? 0, count }))
}

module.exports = { countErrors, regressions }
