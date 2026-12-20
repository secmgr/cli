<h1 align="center">secmgr CLI</h1>

<p align="center"><strong>Inject secrets from <a href="https://github.com/secmgr/secmgr">secmgr</a> into any process.</strong></p>

---

```sh
secmgr login
secmgr link lumen-api
secmgr run --env staging -- npm run dev
# Injected 24 secrets from lumen-api/staging
```

> The CLI is in early development. Names and commands may change before the first release.

## Develop

```sh
pnpm install
pnpm dev -- version
pnpm test
```

Node 22.18 or newer. No runtime dependencies.

## License

[MIT](LICENSE)
