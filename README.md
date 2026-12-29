# autostream-control-pwa

Repositori ke-5 AutoStream: pusat kendali berbasis **Cloudflare Workers + D1** (endpoint webhook, orkestrasi `repository_dispatch`, manajemen proyek) dan **frontend PWA** (siap di-deploy ke Cloudflare Pages).

## Struktur
- `schema.sql`: Skema tabel D1 (`projects`, `project_logs`).
- `worker/wrangler.toml`: Konfigurasi Worker & binding D1.
- `worker/src/index.js`: Router API, autentikasi `ADMIN_PIN`, receiver `/webhook`, dan pemicu GitHub `repository_dispatch`.
- `public/index.html`, `public/app.js`, `public/styles.css`, `public/manifest.webmanifest`: Antarmuka PWA kontrol.

## Secrets Worker yang Wajib Diisi
- `ADMIN_PIN`
- `WEBHOOK_SECRET`
- `GITHUB_PAT` (Fine-grained PAT dengan izin Contents: Read & write pada repo `1-analyzer` s.d. `4-publisher`)
- `GITHUB_OWNER` (contoh: `Rhykfey`)
