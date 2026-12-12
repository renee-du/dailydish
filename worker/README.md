# Short-link worker

A Cloudflare Worker that gives each shared bowl a 6-letter link, like `https://dailydish.reneedu.workers.dev/aB3dEf`.

* `POST /api/bowl` accepts a bowl only from `https://krillion.io` and stores it in the `BOWLS` KV namespace.
* `GET /<id>` serves the same read-only bowl page as GitHub Pages, with that bowl built in.

`worker.template.js` is the source. `worker.js` is that file with `index.html` embedded (the `__PAGE_HTML__` placeholder
replaced by the page as a string); rebuild it whenever `index.html` changes, then upload it as an ES module with a
`BOWLS` KV binding.

Cloudflare's free plan covers 100,000 requests a day, 1,000 new links a day and 1 GB of storage. Past those limits
requests fail rather than bill, and the extension falls back to the long GitHub Pages link.
