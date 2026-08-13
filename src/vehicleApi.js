const BASE_URL = process.env.VEHICLE_API_BASE_URL || 'http://localhost:3000';
const TOKEN = process.env.VEHICLE_API_TOKEN || '';

function authHeaders() {
  const headers = { Accept: 'application/json' };
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
  }
  return headers;
}

export async function getAllVehicles() {
  const res = await fetch(`${BASE_URL}/vehicles`, { headers: authHeaders() });
  if (!res.ok) {
    throw new Error(`GET /vehicles failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function getVehicleById(id) {
  const res = await fetch(`${BASE_URL}/vehicles/${encodeURIComponent(id)}`, {
    headers: authHeaders(),
  });
  if (!res.ok) {
    throw new Error(`GET /vehicles/${id} failed: ${res.status} ${res.statusText}`);
  }
  return res.json();
}

export async function createVehicle(vehicle) {
  const res = await fetch(`${BASE_URL}/vehicles`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(vehicle),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`POST /vehicles failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }
  return res.json();
}
