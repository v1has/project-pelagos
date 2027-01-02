# Search discovery

The homepage includes an HTML summary with links to the About page, two research findings and the place index. Those pages work without JavaScript or WebGL. They include canonical URLs, social previews and structured data. The findings link to the experiment methods and result files.

## Update the pages

Run `python scripts/build_pages.py` after changing research scores, named places or the page templates. Use `python scripts/build_pages.py --check` to check for stale output. The Pages build copies the generated files from `web/` alongside the viewer.

## After deploying

1. Check `/project-pelagos/about/` and both findings with JavaScript disabled. Confirm the fallback has working links and that the initial loading view and WebGL globe look the same as before.
2. Verify the [sitemap](https://v1has.github.io/project-pelagos/sitemap.xml) and submit it for the verified site in [Google Search Console](https://search.google.com/search-console/) and [Bing Webmaster Tools](https://www.bing.com/webmasters/about). Use URL inspection to check whether the pages were indexed.
3. Check the [host's robots.txt](https://v1has.github.io/robots.txt) if crawl policy changes. This GitHub Pages project lives under `/project-pelagos/`. A robots file in that directory cannot set policy. A host-root robots file can advertise the sitemap and control crawler access. [Robots.txt placement](https://developers.google.com/crawling/docs/robots-txt/create-robots-txt)

The project also publishes [llms.txt](https://v1has.github.io/project-pelagos/llms.txt) as a plain-text reading guide. Search crawler policies and indexing rely on the host and crawler, so use the HTML pages, links and sitemap for discovery. OpenAI documents separate controls for search crawling and training. [OpenAI crawler documentation](https://developers.openai.com/api/docs/bots)
