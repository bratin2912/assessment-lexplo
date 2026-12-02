import { prisma } from "../database/prisma.js";
import type { TenantContext } from "../tenants/tenant.types.js";

export interface BookingRow {
  booking_id: string;
  table_id: string;
  table_number: number;
  guest_name: string;
  party_size: number;
  starts_at: Date;
  ends_at: Date;
  status: string;
}

export interface CreatedBooking {
  booking_id: string;
  starts_at: Date;
  ends_at: Date;
}

export interface BookingInput {
  table_id: string;
  guest_name: string;
  party_size: number;
  starts_at: string;
}

function getSchema(tenant: TenantContext): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(tenant.schemaName)) {
    throw new Error("Invalid tenant schema");
  }

  return `"${tenant.schemaName}"`;
}

export async function listBookings(
  tenant: TenantContext,
  date: string,
): Promise<BookingRow[]> {
  const schema = getSchema(tenant);

  const startAt = `${date}T00:00:00.000Z`;
  const endAt = new Date(Date.parse(startAt) + 24 * 60 * 60 * 1000).toISOString();

  return prisma.$queryRawUnsafe<BookingRow[]>(
    `
      SELECT
        b.booking_id,
        b.table_id,
        t.table_number,
        b.guest_name,
        b.party_size,
        b.starts_at,
        b.ends_at,
        b.status
      FROM ${schema}.bookings AS b
      INNER JOIN ${schema}.restaurant_tables AS t
        ON t.table_id = b.table_id
      WHERE b.starts_at >= $1::timestamptz
        AND b.starts_at < $2::timestamptz
      ORDER BY b.starts_at ASC
    `,
    startAt,
    endAt,
  );
}

export async function createBooking(
  tenant: TenantContext,
  input: BookingInput,
): Promise<CreatedBooking | null> {
  const schema = getSchema(tenant);

  const result = await prisma.$queryRawUnsafe<CreatedBooking[]>(
    `
      INSERT INTO ${schema}.bookings (
        table_id,
        guest_name,
        party_size,
        starts_at,
        ends_at
      )
      SELECT
        t.table_id,
        $2,
        $3,
        $4::timestamptz,
        $4::timestamptz + INTERVAL '2 hours'
      FROM ${schema}.restaurant_tables AS t
      WHERE t.table_id = $1::uuid
        AND t.is_active = TRUE
        AND t.capacity >= $3
      RETURNING booking_id, starts_at, ends_at
    `,
    input.table_id,
    input.guest_name,
    input.party_size,
    input.starts_at,
  );

  return result[0] ?? null;
}

export async function cancelBooking(
  tenant: TenantContext,
  bookingId: string,
): Promise<{ booking_id: string; status: string } | null> {
  const schema = getSchema(tenant);

  const result = await prisma.$queryRawUnsafe<
    Array<{ booking_id: string; status: string }>
  >(
    `
      UPDATE ${schema}.bookings
      SET status = 'cancelled'
      WHERE booking_id = $1::uuid
        AND status = 'confirmed'
      RETURNING booking_id, status
    `,
    bookingId,
  );

  return result[0] ?? null;
}
