import { mkdir, copyFile, access } from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const stockfishRoot = path.join(root, 'node_modules', 'stockfish');
const stockfishBin = path.join(stockfishRoot, 'bin');
const outputDir = path.join(root, 'static', 'engines');

const filesToCopy = [
	'stockfish-18-lite-single.js',
	'stockfish-18-lite-single.wasm',
	'Copying.txt'
];

async function ensureExists(filePath) {
	await access(filePath, constants.R_OK);
}

async function main() {
	await ensureExists(stockfishRoot);
	await ensureExists(stockfishBin);

	await mkdir(outputDir, { recursive: true });

	for (const file of filesToCopy) {
		const source = file === 'Copying.txt' ? path.join(stockfishRoot, file) : path.join(stockfishBin, file);
		const destination = path.join(outputDir, file);
		await ensureExists(source);
		await copyFile(source, destination);
	}

	console.log(`Bundled Stockfish assets to ${path.relative(root, outputDir)}`);
}

main().catch((error) => {
	console.error('Failed to bundle Stockfish assets:', error instanceof Error ? error.message : error);
	process.exitCode = 1;
});
