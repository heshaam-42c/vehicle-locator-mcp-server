const BASE_URL = process.env.VEHICLE_API_BASE_URL || 'http://localhost:3000';
const EMAIL = process.env.VEHICLE_API_EMAIL || '';
const PASSWORD = process.env.VEHICLE_API_PASSWORD || '';

// In-memory cache of the JWT obtained from /user/login, refreshed on
// expiry (or on any 401 from the API, in case it's revoked early).
let cachedToken = null;
let cachedTokenExpiresAt = 0;

function decodeJwtExpiryMs(token) {
  try {
    const payload = token.split('.')[1];
    const json = Buffer.from(payload, 'base64url').toString('utf8');
    const { exp } = JSON.parse(json);
    return typeof exp === 'number' ? exp * 1000 : 0;
  } catch {
    return 0;
  }
}

async function login() {
  if (!EMAIL || !PASSWORD) {
    throw new Error(
      'VEHICLE_API_EMAIL and VEHICLE_API_PASSWORD must be set to authenticate with the Vehicle Locator API'
    );
  }

  const res = await fetch(`${BASE_URL}/user/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: EMAIL, pass: PASSWORD }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`POST /user/login failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }

  const { token } = await res.json();
  if (!token) {
    throw new Error('POST /user/login succeeded but response did not include a token');
  }

  cachedToken = token;
  cachedTokenExpiresAt = decodeJwtExpiryMs(token);
  return cachedToken;
}

// 30s safety margin so a token doesn't expire mid-request.
async function getToken() {
  const isExpired = cachedTokenExpiresAt && Date.now() >= cachedTokenExpiresAt - 30_000;
  if (!cachedToken || isExpired) {
    await login();
  }
  return cachedToken;
}

async function authHeaders() {
  const token = await getToken();
  return { Accept: 'application/json', Authorization: `Bearer ${token}` };
}

// Runs `makeRequest(headers)` and, if the API rejects the token as
// unauthorized, forces a fresh login and retries once.
async function withAuth(makeRequest) {
  let res = await makeRequest(await authHeaders());
  if (res.status === 401) {
    cachedToken = null;
    res = await makeRequest(await authHeaders());
  }
  return res;
}

export async function getAllVehicles() {
  const res = await withAuth((headers) => fetch(`${BASE_URL}/vehicles`, { headers }));
  if (!res.ok) {
    throw new Error(`GET /vehicles failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function getVehicleById(id) {
  const res = await withAuth((headers) =>
    fetch(`${BASE_URL}/vehicles/${encodeURIComponent(id)}`, { headers })
  );
  if (!res.ok) {
    throw new Error(`GET /vehicles/${id} failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function createVehicle(vehicle) {
  const res = await withAuth((headers) =>
    fetch(`${BASE_URL}/vehicles`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(vehicle),
    })
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`POST /vehicles failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }
  return res.json();
}
