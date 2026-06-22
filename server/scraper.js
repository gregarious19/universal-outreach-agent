import axios from 'axios';
import * as cheerio from 'cheerio';

const EMAIL_REGEX = /([a-zA-Z0-9._-]+@[a-zA-Z0-9._-]+\.[a-zA-Z0-9_-]+)/gi;

export async function scrapeQuery(query) {
  console.log(`Starting scrape for query: ${query}`);
  try {
    // 1. Search Bing
    const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(query)}`;
    
    console.log(`Fetching search results from: ${searchUrl}`);
    const searchRes = await axios.get(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
        'Cookie': 'SRCHD=AF=NOFORM; SRCHUID=V=2&GUID=0B6F03C70F3A4126A4A57AC3023E3A67; SRCHUSR=DOB=20230101;'
      }
    });

    const $search = cheerio.load(searchRes.data);
    const searchResults = [];
    
    // Extract search results from Bing
    $search('li.b_algo').each((i, el) => {
      if (searchResults.length >= 5) return false; // Limit to top 5
      
      const linkEl = $search(el).find('h2 a').first();
      const rawUrl = linkEl.attr('href');
      
      if (!rawUrl || !rawUrl.startsWith('http')) return;
      
      let finalUrl = rawUrl;
      // Bing tracking links have the real URL base64 encoded in the 'u' parameter with an 'a1' prefix
      if (rawUrl.includes('bing.com/ck/a') || rawUrl.includes('&u=')) {
        try {
          const uMatch = rawUrl.match(/&u=a1([^&]+)/);
          if (uMatch && uMatch[1]) {
            const base64Str = uMatch[1];
            // Decode base64 URL
            finalUrl = Buffer.from(base64Str, 'base64').toString('utf8');
          }
        } catch (e) {
          console.error("Failed to decode Bing URL", e);
        }
      }
      
      const title = linkEl.text().trim();
      const snippet = $search(el).find('.b_caption p').text().trim() || 'No description available';
      
      if (finalUrl.startsWith('http')) {
        searchResults.push({ url: finalUrl, title, snippet });
      }
    });

    const finalData = [];
    
    // 2. Visit top URLs
    for (const result of searchResults) {
      console.log(`Scraping URL: ${result.url}`);
      try {
        const pageRes = await axios.get(result.url, {
          timeout: 8000,
          headers: {
             'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          }
        });
        const html = pageRes.data;
        const $ = cheerio.load(html);
        
        // Remove scripts and styles to avoid parsing javascript variables as emails
        $('script, style, noscript, svg, img').remove();
        const text = $('body').text();
        
        // Find emails
        const emails = new Set();
        let match;
        while ((match = EMAIL_REGEX.exec(text)) !== null) {
          // Exclude obvious non-emails like image files
          const email = match[1].toLowerCase();
          if (!email.endsWith('.png') && !email.endsWith('.jpg') && !email.endsWith('.jpeg') && !email.endsWith('.gif') && !email.endsWith('.webp')) {
            emails.add(email);
          }
        }
        
        finalData.push({
          title: result.title,
          url: result.url,
          description: result.snippet,
          emails: Array.from(emails)
        });
      } catch (err) {
        console.error(`Failed to scrape ${result.url}: ${err.message}`);
        finalData.push({
          title: result.title,
          url: result.url,
          description: result.snippet,
          emails: [],
          error: err.message
        });
      }
    }
    
    return finalData;
  } catch (error) {
    console.error('Search error:', error.message);
    throw new Error('Failed to fetch search results. The search provider might be blocking the request.');
  }
}
