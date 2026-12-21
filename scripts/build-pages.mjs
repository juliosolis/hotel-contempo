import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const demo = new URL(process.argv[2] ?? 'https://hotel-contempo.pages.dev');
if (demo.protocol !== 'https:' || !demo.hostname.endsWith('.pages.dev') || demo.pathname !== '/' ||
    demo.username || demo.password || demo.search || demo.hash) {
    throw new Error('Provide the HTTPS origin assigned by Cloudflare Pages.');
}

// Create each upload in an empty folder so it cannot include stale or private files.
mkdirSync('dist', { recursive: true });
const output = mkdtempSync(join('dist', 'pages-'));
const files = execFileSync('git', ['ls-files', '--cached', '-z'], {
    encoding: 'utf8',
}).split('\0');
const pages = /^(?:community\/)?[^/]+\.html$/i;
const asset = /^(?:css|download|font-awesome|images|js)\/.+\.(?:css|eot|gif|ico|jpe?g|js|mp4|otf|pdf|png|svg|ttf|webp|woff2?)$/i;
const previousOrigin = /http:\/\/(?:www\.)?hotelcontempo\.com(?=\/)/gi;

for (const path of files) {
    if (!pages.test(path) && !asset.test(path)) continue;
    if (path.endsWith('_OLD.html')) continue;
    const target = join(output, path);
    if (statSync(path).size > 25 * 1024 * 1024) throw new Error(`Asset exceeds the Pages limit: ${path}`);
    mkdirSync(dirname(target), { recursive: true });
    if (pages.test(path)) {
        const html = readFileSync(path, 'utf8')
            .replace(/http:\/\/www\.hotelcontempo\.com\/(es_thankyou|thankyou)\.html/gi, `${demo.origin}/$1.html`)
            .replace(previousOrigin, '');
        writeFileSync(target, html);
    } else {
        copyFileSync(path, target);
    }
}

writeFileSync(join(output, '404.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><title>Page not found | Hotel Contempo</title><h1>Page not found</h1><p><a href="/">Hotel Contempo</a></p></html>');
writeFileSync(join(output, '_redirects'), [
    '/booking https://www.nearbybooking.com/rel/hotel-contempo?lang=en 302',
    '/booking.html https://www.nearbybooking.com/rel/hotel-contempo?lang=en 302',
    '/reservas https://www.nearbybooking.com/rel/hotel-contempo?lang=es 302',
    '/reservas.html https://www.nearbybooking.com/rel/hotel-contempo?lang=es 302',
].join('\n') + '\n');
console.log(output);
