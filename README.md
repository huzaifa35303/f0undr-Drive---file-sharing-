# f0undr Drive

Cloud file storage and sharing platform by **f0undr Team (`f0undr`)**, including a **Next.js Web App + PWA + Admin Panel** (`web/`) and an **Expo React Native Mobile App** (`mobile/`).

## Quick Start (Web + API)

```bash
cd web
pnpm install
pnpm dev
```

Open `http://localhost:3030`. On initial launch with an empty database, the first registered account becomes the workspace Administrator.

## Features
- Upload files, nested folders, ZIP archives, spreadsheets, PDFs, Markdown, media, and documents
- Direct user-to-user sharing and public `/s/<token>` share links with password and expiry controls
- Built-in **f0undr AI** assistant drawer for querying your Drive workspace
- Immutable **Activity** audit log and user-deletable **Logs**
- **Admin Panel** (`/admin`) for provisioning accounts, setting storage quotas, and inspecting user files, links, activity, and logs
- Full compliance pages (`/privacy`, `/terms`, `/refund`, `/cookie-policy`, `/unsubscribe`), cookie notice, and self-service account/data deletion

## Mobile App (Expo / React Native)

```bash
cd mobile
npm install
npx expo start
```

## Drive tools

Use Node 24 and run `pnpm install` in `web`. Both `pnpm dev` and `pnpm build` prepare the browser workers and English OCR data locally. Include the generated `public/search-tools` directory in deployments. Run `node scripts/check-drive.cjs` from `web` for disposable SQLite and desktop sync checks.

- **Uploads** are queued individually. Pause and resume in the open tab work for owned transfers above 2 MiB through 128 MiB on a single server with writable persistent storage. The server stages chunks in `.data/staging` and removes abandoned partial uploads older than a day on the user's next chunk request. Shared transfers, other sizes and servers without staging use direct upload with retry from the start. Cancel stops the client request. Check Drive before retrying if the final response was lost.
- **Search contents** scans the current My Drive folder in the browser. Supported files include text, PDF text layers, DOCX, PPTX, XLSX and English text in common images. The limit is 20 MiB per file. Scanned PDFs need a text layer. Cloud storage must allow browser reads from your Drive origin.
- **Organize with AI** sends filenames to the configured f0undr AI service and falls back to local rules if needed. Review up to 40 owned files per batch. Use fresh category names to avoid moving files into existing shared folders. Confirmed moves apply individually. Check Activity after any interruption.
- **Public links** can have a shared limit across all files in the link. A limited link disables preview and counts authorized download requests, including interrupted requests. Views count unlocked page and folder loads. Enable owner alerts when creating the link to record access in Activity and show notifications while Drive is open. The app adds the columns to SQLite or PostgreSQL during database initialization. The database role needs schema migration privileges.

## Windows desktop sync

Choose a dedicated local folder and create a uniquely named top-level folder in My Drive. Use a private folder, since local changes are uploaded to it. Start with a small test folder. Run this from the repository root in PowerShell.

```powershell
.\desktop\Start-DriveSync.ps1 -LocalFolder "D:\Drive Test" -DriveFolder "Desktop Test" -Server "http://localhost:3030" -Once
```

Use your HTTPS Drive origin for a hosted server. Sign in at the prompt. Omit `-Once` to poll every 30 seconds until Ctrl+C. The launcher uses a temporary login session. This is a foreground command-line client and does not install a background service.

- New files copy both ways. A one-sided edit saves the previous copy under a name beginning with `Drive history - `. Local edits create a new Drive file ID. Existing public links and direct shares stay attached to the previous copy. History consumes storage.
- Competing edits and duplicate names are skipped. Verify both copies and reconcile manually. Deletes do not propagate. Renames can appear as new files. A missing directory can be recreated. Hidden names beginning with a dot, symbolic links, reserved Windows names, history files and files above 128 MiB are skipped.
- Keep the hidden `.drive-state.json` file with its folder. If the process was forcibly stopped, confirm there is no running sync for that folder before removing a stale `.drive-lock`. Sync needs a local filesystem with hard-link support for downloads.

## f0undr AI workspace

Open f0undr AI from Drive. The expand icon switches between the sidebar and a full-screen view.

- **Chat** supports file attachments, selected Drive files, dictation and spoken replies. Try "Summarize this folder", "Compare these files", "Find invoices", "Create a folder called Projects", "Share portfolio.pdf for 24 hours" or "What changed yesterday?". Approve changes in the review controls. Sharing opens the normal Share dialog. Organization opens the current folder's preview workflow.
- **Files** builds relationships from owned file names, ancestor folders, shared terms and topic dictionaries. Select files to compare or scan supported documents locally. Scanning all downloads those files to the browser. Extraction keeps up to 80,000 characters per file in memory. Results show up to ten files per answer. Local search uses topic expansion and word overlap, with no embedding service required.
- **Insights** recalculates when opened. It reports possible sensitive filenames or scanned text, public links inherited from folders, upcoming expirations, and extra copies with matching SHA-256 hashes. Cloud uploads without a real hash are excluded. Findings are advisory. Deletions and link revocations require confirmation.
- **Memory** saves editable preferences per account. **History** stores conversations including generated excerpts, with pin and delete controls. Temporary mode starts a new conversation without using saved preferences or saving the exchange in Drive. It does not change third-party retention policies.
- **Use AI server** appears when FOUNDR_AI_URL is configured. Turning it on sends the current request, recent chat, matching excerpts and applicable preferences to that service. Model replies stream over SSE. Keep this off for local analysis. Browser speech recognition can use an external browser service. Available voices and Urdu recognition depend on the device.
- The assistant_records table initializes alongside the existing Drive schema. Run node scripts/check-drive.cjs from web for disposable SQLite checks.

### Conversational AI

Choose General chat in the assistant for conversation without Drive files or saved preferences. Use Drive mode for file questions and ordered follow-ups such as “summarize the second one”. Basic conversation works locally. For open-ended conversation, run `pnpm dev:ai` from `web` with the sibling `f0undr Ai` project installed, or configure `FOUNDR_AI_URL` for a hosted server. Select **Use AI server** to send conversation history to the configured service. Changing modes starts a fresh chat.

## Sign-in and account keys

New accounts choose a separate key of 12–128 characters. Existing and administrator-created accounts enroll on their next password sign-in. Enrollment invalidates older sessions. Save the key in a password manager. There is no self-service key recovery. A second memorized secret is not independent multifactor authentication.

Clients fetch a five-minute question at GET /api/auth/challenge?purpose=auth. Submit the ID and answer in the human field alongside registration or login. Registration includes key and confirmKey. A successful password check returns HTTP 202 with a single-use ticket and setup flag, without a session. Complete POST /api/auth with action key, the ticket, key and, during setup, confirmKey. Only a complete authentication response contains a session. Desktop sync and mobile clients must be updated alongside the server.

The arithmetic question is basic friction for automated submissions. The server checks it once and applies attempt limits. Account deletion requires a fresh account-delete question. Production deployments need database migration permission for the new column, verification tables and indexes. Test rollout with a disposable account before enabling access for the team.
