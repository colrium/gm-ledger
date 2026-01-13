# Chess Coach Backend

## Local Setup
```bash
npm run docker:up  # Start PostgreSQL
npm install
npm run start:dev  # Port 3001
```

## Production Deploy (Railway/Render)
1. Add PostgreSQL database
2. Set environment variables
3. Deploy repository

## WebSocket Events
- `startDrill`: Begin opening drill
- `makeMove`: Validate move
- `requestHint`: Get next move hint
