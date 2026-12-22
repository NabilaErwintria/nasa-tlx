NASA-TLX Survey — Render deployment configuration

Files:
- requirements.txt: Python dependency (openpyxl)
- render.yaml: Render Blueprint configuration

Your repository must also contain:
- server.py
- excel_exporter.py
- public/index.html
- public/admin.html
- public/styles.css (if referenced)
- public/app.js (if referenced)
- public/admin.js (if referenced)

Important:
1. In server.py, keep the server binding to HOST=0.0.0.0 and use PORT from environment.
   Your uploaded code already reads HOST and PORT and defaults to 0.0.0.0:5000.
2. Push these files to the root of your GitHub repository on branch main.
3. In Render, choose New > Blueprint and connect the repository, or create a Web Service manually:
   Runtime: Python
   Build command: pip install -r requirements.txt
   Start command: python server.py
4. Set ADMIN_PASSWORD to a strong password in Render Environment.
5. If Google Sheets sync is used, set GOOGLE_SCRIPT_URL and GOOGLE_SCRIPT_SECRET.
6. Check deploy logs, then open the Render URL and test / and /admin.

DATA PERSISTENCE WARNING:
Render's default filesystem is ephemeral. The current code saves responses.json and the Excel file locally.
Without a persistent disk or external database, saved records may disappear after a restart or deploy.
Render persistent disks require a paid service and attach to one instance. Alternatively, rely on Google Sheets as an external copy, but verify sync and consider how the app will restore/query records.
The current in-memory admin sessions and SSE subscriber queues are instance-local; this setup is best for a single service instance.

Free Render web services may sleep after inactivity, so the first request after a period idle can take time to wake.
