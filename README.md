# TableTap

Copy the environment template:

```sh
cp backend/.env.example backend/.env
```

Start the project with:

```sh
docker compose -f backend/docker-compose.yml up --build
```

Migrations and sample data are set up automatically. The MCP server is included for future use; Jest tests verify the current functionality.

Run the tests separately with:

```sh
cd backend && npm test
```
