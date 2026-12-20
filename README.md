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

## Use it in a project

Run `secmgr link` once. It writes a `.secmgr` file that holds no secrets, so commit it and your team gets the same setup:

```json
{
  "workspace": "acme",
  "project": "lumen-api",
  "env": "development"
}
```

Then wrap the scripts that need secrets, and `npm run dev` works as before:

```json
{
  "scripts": {
    "dev": "secmgr run -- next dev"
  }
}
```

The environment comes from `--env`, then `SECMGR_ENV`, then `env` in `.secmgr`. Change the default with `secmgr env use staging`.

## Commands

| Command | What it does |
| --- | --- |
| `secmgr login [--host <url>]` | Sign in through your browser. Pass `--host` for a self-hosted instance |
| `secmgr logout` | End the session and forget it |
| `secmgr whoami` | Show who you are signed in as and what this folder is linked to |
| `secmgr link [project]` | Link this folder to a project. Takes `--workspace` and `--env` |
| `secmgr env` / `secmgr env use <name>` | List environments, or change the default |
| `secmgr run [--env <name>] -- <cmd>` | Run a command with secrets in its environment. Nothing is written to disk |
| `secmgr secrets get <KEY>` | Print one value, with no trailing newline |
| `secmgr secrets set <KEY=value>...` | Add or change values. Protected environments ask for their name, or take `--confirm` |
| `secmgr export [--format dotenv\|json]` | Print every secret to stdout, e.g. `secmgr export > .env` |

## CI and servers

Set `SECMGR_TOKEN` to a service token from the dashboard. The token picks its own environment, so `.secmgr` and the saved login are ignored:

```sh
SECMGR_TOKEN=smg_live_… secmgr run -- ./deploy.sh
```

`SECMGR_HOST` points the CLI at another instance without signing in again.

## Where things are stored

The session lives in `~/.config/secmgr/auth.json` (or `$XDG_CONFIG_HOME/secmgr`), readable only by you. `secmgr logout` deletes it and ends the session on the server.

## Develop

```sh
pnpm install
pnpm dev -- --help
pnpm test
```

To try it against a local secmgr, start the main repo with `pnpm dev`, then `node dist/index.js login --host http://localhost:3000`.

Node 22.18 or newer. No runtime dependencies.

## License

[MIT](LICENSE)
