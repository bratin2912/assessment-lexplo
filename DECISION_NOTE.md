# Decision Note

## Assumptions

- I treated the MCP server and its tools as the deliverable. Frontend or AI-agent integration was outside the available time; the one-day window was shared with other tasks.
- The MCP server is implemented and running. Its tools expose functions, and Jest tests verify their behavior. All five test suites passed.
- I plan to prepare a small frontend demo before the follow-up call if time allows.

## Tenant schema approach

The public tenant registry follows Prisma’s schema setup. Tenant schemas are created and migrated through a custom script that builds a temporary Prisma schema from a template. It works, but I’m not yet sure this is the best production approach. My previous experience with schema-based tenancy was mostly on the frontend, so I’d like more time to evaluate the migration workflow.

## Decisions not pursued

- **Redis booking queue:** Considered for high-demand booking traffic, but it seemed excessive for this use case. PostgreSQL’s GiST exclusion constraint handles concurrent booking conflicts with less operational complexity.
- **Additional restaurant-admin APIs:** Tenant creation is already exposed. Further APIs for configuring restaurants and tables, such as seating capacities, were considered but deferred due to time and assessment scope. Booking requests already respect each table’s configured capacity; a fuller admin setup flow could be added later.
