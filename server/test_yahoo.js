import fs from 'fs';
import * as cheerio from 'cheerio';

const html = fs.readFileSync('yahoo_output.html', 'utf8');
const $ = cheerio.load(html);
$('.algo a').each((i, el) => {
  console.log($(el).attr('href'));
});
