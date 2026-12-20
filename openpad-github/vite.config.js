import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const description = 'Create an Openpad room to write shared notes, format text, and share files live. Join with a room code, with no login required.';

function productionOrigin(value) {
  if (!value) return '';
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('VITE_SITE_URL must be the full site origin, such as https://openpad.example');
  }
  return url.origin;
}

function openpadSeo(origin) {
  return {
    name: 'openpad-seo',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const structuredData = {
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: 'Openpad',
          description,
          applicationCategory: 'ProductivityApplication',
          operatingSystem: 'Any',
          ...(origin && { url: `${origin}/` }),
        };
        const siteTags = [
          ...(origin ? [
            `<link rel="canonical" href="${origin}/" />`,
            `<meta property="og:url" content="${origin}/" />`,
            `<meta property="og:image" content="${origin}/openpad-social.png" />`,
            '<meta property="og:image:width" content="1200" />',
            '<meta property="og:image:height" content="630" />',
            '<meta property="og:image:alt" content="Openpad — shared notes and files online" />',
            `<meta name="twitter:image" content="${origin}/openpad-social.png" />`,
          ] : []),
          `<script type="application/ld+json">${JSON.stringify(structuredData).replace(/</g, '\\u003c')}</script>`,
        ];
        return html.replace('<!-- openpad-site-meta -->', siteTags.join('\n    '));
      },
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n${origin ? `\nSitemap: ${origin}/sitemap.xml\n` : ''}`,
      });
      if (origin) {
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin}/</loc></url></urlset>\n`,
        });
      }
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_SITE_URL');
  const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const origin = productionOrigin(process.env.VITE_SITE_URL || env.VITE_SITE_URL || (vercelHost ? `https://${vercelHost}` : ''));
  return { plugins: [react(), openpadSeo(origin)] };
});
