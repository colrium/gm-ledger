# Chess Coach - Complete Implementation Plan

## Database Schema (PostgreSQL + TypeORM)

### Entity Relationships
```
User (1) ──── (Many) UserProgress ──── (1) Opening
User (1) ──── (Many) TrainingSession
TrainingSession (Many) ──── (1) Opening
```

### 1. User Entity
```typescript
// src/user/user.entity.ts
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  username: string;

  @Column({ unique: true })
  email: string;

  @Column({ default: 1200 })
  elo: number;

  @Column({ type: 'enum', enum: ['beginner', 'intermediate', 'advanced'], default: 'beginner' })
  skillLevel: string;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;

  @OneToMany(() => UserProgress, progress => progress.user)
  progress: UserProgress[];

  @OneToMany(() => TrainingSession, session => session.user)
  sessions: TrainingSession[];
}
```

### 2. Opening Entity
```typescript
// src/openings/opening.entity.ts
@Entity('openings')
export class Opening {
  @PrimaryGeneratedColumn()
  id: number;

  @Column()
  name: string; // "Italian Game"

  @Column({ unique: true })
  eco: string; // "C50"

  @Column()
  startingFen: string; // Starting position

  @Column('text', { array: true })
  moves: string[]; // ["e4", "e5", "Nf3", ...]

  @Column({ type: 'int', default: 1 })
  difficulty: number; // 1-5

  @Column()
  category: string; // "e4_openings", "sicilian", etc.

  @Column('jsonb', { nullable: true })
  metadata: {
    explanations: Record<number, string>; // Move index -> explanation
    variations: { name: string; moves: string[] }[]; // Alternative lines
    tags: string[]; // ["tactical", "positional", "endgame"]
    themes: string[]; // ["central control", "piece development"]
  };

  @OneToMany(() => UserProgress, progress => progress.opening)
  userProgress: UserProgress[];

  @OneToMany(() => TrainingSession, session => session.opening)
  sessions: TrainingSession[];
}
```

### 3. UserProgress Entity
```typescript
// src/progress/user-progress.entity.ts
@Entity('user_progress')
export class UserProgress {
  @PrimaryGeneratedColumn()
  id: number;

  @ManyToOne(() => User, user => user.progress, { onDelete: 'CASCADE' })
  user: User;

  @Column()
  userId: string;

  @ManyToOne(() => Opening, opening => opening.userProgress)
  opening: Opening;

  @Column()
  openingId: number;

  @Column({ type: 'float', default: 0 })
  masteryLevel: number; // 0.0 to 1.0

  @Column({ default: 0 })
  totalAttempts: number;

  @Column({ default: 0 })
  successfulAttempts: number;

  @Column({ default: 0 })
  correctMoves: number;

  @Column({ default: 0 })
  totalMoves: number;

  @Column({ nullable: true })
  lastPracticed: Date;

  @Column({ type: 'float', default: 0 })
  averageAccuracy: number; // Rolling average

  @Column({ type: 'int', default: 0 })
  streakDays: number; // Consecutive days practiced

  @Column('jsonb', { nullable: true })
  weakMoves: number[]; // Move indices where user struggles

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
```

### 4. TrainingSession Entity
```typescript
// src/training/training-session.entity.ts
@Entity('training_sessions')
export class TrainingSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, user => user.sessions, { onDelete: 'CASCADE' })
  user: User;

  @Column()
  userId: string;

  @ManyToOne(() => Opening, opening => opening.sessions)
  opening: Opening;

  @Column()
  openingId: number;

  @Column('jsonb')
  moves: {
    moveNumber: number;
    playerMove: string;
    expectedMove: string;
    correct: boolean;
    timeTaken: number; // milliseconds
    hintsUsed: number;
  }[];

  @Column({ type: 'float' })
  accuracy: number; // Percentage of correct moves

  @Column({ type: 'int' })
  totalMoves: number;

  @Column({ type: 'int' })
  correctMoves: number;

  @Column({ type: 'int', default: 0 })
  hintsUsed: number;

  @Column({ type: 'int' })
  durationSeconds: number;

  @Column({ default: false })
  completed: boolean;

  @CreateDateColumn()
  createdAt: Date;
}
```

### 5. ChesscomGame Entity (Future)
```typescript
// src/chessdotcom/chessdotcom-game.entity.ts
@Entity('chessdotcom_games')
export class ChesscomGame {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  user: User;

  @Column()
  userId: string;

  @Column()
  gameUrl: string; // Chess.com game URL

  @Column()
  pgn: string; // Full PGN notation

  @Column({ nullable: true })
  detectedOpening: string; // ECO code detected

  @Column({ type: 'jsonb' })
  metadata: {
    white: string;
    black: string;
    result: string;
    timeControl: string;
    date: string;
  };

  @Column()
  userColor: string; // 'white' or 'black'

  @Column({ default: false })
  analyzed: boolean;

  @CreateDateColumn()
  importedAt: Date;
}
```

---

## Chessboard UI Component Architecture

### Component Hierarchy
```
ChessboardWrapper (Container)
├── Chessboard (Visual Board)
│   ├── Square (64 instances)
│   │   └── Piece (if occupied)
│   └── MoveHighlight (legal moves)
├── DrillPanel (Controls & Info)
│   ├── OpeningInfo
│   ├── MoveHistory
│   ├── HintButton
│   └── ProgressIndicator
└── FeedbackOverlay (Move validation)
```

### 1. Chessboard Component
```typescript
// app/components/Chessboard/Chessboard.tsx
"use client";

import { useState, useEffect } from 'react';
import { Chess, Square as ChessSquare } from 'chess.js';
import { Piece } from './Piece';
import { getBoardPosition } from '@/app/utils/chess';

interface ChessboardProps {
  fen: string;
  onMove: (from: ChessSquare, to: ChessSquare) => void;
  playerColor: 'white' | 'black';
  highlightedSquares?: ChessSquare[];
  disabled?: boolean;
}

export function Chessboard({ 
  fen, 
  onMove, 
  playerColor, 
  highlightedSquares = [],
  disabled = false 
}: ChessboardProps) {
  const [selectedSquare, setSelectedSquare] = useState<ChessSquare | null>(null);
  const [legalMoves, setLegalMoves] = useState<ChessSquare[]>([]);
  const chess = new Chess(fen);

  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const ranks = playerColor === 'white' ? [8,7,6,5,4,3,2,1] : [1,2,3,4,5,6,7,8];

  const handleSquareClick = (square: ChessSquare) => {
    if (disabled) return;

    // If a piece is already selected
    if (selectedSquare) {
      // Try to make move
      if (legalMoves.includes(square)) {
        onMove(selectedSquare, square);
        setSelectedSquare(null);
        setLegalMoves([]);
      } else {
        // Select new piece or deselect
        const piece = chess.get(square);
        if (piece && piece.color === (playerColor === 'white' ? 'w' : 'b')) {
          selectSquare(square);
        } else {
          setSelectedSquare(null);
          setLegalMoves([]);
        }
      }
    } else {
      // Select piece
      const piece = chess.get(square);
      if (piece && piece.color === (playerColor === 'white' ? 'w' : 'b')) {
        selectSquare(square);
      }
    }
  };

  const selectSquare = (square: ChessSquare) => {
    setSelectedSquare(square);
    const moves = chess.moves({ square, verbose: true });
    setLegalMoves(moves.map(m => m.to as ChessSquare));
  };

  const isSquareHighlighted = (square: ChessSquare) => {
    return highlightedSquares.includes(square);
  };

  const isLegalMove = (square: ChessSquare) => {
    return legalMoves.includes(square);
  };

  return (
    <div className="inline-block">
      <div className="grid grid-cols-8 gap-0 border-4 border-amber-900 rounded-lg overflow-hidden shadow-2xl">
        {ranks.map(rank => 
          files.map(file => {
            const square = `${file}${rank}` as ChessSquare;
            const piece = chess.get(square);
            const isLight = (files.indexOf(file) + rank) % 2 === 0;
            const isSelected = selectedSquare === square;
            const isLegal = isLegalMove(square);
            const isHighlighted = isSquareHighlighted(square);

            return (
              <div
                key={square}
                onClick={() => handleSquareClick(square)}
                className={`
                  w-16 h-16 flex items-center justify-center relative cursor-pointer
                  transition-all duration-200
                  ${isLight ? 'bg-amber-100' : 'bg-amber-700'}
                  ${isSelected ? 'ring-4 ring-blue-400' : ''}
                  ${isHighlighted ? 'ring-4 ring-green-400' : ''}
                  ${isLegal ? 'ring-2 ring-yellow-400' : ''}
                  hover:opacity-80
                `}
              >
                {/* Legal move indicator */}
                {isLegal && !piece && (
                  <div className="w-4 h-4 bg-green-400 rounded-full opacity-50" />
                )}
                
                {/* Capture indicator */}
                {isLegal && piece && (
                  <div className="absolute inset-0 border-4 border-red-400 opacity-50 rounded-full" />
                )}

                {/* Piece */}
                {piece && (
                  <Piece 
                    type={piece.type} 
                    color={piece.color} 
                    square={square}
                  />
                )}

                {/* Square label */}
                <div className="absolute bottom-0 right-1 text-xs opacity-50">
                  {square}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Coordinates */}
      <div className="flex justify-around mt-2 text-sm text-gray-600">
        {files.map(f => <span key={f}>{f}</span>)}
      </div>
    </div>
  );
}
```

### 2. Piece Component
```typescript
// app/components/Chessboard/Piece.tsx
interface PieceProps {
  type: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
  color: 'w' | 'b';
  square: string;
}

export function Piece({ type, color }: PieceProps) {
  // Unicode chess pieces
  const pieces = {
    w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
    b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
  };

  return (
    <span className={`text-5xl select-none ${color === 'w' ? 'text-white drop-shadow-lg' : 'text-gray-900'}`}>
      {pieces[color][type]}
    </span>
  );
}
```

### 3. DrillPanel Component
```typescript
// app/components/DrillPanel/DrillPanel.tsx
interface DrillPanelProps {
  opening: Opening;
  currentMove: number;
  totalMoves: number;
  accuracy: number;
  onHint: () => void;
  onReset: () => void;
  mistakes: number;
}

export function DrillPanel({
  opening,
  currentMove,
  totalMoves,
  accuracy,
  onHint,
  onReset,
  mistakes
}: DrillPanelProps) {
  const progress = (currentMove / totalMoves) * 100;

  return (
    <div className="bg-gray-800 rounded-lg p-6 space-y-6">
      {/* Opening Info */}
      <div>
        <h3 className="text-2xl font-bold text-white">{opening.name}</h3>
        <p className="text-gray-400">{opening.eco}</p>
        <div className="flex items-center gap-2 mt-2">
          {[...Array(5)].map((_, i) => (
            <div
              key={i}
              className={`w-3 h-3 rounded-full ${
                i < opening.difficulty ? 'bg-yellow-400' : 'bg-gray-600'
              }`}
            />
          ))}
          <span className="text-sm text-gray-400">Difficulty</span>
        </div>
      </div>

      {/* Progress */}
      <div>
        <div className="flex justify-between text-sm mb-2">
          <span className="text-gray-400">Progress</span>
          <span className="text-white">{currentMove}/{totalMoves} moves</span>
        </div>
        <div className="w-full bg-gray-700 rounded-full h-2">
          <div
            className="bg-green-500 h-2 rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-gray-700 rounded p-3">
          <div className="text-2xl font-bold text-green-400">{accuracy}%</div>
          <div className="text-xs text-gray-400">Accuracy</div>
        </div>
        <div className="bg-gray-700 rounded p-3">
          <div className="text-2xl font-bold text-red-400">{mistakes}</div>
          <div className="text-xs text-gray-400">Mistakes</div>
        </div>
      </div>

      {/* Actions */}
      <div className="space-y-2">
        <button
          onClick={onHint}
          className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3 rounded-lg transition-colors"
        >
          💡 Get Hint
        </button>
        <button
          onClick={onReset}
          className="w-full bg-gray-600 hover:bg-gray-700 text-white py-3 rounded-lg transition-colors"
        >
          🔄 Restart Drill
        </button>
      </div>

      {/* Current Explanation */}
      {opening.metadata?.explanations?.[currentMove] && (
        <div className="bg-blue-900 bg-opacity-30 border border-blue-700 rounded p-4">
          <div className="text-sm text-blue-300">
            {opening.metadata.explanations[currentMove]}
          </div>
        </div>
      )}
    </div>
  );
}
```

### 4. FeedbackOverlay Component
```typescript
// app/components/FeedbackOverlay/FeedbackOverlay.tsx
interface FeedbackOverlayProps {
  show: boolean;
  correct: boolean;
  message: string;
  onClose: () => void;
}

export function FeedbackOverlay({ show, correct, message, onClose }: FeedbackOverlayProps) {
  if (!show) return null;

  useEffect(() => {
    const timer = setTimeout(onClose, 2000);
    return () => clearTimeout(timer);
  }, [show]);

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-50 z-50">
      <div className={`
        p-8 rounded-lg shadow-2xl transform transition-all
        ${correct ? 'bg-green-600' : 'bg-red-600'}
      `}>
        <div className="text-6xl mb-4 text-center">
          {correct ? '✓' : '✗'}
        </div>
        <div className="text-white text-xl text-center">
          {message}
        </div>
      </div>
    </div>
  );
}
```

---

## Implementation TODO List

### Phase 1: Core Foundation (Week 1-2)

#### Backend
- [ ] **Database Setup**
  - [ ] Create TypeORM entities (User, Opening, UserProgress, TrainingSession)
  - [ ] Write and run migrations
  - [ ] Create seed script for opening data
  - [ ] Test database connections

- [ ] **Opening Management**
  - [ ] Import opening library (minimum 20 openings across difficulties)
  - [ ] Create opening CRUD endpoints
  - [ ] Add opening search/filter by difficulty
  - [ ] Implement opening recommendation algorithm

- [ ] **Progress Tracking**
  - [ ] Implement mastery calculation algorithm
  - [ ] Create progress update service
  - [ ] Add streak tracking logic
  - [ ] Build weak move detection

- [ ] **WebSocket Enhancements**
  - [ ] Add authentication to WebSocket
  - [ ] Implement session management
  - [ ] Add error handling and reconnection
  - [ ] Create event logging

#### Frontend
- [ ] **Chessboard UI**
  - [ ] Build Chessboard component with click handlers
  - [ ] Create Piece component with Unicode symbols
  - [ ] Implement legal move highlighting
  - [ ] Add drag-and-drop support (optional enhancement)
  - [ ] Add board flip for black pieces
  - [ ] Add move animation

- [ ] **DrillPanel Component**
  - [ ] Create opening info display
  - [ ] Build progress bar
  - [ ] Add hint button functionality
  - [ ] Display move explanations
  - [ ] Show accuracy stats

- [ ] **State Management**
  - [ ] Enhance Zustand store with drill state
  - [ ] Add WebSocket connection state
  - [ ] Implement progress caching
  - [ ] Add undo/redo functionality

### Phase 2: Drill Mode Polish (Week 3)

- [ ] **User Experience**
  - [ ] Add move sound effects
  - [ ] Create FeedbackOverlay for correct/incorrect moves
  - [ ] Implement hint system with explanations
  - [ ] Add keyboard shortcuts (arrow keys for undo/redo)
  - [ ] Create loading states

- [ ] **Progress Visualization**
  - [ ] Build progress dashboard
  - [ ] Create mastery percentage charts
  - [ ] Add calendar heatmap for practice days
  - [ ] Show opening statistics

- [ ] **Training Features**
  - [ ] Implement spaced repetition suggestions
  - [ ] Add daily recommended openings
  - [ ] Create achievement system
  - [ ] Build streak notifications

### Phase 3: Advanced Features (Week 4-5)

- [ ] **User Authentication**
  - [ ] Add user registration/login
  - [ ] Implement JWT auth
  - [ ] Create user profiles
  - [ ] Add password reset

- [ ] **Opening Variations**
  - [ ] Support multiple variations per opening
  - [ ] Allow user to explore sidelines
  - [ ] Add variation comparison mode

- [ ] **Analysis Mode**
  - [ ] Show Stockfish evaluation bar
  - [ ] Display best move suggestions
  - [ ] Add position analysis
  - [ ] Create blunder detection

- [ ] **Quiz Mode**
  - [ ] Build multiple choice move quiz
  - [ ] Create "name the opening" quiz
  - [ ] Add timed challenges
  - [ ] Implement quiz leaderboards

### Phase 4