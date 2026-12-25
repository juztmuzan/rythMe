<div align="center">
  <img src="docs/images/icon.png" width="112" alt="Logo rythMe">
  <h1>rythMe</h1>
  <p>Pemutar musik untuk Windows dengan lirik yang mengikuti lagunya.<br>
  Memutar file di PC dan lagu dari YouTube Music dalam satu pustaka.</p>
  <h3><a href="https://github.com/juztmuzan/rythMe/releases/latest/download/rythMe-Setup.exe">⬇ Unduh untuk Windows</a></h3>
  <p>
    <a href="docs/INSTALL.id.md">Kena peringatan Windows?</a> ·
    <a href="docs/GUIDE.id.md">Panduan</a> ·
    <a href="docs/FEATURES.id.md">Semua fitur</a> ·
    <a href="CHANGELOG.md">Yang baru (Inggris)</a>
  </p>
  <p><a href="README.md">English</a> · <b>Bahasa Indonesia</b></p>
</div>

![Halaman Beranda rythMe, dengan lagu yang sedang diputar dan liriknya di kanan](docs/images/home.jpg)

## Yang bisa dilakukan

### Lirik, kata demi kata

rythMe mencari ke sepuluh sumber lirik, memilih versi yang cocok dengan lagunya, lalu menyalakan tiap kata saat dinyanyikan. Terjemahan atau huruf Latin bisa tampil di bawah tiap baris. Bacalah sebagai daftar, chat, tulisan dinamis, atau mesin tik, atau tulis dan atur waktunya sendiri.

### File sendiri dan YouTube Music jadi satu

MP3, FLAC, M4A, Opus, WMA, APE, DSD, Dolby, dan lainnya diputar dari foldermu tanpa internet. YouTube Music menambahkan pencarian, album, artis, podcast, dan radio, dan lagunya bisa diunduh untuk didengar tanpa internet. Kamu juga bisa membuka pustaka YouTube Music dan Spotify milikmu, atau mengimpor playlist dari Spotify, Apple Music, CSV, dan M3U.

| Pustaka | Lagu dari YouTube Music, dengan videonya |
|---|---|
| ![Halaman Pustaka dengan favorit, folder musik, dan akun](docs/images/library.jpg) | ![Video musik di kartu dengan lirik di kanan](docs/images/video.jpg) |

### Musik yang memenuhi layar

Tonton video musiknya secara utuh di kartu atau layar penuh, atau buka mode ambient: sampul, jam, dan lirik di atas latar bergerak yang dibuat dari sampulnya.

| Mode ambient | Video layar penuh |
|---|---|
| ![Mode ambient dengan sampul besar, jam, dan lirik](docs/images/ambient.jpg) | ![Video musik memenuhi layar dengan bilah pemutar di bawah](docs/images/video-full.jpg) |

### Suara sesuai selera

Sepuluh gaya suara dari Bass tebal sampai Nightcore, kurva nada sepuluh pita, koreksi headphone dari AutoEq, ruang, kecepatan, dan nada. Kenyaringan antarlagu bisa disamakan, dan lagu bisa saling berbaur.

### Untuk dibagikan

Jadikan beberapa baris sebagai kartu lirik, atau lagu-lagu favoritmu sebagai poster kaca. Simpan sebagai gambar, atau sebagai video dengan suara.

| Bagikan lirik | Poster lagu |
|---|---|
| ![Editor kartu lirik dengan dua baris terpilih](docs/images/share-lyrics.jpg) | ![Editor poster dengan lima kartu lagu dari kaca](docs/images/poster.jpg) |

### Lihat kebiasaan dengarmu

Statistik per hari, pekan, bulan, dan tahun, kilas balik yang bisa diputar seperti cerita, dan streak yang apinya tumbuh setiap hari kamu mendengarkan musik.

| Statistik | Streak |
|---|---|
| ![Menit didengar pekan ini dalam grafik batang](docs/images/statistics.jpg) | ![Streak 32 hari dengan apinya](docs/images/streak.jpg) |

### Dan hal-hal kecil lainnya

Musik pagi, rutinitas, jam tidur, dan timer tidur · kendali dari HP lewat kode QR · tema terang dan gelap · 20 ikon aplikasi · bahasa Inggris dan Indonesia.

<sub>Lagu, artis, sampul, dan video di gambar ini rekaan. Gambarnya memakai menu bahasa Inggris.</sub>

## Pasang

Untuk Windows 10 dan 11 64-bit; sudah diuji di Windows 11.

1. **[Unduh rythMe-Setup.exe](https://github.com/juztmuzan/rythMe/releases/latest/download/rythMe-Setup.exe)** (sekitar 216 MB). Versi lama ada di [halaman Releases](https://github.com/juztmuzan/rythMe/releases).
2. Jalankan dan pilih bahasa. Bisa diganti nanti di **Pengaturan → Tampilan**.
3. Buka **Pustaka → Musik di PC** dan tambahkan folder, atau cari lagu lalu putar.

> [!NOTE]
> Installer-nya belum ditandatangani, jadi Windows bisa menampilkan *Windows protected your PC*: pilih **More info → Run anyway**. Kalau browser menahan file-nya, atau Windows memblokir tanpa tombol itu, baca [Memasang rythMe](docs/INSTALL.id.md#kenapa-windows-memberi-peringatan).

**Dulu memakai Lumewave?** Itu nama lama aplikasi ini. Memasang rythMe menggantikannya dan membawa pustakamu. Supaya aman, simpan cadangan dulu di **Pengaturan → Data**.

Selebihnya ada di [panduan](docs/GUIDE.id.md), termasuk bagian [kalau ada yang tidak berfungsi](docs/GUIDE.id.md#kalau-ada-yang-tidak-berfungsi).

## Datamu

rythMe tidak punya server, akun, atau pelacak sendiri. Pustaka, riwayat, dan pengaturan tersimpan di `%APPDATA%\rythMe` di PC-mu.

Beberapa fitur memerlukan layanan lain. Untuk mencari lirik, misalnya, judul, artis, album, dan durasi lagu dikirim ke sumber lirik; baris yang ingin diterjemahkan dikirim ke MyMemory. Daftar lengkapnya ada di [Layanan yang dihubungi](docs/FEATURES.id.md#layanan-yang-dihubungi), dan [Datamu](docs/GUIDE.id.md#datamu) menjelaskan cara sesi masukmu disimpan.

## Perlu diketahui

rythMe adalah proyek independen, tidak dibuat atau disetujui oleh YouTube, Google, Spotify, maupun Apple. Aksesnya ke YouTube Music dan Spotify tidak resmi: bisa berhenti berfungsi kapan saja dan mungkin bertentangan dengan ketentuan layanan tersebut. Pakai dengan akunmu sendiri dan risikomu sendiri, dan unduh hanya yang memang boleh kamu simpan.

## Jalankan dari kode

Perlu [Node.js](https://nodejs.org) 22.12 atau lebih baru.

```bash
npm install
npm start
npm test
```

Dokumentasi teknisnya berbahasa Inggris:

| Untuk | Baca |
|---|---|
| membuat installer atau rilis | [Building](docs/BUILDING.md) |
| memahami susunan kode | [Architecture](docs/ARCHITECTURE.md) |
| melaporkan masalah atau mengirim perubahan | [Contributing](CONTRIBUTING.md) |

## Dibuat oleh

[juztmuzan](https://github.com/juztmuzan), dibantu [Claude Code](https://claude.com/claude-code).

## Lisensi

[MIT](LICENSE). Bagian pihak ketiga tetap memakai lisensinya masing-masing, terdaftar di [THIRD-PARTY.md](THIRD-PARTY.md); ffmpeg dan yt-dlp yang ikut di installer berlisensi GPL v3.
