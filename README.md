# The Field Index — Malawi Career Openings

A small web app that fetches live job listings from **jobsearchmalawi.com** and
filters them down to five fields: **Agriculture, Economics, Statistics,
Agribusiness, and Business Administration**.

## How it works

- `api/jobs.js` is a Vercel serverless function. On each request it:
  1. Fetches the paginated listing pages of `jobsearchmalawi.com/?post_type=job_listing`
     (this is the site's plain, non-JavaScript listing view).
  2. Parses each page with `cheerio` to pull out job title, employer, a short
     excerpt, and the application link.
  3. Matches each job's title/excerpt text against keyword lists for each of
     the five fields (e.g. "agronom", "econom", "statistic", "agribusiness",
     "business administration"), since the site's own category filter only
     works via JavaScript and isn't reachable from a server-side fetch.
  4. Returns matching jobs as JSON, paging through more site pages on request
     until enough matches are found or a page cap is hit.
- `public/` is a static frontend (no framework) that calls `/api/jobs`,
  lets you switch between fields, search within results, and "scan more
  pages" for deeper results.

Because matching is keyword-based rather than using the site's internal
category IDs, recall is good but not perfect — a job could be relevant to
one of these fields without using an exact keyword in its title/summary.
The "Scan more pages" button and the search box are there to help work
around that.

## Local development

```bash
npm install
npx vercel dev
```

This serves the static site and runs `api/jobs.js` locally, matching how it
will run in production.

## Deploying to Vercel

1. Push this folder to a GitHub (or GitLab/Bitbucket) repository.
2. Go to https://vercel.com/new and import that repository.
3. Leave the framework preset as "Other" — no build step is required.
4. Deploy. Vercel will automatically detect `api/jobs.js` as a serverless
   function and serve everything in `public/` as static files.

Alternatively, from this folder:

```bash
npm install -g vercel
vercel
```

and follow the prompts.

## Notes / fair use

This tool only reads publicly available listing pages and links back to
`jobsearchmalawi.com` for every application — it doesn't republish full job
descriptions or store any data. Consider checking the site's terms of use
before running this at high volume or in production for others.
