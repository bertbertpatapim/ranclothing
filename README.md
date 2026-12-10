# RAN Clothing

Run locally:
1. npm install
2. Copy .env.example to .env and paste your Railway MYSQL_PUBLIC_URL as MYSQL_URL
3. npm start, then open http://localhost:3000

Deploy: push to GitHub, then in Railway add + New > GitHub Repo,
and in the new service's Variables add  MYSQL_URL = ${{MySQL.MYSQL_URL}}
