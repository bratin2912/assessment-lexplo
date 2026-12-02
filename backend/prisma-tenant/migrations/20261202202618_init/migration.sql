
-- CreateTable
CREATE TABLE "restaurant_tables" (
    "table_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "table_number" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "restaurant_tables_pkey" PRIMARY KEY ("table_id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "booking_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "table_id" UUID NOT NULL,
    "guest_name" VARCHAR(150) NOT NULL,
    "party_size" INTEGER NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'confirmed',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("booking_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "restaurant_tables_table_number_key"
ON "restaurant_tables"("table_number");

-- AddForeignKey
ALTER TABLE "bookings"
ADD CONSTRAINT "bookings_table_id_fkey"
FOREIGN KEY ("table_id")
REFERENCES "restaurant_tables"("table_id")
ON DELETE RESTRICT
ON UPDATE CASCADE;


-- ============================================================
-- BOOKING INTEGRITY CONSTRAINTS
-- ============================================================

-- Required for UUID equality in GiST indexes.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Prevent overlapping confirmed bookings for the same table.
ALTER TABLE "tenant_template".bookings
ADD CONSTRAINT "bookings_no_overlapping_confirmed"
EXCLUDE USING gist (
    table_id WITH =,
    tstzrange(starts_at, ends_at, '[)') WITH &&
)
WHERE (status = 'confirmed');

-- Party size must be positive.
ALTER TABLE "tenant_template".bookings
ADD CONSTRAINT "bookings_valid_party_size"
CHECK (party_size > 0);

-- Booking end time must be after start time.
ALTER TABLE "tenant_template".bookings
ADD CONSTRAINT "bookings_valid_duration"
CHECK (ends_at > starts_at);

