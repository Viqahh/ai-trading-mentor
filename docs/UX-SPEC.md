# UX specification
Version 0.1 · Referensi: screenshot Figma A/URUM yang user berikan 3 Oktober 2026.

## Existing design yang dipertahankan
Chart kiri dominan, mentor persistent kanan, tab BTC/USDT 1H, ETH/USDT 4H, XAU/USD 15m, tombol Custom Rules, context chip, pin/compare, empat actions, timestamp dan composer.
Screenshot hanya memperlihatkan satu state. Fungsi settings/compare/upload belum diverifikasi. Export source/code atau Figma link masih dibutuhkan pada integrasi; screenshot cukup sebagai referensi visual, bukan backend.

## Layout dan tokens
1440×900 sebagai ukuran verifikasi, panel 380–420px; chart mengisi sisanya, jangan memaksakan proporsi 70% jika panel plus gutter melampaui lebar.
Background panel #161616, AI surface #242424, user surface #353024, text #F5F2EA, secondary #B9B5AA, gold #D4AF57, border #403B32.
Body default 16px, line-height 1.5; timestamp minimum 12px dengan contrast diverifikasi. Hindari font tipis, glow, gradient dan gold body text.
Chart price/time axes tetap terlihat; annotations tidak menutupi candles/labels. Red/green hanya market data, ditambah teks/simbol jika perlu.

Panel menggunakan grid/flex header auto, context auto, conversation minmax(0,1fr), composer auto. Scroll hanya conversation; input tidak dipasang overlay menutupi chat.
Empat actions dominan di welcome. Setelah chat aktif, ringkas ke satu menu mode agar ruang pesan cukup. Collapse menyisakan tombol reopen, tidak menyembunyikan chart controls.
Pada <1024px panel menjadi drawer/sheet; jangan memampatkan dua kolom. Verifikasi 1440×900, 1280×800, 1024×768 dan 390×844. Mobile compatibility, bukan tambahan aplikasi mobile terpisah.

## Custom Rules drawer
Label akses tetap Custom Rules; drawer title Preferensi Mentor.
Sections: explanation, length, teaching behavior, focus topics, additional instruction. Save/Cancel/Reset defaults.
Unsaved draft tidak mengubah mentor. Reset menyiapkan draft default, baru Save menyimpan. Save success menampilkan toast singkat dan indicator “Custom rules active” bila berbeda dari default.
Tidak menampilkan semua rules di header. Preferensi yang tidak dapat diterapkan diberi keterangan spesifik. Jangan diam-diam menyimpan “selalu beri signal”.
Drawer focus trap, Escape close, focus restore; perubahan belum tersimpan diberi pilihan discard/keep editing. Learning-context reset tidak ditampilkan karena belum ada adaptive profile MVP.

## Context dan source
Chip menampilkan symbol/timeframe dan source. Expand memperlihatkan timestamp market, captured-at, timezone, historical/live/unknown, input yang tersedia dan belum tersedia.
TA2 fixtures: “Historical chart data” / “Snapshot historis · bukan live”. Text-only: “Belajar konsep · tanpa chart”.
Image: “Uploaded image”; tampil metadata confirmed atau unknown; waktu upload terpisah dari chart date.
Timestamp ditempatkan dekat chip atau composer dengan ruang cukup, bukan truncation yang menghilangkan “not live”.
Label screenshot “All systems operational” hanya ditampilkan jika status nyata tersedia; hilangkan dari prototype mentor jika belum ada.

## Required UI states
| State | Behavior |
| --- | --- |
| Welcome | Empat actions dan satu pesan singkat |
| Active chat | Bubble concise, source badge per pesan chart |
| Guided question | Pertanyaan tunggal, step label, Jelaskan saja / Keluar |
| Loading | “Menyiapkan penjelasan…” dan cancel; input draft tetap ada |
| Rules open/saved/error | Draft terpisah, Save feedback, retry tanpa hilang draft |
| Historical/no context | Honest badge; Explain Chart meminta context |
| Image preview | Thumbnail, nama, ukuran, Remove; belum dianalisis sebelum Send |
| Unclear image | Uncertainty pendek + satu pertanyaan, bukan fabricated levels |
| Provider/schema error | Pesan jelas dan retry terikat turn |
| Tab switch (TA4) | Chip segera berubah; event kecil; pesan lama tetap label lama |
| Compare (TA4) | Dua card berlabel, timeframe jelas, observation terpisah |
| Pin (TA4) | Badge “Pinned comparison”; tombol unpin |

Upload drag-drop juga harus tersedia melalui tombol keyboard. Remove dapat diakses. Tombol disabled mempunyai alasan jika mode tidak tersedia pada fase saat ini; jangan membuat UI pura-pura bekerja.
Anotasi bernomor harus berasal dari anchor valid. Image-only tidak otomatis memakai overlay platform.

## Copy dan contoh
“Bagian label harga kurang jelas. Timeframe chart ini apa?”
“Jawaban ini membahas BTC/USDT · 1H pada snapshot sebelumnya.”
“Chart berubah. Lanjut dengan snapshot lama atau mulai panduan untuk chart ini?”
Footer singkat: “Untuk belajar, bukan rekomendasi jual atau beli.”
Copy tidak menggantikan behavior contract.

## Accessibility
Keyboard tabs/menu, visible focus, aria-label pada icon controls, dialog semantics, loading announcement yang tidak berisik. Controls utama ≥44px, tidak hanya hover tooltip. Verifikasi contrast teks normal ≥4.5:1 dan kontrol/focus ≥3:1 sebagai target desain. Zoom 200% tanpa composer/pesan hilang.
