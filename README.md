# Daymark

An installable personal planner built with TanStack Start, TanStack Query, React, Tailwind, Drizzle, Turso, QStash and Web Push. The week starts Monday and uses Lisbon time. New accounts start empty.

## Use

Create a private ID and save it. In Settings create categories and enable reminders per device. Build the default week by clicking empty time slots. Default changes apply from the next whole Lisbon minute. Previous weeks, earlier time today and individual date overrides stay intact. Drag blocks to move them or either edge to resize. Adjacent blocks share a boundary. Hold Shift for five-minute steps or Control for one-minute steps. Right-click for activity actions. On touchscreens tap a block to select it, drag the body to move it or either dot to resize, and tap again to edit. The interval button cycles between 15, 5 and 1 minute. Long-press an unselected block for the menu. Editing an individual date creates an independent copy. Use the curved arrow to restore inheritance. The calendar's Compare view shows planned and actual time. Striped segments are assumed. Confirm or edit them in Today.

The private UUIDv4 is the sole credential and appears in planner URLs. Anyone who obtains it can access the account. Avoid sharing links, screenshots, logs and browser history. No recovery. This deployment model is intended for personal use. Public sign-up is open, so use platform rate limits before sharing broadly.

[REST contract and examples](public/llms.txt) are also served at /llms.txt. Always pass the private ID in the Authorization header for API access.

## Development

Use Node 22.22+ on the 22.x line, npm ci, then npm run dev. Without remote credentials local development uses daymark.db. For a remote database export the variables from .env.example to the server environment. Tables are created automatically. Run npm test, npm run check and npm run build before deployment.

## Vercel

Use the Nitro preset with npm run build. Configure a dedicated Turso URL and read/write token. Set QSTASH_URL and the three QStash credentials from the regional dashboard. Generate VAPID keys with npx web-push generate-vapid-keys and a random ACTION_SECRET with openssl rand -hex 32. Keep all private values server-side. APP_ORIGIN optionally specifies the canonical HTTPS URL without a trailing slash. Otherwise the Vercel production URL is used.

Set up one signed QStash POST schedule every five minutes (*/5 * * * *) to /api/tick with body {}. This queues upcoming /api/job deliveries. The worker rechecks that a scheduled block still exists before sending. Devices need browser permission and iOS requires Home Screen installation. Push timing and cross-device close events are best effort. Some browsers limit action buttons or suppress background delivery. Use Today for additional controls. Each user has a single versioned JSON schedule limited to 2 million characters.
