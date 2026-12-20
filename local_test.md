# Instructions for Local Testing

## Things to Note:
- Run `nvm use` in `projects` to use the latest LTS version of `node`
- Run `npx mdts` in `project` to view README and other markdowns in this repo in browser (since I'm using Lapce editor)

## Local Test
- In `wishlist_manager`: run `docker run -p 8000:8000 --name=<container name> suggestagent:latest`
- In `project`: `nvm use`, `npm run dev`
- Ensure that `.env` in projects has `SUGGEST_SYSTEM_URL=http://localhost:8000/search` before running the frontend


