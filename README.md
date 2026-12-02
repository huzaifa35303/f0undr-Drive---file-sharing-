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
