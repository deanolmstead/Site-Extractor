import express from 'express';
import { createServer as createViteServer } from 'vite';
import * as cheerio from 'cheerio';
import TurndownService from 'turndown';
import JSZip from 'jszip';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));

  app.post('/api/extract', async (req, res) => {
    try {
      const { url } = req.body;
      if (!url) {
        return res.status(400).json({ error: 'URL is required' });
      }

      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        }
      });
      
      if (!response.ok) {
        return res.status(response.status).json({ error: `Failed to fetch URL: ${response.statusText}` });
      }

      const html = await response.text();
      const $ = cheerio.load(html);

      // Remove unwanted elements
      $('script, style, noscript, iframe, nav, footer, header, aside, svg').remove();

      // Extract main content if possible, otherwise use body
      let contentHtml = '';
      if ($('main').length > 0) {
        contentHtml = $('main').html() || '';
      } else if ($('article').length > 0) {
        contentHtml = $('article').html() || '';
      } else {
        contentHtml = $('body').html() || '';
      }

      const turndownService = new TurndownService({ headingStyle: 'atx' });
      const markdown = turndownService.turndown(contentHtml);

      const imageUrls = new Map<string, string>();

      const addUrl = (src: string | undefined) => {
        if (!src) return;
        
        let cleanSrc = src.trim().replace(/\\u002F/g, '/').replace(/\\/g, '');
        if (cleanSrc.startsWith('data:')) return;

        try {
          const urlObj = new URL(cleanSrc, url);
          if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') return;

          const absoluteUrl = urlObj.href;
          const lowerUrl = absoluteUrl.toLowerCase();
          
          if (lowerUrl.includes('doubleclick.net') || 
              lowerUrl.includes('google-analytics.com') ||
              lowerUrl.includes('facebook.com/tr') ||
              lowerUrl.includes('pixel') ||
              urlObj.pathname.toLowerCase().endsWith('.svg') ||
              urlObj.pathname.toLowerCase().endsWith('.gif')) {
            return;
          }

          const pathname = urlObj.pathname;
          // Remove common size suffixes like -150x150 or _800x600
          const baseUrlPath = pathname.replace(/[-_]\d+x\d+(?=\.[a-zA-Z0-9]+$)/i, '');
          const baseUrl = urlObj.origin + baseUrlPath;
          
          if (!imageUrls.has(baseUrl)) {
            imageUrls.set(baseUrl, absoluteUrl);
          } else {
            if (pathname === baseUrlPath) {
              // This is the original image (no dimensions in name), prefer it
              imageUrls.set(baseUrl, absoluteUrl);
            } else {
              // Compare dimensions if both have them
              const existingUrl = imageUrls.get(baseUrl)!;
              const existingUrlObj = new URL(existingUrl);
              
              const currentMatch = pathname.match(/[-_](\d+)x(\d+)(?=\.[a-zA-Z0-9]+$)/i);
              const existingMatch = existingUrlObj.pathname.match(/[-_](\d+)x(\d+)(?=\.[a-zA-Z0-9]+$)/i);
              
              if (currentMatch && existingMatch) {
                const currentArea = parseInt(currentMatch[1], 10) * parseInt(currentMatch[2], 10);
                const existingArea = parseInt(existingMatch[1], 10) * parseInt(existingMatch[2], 10);
                if (currentArea > existingArea) {
                  imageUrls.set(baseUrl, absoluteUrl);
                }
              }
            }
          }
        } catch (e) {
          // Ignore invalid URLs
        }
      };

      // Extract from standard tags and lazy-loading attributes
      $('img, source').each((i, el) => {
        const srcset = $(el).attr('srcset') || $(el).attr('data-srcset');
        if (srcset) {
          const parts = srcset.split(',').map(p => p.trim()).filter(Boolean);
          parts.forEach(part => {
            const urlPart = part.split(' ')[0];
            if (urlPart) addUrl(urlPart);
          });
        }

        addUrl($(el).attr('data-original'));
        addUrl($(el).attr('data-src'));
        addUrl($(el).attr('data-lazy-src'));
        addUrl($(el).attr('src'));
      });

      // Also look for background images in inline styles
      $('[style*="background"]').each((i, el) => {
        const style = $(el).attr('style');
        if (style) {
          const matches = style.matchAll(/url\(['"]?(.*?)['"]?\)/g);
          for (const match of matches) {
            addUrl(match[1]);
          }
        }
      });

      // Aggressive regex fallback on the raw HTML for any remaining image URLs (catches JSON blobs)
      const imgRegex = /https?:(?:\\\/\\\/|\/\/)[^"'\s>)\\]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s>)\\]*)?/gi;
      const matches = html.match(imgRegex);
      if (matches) {
        matches.forEach(m => addUrl(m));
      }

      res.json({ 
        markdown, 
        imageUrls: Array.from(imageUrls.values()),
        title: $('title').text() || 'Extracted Content'
      });
    } catch (error: any) {
      console.error('Extraction error:', error);
      res.status(500).json({ error: error.message || 'Failed to extract data' });
    }
  });

  app.post('/api/zip-images', async (req, res) => {
    try {
      const { urls, sourceUrl } = req.body;
      if (!urls || !Array.isArray(urls)) {
        return res.status(400).json({ error: 'Image URLs array is required' });
      }

      const zip = new JSZip();
      let count = 0;

      const fetchPromises = urls.map(async (imgUrl) => {
        try {
          const response = await fetch(imgUrl, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept': 'image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
              ...(sourceUrl ? { 'Referer': sourceUrl } : {})
            }
          });
          if (!response.ok) return;
          
          const arrayBuffer = await response.arrayBuffer();
          
          const urlObj = new URL(imgUrl);
          let filename = urlObj.pathname.split('/').pop() || `image_${count}.jpg`;
          if (!filename.includes('.')) filename += '.jpg';
          
          // Ensure unique filenames
          filename = `${count}_${filename}`;
          
          zip.file(filename, arrayBuffer);
          count++;
        } catch (e) {
          console.error(`Failed to fetch image: ${url}`);
        }
      });

      await Promise.all(fetchPromises);

      if (count === 0) {
        return res.status(404).json({ error: 'No images could be downloaded' });
      }

      const zipBuffer = await zip.generateAsync({ type: 'nodebuffer' });

      res.set('Content-Type', 'application/zip');
      res.set('Content-Disposition', 'attachment; filename=images.zip');
      res.send(zipBuffer);
    } catch (error: any) {
      console.error('Zip creation error:', error);
      res.status(500).json({ error: error.message || 'Failed to create zip' });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static('dist'));
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
