# shermankent-site

Static site for shermankent.ai.

- Single page, no build step. `public/` is the whole site.
- Deploys to Cloudflare Workers on every push to `main`. The Worker reads `wrangler.jsonc` at the repo root and serves `public/` as its asset directory.
- The Worker name is `shermankent-site` and must match the `name` field in `wrangler.jsonc`.
