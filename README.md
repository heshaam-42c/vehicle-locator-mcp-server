# Vehicle Locator MCP Server

A local MCP server exposing two tools, reachable over two transports:

- **Streamable HTTP** (current MCP spec) at `http://localhost:8787/mcp` — a single endpoint handling GET/POST/DELETE. Point most modern MCP clients and scanners here.
- **Legacy SSE** at `http://localhost:8787/sse` (GET, to open the stream) + `http://localhost:8787/messages?sessionId=...` (POST, for messages) — kept for clients that only support the older two-endpoint SSE transport.

The tools:

- **`search_vehicles`** — searches vehicles tracked by the [Vehicle Locator API](../vehicle-locator-api). Fetch one vehicle by exact `id`, or filter the full list by `vin`, `make`, `model`, `year`, `color`, `status` (`active`/`inactive`), or `email`.
- **`add_vehicle`** — adds a new vehicle via `POST /vehicles`. Requires `vin`, `lat`, `lng`, `make`, `model`, `year`, `color`, and `email`. Fails with a conflict if the VIN already exists; new vehicles default to `status: "active"`.

## Setup

```bash
cd vehicle-locator-mcp-server
npm install
cp .env.example .env
```

Edit `.env`:

- `VEHICLE_API_BASE_URL` — where the Vehicle Locator API is running (default `http://localhost:3000`).
- `VEHICLE_API_EMAIL` / `VEHICLE_API_PASSWORD` — credentials for a Vehicle Locator API account. The server logs in with these via `POST /user/login` itself (on first request, and again whenever the cached token expires or is rejected), so there's no token to fetch or copy by hand.
- `PORT` — port for this MCP server itself (default `8787`).

## Run

Make sure the Vehicle Locator API is running first (see `../vehicle-locator-api/start.sh`), then:

```bash
npm start
```

This starts both transports on one server:

- `ALL  http://localhost:8787/mcp` — Streamable HTTP (single endpoint)
- `GET  http://localhost:8787/sse` — legacy SSE stream
- `POST http://localhost:8787/messages?sessionId=<id>` — legacy SSE message endpoint

## Connecting an MCP client

For a client/scanner that speaks Streamable HTTP, point it directly at `http://localhost:8787/mcp`.

For a client that only supports the legacy SSE transport (e.g. via `mcp-remote`), point it at `http://localhost:8787/sse`:

```json
{
  "mcpServers": {
    "vehicle-locator": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:8787/sse"]
    }
  }
}
```

## Connecting to Claude (using Claude CLI)

```
claude mcp add --transport http vehicle-locator http://localhost:8787/mcp
```

## Notes

- The Vehicle Locator API has no native search/filter query params — `search_vehicles` fetches `GET /vehicles` and filters client-side (case-insensitive substring match on text fields, exact match on `year`/`status`), or calls `GET /vehicles/{id}` directly when `id` is supplied.
- The bearer token is obtained automatically via `POST /user/login` using `VEHICLE_API_EMAIL`/`VEHICLE_API_PASSWORD`, cached in memory, and refreshed proactively before it expires (from the JWT's `exp` claim) or reactively on any `401` from the API.
