# Chess Coach - Opening Trainer

## Quick Start

### Backend
```bash
cd backend
npm run docker:up
npm install
npm run start:dev
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

Visit http://localhost:3000

## Architecture
- **Backend**: NestJS + Stockfish + PostgreSQL (port 3001)
- **Frontend**: Next.js + Socket.io (port 3000)
- **Training**: Drill mode with move validation
- **Progress**: Per-opening mastery tracking

## Production Deployment

### Backend → Railway
1. Create new project
2. Add PostgreSQL addon
3. Deploy backend folder
4. Note WebSocket URL

### Frontend → Vercel
1. Import repository
2. Set root to `frontend`
3. Add env var: `NEXT_PUBLIC_BACKEND_URL`

## Roadmap
- [x] Drill mode
- [ ] Progress tracking UI
- [ ] Quiz mode
- [ ] Free play mode
- [ ] Chess.com import
