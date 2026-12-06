# Postgres backup & restore runbook

The prod profile keeps all state in the `gml-pgdata` Docker volume. Back up
the database (logical dump), not the raw volume — dumps are portable across
Postgres versions and survive volume-driver changes.

## Nightly backup (cron on the host)

```bash
# 03:00 daily, keep 14 days
0 3 * * * docker exec gml-prod-db-1 pg_dump -U gml -d gml -F c -f /tmp/gml-$(date +\%F).dump \
  && docker cp gml-prod-db-1:/tmp/gml-$(date +\%F).dump /var/backups/gml/ \
  && find /var/backups/gml -name 'gml-*.dump' -mtime +14 -delete
```

Verify after the first run:

```bash
ls -la /var/backups/gml/
# restore-dry-run into a scratch container:
docker run --rm -v /var/backups/gml:/b postgres:16-alpine \
  pg_restore --list /b/gml-<date>.dump | head
```

## Manual backup

```bash
docker compose -f docker-compose.prod.yml exec db \
  pg_dump -U gml -d gml -F c -f /tmp/gml-manual.dump
docker cp $(docker compose -f docker-compose.prod.yml ps -q db):/tmp/gml-manual.dump ./
```

## Restore (destructive — wipes current data)

```bash
# 1. Stop the API so nothing writes mid-restore
docker compose -f docker-compose.prod.yml stop api

# 2. Drop + recreate, then restore
docker compose -f docker-compose.prod.yml exec db \
  psql -U gml -d postgres -c 'DROP DATABASE gml;' -c 'CREATE DATABASE gml;'
cat gml-manual.dump | docker compose -f docker-compose.prod.yml exec -T db \
  pg_restore -U gml -d gml

# 3. Re-apply any migrations newer than the dump, restart
docker compose -f docker-compose.prod.yml up -d --build
curl http://localhost:3001/api/health
```

## Notes

- Test restores quarterly: a backup you haven't restored is a rumor.
- Off-site: sync `/var/backups/gml/` to object storage (e.g. `rclone sync`
  to S3) — the volume alone is not a backup.
- `APP_SECRET` rotation invalidates login tokens; users just log in again.
  Back up `.env` (secret store) separately — it is never committed.
