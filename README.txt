LARIK - paket siap deploy (PWA statis)

Isi: index.html, local-runtime.js, sw.js, manifest.webmanifest, folder icons/
Cara: unggah SEMUA isi folder ini ke hosting statis berbasis HTTPS
(Netlify, Vercel, Cloudflare Pages, GitHub Pages, dsb).
Data tiap pengguna tersimpan di perangkatnya sendiri (IndexedDB), bukan di server.
Kalau mengubah isi file setelah deploy, naikkan versi cache di sw.js (larik-v1 -> larik-v2).
