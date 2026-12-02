FROM node:22-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Prisma reads DATABASE_URL from its config while generating each client.
RUN DATABASE_URL="postgresql://tabletap:tabletap@localhost:5432/tabletap" \
    npx prisma generate --config prisma.config.ts \
    && DATABASE_URL="postgresql://tabletap:tabletap@localhost:5432/tabletap" \
    npx prisma generate --config prisma-tenant/prisma.config.ts

EXPOSE 3000

CMD ["npm", "run", "dev"]
