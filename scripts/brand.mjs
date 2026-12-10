// Loads one brand (brands/<id>/brand.json, its app-icon.png and the shared copy
// in content/, which a brand can override under "copy") and fills the
// {{placeholders}} in index.html before Vite processes it, so Vite still
// bundles and hashes the images and the CSS it finds there.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

export const brandIds = () =>
	readdirSync(join(root, 'brands'), { withFileTypes: true })
		.filter(entry => entry.isDirectory())
		.map(entry => entry.name)
		.sort();

const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

const escapeHtml = value =>
	String(value)
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;');

const isHttps = value => /^https:\/\/\S+$/.test(value);

export function loadBrand(id) {
	const ids = brandIds();
	if (!ids.includes(id)) {
		throw new Error(
			`Unknown brand "${id}". Run with --mode <brand>, one of: ${ids.join(', ')}`,
		);
	}

	const dir = join(root, 'brands', id);
	const brand = readJson(join(dir, 'brand.json'));
	const shared = readJson(join(root, 'content', 'fr.json'));
	const problems = [];
	if (!brand.name) problems.push('name is missing');
	if (
		!Array.isArray(brand.nameParts) ||
		brand.nameParts.length !== 2 ||
		brand.nameParts.join('') !== brand.name.replace(/\s+/g, ' ')
	) {
		problems.push('nameParts must be two strings that join into name');
	}
	if (!/^[a-z0-9.-]+$/.test(brand.domain ?? '')) {
		problems.push('domain must be a bare host name');
	}
	if (!/^#[0-9a-f]{6}$/i.test(brand.colors?.primary ?? '')) {
		problems.push('colors.primary must be a #rrggbb colour');
	}
	if (!existsSync(join(dir, 'app-icon.png'))) {
		problems.push('app-icon.png is missing');
	}
	for (const [key, url] of [
		['appStore.url', brand.appStore?.url],
		['playStore.url', brand.playStore?.url],
	]) {
		if (url && !isHttps(url)) problems.push(`${key} must be an https URL`);
	}
	if (brand.appStore?.appId && !/^\d+$/.test(brand.appStore.appId)) {
		problems.push('appStore.appId must be the numeric App Store id');
	}
	const unknownCopy = Object.keys(brand.copy ?? {}).filter(
		key => !(key in shared),
	);
	if (unknownCopy.length) {
		problems.push(`copy has keys content/fr.json does not: ${unknownCopy}`);
	}
	if (problems.length) {
		throw new Error(`brands/${id}/brand.json: ${problems.join('; ')}`);
	}

	return { id, dir, ...brand, copy: { ...shared, ...brand.copy } };
}

// Store links that are not known yet are reported at build time and shown as
// "coming soon" instead of a dead badge.
export function missingStoreLinks(brand) {
	const missing = [];
	if (!brand.appStore?.url) missing.push('App Store');
	if (!brand.playStore?.url) missing.push('Google Play');
	return missing;
}

// Official badges only (Apple and Google brand guidelines): never redraw them.
const storeBadge = ({ url, badge, label, soonLabel, platform }) =>
	url
		? `<a class="store store-${platform}" href="${escapeHtml(url)}" data-testid="store-${platform}">
					<img src="./src/assets/${badge}" alt="${escapeHtml(label)}" />
				</a>`
		: `<span class="store-soon" data-testid="store-${platform}-soon">${escapeHtml(soonLabel)}</span>`;

export const landingUrl = brand => `https://${brand.domain}/download/`;

export async function renderValues(brand) {
	const { copy } = brand;
	const text = key => escapeHtml(copy[key].replaceAll('{name}', brand.name));
	// The QR code opens this same page on the phone, which then offers the
	// right store, so it needs no per-platform link.
	const qrSvg = await QRCode.toString(landingUrl(brand), {
		type: 'svg',
		margin: 0,
		errorCorrectionLevel: 'M',
		color: { dark: '#201e1dff', light: '#00000000' },
	});

	return {
		id: brand.id,
		lang: copy.lang,
		locale: copy.locale,
		title: text('title'),
		description: text('description'),
		shareTitle: text('shareTitle'),
		shareImage: `${landingUrl(brand)}share.png`,
		pageUrl: landingUrl(brand),
		name: escapeHtml(brand.name),
		nameMain: escapeHtml(brand.nameParts[0]),
		nameAccent: escapeHtml(brand.nameParts[1]),
		eyebrow: text('eyebrow'),
		headline: text('headline'),
		headlineAccent: text('headlineAccent'),
		intro: text('intro'),
		qrTitle: text('qrTitle'),
		qrText: text('qrText'),
		qrLabel: text('qrLabel'),
		qrSvg: qrSvg.replace('<svg ', '<svg aria-hidden="true" focusable="false" '),
		privacy: text('privacy'),
		moderation: text('moderation'),
		brandColor: brand.colors.primary,
		storeBadges: [
			storeBadge({
				url: brand.appStore?.url,
				badge: 'app-store-badge-fr.svg',
				label: copy.appStoreLabel,
				soonLabel: copy.appStoreSoon,
				platform: 'ios',
			}),
			storeBadge({
				url: brand.playStore?.url,
				badge: 'google-play-badge-fr.png',
				label: copy.playStoreLabel,
				soonLabel: copy.playStoreSoon,
				platform: 'android',
			}),
		].join('\n\t\t\t\t'),
		// Safari shows its own "Ouvrir" / "Obtenir" banner from this tag, so the
		// page needs no "open the app" button of its own.
		smartAppBanner: brand.appStore?.appId
			? `<meta name="apple-itunes-app" content="app-id=${brand.appStore.appId}" />`
			: '',
	};
}

export function brandPlugin(brand) {
	let valuesPromise;
	return {
		name: 'brand-html',
		transformIndexHtml: {
			order: 'pre',
			async handler(html) {
				valuesPromise ??= renderValues(brand);
				const values = await valuesPromise;
				return html.replace(/\{\{(\w+)\}\}/g, (match, key) => {
					if (!(key in values)) {
						throw new Error(`index.html uses unknown placeholder ${match}`);
					}
					return values[key];
				});
			},
		},
		// Link previews need an absolute image URL that does not change with
		// each build, so the icon is also written as /download/share.png.
		generateBundle() {
			this.emitFile({
				type: 'asset',
				fileName: 'share.png',
				source: readFileSync(join(brand.dir, 'app-icon.png')),
			});
		},
	};
}
