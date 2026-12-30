# Claude UI Test Runbook: Upload → Approve → View → Search

End-to-end check of the containerised frontend against a real backend: login, upload (Muat Naik Dokumen), approval (Perlukan Kelulusan → Diluluskan), processing, viewing the approved document and content search (Carian Kandungan, exact and hybrid). Run in **Google Chrome with Claude in Chrome**, watching network requests and the console throughout.

This file is a runbook for Claude only: before any UI test in Claude in Chrome, read it, reuse the environment, preconditions and gotchas, and follow the matching steps. Report results in chat. Never write results into this file.

## 1. Environment

There are two ways to reach a frontend. Use the one that matches the test.

### 1a. Local container (this repo)

| Item      | Value                                                                              |
| --------- | ---------------------------------------------------------------------------------- |
| Start     | `docker compose -f docker-compose.development.yml up -d --build`                   |
| Container | `govsuite-edge-development` (image `govsuite-edge:development`), must be `healthy` |
| URL       | `http://localhost` (published on all interfaces, `80:80`)                          |
| Config    | `frontend.env.development`, `PROXY=ON`; `BACKEND_INTERNAL_URL` = backend host      |
| Stop      | `docker compose -f docker-compose.development.yml down`                            |

Check before starting:

```bash
docker ps --filter name=govsuite-edge-development --format '{{.Names}} {{.Status}} {{.Ports}}'
curl -s -o /dev/null -w '%{http_code}\n' http://localhost/api/v1/auth/me   # 401 = backend reachable
```

`401` means nginx reaches the backend. A `403` with `X-Cache: Error from cloudfront` means the nginx `Host`/SNI fix in `docker/nginx.proxy.conf.template` is missing.

### 1b. Installed server (full stack from a deployment bundle)

A server installed with a `govsuitedms-deployment-physical-tools` bundle (for example `dev-single-base-auto` or `dev-single-base-manual`) runs the whole stack: edge, backend, MongoDB, Garage, RabbitMQ, dataproc, inference and Qdrant. Only the web app's port 80 is reachable from other machines.

| Item  | Value                                                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------- |
| URL   | `http://<server address>`: the installer's **Web address** answer. Ask the user which address to use  |
| Login | `superadmin@example.gov.my`; the password is the installer's admin password answer (the user logs in) |
| Logs  | Over SSH on the server: `docker logs <container>` (read-only checks only, see TC-05)                  |

Check from the laptop before starting:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://<server address>/               # 200 = web app
curl -s -o /dev/null -w '%{http_code}\n' http://<server address>/api/v1/auth/me # 401 = backend reachable
```

- If `curl` answers but Chrome shows `net::ERR_ADDRESS_UNREACHABLE`, macOS is blocking Chrome from the local network: ask the user to turn on **System Settings → Privacy & Security → Local Network → Google Chrome**, then reload.
- APP_URL and CORS on the server are set from the installer's Web address. Open the app at exactly that address, not another name or IP for the same machine.
- On a VM behind a port forward, the web address doesn't answer from inside the server while the laptop reaches it fine. The installer's check then warns `the web app runs on this server (127.0.0.1), but http://… doesn't answer from here` (installers from before that warning fail with `❌ web app answers at http://…`). That is not a frontend fault; test from the laptop.

## 2. Preconditions

- **Account:** needs both **Pengguna Akhir** (upload) and **Pelulus** (approve). The **Diluluskan** button only appears for Pelulus. The Super Administrator account has both.
- **Login is done by the user, in Claude's tab.** Claude does not submit passwords to a remote backend: open the page in the tab Claude created (the "Claude" tab group), ask the user to log in **there**, then continue. A login made in another tab does not carry over: the session is kept in `sessionStorage` (`auth-storage`, `src/store/AuthStore.ts`), which is per tab. It does survive a reload of the same tab.
- **Test file:** a PDF **larger than 1 KB** with a **unique file name** for each run (see [Gotchas](#5-gotchas)), saved in the **session scratchpad** (Claude in Chrome only uploads files the session may read). For the search steps it needs a text layer and several pages, each with its own distinctive words, for example:
  - page 1: a made-up word for the exact search, e.g. `Zebrakuda`;
  - page 2: a topic paragraph for the hybrid search (e.g. a quarterly finance report: belanjawan, perbelanjaan, baki) plus an exact phrase, e.g. `kunci emas pelangi`;
  - page 3: a different topic (e.g. records and archive meeting minutes) and an end marker.

  On macOS, write the text with a form feed (`\f`) between pages and convert it: `cupsfilter -m application/pdf pages.txt > ujian-<n>.pdf`.

- **Data:** the uploaded document is real data in the backend's catalogue and storage. Confirm with the user which backend/storage is in use before submitting.

## 3. Steps

### TC-01: Login

| #   | Action                                   | Expected                                                              |
| --- | ---------------------------------------- | --------------------------------------------------------------------- |
| 1   | Open the URL in Claude's tab             | Redirects to `/ms/login`; GovSuiteDMS login page                      |
| 2   | User logs in (**Log Masuk**) in that tab | `POST /api/v1/auth/login` → 200; lands on **Paparan Utama** (`/ms`)   |
| 3   | Note the dashboard counts                | Record **Jumlah Dokumen** and **Perlukan Kelulusan** for later checks |

### TC-02: Upload (Muat Naik Dokumen)

| #   | Action                                                                                         | Expected                                                                                       |
| --- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | Sidebar → **Muat Naik Dokumen**                                                                | `/ms/muatnaik-dokumen`; only Lokasi Folder and Pilih Profil Dokumen bagi Unit are shown        |
| 2   | **Lokasi Folder** → pick **UNIT H** → **Pilih Folder**                                         | Field shows `UNIT H`                                                                           |
| 3   | **Pilih Profil Dokumen bagi Unit** → **H**                                                     | `GET /api/v1/config/profile-document/UNIT_H` → 200; Profil Dokumen and Tarikh Dokumen appear   |
| 4   | **Profil Dokumen** → **Borang**                                                                | The rest of the form and the **Muat Naik Dokumen** file card appear                            |
| 5   | **Tarikh Dokumen** → today; press `Escape` to close the calendar                               | Date shown on the button                                                                       |
| 6   | **Tahap Keselamatan** → **Terbuka**                                                            | —                                                                                              |
| 7   | Attach the PDF to the hidden `input[type=file]` with `file_upload`. **Do not click Muat Naik** | Upload starts immediately: `POST /api/v1/record/presign/upload` → 200, then signed `PUT` → 200 |
| 8   | **Tajuk** → `Ujian Docker Dev - <date>`; **Klasifikasi Fail** → `UJIAN/DEV/<n>`                | Pratonton Rekod (right) updates                                                                |
| 9   | Click **Simpan Draf** (required before submitting)                                             | `POST /api/v1/record/upload/save` → 200; **Simpan dan Hantar** becomes enabled                 |
| 10  | Click **Simpan dan Hantar**                                                                    | `PUT /api/v1/record/<id>` → 200; **Dokumen Berjaya Dihantar**                                  |
| 11  | Click **Kembali Ke Laman Utama**                                                               | Jumlah Dokumen and Perlukan Kelulusan are both **+1**                                          |

Other profiles add their own required metadata: e.g. **Agenda Mesyuarat** also needs **Tarikh Mesyuarat**. Use `read_page` (filter `all`) after step 6 to see every field the chosen profile requires.

### TC-03: Approve (Paparan Utama → Perlukan Kelulusan)

| #   | Action                                | Expected                                                                                             |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Click the **Perlukan Kelulusan** card | `/ms/perlu-kelulusan`; the test document is listed with **Dalam Semakan**                            |
| 2   | Open the test document                | `/ms/katalog-dokumen/<recordId>`; PDF content renders; **Tidak Diluluskan** and **Diluluskan** shown |
| 3   | Click **Diluluskan**                  | `PUT /api/v1/record/approved/<recordId>` → 200; **Dokumen Berjaya Diluluskan**                       |
| 4   | Click **Kembali Ke Senarai Dokumen**  | Back on `/ms/perlu-kelulusan`; the document is gone and the count is −1                              |

### TC-04: View the approved document

| #   | Action                                                     | Expected                                                                                                          |
| --- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 1   | Open `/ms/diluluskan` (Paparan Utama → Dokumen Diluluskan) | The test document is at the top with status **Diterbitkan**                                                       |
| 2   | Open it                                                    | Header shows **Diterbitkan** + **Terbuka**, title, `<profile> • Unit H`                                           |
| 3   | Page through with the **›** arrow next to `Page : n/N`     | Every page renders, `Page : N/N` on the last                                                                      |
| 4   | Check the network (reload, then `read_network_requests`)   | `record/metadata`, `record/download-url`, `record/download` → all 200                                             |
| 5   | Download                                                   | No **Muat Turun** button: it is commented out in `HeaderDokumenID.tsx`. Report it; step 4 covers the download API |

### TC-05: Processing (installed server only)

Processing starts when the document is submitted and takes seconds for a small PDF. Check it read-only on the server, after TC-03 or before TC-06:

```bash
docker logs --since 10m govsuite-dataproc-api-development 2>&1 | grep -E 'VALIDATION PASSED|extraction_finalized|Completed successfully'
docker logs --since 10m govsuite-dataproc-semantic-index-worker-development 2>&1 | grep -E 'semantic_index_job_synced'
```

Expected: validation passed (file size matches the PDF), `extraction_finalized pages=<N> … failed_pages=[]`, and `semantic_index_job_synced` with `indexed_page_count` = N. Search (TC-06) finds nothing until the index is synced.

### TC-06: Search (Carian Kandungan)

| #   | Action                                                                                                          | Expected                                                                                                           |
| --- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Sidebar → **Carian Kandungan**; type the page-1 made-up word (e.g. `Zebrakuda`); `Enter`                        | `/ms/carian-kandungan?search=…`; **Jenis Carian Teks Penuh**; 1 Rekod Ditemui; 1 Perkataan Ditemui `M/S 1`         |
| 2   | Check the viewer                                                                                                | The word is highlighted on page 1                                                                                  |
| 3   | Search the page-2 exact phrase (e.g. `kunci emas pelangi`)                                                      | 1 match on `M/S 2`, highlighted                                                                                    |
| 4   | **Jenis Carian** → **Hybrid**; search words that mean page 2 but are not in it (e.g. `bajet dan wang kerajaan`) | `jenisCarian=hybrid` in the URL; Hasil Carian lists the document with **Muka Surat 2**; the passage is highlighted |
| 5   | Hybrid search for page 3's topic (e.g. `rekod arkib mesyuarat`)                                                 | The document with **Muka Surat 3**                                                                                 |
| 6   | Click **Buka** on the result                                                                                    | Opens `/ms/katalog-dokumen/<recordId>`; every page renders as in TC-04 step 3                                      |

### TC-07: After a server restart (installed server only)

After the server is rebooted and the bundle's `after-reboot` has run, reload Claude's tab (the session usually survives) and repeat TC-06 steps 3 and 5. Expected: the same results. The document, its stored file and its search index survive the restart.

## 4. Pass criteria

- Every API call is `<URL>/api/v1/...` and returns the backend's own response (no CloudFront `403 Bad request`).
- No CORS errors. Two `Error fetching user roles: 401` messages on the login page are expected (the header fetches roles before login).
- Note where the file upload goes:
  - `<URL>/<bucket>/...` (e.g. `/dms-docume…`) → the nginx storage proxy is in use (backend `S3_PROXY=true`).
  - `https://s3....amazonaws.com/...` → the browser uploads straight to S3 and the nginx storage proxy is **not** exercised.
- The document ends up **Diterbitkan** and every page can be viewed.
- Exact search and hybrid search both find the document on the right page, and **Buka** opens it.

## 5. Gotchas

- **Simpan Draf before Simpan dan Hantar.** Simpan dan Hantar stays disabled until the draft is saved.
- **Never click the Muat Naik button.** It opens the native file picker, which Claude in Chrome cannot use. Attach the file to the hidden file input (`find` → "file input") with `file_upload`; the upload runs on file selection.
- **The test file must be in the scratchpad.** `file_upload` refuses files outside the folders the session may read (e.g. the Desktop): copy the PDF to the scratchpad first.
- **File must be > 1 KB.** Smaller files fail with `400 Request validation failed! Expected number to be greater or equal to 0.001` from `/record/presign/upload`.
- **Use a new file name to retry.** Re-attaching a file with the same name does not fire the change event, so no upload happens. Remove the file (✕) and attach a renamed copy.
- **Network log:** `read_network_requests` misses requests made before it was first called. Call it once, reload the page, then read again. `performance.getEntriesByType('resource')` via `javascript_tool` also shows earlier requests, including the signed storage `PUT`.
- **Do not refetch signed URLs in `javascript_tool`.** Output that carries signed download links is blocked by Claude in Chrome. Report statuses from `read_network_requests` instead.
- **No `crypto.subtle` over plain HTTP.** The page is not a secure context, so in-page SHA hashing fails; don't use it to compare files.
- **Search type only shows after a query.** The **Jenis Carian** dropdown (Teks Penuh / Hybrid) appears once a search has run. `&jenisCarian=hybrid` in the URL also selects hybrid.
