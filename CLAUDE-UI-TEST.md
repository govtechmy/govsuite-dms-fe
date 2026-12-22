# Claude UI Test Runbook: Upload → Approve → View

End-to-end check of the containerised frontend against a real backend: login, upload (Muat Naik Dokumen), approval (Perlukan Kelulusan → Diluluskan) and viewing the approved document. Run in **Google Chrome with Claude in Chrome**, watching network requests and the console throughout.

This file is a runbook for Claude only: before any UI test in Claude in Chrome, read it, reuse the environment, preconditions and gotchas, and follow the matching steps. Report results in chat. Never write results into this file.

## 1. Environment

| Item      | Value                                                                                |
| --------- | ------------------------------------------------------------------------------------ |
| Start     | `docker compose -f docker-compose.development.yml up -d --build`                     |
| Container | `govsuite-edge-development` (image `govsuite-dms-fe:development`), must be `healthy` |
| URL       | `http://localhost` (`127.0.0.1:80`, loopback only)                                   |
| Config    | `frontend.env.development`, `PROXY=ON`; `BACKEND_INTERNAL_URL` = backend host        |
| Stop      | `docker compose -f docker-compose.development.yml down`                              |

Check before starting:

```bash
docker ps --filter name=govsuite-edge-development --format '{{.Names}} {{.Status}} {{.Ports}}'
curl -s -o /dev/null -w '%{http_code}\n' http://localhost/api/v1/auth/me   # 401 = backend reachable
```

`401` means nginx reaches the backend. A `403` with `X-Cache: Error from cloudfront` means the nginx `Host`/SNI fix in `docker/nginx.proxy.conf.template` is missing.

## 2. Preconditions

- **Account:** needs both **Pengguna Akhir** (upload) and **Pelulus** (approve). The **Diluluskan** button only appears for Pelulus. The Super Administrator account has both.
- **Login is done by the user.** Claude does not submit passwords to the remote backend: open the page, ask the user to click **Log Masuk**, then continue.
- **Test file:** a PDF **larger than 1 KB** with a **unique file name** for each run (see [Gotchas](#5-gotchas)). Generate it in the session scratchpad, e.g. `ujian-docker-dev-<n>.pdf`, with a title line and ~40 lines of text (≈3 KB).
- **Data:** the uploaded document is real data in the backend's catalogue and storage. Confirm with the user which backend/storage is in use before submitting.

## 3. Steps

### TC-01: Login

| #   | Action                    | Expected                                                              |
| --- | ------------------------- | --------------------------------------------------------------------- |
| 1   | Open `http://localhost`   | Redirects to `/ms/login`; GovSuiteDMS login page                      |
| 2   | User clicks **Log Masuk** | `POST /api/v1/auth/login` → 200; lands on **Paparan Utama** (`/ms`)   |
| 3   | Note the dashboard counts | Record **Jumlah Dokumen** and **Perlukan Kelulusan** for later checks |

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

### TC-03: Approve (Paparan Utama → Perlukan Kelulusan)

| #   | Action                                | Expected                                                                                             |
| --- | ------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| 1   | Click the **Perlukan Kelulusan** card | `/ms/perlu-kelulusan`; the test document is listed with **Dalam Semakan**                            |
| 2   | Open the test document                | `/ms/katalog-dokumen/<recordId>`; PDF content renders; **Tidak Diluluskan** and **Diluluskan** shown |
| 3   | Click **Diluluskan**                  | `PUT /api/v1/record/approved/<recordId>` → 200; **Dokumen Berjaya Diluluskan**                       |
| 4   | Click **Kembali Ke Senarai Dokumen**  | Back on `/ms/perlu-kelulusan`; the document is gone and the count is −1                              |

### TC-04: View the approved document

| #   | Action                                                     | Expected                                                                                      |
| --- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| 1   | Open `/ms/diluluskan` (Paparan Utama → Dokumen Diluluskan) | The test document is at the top with status **Diluluskan**                                    |
| 2   | Open it                                                    | Header shows **Diluluskan** + **Terbuka**, title, `Borang • Unit H`                           |
| 3   | Check the content and network                              | PDF renders (Page 1/1); `record/metadata`, `record/download-url`, `record/download` → all 200 |

## 4. Pass criteria

- Every API call is `http://localhost/api/v1/...` and returns the backend's own response (no CloudFront `403 Bad request`).
- No CORS errors. Two `Error fetching user roles: 401` messages on the login page are expected (the header fetches roles before login).
- Note where the file upload goes:
  - `http://localhost/<bucket>/...` → the nginx storage proxy is in use (backend `S3_PROXY=true`).
  - `https://s3....amazonaws.com/...` → the browser uploads straight to S3 and the nginx storage proxy is **not** exercised.
- The document ends up **Diluluskan** and its content can be viewed.

## 5. Gotchas

- **Simpan Draf before Simpan dan Hantar.** Simpan dan Hantar stays disabled until the draft is saved.
- **Never click the Muat Naik button.** It opens the native file picker, which Claude in Chrome cannot use. Attach the file to the hidden file input (`find` → "file input") with `file_upload`; the upload runs on file selection.
- **File must be > 1 KB.** Smaller files fail with `400 Request validation failed! Expected number to be greater or equal to 0.001` from `/record/presign/upload`.
- **Use a new file name to retry.** Re-attaching a file with the same name does not fire the change event, so no upload happens. Remove the file (✕) and attach a renamed copy.
- **Network log:** `read_network_requests` misses requests made before it was first called. Use `performance.getEntriesByType('resource')` via `javascript_tool` to see everything, including the signed storage `PUT`.
