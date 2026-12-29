# Publishing an artifact

Only the repository owner can publish. Each step is separate and leaves a record.

```
Colab / local run / Actions job        private; owner's own account
        │  zip with manifest.json + *.i16.gz
        ▼
publish.py stage                       validates everything, derives the web form,
        │  <id>.web.tar + SHA-256      packs it reproducibly
        ▼
GitHub release (owner attaches it)     storage only; not trusted on its own
        ▼
published.json, committed to main      the approval: pins id, size, SHA-256, url
        ▼
"pages" workflow, started by hand      downloads, re-verifies, assembles, deploys
        ▼
static public site                     read-only
```

## Steps

1. Download the zip from Colab, or from the Actions run:

   ```
   gh run download <run id> --dir runs/incoming
   ```

2. Validate and pack:

   ```
   python scripts/publish.py stage runs/incoming/<id>
   ```

   This refuses anything malformed, unlabelled, without attribution, or whose data does
   not match its checksums. The full-resolution research files are never modified.

3. Attach `runs/publish/<id>.web.tar` to a GitHub release yourself, and add the printed
   entry, with the real url, to `published.json`. Commit it.

4. Check the result locally before deploying:

   ```
   python scripts/publish.py site --out runs/site
   ```

   and visit it as from outside, on a server that only hands out files, with every other address cut off:

   ```
   python scripts/check_site.py runs/site
   ```

   Build from a clean checkout or `git archive`, as the workflow does: a file that is only on one's own disk would otherwise go unnoticed.

5. Start the `pages` workflow from the Actions tab. It needs GitHub Pages to be enabled
   once, with "GitHub Actions" as the source.

To go back to an earlier version, revert `main` to it and run `pages` again. The workflow deploys the commit it is started on, and the
`github-pages` environment accepts only `main`; a pushed branch never changes the public site.

To withdraw an artifact, remove its entry from `published.json` and run `pages` again.

## Why Colab never pushes

A notebook that could publish would need a repository credential inside a shared
runtime. Instead the notebook only produces a file. The owner carries it across, and the
trust decision is a commit.
