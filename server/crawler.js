import axios from 'axios';
import * as cheerio from 'cheerio';
import { URL } from 'url';

const EMAIL_REGEX = /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/gi;
const MAX_CONCURRENT = 5;

// Sleep helper
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

export async function startCrawler({ seedUrls, aiDataList, keywords, maxPages, onLog, onResult, onFinish }) {
  const visited = new Set();
  
  // If aiDataList provided, we use those as seeds and attach the aiTarget info
  let initialQueue = [];
  if (aiDataList && aiDataList.length > 0) {
    initialQueue = aiDataList.map(item => ({ url: item.url, depth: 0, aiTarget: item }));
    onLog(`Agent initialized with ${aiDataList.length} AI-generated domains to crawl.`);
  } else if (seedUrls && seedUrls.length > 0) {
    initialQueue = seedUrls.map(url => ({ url, depth: 0 }));
    onLog(`Agent initialized with ${seedUrls.length} Seed URLs.`);
  }
  
  const queue = initialQueue;
  const pagesCrawledPerDomain = new Map();
  let pagesCrawled = 0;
  let activeWorkers = 0;
  let isDone = false;
  
  const keywordList = keywords ? keywords.toLowerCase().split(',').map(k => k.trim()).filter(k => k) : [];
  
  const processNext = async () => {
    if (isDone) return;
    
    // Check finish conditions
    if (queue.length === 0 && activeWorkers === 0) {
      if (!isDone) {
        isDone = true;
        onLog(`Crawler finished.`);
        onFinish();
      }
      return;
    }

    // Only process if we have queue items and are under concurrent limit
    while (queue.length > 0 && activeWorkers < MAX_CONCURRENT) {
      const currentItem = queue.shift();
      
      if (visited.has(currentItem.url)) {
        continue;
      }

      let domain;
      try {
        domain = new URL(currentItem.url).hostname;
      } catch (e) {
        continue;
      }

      const domainCount = pagesCrawledPerDomain.get(domain) || 0;
      if (domainCount >= maxPages) {
        continue;
      }
      pagesCrawledPerDomain.set(domain, domainCount + 1);
      
      visited.add(currentItem.url);
      pagesCrawled++;
      activeWorkers++;
      
      // Async IIFE to handle the crawling without blocking the while loop
      (async (item) => {
        try {
          onLog(`[${pagesCrawled}/${maxPages}] Crawling: ${item.url}`);
          
          const response = await axios.get(item.url, {
            timeout: 10000,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            }
          });
          
          const html = response.data;
          
          // Only process HTML
          if (typeof html !== 'string') {
            throw new Error("Not HTML content");
          }
          
          const $ = cheerio.load(html);
          
          // Extract title
          const title = $('title').text().trim() || item.url;
          
          // Remove scripts/styles
          $('script, style, noscript, svg, img').remove();
          
          // Replace HTML tags with spaces so that adjacent elements (like <div>email@vc.com</div><div>Phone</div>) 
          // don't concatenate into "email@vc.comPhone"
          const cleanHtml = $('body').html() || '';
          const text = cleanHtml.replace(/<[^>]+>/g, ' ');
          
          // Extract Emails
          const emails = new Set();
          let match;
          while ((match = EMAIL_REGEX.exec(text)) !== null) {
            // Because we use \b in the regex, match[0] is the whole email
            const email = match[0].toLowerCase();
            
            // Filter out common false positives (image files, etc)
            if (!email.endsWith('.png') && !email.endsWith('.jpg') && !email.endsWith('.gif') && !email.endsWith('.webp') && !email.endsWith('.jpeg')) {
              emails.add(email);
            }
          }
          
          // If we found emails, report the result
          if (emails.size > 0) {
            onLog(`Success: Found ${emails.size} emails on ${item.url}`);
            
            // If we have an AI Target, pass it along
            if (item.aiTarget) {
              onResult({
                firmName: item.aiTarget.firmName,
                pocName: item.aiTarget.pocName,
                url: item.url,
                emails: Array.from(emails)
              });
            } else {
              // Manual Mode
              onResult({
                url: item.url,
                title: title,
                emails: Array.from(emails),
                depth: item.depth
              });
            }
          }
          
          // Extract and filter links for the queue
          if (item.depth < 3) { // Hard limit depth to prevent wandering too far
            const pageLinks = [];
            $('a').each((i, el) => {
              const href = $(el).attr('href');
              if (!href) return;
              
              try {
                // Resolve relative URLs
                const absoluteUrl = new URL(href, item.url).href;
                
                // Ignore non-http links (mailto, tel, javascript)
                if (!absoluteUrl.startsWith('http')) return;
                
                // Remove hashes
                const cleanUrl = absoluteUrl.split('#')[0];
                
                if (!visited.has(cleanUrl)) {
                  // Keyword filtering: If keywords provided, URL or anchor text must match
                  if (keywordList.length > 0) {
                    const anchorText = $(el).text().toLowerCase();
                    const urlLower = cleanUrl.toLowerCase();
                    
                    const isRelevant = keywordList.some(kw => anchorText.includes(kw) || urlLower.includes(kw));
                    if (isRelevant) {
                      pageLinks.push(cleanUrl);
                    }
                  } else {
                    pageLinks.push(cleanUrl);
                  }
                }
              } catch (e) {
                // Invalid URL
              }
            });
            
            // Add unique links to queue
            const uniqueLinks = [...new Set(pageLinks)];
            for (const link of uniqueLinks) {
              if (!visited.has(link)) {
                queue.push({ url: link, depth: item.depth + 1, aiTarget: item.aiTarget });
              }
            }
          }
          
        } catch (error) {
          onLog(`Error crawling ${item.url}: ${error.message}`);
        } finally {
          activeWorkers--;
          processNext(); // Trigger next queue item
        }
      })(currentItem);
    }
  };

  // Start the engine
  processNext();
}
