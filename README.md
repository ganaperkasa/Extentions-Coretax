# Coretax PDF Downloader — v1.0.0

## Instalasi
1. Ekstrak ZIP ke folder yang mudah ditemukan.
2. Buka `chrome://extensions`.
3. Aktifkan **Developer mode**.
4. Klik **Load unpacked**.
5. Pilih folder `coretax-pdf-downloader`.

## Penggunaan awal
1. Login ke Coretax secara normal.
2. Buka halaman daftar Faktur Pajak atau Bukti Potong.
3. Panel downloader akan muncul di kanan bawah.
4. Klik **Download Semua**.
5. Saat ada dokumen yang pernah tercatat selesai diunduh, extension meminta konfirmasi untuk mengunduh ulang atau melewatinya.

## Batasan versi 1.0.0
- Selector PDF dan pagination masih heuristik karena DOM Coretax aktual belum diperiksa.
- Identifikasi dokumen menggunakan header tabel dan fallback teks baris.
- Panel menghitung klik yang dipicu, bukan jumlah file yang benar-benar selesai diunduh.
- Pencatatan anti-duplikat paling akurat untuk unduhan yang berhasil dipantau oleh Chrome Downloads API.
- Jika PDF dibuka di tab baru atau ditampilkan oleh viewer, bukan diunduh, pencatatan dapat tidak akurat.
- Versi ini belum mengubah nama file secara paksa karena nama file asli dan mekanisme response Coretax belum diperiksa.
- Jangan menjalankan proses pada data yang tidak berhak diakses. Pastikan tab Coretax tetap terbuka.

## Tahap penyesuaian
Untuk membuat versi stabil, periksa DOM tombol PDF, identitas baris, dan tombol pagination dari DevTools pada kedua halaman Coretax. Sesuaikan `findPdfControl()`, `getIdentifier()`, dan `findNextButton()` di `content/content.js`.
