LARIK - paket siap deploy (PWA statis)

Isi: index.html, local-runtime.js, sw.js, manifest.webmanifest, folder icons/, folder splash/
Cara: unggah SEMUA isi folder ini ke GitHub (timpa file lama). Vercel akan deploy otomatis.
Data tiap pengguna tersimpan di perangkatnya sendiri (IndexedDB), bukan di server.
Kalau mengubah isi file setelah deploy, naikkan versi cache di sw.js (larik-v31 -> larik-v32).
