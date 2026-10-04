# Prompt implementasi per fase
Isi nomor phase, path spec dan authorization Git yang sesuai. Jangan mengirim semua roadmap sebagai mandat coding sekaligus.

```text
Implementasikan [TAx] saja berdasarkan docs/phases/[TAx].md.
Baca AGENTS.md, docs/PRD.md, docs/STATUS.md dan spec tersebut.
Baca kontrak yang relevan; pertahankan scope/exclusions fase.

Sebelum edit, cek working tree dan repo instructions. Reuse existing code.
Jangan rewrite platform, tambah dependencies/infra future atau sentuh
data project lain. Custom Rules hanya mengatur teaching style.
Bind source/snapshot/preferences pada turn, server ownership validation,
structured output dan evidence validation wajib sesuai fase.

Kerjakan sampai acceptance fase selesai. Jalankan targeted tests dan
required repo checks, lalu update checklist spec, STATUS.md dan keputusan
yang berubah. Jangan klaim check yang belum dijalankan.
Jika dependency asli belum ada, lanjut pekerjaan lokal independen dan
tulis blocker tepat; jangan membuat integration palsu.

Git: [ikuti workflow repo / commit lokal / commit dan push feature branch
sesuai authorization saat ini]. Jangan merge atau deploy.
Akhiri dengan: hasil, checks, limitations, next phase gate.
```

## Template docs/phases/TAx.md
Goal and dependencies.
In scope / excluded.
Relevant PRD requirement IDs.
Current repo facts and target files.
Contracts and migrations (jika diperlukan).
Ordered implementation tasks.
Meaningful tests and exact repo commands.
Acceptance checklist.
Risks/blockers and rollback.
Completion evidence and handoff.
