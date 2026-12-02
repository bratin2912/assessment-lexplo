-- The public migration installs btree_gist before tenant migrations run.
-- Qualify its UUID operator class so this works when the tenant schema is
-- the active search_path.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'bookings_no_overlapping_confirmed'
          AND conrelid = 'tenant_template.bookings'::regclass
    ) THEN
        ALTER TABLE "tenant_template".bookings
        ADD CONSTRAINT "bookings_no_overlapping_confirmed"
        EXCLUDE USING gist (
            table_id public.gist_uuid_ops WITH =,
            tstzrange(starts_at, ends_at, '[)') WITH &&
        )
        WHERE (status = 'confirmed');
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'bookings_valid_party_size'
          AND conrelid = 'tenant_template.bookings'::regclass
    ) THEN
        ALTER TABLE "tenant_template".bookings
        ADD CONSTRAINT "bookings_valid_party_size"
        CHECK (party_size > 0);
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'bookings_valid_duration'
          AND conrelid = 'tenant_template.bookings'::regclass
    ) THEN
        ALTER TABLE "tenant_template".bookings
        ADD CONSTRAINT "bookings_valid_duration"
        CHECK (ends_at > starts_at);
    END IF;
END $$;
