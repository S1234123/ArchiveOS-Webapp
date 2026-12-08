# ArchiveOS (https://archive-os.netlify.app/)

A private online archive for important documents such as insurance policies, contracts, IDs and records. Upload files, organise them, and see what is about to expire.

Built with plain HTML, CSS and JavaScript on top of [Supabase](https://supabase.com), with no framework or build step.

![Dashboard showing recent documents, storage used and items expiring soon](screenshots/dashboard.png)

## Screenshots

All data shown is made up.

| Landing page | All documents | Expiring soon |
| --- | --- | --- |
| ![Landing page](screenshots/landing.png) | ![Document list with search and filters](screenshots/documents.png) | ![Documents grouped by expiry date](screenshots/expiring.png) |

## Features

- **Accounts:** email and password sign-up and sign-in
- **Uploads:** drag and drop multiple files, up to 50 MB each
- **Organisation:** folders, collections, tags and search
- **Previews:** view images and PDFs in the app, or download the original
- **Expiry tracking:** documents ending within 30 days are surfaced on the dashboard
- **Trash:** restore deleted documents or remove them permanently
- **Overview:** recent uploads, document counts and storage used

## Tech stack

| Layer | Choice |
| --- | --- |
| Front end | HTML, CSS, vanilla JavaScript |
| Auth, database, file storage | Supabase |
| Hosting | Netlify |
| Deployment | GitHub Actions, on push to `main` |

## Implementation highlights

- Files are opened through short-lived signed URLs rather than public links.
- If saving a document's database record fails after its file has uploaded, the file is removed so it isn't orphaned.
- Documents are soft-deleted first, so moving one to Trash is reversible.
- Shared UI (sidebar, dialogs, toasts, document rows) lives in one script, [`js/common.js`](js/common.js), used across the app's pages.

## Running locally

Serve the folder with any static server:

```bash
python -m http.server 8000
```

Then open <http://localhost:8000>.

The app connects to the Supabase project set in [`js/supabase.js`](js/supabase.js). To use your own, replace the URL and publishable key there and create:

- Tables: `documents`, `folders`, `collections`, `tags`, `document_tags`, `collection_documents`
- A private storage bucket named `archive-files`
- Row Level Security policies on the tables and bucket, so users can only access their own data

The database schema and policies are not included in this repository.

## Project structure

```
*.html               One file per page (landing, auth, dashboard, library views)
css/                 App and landing page styles
js/                  Page scripts and shared modules
assets/              Logo
screenshots/         Images used in this README
.github/workflows/   Netlify deployment
```
