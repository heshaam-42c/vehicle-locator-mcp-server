import { z } from 'zod';
import { createVehicle } from './vehicleApi.js';

export const addVehicleInputSchema = {
  vin: z.string().describe('Vehicle Identification Number'),
  lat: z.number().describe('Latitude of the vehicle location'),
  lng: z.number().describe('Longitude of the vehicle location'),
  make: z.string().describe('Vehicle make, e.g. Honda'),
  model: z.string().describe('Vehicle model, e.g. Civic'),
  year: z.number().int().describe('Model year, e.g. 2024'),
  color: z.string().describe('Vehicle color'),
  email: z.string().describe('Owner email address'),
};

export async function addVehicle(params) {
  return createVehicle(params);
}
