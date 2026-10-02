#!/bin/sh
set -e
# Prod entrypoint: apply pending migrations, then start the API.
npx prisma migrate deploy
exec node dist/main
