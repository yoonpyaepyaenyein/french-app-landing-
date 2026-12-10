import { defineConfig } from 'vite';
import { brandPlugin, loadBrand } from './scripts/brand.mjs';

// One build per brand: `vite build --mode ouest-france` writes
// dist/ouest-france/, served by that server's nginx at /download/.
export default defineConfig(({ mode }) => {
	const brand = loadBrand(mode);
	return {
		base: '/download/',
		plugins: [brandPlugin(brand)],
		build: {
			outDir: `dist/${brand.id}`,
			emptyOutDir: true,
			assetsInlineLimit: 0,
		},
	};
});
