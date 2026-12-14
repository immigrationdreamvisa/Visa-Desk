# Office Visa Case Hub

A standalone internal admin dashboard and office-branded client portal for managing client accounts, site-specific visa case forms, and explicitly shared case summaries across multiple disconnected office websites.

## Key Guarantees

- **Starts Empty**: Zero preloaded sites. Admins manually register HTTPS site links as `Disconnected` profiles.
- **Original Sites Untouched**: Pasting a site link never connects to, imports from, iframes, automates login on, or modifies any external website. An optional **Open Site** link opens the verified HTTPS URL in a new tab without passing credentials or case data.
- **Site-Specific Versioned Forms**: Each site starts with `Form not configured` (blocking case creation until configured). Forms preserve exact field order, required rules, dropdown choices, conditional fields, and multi-step groupings, validated on both client and server.
- **Client-First Workflow & Strict Isolation**: Client accounts are created first with an admin-set login ID and password (stored strictly as salted `scrypt` hashes, never logged or displayed). Clients use the same password on first and subsequent logins until an authorized admin resets it, which immediately invalidates all active sessions for that account.
- **Private Staff Work vs. Shared Client Summaries**: Drafts, internal staff notes, other clients' records, and admin actions are strictly excluded on the server. Clients only see explicitly shared office summaries and office updates labeled as internal office updates (never government decisions).

## Local Setup

1. Copy the environment example (contains no secrets):
   ```bash
   cp .env.example .env.local
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. *(Optional)* If running against a local PostgreSQL instance, apply the included schema migration:
   ```bash
   psql -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" -f migrations/001_initial_schema.sql
   ```
4. Start the development server on port 3000:
   ```bash
   npm run dev
   ```

## First-Run Admin Access

- If `HUB_OWNER_ADMIN_PASSWORD` is configured in the server environment, sign in directly on `/admin/login`.
- Otherwise, the Admin Login page presents a one-time **Owner Admin Setup** form to set your Owner Admin ID and password (hashed server-side with `scrypt`).
- Client login is available separately at `/client/login`.

## Demo Acceptance Checklist

1. Sign in to the Admin Hub and verify the dashboard starts with zero sites (`No sites added yet`).
2. Add two sample HTTPS site links (display name optional — defaults to hostname) and verify both appear as `Disconnected` with `Form not configured`.
3. Configure a distinct sample form on each site (for example, the Canada Reference Sample Form without DOB on Site 1, and the Standard Consular Sample Form on Site 2).
4. In **Account Management**, create a client account on Site 1 and click **Continue to this client's case form**.
5. Save a draft, move it to review, and explicitly share the summary with the client.
6. Sign in at `/client/login` with that client's ID and admin-set password to confirm only that client's shared summary is visible (and changing the case ID in the URL denies access).
7. Switch to Site 2 in the Admin Hub to confirm its form fields and client list are completely separate.
8. Reset the client's password as admin and verify the old password no longer works.
