import { z } from 'zod';
import { getAllVehicles, getVehicleById } from './vehicleApi.js';

export const searchVehiclesInputSchema = {
  id: z.string().uuid().optional().describe('Exact vehicle ID (UUID) to fetch directly'),
  vin: z.string().optional().describe('Filter by VIN (partial, case-insensitive match)'),
  make: z.string().optional().describe('Filter by make (partial, case-insensitive match)'),
  model: z.string().optional().describe('Filter by model (partial, case-insensitive match)'),
  year: z.number().int().optional().describe('Filter by exact model year'),
  color: z.string().optional().describe('Filter by color (partial, case-insensitive match)'),
  status: z.enum(['active', 'inactive']).optional().describe('Filter by vehicle status'),
  email: z.string().optional().describe('Filter by owner email (partial, case-insensitive match)'),
  limit: z.number().int().positive().max(500).optional().describe('Max number of results to return (default 50)'),
};

function matchesText(fieldValue, query) {
  if (!query) return true;
  if (typeof fieldValue !== 'string') return false;
  return fieldValue.toLowerCase().includes(query.toLowerCase());
}

export async function searchVehicles(params) {
  if (params.id) {
    const vehicle = await getVehicleById(params.id);
    return { count: vehicle ? 1 : 0, vehicles: vehicle ? [vehicle] : [] };
  }

  const all = await getAllVehicles();
  const limit = params.limit ?? 50;

  const filtered = all.filter((v) =>
    matchesText(v.vin, params.vin) &&
    matchesText(v.make, params.make) &&
    matchesText(v.model, params.model) &&
    matchesText(v.color, params.color) &&
    matchesText(v.email, params.email) &&
    (params.year === undefined || v.year === params.year) &&
    (params.status === undefined || v.status === params.status)
  );

  return {
    count: filtered.length,
    vehicles: filtered.slice(0, limit),
  };
}
