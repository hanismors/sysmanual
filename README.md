<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="docs/images/logo.svg">
    <img src="docs/images/logo.svg" alt="sysmanual logo" width="420">
  </picture>
</p>

<p align="center">
  CLI tool that scans a local project folder or a remote Linux server (read-only SSH), lists its <strong>user-facing features</strong> (e.g., <code>User Login</code>, <code>Create Order</code>, <code>Upload File</code>), and generates simple, editable <strong>end-user manuals (<code>.docx</code>)</strong> compatible with Word and Google Docs.
</p>

## ⚙️ Requirements

- **Node.js >= 20** (if using `nvm`, run `nvm use 20`)
- **OpenSSH** — only needed for remote SSH servers (built into Windows 10/11, macOS, Linux)
- **An AI tool** — any AI chat/coding agent (free, no API key), or an API key for Gemini / Groq / OpenRouter

## 📦 Install

```bash
git clone <your-repo-url>
cd sysmanual
npm install
npm run build
npm link
```

## 🚀 Quick Start (One Command)

Run:

```bash
sysmanual
```

![sysmanual interactive CLI walkthrough](docs/images/01-quickstart-cli.svg)

It guides you through everything in one place:
1. Pick an existing project or add a new one (**Local folder** or **Remote Linux SSH**).
2. Scans routes, controllers/actions, and page headings to list **real features** instead of raw folders (Laravel, Express/Fastify/Hono, Flask/FastAPI, Django, Vue/React Router, PHP/JS/Python handlers, and HTML/Vue/Blade views). If an older `index.json` exists, pick **Re-scan features** to refresh it.
3. Pick a feature (e.g., `Authentication -> User Login`), target user role, language (`en` or `ms`), and mode (**Bundle file** or **API call**).
4. In **Bundle mode**, give the saved `.sysmanual/bundle-<name>.md` to any AI chat or AI coding agent, save the JSON reply as `reply.json`, and run:
   ```bash
   sysmanual build "<your-project>/.sysmanual/reply.json"
   ```
5. Open the generated `.docx` in Word or Google Docs and paste your real screenshots into the placeholder boxes.

![Workflow from project scan to editable Word manual](docs/images/02-bundle-to-docx.svg)

### Sample Generated `.docx` Layout

![Preview of generated Word manual with screenshot placeholder and developer comment](docs/images/03-sample-manual-preview.svg)

## 🤖 Using with an AI Coding Agent

If you use an AI agent that can read files and run commands inside your project, tell it to run:

1. `sysmanual init` (if not added yet) and `sysmanual index --project <id>`
2. Show the user-facing feature list (`index.json`) and ask which feature, role, and language (`en` / `ms`)
3. `sysmanual generate --project <id> --module <mod> --flow <flow> --role <role> --lang <lang> --mode bundle`
4. Read `.sysmanual/bundle-<name>.md`, write `.sysmanual/draft.json`, and run `sysmanual build .sysmanual/draft.json`

## 🔐 Remote Server (SSH)

1. Set up a passwordless SSH key once:
   ```bash
   sysmanual ssh-setup --user deploy --host your-server-ip
   ```
   Follow the printed one-line command to add your public key to the Linux server.

2. Run `sysmanual` and add your SSH project (or use flags):
   ```bash
   sysmanual init --name prod-app --display-name "Prod App" --type ssh --host your-server-ip --user deploy --path "/var/www/app"
   sysmanual
   ```

Outputs for SSH projects are saved locally in `projects/prod-app/` (nothing is written to the server).

## 🔑 Optional API Mode

Skip bundle files by setting one API key and choosing **API call** (or `--mode api`):

- Gemini: `GEMINI_API_KEY` (`--provider gemini`)
- Groq: `GROQ_API_KEY` (`--provider groq`)
- OpenRouter: `OPENROUTER_API_KEY` (`--provider openrouter`)

```bash
sysmanual generate --project my-app --role Staff --lang en --mode api --provider gemini
```

## 📝 Notes

- **Output folder**: saved inside `<your-project>/.sysmanual/` for local projects (add `.sysmanual/` to `.gitignore` if needed).
- **Security**: SSH is read-only (`find` and `head` only). `.env`, keys, secrets, `vendor/`, and `node_modules/` are blocked automatically, and common secret patterns are redacted.
- **Simple manuals**: max **3 screenshot placeholders** per flow; technical error notes are saved as **Word comments**, not in the main user steps.

## 💻 Commands

- `sysmanual` — guided one-command flow (pick/add project -> scan features -> generate)
- `sysmanual ssh-setup` — set up SSH key and print server command
- `sysmanual init` — register a local or SSH project
- `sysmanual list` — list registered projects
- `sysmanual index --project <id>` — scan features (`--mode auto | bundle | api`; `auto` is default, `bundle` / `api` refine with AI)
- `sysmanual import-index --project <id> --file <reply.json>` — import AI-refined feature list
- `sysmanual generate --project <id>` — generate a bundle or `.docx` (`--module`, `--flow`, `--paths`, `--role`, `--lang`, `--mode`)
- `sysmanual build <draft.json>` — convert a JSON draft into `.docx`

## 🛠️ Development

```bash
npm run build
npm test
```
