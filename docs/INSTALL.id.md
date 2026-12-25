# Memasang RythMe

[English](INSTALL.md) · **Bahasa Indonesia**

Untuk Windows 10 dan 11 64-bit.

1. **[Unduh RythMe-Setup.exe](https://github.com/juztmuzan/RythMe/releases/latest/download/RythMe-Setup.exe)** (sekitar 196 MB).
2. Buka file-nya dan pilih bahasa.
3. Ikuti langkahnya. Folder yang disarankan sudah pas.

## Kenapa Windows memberi peringatan

RythMe belum ditandatangani. Tanda tangan adalah sertifikat berbayar yang memberi tahu Windows siapa pembuat sebuah program, dan proyek gratis ini belum punya. Karena itu Windows bilang tidak mengenal aplikasinya. Pesan itu berbeda dari "ini virus".

Lanjutkan hanya kalau file-nya kamu ambil dari [halaman Releases proyek ini](https://github.com/juztmuzan/RythMe/releases). Kamu juga bisa [memeriksa file-nya](#periksa-file-nya) dulu.

### Browser menahan unduhannya

Edge atau Chrome bisa bilang file ini *isn't commonly downloaded* (jarang diunduh).

1. Buka daftar unduhan dan cari `RythMe-Setup.exe`.
2. Buka menu di sebelahnya (**…** atau **⋮**), lalu pilih **Keep** (Simpan).
3. Kalau Edge bertanya lagi, pilih **Show more → Keep anyway** (Tampilkan lainnya → Tetap simpan).

### "Windows protected your PC"

Ini SmartScreen.

1. Klik **More info** (Info selengkapnya).
2. Klik **Run anyway** (Tetap jalankan).

### Diblokir Windows dan tidak ada tombol "Run anyway"

Ini Smart App Control, yang aktif di sebagian PC Windows 11. Fitur ini memblokir aplikasi tanpa tanda tangan, dan [Microsoft tidak menyediakan pengecualian untuk satu aplikasi](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003).

**Saran kami: biarkan tetap aktif** dan tunggu versi RythMe yang sudah ditandatangani. Fitur ini melindungimu dari semua program yang tidak dikenal, bukan hanya yang ini.

Kalau tetap ingin memasang RythMe, satu-satunya cara adalah mematikan Smart App Control untuk seluruh PC. Ketahui dulu:

- Semua program lain tanpa tanda tangan juga jadi bisa berjalan, termasuk yang berbahaya. Microsoft Defender tetap bekerja.
- Dengan pembaruan Windows terbaru, fitur ini bisa diaktifkan lagi. Di versi lama, atau kalau data diagnostik opsional dimatikan, Windows harus di-reset dulu.
- Setelah aktif lagi, RythMe bisa kembali diblokir.
- Kalau PC-nya milik kantor atau sekolah, tanyakan ke pengelolanya.

Tombolnya ada di **Windows Security → App & browser control → Smart App Control settings**.

### Antivirus menyebut nama virus

Jangan dipasang. Hapus file-nya, unduh lagi dari halaman Releases, lalu [periksa](#periksa-file-nya). Kalau pesannya muncul lagi, [buat issue](https://github.com/juztmuzan/RythMe/issues) dan tulis nama yang ditampilkan.

## Periksa file-nya

Setiap rilis mencantumkan kode SHA-256. Kalau kode file-mu sama, file itu persis dengan yang diterbitkan di sini. Buka PowerShell di folder unduhan, lalu jalankan:

```powershell
Get-FileHash .\RythMe-Setup.exe
```

Kode yang sama berarti unduhannya lengkap dan tidak berubah. Itu tidak membuktikan sebuah program aman; kode sumbernya terbuka di sini untuk siapa pun yang ingin memeriksa.

## Memperbarui dan menghapus

- **Memperbarui:** unduh installer terbaru dan jalankan. Pustaka dan pengaturanmu tetap ada.
- **Menghapus:** **Settings Windows → Apps → Installed apps → RythMe → Uninstall**. Pustakamu tetap ada di `%APPDATA%\RythMe`; hapus juga folder itu kalau ingin semuanya hilang.
