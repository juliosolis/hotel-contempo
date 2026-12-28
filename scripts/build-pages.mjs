import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const site = new URL(process.argv[2] ?? 'https://hotel-contempo.pages.dev');
if (site.protocol !== 'https:' || (!site.hostname.endsWith('.pages.dev') && site.hostname !== 'www.hotelcontempo.com') ||
    site.port || site.pathname !== '/' || site.username || site.password || site.search || site.hash) {
    throw new Error('Provide the HTTPS Cloudflare Pages origin or https://www.hotelcontempo.com.');
}

// Create each upload in an empty folder so it cannot include stale or private files.
mkdirSync('dist', { recursive: true });
const output = mkdtempSync(join('dist', 'pages-'));
const files = new Set(execFileSync('git', ['ls-files', '--cached', '-z'], {
    encoding: 'utf8',
}).split('\0'));
const pages = /^(?:community\/)?[^/]+\.html$/i;
const asset = /^(?:css|download|font-awesome|images|js)\/.+\.(?:css|eot|gif|ico|jpe?g|js|mp4|otf|pdf|png|svg|ttf|webp|woff2?)$/i;
const previousOrigin = /http:\/\/(?:www\.)?hotelcontempo\.com(?=\/)/gi;

const translatedPages = [
    ['index.html', 'Boutique Hotel in Managua, Nicaragua | Hotel Contempo',
        'es_index.html', 'Hotel boutique en Managua, Nicaragua | Hotel Contempo'],
    ['rooms.html', 'Rooms and Suites in Managua | Hotel Contempo',
        'es_rooms.html', 'Habitaciones y suites en Managua | Hotel Contempo'],
    ['facilities.html', 'Hotel Facilities and Services in Managua | Hotel Contempo',
        'es_facilities.html', 'Servicios e instalaciones en Managua | Hotel Contempo'],
    ['restaurant.html', 'Azul Restaurant in Managua | Hotel Contempo',
        'es_restaurant.html', 'Restaurante Azul en Managua | Hotel Contempo'],
    ['events.html', 'Weddings and Event Venues in Managua | Hotel Contempo',
        'es_events.html', 'Bodas y salones para eventos en Managua | Hotel Contempo'],
    ['gallery.html', 'Hotel Photo Gallery | Hotel Contempo',
        'es_gallery.html', 'Galería de fotos | Hotel Contempo'],
    ['contact.html', 'Contact Hotel Contempo in Managua',
        'es_contact.html', 'Contacto | Hotel Contempo en Managua'],
    ['community/community.html', 'Travel and Community Blog | Hotel Contempo',
        'community/es_community.html', 'Blog de viajes y comunidad | Hotel Contempo'],
];

const standalonePages = [
    ['community/placesinnicaragua.html', 'en', '8 Places to Visit in Nicaragua | Hotel Contempo'],
    ['community/place_visit_nicaragua.html', 'en', '4 Places to Visit in Managua | Hotel Contempo'],
    ['community/volcano masaya night tour_en.html', 'en', 'Masaya Volcano Night Tour | Hotel Contempo'],
    ['community/es_el_porvenir.html', 'es', 'Proyecto comunitario El Porvenir | Hotel Contempo'],
    ['community/es_naturalmente_responsable.html', 'es', 'Naturalmente responsable | Hotel Contempo'],
];

const utilityPages = new Map([
    ['landing_en.html', { lang: 'en', title: 'Azul Restaurant Offers | Hotel Contempo' }],
    ['landing_es.html', { lang: 'es', title: 'Ofertas del Restaurante Azul | Hotel Contempo' }],
    ['thankyou.html', { lang: 'en', title: 'Thank You for Contacting Hotel Contempo' }],
    ['es_thankyou.html', { lang: 'es', title: 'Gracias por contactar a Hotel Contempo' }],
]);

function pagePath(file) {
    return file === 'index.html' ? '/' : new URL('/' + file.replace(/\.html$/, ''), site).pathname;
}

const publicPages = new Map();
for (const [en, enTitle, es, esTitle] of translatedPages) {
    const alternates = { en, es };
    publicPages.set(en, { lang: 'en', title: enTitle, alternates });
    publicPages.set(es, { lang: 'es', title: esTitle, alternates });
}
for (const [file, lang, title] of standalonePages) {
    publicPages.set(file, { lang, title });
}
for (const file of [...publicPages.keys(), ...utilityPages.keys()]) {
    if (!files.has(file)) throw new Error(`Missing SEO page: ${file}`);
}

function escapeMarkup(value) {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function addPageMetadata(html, file) {
    const config = publicPages.get(file) ?? utilityPages.get(file);
    if (!config) return html;

    const metadata = [`<title>${escapeMarkup(config.title)}</title>`];
    if (publicPages.has(file)) {
        metadata.push(`<link rel="canonical" href="${site.origin}${pagePath(file)}">`);
        for (const [lang, alternate] of Object.entries(config.alternates ?? {})) {
            metadata.push(`<link rel="alternate" hreflang="${lang}" href="${site.origin}${pagePath(alternate)}">`);
        }
    } else {
        metadata.push('<meta name="robots" content="noindex">');
    }

    return html.replace(/(<html\s+lang=")[^"]*"/i, (_, opening) => `${opening}${config.lang}"`)
        .replace(/<title>[^<]*<\/title>/i, metadata.join('\n    '));
}

for (const path of files) {
    if (!pages.test(path) && !asset.test(path)) continue;
    if (path.endsWith('_OLD.html')) continue;
    const target = join(output, path);
    if (statSync(path).size > 25 * 1024 * 1024) throw new Error(`Asset exceeds the Pages limit: ${path}`);
    mkdirSync(dirname(target), { recursive: true });
    if (pages.test(path)) {
        const html = readFileSync(path, 'utf8')
            .replace(/http:\/\/www\.hotelcontempo\.com\/(es_thankyou|thankyou)\.html/gi, `${site.origin}/$1.html`)
            .replace(previousOrigin, '');
        writeFileSync(target, addPageMetadata(html, path));
    } else {
        copyFileSync(path, target);
    }
}

writeFileSync(join(output, '404.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found | Hotel Contempo</title><h1>Page not found</h1><p><a href="/">Hotel Contempo</a></p></html>');
const sitemapUrls = [...publicPages.keys()].map(file => `  <url><loc>${escapeMarkup(site.origin + pagePath(file))}</loc></url>`);
writeFileSync(join(output, 'sitemap.xml'), [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapUrls,
    '</urlset>',
    '',
].join('\n'));
writeFileSync(join(output, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${site.origin}/sitemap.xml\n`);

// Preview pages allow crawlers to see noindex instead of blocking the request in robots.txt.
if (site.hostname === 'verify.hotel-contempo.pages.dev') {
    writeFileSync(join(output, '_headers'), '/*\n  X-Robots-Tag: noindex\n');
}

writeFileSync(join(output, '_redirects'), [
    '/index / 301',
    '/index.html / 301',
    '/page-sitemap.xml /sitemap.xml 301',
    '/community/el_porvenir /community/es_el_porvenir 301',
    '/community/el_porvenir.html /community/es_el_porvenir 301',
    '/community/naturalmente_responsable /community/es_naturalmente_responsable 301',
    '/community/naturalmente_responsable.html /community/es_naturalmente_responsable 301',
    '/booking https://www.nearbybooking.com/rel/hotel-contempo?lang=en 302',
    '/booking.html https://www.nearbybooking.com/rel/hotel-contempo?lang=en 302',
    '/reservas https://www.nearbybooking.com/rel/hotel-contempo?lang=es 302',
    '/reservas.html https://www.nearbybooking.com/rel/hotel-contempo?lang=es 302',
].join('\n') + '\n');
console.log(output);
