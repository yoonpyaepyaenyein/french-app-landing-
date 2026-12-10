// Builds every brand into dist/<id>/ and lists store links still missing.
import { build } from 'vite';
import { brandIds, loadBrand, missingStoreLinks } from './brand.mjs';

const warnings = [];
for (const id of brandIds()) {
	await build({ mode: id, logLevel: 'warn' });
	console.log(`built dist/${id}/`);
	const missing = missingStoreLinks(loadBrand(id));
	if (missing.length) warnings.push(`${id}: no ${missing.join(' or ')} link yet`);
}

if (warnings.length) {
	console.warn(
		`\nStore links to fill in brands/<id>/brand.json (shown as "coming soon"):\n  ${warnings.join('\n  ')}`,
	);
}
