import axios from 'axios';
import * as cheerio from 'cheerio';

async function test() {
  const searchRes = await axios.get("https://www.bing.com/search?q=semiconductor+investors", {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
      }
    });
  const $ = cheerio.load(searchRes.data);
  $('li.b_algo').each((i, el) => {
    const rawUrl = $(el).find('h2 a').attr('href');
    const cite = $(el).find('cite').text();
    console.log(cite, '||', rawUrl);
  });
}
test();
