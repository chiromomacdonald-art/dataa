const cheerio = require('cheerio');

const BASE = 'https://jobsearchmalawi.com';

// Field definitions: label shown in UI + keyword list used to match a job's
// title/excerpt/company text. Keywords are lowercase substrings.
const FIELDS = {
  agriculture: {
    label: 'Agriculture',
    keywords: [
      'agricultur', 'agronom', 'farm', 'crop', 'livestock', 'poultry',
      'horticultur', 'irrigation', 'fisher', 'forestry', 'agro-', 'agro '
    ]
  },
  economics: {
    label: 'Economics',
    keywords: ['econom']
  },
  statistics: {
    label: 'Statistics',
    keywords: ['statistic', 'biostatistic', 'data scientist', 'data analyst', 'data analysis', 'm&e', 'monitoring and evaluation']
  },
  agribusiness: {
    label: 'Agribusiness',
    keywords: ['agribusiness', 'agri-business', 'agri business', 'value chain']
  },
  business_administration: {
    label: 'Business Administration',
    keywords: [
      'business administration', 'business management', 'business admin',
      'mba', 'bachelor of business', 'business degree'
    ]
  }
};

const FIELD_KEYS = Object.keys(FIELDS);

function textMatchesField(text, fieldKey) {
  const field = FIELDS[fieldKey];
  if (!field) return false;
  return field.keywords.some((k) => text.includes(k));
}

function matchedFieldsFor(text) {
  return FIELD_KEYS.filter((key) => textMatchesField(text, key));
}

function listingUrl(pageNum) {
  return pageNum <= 1
    ? `${BASE}/?post_type=job_listing`
    : `${BASE}/page/${pageNum}/?post_type=job_listing`;
}

async function fetchHtml(url) {
  const res = await fetch(url, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (compatible; FieldJobsBot/1.0; +https://vercel.com)',
      Accept: 'text/html'
    }
  });
  if (!res.ok) {
    throw new Error(`Upstream returned ${res.status} for ${url}`);
  }
  return res.text();
}

function parseListingPage(html) {
  const $ = cheerio.load(html);
  const bySlug = new Map();

  $('a[href*="/job/"]').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    const m = href.match(/\/job\/([^/?#]+)\/?/);
    if (!m) return;
    const slug = m[1];
    const link = `${BASE}/job/${slug}/`;

    if (!bySlug.has(slug)) {
      bySlug.set(slug, { link, title: '', company: '', excerpt: '' });
    }
    const entry = bySlug.get(slug);

    const text = $a.text().trim();
    const titleAttr = ($a.attr('title') || '').trim();
    if (text.length > entry.title.length) entry.title = text;
    if (!entry.title && titleAttr) entry.title = titleAttr;

    if (!entry.company) {
      const img = $a.find('img').first();
      if (img.length) {
        const alt = (img.attr('alt') || '').trim();
        if (alt) entry.company = alt;
      }
    }
  });

  // Grab excerpt paragraphs: WP Job Manager renders each listing in a
  // <li>/<article> container that also holds the anchors above. We walk
  // up from each anchor to find the smallest reasonable container and
  // pull the first meaningful <p> text inside it.
  $('a[href*="/job/"]').each((_, el) => {
    const $a = $(el);
    const href = $a.attr('href') || '';
    const m = href.match(/\/job\/([^/?#]+)\/?/);
    if (!m) return;
    const slug = m[1];
    const entry = bySlug.get(slug);
    if (!entry || entry.excerpt) return;

    let $container = $a.closest('li, article');
    if (!$container.length) $container = $a.parent().parent();

    const p = $container.find('p').first().text().trim();
    if (p && p.length > 10) entry.excerpt = p;
  });

  return Array.from(bySlug.values()).filter((j) => j.title);
}

function detectHasMore(html, currentPage) {
  const $ = cheerio.load(html);
  const nextPageHref = `/page/${currentPage + 1}/`;
  let found = false;
  $('a').each((_, el) => {
    const href = $(el).attr('href') || '';
    if (href.includes(nextPageHref)) found = true;
  });
  return found;
}

module.exports = async (req, res) => {
  try {
    const query = req.query || {};
    const field = (query.field || 'all').toString();
    const q = (query.q || '').toString().trim().toLowerCase();
    const maxPages = Math.min(parseInt(query.maxPages, 10) || 20, 40);
    const limit = Math.min(parseInt(query.limit, 10) || 40, 100);

    const matched = [];
    let page = 1;
    let hasMore = true;
    let scannedJobs = 0;

    while (page <= maxPages && matched.length < limit && hasMore) {
      let html;
      try {
        html = await fetchHtml(listingUrl(page));
      } catch (err) {
        break;
      }

      const jobs = parseListingPage(html);
      if (jobs.length === 0) break;
      scannedJobs += jobs.length;

      for (const job of jobs) {
        const text = `${job.title} ${job.excerpt} ${job.company}`.toLowerCase();
        const fields = matchedFieldsFor(text);
        const fieldOk = field === 'all' ? fields.length > 0 : fields.includes(field);
        const queryOk = !q || text.includes(q);
        if (fieldOk && queryOk) {
          matched.push({ ...job, matchedFields: fields });
        }
      }

      hasMore = detectHasMore(html, page);
      page += 1;
    }

    res.setHeader('Cache-Control', 's-maxage=900, stale-while-revalidate=1800');
    res.status(200).json({
      jobs: matched.slice(0, limit),
      fields: FIELD_KEYS.map((key) => ({ key, label: FIELDS[key].label })),
      scannedPages: page - 1,
      scannedJobs,
      source: BASE
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Unknown error' });
  }
};
