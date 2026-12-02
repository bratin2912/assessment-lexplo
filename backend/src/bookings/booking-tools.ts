import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";

import { listBookings, createBooking, cancelBooking } from "./booking.service.js";

import type { TenantContext } from "../tenants/tenant.types.js";

function getDatabaseError(error: unknown): {
  code: string | undefined;
  message: string | undefined;
} {
  if (typeof error !== "object" || error === null) {
    return { code: undefined, message: undefined };
  }

  const value = error as {
    code?: string;
    message?: string;
    meta?: {
      code?: string;
      message?: string;
    };
  };

  return {
    code: value.meta?.code ?? value.code,
    message: value.meta?.message ?? value.message,
  };
}

const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must use YYYY-MM-DD format")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "Invalid calendar date");

export function registerBookingTools(server: McpServer, tenant: TenantContext): void {
  // TOOL 1: LIST BOOKINGS
  server.registerTool(
    "list_bookings",
    {
      description:
        "List bookings for the authenticated restaurant on a given UTC calendar date.",
      inputSchema: z.object({
        date: dateSchema.describe("Booking date in YYYY-MM-DD format"),
      }),
    },
    async ({ date }) => {
      try {
        const bookings = await listBookings(tenant, date);

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  restaurant: tenant.name,
                  date,
                  count: bookings.length,
                  bookings,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (error) {
        console.error("list_bookings failed:", error);

        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Unable to retrieve bookings for this restaurant.",
            },
          ],
        };
      }
    },
  );

  // TOOL 2: CREATE BOOKING
  server.registerTool(
    "create_booking",
    {
      description:
        "Create a two-hour booking for a table in the authenticated restaurant.",
      inputSchema: z.object({
        table_id: z.string().uuid(),
        guest_name: z.string().trim().min(1).max(150),
        party_size: z.number().int().positive(),
        starts_at: z.string().datetime({ offset: true }),
      }),
    },
    async ({ table_id, guest_name, party_size, starts_at }) => {
      try {
        const booking = await createBooking(tenant, {
          table_id,
          guest_name,
          party_size,
          starts_at,
        });

        if (!booking) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Table not found, inactive, or unable to accommodate this party size.",
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  message: "Booking created successfully",
                  restaurant: tenant.name,
                  booking,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (error) {
        console.error("create_booking failed:", error);

        const databaseError = getDatabaseError(error);

        if (
          databaseError.code === "23P01" ||
          databaseError.message?.includes("bookings_no_overlapping_confirmed")
        ) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "This table is already booked during the requested time.",
              },
            ],
          };
        }

        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Unable to create booking.",
            },
          ],
        };
      }
    },
  );

  // TOOL 3: CANCEL BOOKING
  server.registerTool(
    "cancel_booking",
    {
      description:
        "Cancel a confirmed booking belonging to the authenticated restaurant.",
      inputSchema: z.object({
        booking_id: z.string().uuid(),
      }),
    },
    async ({ booking_id }) => {
      try {
        const booking = await cancelBooking(tenant, booking_id);

        if (!booking) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: "Booking not found or already cancelled.",
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "text",
              text: JSON.stringify(
                {
                  message: "Booking cancelled successfully",
                  restaurant: tenant.name,
                  booking,
                },
                null,
                2,
              ),
            },
          ],
        };
      } catch (error) {
        console.error("cancel_booking failed:", error);

        return {
          isError: true,
          content: [
            {
              type: "text",
              text: "Unable to cancel booking.",
            },
          ],
        };
      }
    },
  );
}
