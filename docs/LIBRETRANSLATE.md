# Enabling LibreTranslate

LibreTranslate is a self-hosted translation server. BookOrbit can use it as a translation provider for the parallel reader and for translating whole EPUBs, with no paid AI API. It runs on CPU, so it is slower than an LLM and its literary quality is lower, especially for Vietnamese.

All state (provider settings, the segment cache and the job queue) lives in BookOrbit's PostgreSQL database. The LibreTranslate container only keeps downloaded language models in a volume.

## 1. Start the container

Production (`docker-compose.yml`):

```bash
docker compose --profile translate up -d
```

BookOrbit reaches it at `http://libretranslate:5000`. No port is published to the host.

Development (`docker-compose.dev.yml`), with the server running natively:

```bash
docker compose -f docker-compose.dev.yml --profile translate up -d
```

It listens on `http://localhost:5000`. Check it with:

```bash
curl -s localhost:5000/languages
```

The first start downloads every model in `LT_LOAD_ONLY`, which can take several minutes. The health check allows 5 minutes.

## 2. Choose languages and limits

Set these in the root `.env` (see `.env.example`):

| Variable | Default | Notes |
|---|---|---|
| `LT_LOAD_ONLY` | `en,vi,fr,de,es,zh,ja,ko,ru` (dev: `en,vi`) | Always keep `en`: pairs without English are translated through it. |
| `LT_THREADS` | `2` | Worker threads inside LibreTranslate. |
| `LT_CPUS` | `1.5` | CPU cap for the container. The main lever for keeping a VPS responsive. |
| `LT_MEM_LIMIT` | `3g` | Memory cap. |
| `LIBRETRANSLATE_IMAGE` | `libretranslate/libretranslate:v1.7.3` | Pin a tag; do not use `latest` in production. |

Rough sizing: each language adds about 100 to 200 MB of disk and RAM. The default list needs roughly 2 GB of RAM.

`LT_API_KEYS` is left off on purpose: it would add a separate SQLite database to the container.

## 3. Create the provider

Settings > Admin > Translation > Add provider:

- Provider type: LibreTranslate (self-hosted). The model field disappears: BookOrbit stores `libretranslate` as the model so the segment cache never mixes providers.
- Base URL: `http://libretranslate:5000` (Docker) or `http://localhost:5000` (development).
- Max concurrency: 1 or 2 on a small VPS. Background jobs never take the last slot when it is 2 or more, so readers keep a free slot.
- Minimum delay between calls: for example 500 ms, to space out requests further.

Press Test. It checks that `vi` is loaded and translates "Hello world" from English. `language_not_loaded` means `vi` is missing from `LT_LOAD_ONLY`.

## 4. Turn on automatic translation

In the "Automatically translate new books" section on the same page:

1. Choose the account that runs the jobs. It must be a superuser or have the reader translation permission. Only books that account can open are translated.
2. Choose the target language (default Vietnamese) and the queue limit (default 3 automatic jobs waiting at once).
3. Turn it on and save.

From then on, every minute the worker scans up to 50 newly added EPUBs, skips books already in the target language (from metadata, or by sampling the text when metadata is empty), and queues the rest. Manual requests from the reader always run before automatic ones. Long books yield to other waiting jobs every 10 minutes and resume from the cache.

"Translate the existing library" first shows how many EPUBs would be queued, then starts only after you confirm. On CPU a large library can take days, and each translated EPUB uses about as much disk as the original.
