# f0undr Drive

Google Drive-style cloud file storage and sharing platform with a **Next.js Web App + REST API** (`web/`) and an **Expo React Native Mobile App** (`mobile/`).

## Quick Start (Web + API)

```bash
cd web
pnpm install
pnpm dev
```

Open `http://localhost:3030`.

- **Demo Account:** `demo@f0undr.drive` / `demo1234` (or click **Continue as Demo Workspace**)
- **Collaborator Account:** `alex@f0undr.drive` / `demo1234` (use this to test person-to-person sharing)

## Mobile App (Expo / React Native)

```bash
cd mobile
npm install
npx expo start
```

The mobile client connects to the same `/api/auth`, `/api/items`, `/api/files/upload`, `/api/shares`, and `/api/files/[id]/content` endpoints using bearer token auth.
