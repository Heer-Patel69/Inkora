# InkOra Studio

Run Open-InkOra.cmd on Windows with Node 24 or later. Keep its console open. The local address is http://localhost:4177. The 4175 and 4176 launchers use separate data folders. Use only one server per folder. After editing src run node build.js and reload. Run npm install and npm test to check the project.

## Storage

The default is local. The studio-data folder contains SQLite and the matching encryption key. Back up both privately with the app stopped. The source archive excludes all user data, secrets, temporary prints and dependencies. A fresh installation will start with demo shops. Draft uploads are session-specific and expire in one hour. The previous server's browser sessions do not carry over to port 4177.

For Cloudflare R2 create a private bucket and use credentials scoped to object read and write on that bucket. Run npm install in this folder. Copy .env.example to .env and put the account ID, bucket name, access key ID and secret there. Set INKORA_STORAGE=r2. Restart the server and look for Print file storage: r2 in the console. Test with disposable data. Never put secrets in src or public.

New files are encrypted with AES-256-GCM before staging. The worker moves ciphertext to inkora/prints in R2 and removes local bytes after acknowledgement. It queues remote deletion when a draft or job is removed. Failed sync retries while the server runs. The object_queue table shows pending uploads and deletes. Keep the bucket, credentials and key available until all deletions have drained. Existing local files stay local. Switching buckets or losing local.key can make remote files inaccessible. There is no automatic migration of existing data.

Orders, shops, sessions and payments stay in SQLite. R2 holds temporary print files only. Real payment capture, merchant verification, payout transfers and device printing are disabled. Use test data only. The KYC form is a local readiness checklist. The demo authentication and print scheduler are unsuitable for a public deployment. Review the original integration notes separately for production work.

R2 setup guide https://developers.cloudflare.com/r2/examples/aws/aws-sdk-js-v3/
