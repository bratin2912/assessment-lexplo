import "dotenv/config";

function required(name: string): string {
  const value = process.env[name];

  if (!value || value.trim().length === 0) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value.trim();
}

const restaurantAToken = required("RESTAURANT_A_TOKEN");
const restaurantBToken = required("RESTAURANT_B_TOKEN");

if (restaurantAToken === restaurantBToken) {
  throw new Error("Restaurant tokens must be unique");
}

if (restaurantAToken.length < 32 || restaurantBToken.length < 32) {
  throw new Error("Restaurant tokens must be at least 32 characters");
}

const port = Number(process.env.PORT ?? 3000);
const databaseUrl = required("DATABASE_URL");

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port");
}

const adminApiToken = required("ADMIN_API_TOKEN");

if (adminApiToken.length < 32) {
  throw new Error("ADMIN_API_TOKEN must be at least 32 characters");
}

export const env = {
  nodeEnv: process.env.NODE_ENV ?? "development",
  host: process.env.HOST ?? "127.0.0.1",
  port,
  restaurantAToken,
  restaurantBToken,
  databaseUrl,
  adminApiToken,
};
