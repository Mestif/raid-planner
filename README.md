# WoW Raid Planner

**English** | [Русский](README.ru.md)

A web app for World of Warcraft guild raid leaders. Guilds often run several raids per week, known as “splits,” with each player bringing multiple characters. The planner distributes the roster across raids so that every group has tanks, healers, and essential buffs, while directing gear toward the characters who need it most. Multiple officers can edit boards together and see changes in real time.

![Split board with a roster on the left and characters assigned to two raids](docs/screenshots/board.png)

| | |
|---|---|
| ![Automatic builder with proposed assignments and changes](docs/screenshots/builder.png) | ![Boss tactics with a plan, arena diagram, and role assignments](docs/screenshots/tactics.png) |
| *Build from scratch: proposed assignments with buff checks and a list of moves* | *Boss briefing: a 30-second plan, arena diagram, and tasks by role* |

![Sign-in screen](docs/screenshots/login.png)

*Character names in the screenshots are fictional.*

## Features

- **Split boards.** Separate boards for Normal, Heroic, and Mythic, with column, account-by-raid matrix, and single-raid views. Drag and drop characters or assign them through a dialog, with undo support.
- **Optimizer.** Runs in a Web Worker. It first ensures viable groups with tanks, healers, Bloodlust, battle resurrection, and essential seasonal buffs. It then distributes useful loot through priority tiers P1–P8 and balances melee and ranged characters across raids.
- **Build from scratch** using mixed-integer programming with the [HiGHS](https://highs.dev/) solver. Turn an empty board into a complete assignment plan with a report of proposed changes.
- **Blizzard API data.** Equipment, active specialization, and weekly lockouts are fetched from the Armory and refreshed by the server every 30 minutes.
- **Loot and BiS.** Seasonal item catalog, best-in-slot lists, trinket candidates, and tracking of items already received.
- **Boss tactics**, a weekly **drag-and-drop schedule**, and **Discord notifications**.
- **Roles and access.** Administrators manage rosters; members edit only their own characters. Passwords are hashed with scrypt, sessions use HttpOnly cookies, and sign-in attempts are rate-limited.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, Zustand, dnd-kit, Web Workers |
| Backend | Node.js, Express, Socket.IO, SQLite (`node:sqlite`) |
| Shared logic | `shared/domain.ts`: one command reducer for client and server |
| Optimization | Heuristic optimizer and a HiGHS MIP model |

Approximately 33,000 lines of code and 5,000 lines of tests (147 tests using `node:test`).

Key design decisions:

- Client and server apply the same commands through a shared reducer, keeping state consistent without duplicating logic.
- Each board and the roster have separate versions. Concurrent work on different boards does not conflict; conflicting edits to the same board are automatically resynchronized and retried.
- Optimization results are applied as one atomic command, so the entire change can be undone.

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for architectural details, [`docs/LOOT_CATALOG.md`](docs/LOOT_CATALOG.md) for the seasonal catalog format, and [`CHANGELOG.md`](CHANGELOG.md) for version history.

## Getting started

Requires Node.js 24 (minimum 22.5) and npm 10+.

```bash
npm install
WOW_USER_PASSWORD='a-long-password' npm run user:set -- --username admin --role admin
npm run dev:all
```

The frontend is available at http://localhost:5173 and the API at http://localhost:3001. Sign in as the administrator; the demo roster is added automatically. Data is stored in `server/data/`, which is excluded from Git.

**Blizzard API.** To fetch equipment and lockouts, create a client at [develop.battle.net](https://develop.battle.net/access/clients) and enter its Client ID and Client Secret in API settings (the key button in the header, available to administrators). Without credentials, the planner works with manually entered character data.

### User management

```bash
npm run user:list
WOW_USER_PASSWORD='a-password' npm run user:set -- --username nickname --role user
npm run user:remove -- --username nickname
```

### Checks

```bash
npm test
npm run build
```

### Deployment

See [`DEPLOY.md`](DEPLOY.md) for an Nginx and systemd setup, deployment scripts, and backups.

## Legal notice

This is an unofficial fan tool and is not affiliated with Blizzard Entertainment. World of Warcraft and Battle.net are trademarks of Blizzard Entertainment, Inc. Item icons and tooltips are loaded from Blizzard and Wowhead servers at runtime and are not stored in the repository. Boss tactics are original summaries with links to Wowhead guides and creators’ videos.

## License

The code is available under the [MIT license](LICENSE).
