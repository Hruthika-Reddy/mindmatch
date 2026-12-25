# MindMatch frontend

React 19, TypeScript, Vite, Tailwind CSS and TanStack Query. It talks to the FastAPI server in `../backend-fastapi`.

| Command | What it does |
| --- | --- |
| `npm install` | Install packages (first time only) |
| `npm start` | Run at http://localhost:3000 |
| `npm test` | Run the tests |
| `npm run typecheck` | Check types only |
| `npm run build` | Check types, then build into `dist/` |

- `src/pages/`: one file per page, each downloaded when first opened
- `src/components/`: the app frame, skill picker, partner cards, dialogs, notifications and calls
- `src/lib/`: requests, dates, the room clock and sounds
- `src/index.css`: colours and fonts. Yellow always means "you teach", light blue always means "you learn".
- `src/context/`: login, live connection and light or dark mode
- `src/types.ts`: the shape of everything the API sends. Update it when the API changes.

The website looks for the API at `http://localhost:5000`. To use another address, copy `.env.example`
to `.env.local` and change it. For a live site, set `VITE_API_URL` and `VITE_SOCKET_URL` on your host.
