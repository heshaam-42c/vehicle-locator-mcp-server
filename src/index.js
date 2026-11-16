import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { searchVehiclesInputSchema, searchVehicles } from './searchVehicles.js';
import { addVehicleInputSchema, addVehicle } from './addVehicle.js';
import { requireAuth, principalOf, protectedResourceMetadata, RESOURCE_METADATA_PATH } from './auth.js';

const PORT = process.env.PORT || 8787;

function createServer() {
  const server = new McpServer({
    name: 'vehicle-locator-mcp-server',
    version: '1.0.0',
  });

  server.registerTool(
    'search_vehicles',
    {
      title: 'Search Vehicles',
      description:
        'Search for vehicles tracked by the Vehicle Locator API. Fetch a single vehicle by ' +
        'exact id, or filter the full vehicle list by vin, make, model, year, color, status, ' +
        'or owner email. Returns matching vehicle records (location, VIN, make/model/year, ' +
        'color, status, last-updated timestamp).',
      inputSchema: searchVehiclesInputSchema,
    },
    async (params) => {
      try {
        const result = await searchVehicles(params);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `search_vehicles failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'add_vehicle',
    {
      title: 'Add Vehicle',
      description:
        'Add a new vehicle to the Vehicle Locator API. Requires vin, lat, lng, make, model, ' +
        'year, color, and owner email. Fails with a conflict if a vehicle with the same VIN ' +
        'already exists. New vehicles are created with status "active".',
      inputSchema: addVehicleInputSchema,
    },
    async (params) => {
      try {
        const result = await addVehicle(params);
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `add_vehicle failed: ${err.message}` }],
        };
      }
    }
  );

  return server;
}

const app = express();
app.use(express.json());

// Unauthenticated discovery endpoint (RFC 9728). Also served at the root
// well-known path for clients that don't append the resource path.
app.get(RESOURCE_METADATA_PATH, protectedResourceMetadata);
app.get('/.well-known/oauth-protected-resource', protectedResourceMetadata);

// Every MCP endpoint requires a valid OAuth access token.
app.use(['/mcp', '/sse', '/messages'], requireAuth);

function rejectForeignSession(res) {
  res.status(403).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Forbidden: session belongs to a different principal' },
    id: null,
  });
}

// One transport per active SSE connection, keyed by MCP session id.
const transports = new Map();

app.get('/sse', async (req, res) => {
  const transport = new SSEServerTransport('/messages', res);
  transport.principal = principalOf(req);
  transports.set(transport.sessionId, transport);

  res.on('close', () => {
    transports.delete(transport.sessionId);
  });

  const server = createServer();
  await server.connect(transport);
});

app.post('/messages', async (req, res) => {
  const sessionId = req.query.sessionId;
  const transport = transports.get(sessionId);
  if (!transport) {
    res.status(400).send('No active SSE session for the given sessionId');
    return;
  }
  if (transport.principal !== principalOf(req)) {
    rejectForeignSession(res);
    return;
  }
  await transport.handlePostMessage(req, res, req.body);
});

// Streamable HTTP transport (current MCP spec) on a single endpoint, for
// clients/scanners that expect one URL handling GET/POST/DELETE rather than
// the legacy two-endpoint SSE pair above.
const streamableTransports = new Map();

app.all('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'];
  let transport;

  if (sessionId && streamableTransports.has(sessionId)) {
    transport = streamableTransports.get(sessionId);
    if (transport.principal !== principalOf(req)) {
      rejectForeignSession(res);
      return;
    }
  } else if (!sessionId && req.method === 'POST' && isInitializeRequest(req.body)) {
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        streamableTransports.set(sid, transport);
      },
    });
    transport.principal = principalOf(req);
    transport.onclose = () => {
      if (transport.sessionId) {
        streamableTransports.delete(transport.sessionId);
      }
    };

    const server = createServer();
    await server.connect(transport);
  } else {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Bad Request: no valid session ID or initialize request' },
      id: null,
    });
    return;
  }

  await transport.handleRequest(req, res, req.body);
});

app.listen(PORT, () => {
  console.log(`Vehicle Locator MCP server listening on http://localhost:${PORT}`);
  console.log(`  Streamable HTTP: ALL  http://localhost:${PORT}/mcp`);
  console.log(`  Legacy SSE:      GET  http://localhost:${PORT}/sse`);
  console.log(`                   POST http://localhost:${PORT}/messages?sessionId=<id>`);
  console.log(`  OAuth metadata:  GET  http://localhost:${PORT}${RESOURCE_METADATA_PATH}`);
});
