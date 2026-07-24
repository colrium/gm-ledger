import { Bishop, King, Knight, Pawn, Piece, Queen, Rook } from "./pieces";
import Square from "./Square";
import { File, PieceColor, PieceColors, Rank } from "./types";

export interface Move {
	from: Square;
	to: Square;
	piece: Piece;
	capturedPiece?: Piece;
	timestamp: number;
}
export default class Board {
  private squares: Map<string, Piece | null>;
  private moveHistory: Move[] = [];
  private activeColor: PieceColor = PieceColors.WHITE;
  private castlingRights = { 
    whiteKingside: true, 
    whiteQueenside: true, 
    blackKingside: true, 
    blackQueenside: true 
  };
  private enPassantSquare: Square | null = null;
  private halfmoveClock: number = 0;
  private fullmoveNumber: number = 1;

  constructor(fen?: string) {
    this.squares = new Map();
    this.initializeEmpty();
    
    if (fen) {
      this.loadFromFen(fen);
    }
  }

  private initializeEmpty(): void {
    for (let rank = 1; rank <= 8; rank++) {
      for (const file of 'abcdefgh') {
        const square = new Square(file as File, rank as Rank);
        this.squares.set(square.notation, null);
      }
    }
  }

  private loadFromFen(fen: string): void {
    const parts = fen.split(' ');
    const position = parts[0];
    const activeColor = parts[1] || 'w';
    const castling = parts[2] || 'KQkq';
    const enPassant = parts[3] || '-';
    const halfmove = parts[4] || '0';
    const fullmove = parts[5] || '1';

    // Clear board
    this.clear();

    // Parse position
    const ranks = position.split('/');
    for (let rankIndex = 0; rankIndex < 8; rankIndex++) {
      const rankStr = ranks[rankIndex];
      const rank = (8 - rankIndex) as Rank;
      let fileIndex = 0;

      for (const char of rankStr) {
        if (char >= '1' && char <= '8') {
          fileIndex += parseInt(char);
        } else {
          const file = 'abcdefgh'[fileIndex] as File;
          const square = new Square(file, rank);
          const piece = this.charToPiece(char, square);
          
          if (piece) {
            this.setPieceAt(square, piece);
          }
          
          fileIndex++;
        }
      }
    }

    // Set game state
    this.activeColor = activeColor === 'w' ? PieceColors.WHITE : PieceColors.BLACK;
    
    // Castling rights
    this.castlingRights = {
      whiteKingside: castling.includes('K'),
      whiteQueenside: castling.includes('Q'),
      blackKingside: castling.includes('k'),
      blackQueenside: castling.includes('q')
    };

    // En passant
    this.enPassantSquare = enPassant !== '-' ? Square.fromNotation(enPassant) : null;
    
    this.halfmoveClock = parseInt(halfmove);
    this.fullmoveNumber = parseInt(fullmove);
  }

  private charToPiece(char: string, square: Square): Piece | null {
    const color: PieceColor = char === char.toUpperCase() ? PieceColors.WHITE : PieceColors.BLACK;
    const type = char.toLowerCase();

    switch (type) {
      case 'p': return new Pawn(color, square);
      case 'n': return new Knight(color, square);
      case 'b': return new Bishop(color, square);
      case 'r': return new Rook(color, square);
      case 'q': return new Queen(color, square);
      case 'k': return new King(color, square);
      default: return null;
    }
  }

  private pieceToChar(piece: Piece): string {
    const typeChar = piece.type[0];
    const char = piece.type === 'knight' ? 'n' : typeChar;
    return piece.color === 'white' ? char.toUpperCase() : char;
  }

  toFen(): string {
    let fen = '';

    // Position
    for (let rank = 8; rank >= 1; rank--) {
      let emptyCount = 0;

      for (const file of 'abcdefgh') {
        const square = new Square(file as File, rank as Rank);
        const piece = this.getPieceAt(square);

        if (piece) {
          if (emptyCount > 0) {
            fen += emptyCount;
            emptyCount = 0;
          }
          fen += this.pieceToChar(piece);
        } else {
          emptyCount++;
        }
      }

      if (emptyCount > 0) {
        fen += emptyCount;
      }

      if (rank > 1) {
        fen += '/';
      }
    }

    // Active color
    const activeColorChar = this.activeColor === 'white' ? 'w' : 'b';
    fen += ` ${activeColorChar}`;

    // Castling rights
    let castling = '';
    if (this.castlingRights.whiteKingside) castling += 'K';
    if (this.castlingRights.whiteQueenside) castling += 'Q';
    if (this.castlingRights.blackKingside) castling += 'k';
    if (this.castlingRights.blackQueenside) castling += 'q';
    fen += ` ${castling || '-'}`;

    // En passant
    const enPassant = this.enPassantSquare ? this.enPassantSquare.notation : '-';
    fen += ` ${enPassant}`;

    // Halfmove clock and fullmove number
    fen += ` ${this.halfmoveClock} ${this.fullmoveNumber}`;

    return fen;
  }

  getPieceAt(square: Square): Piece | null {
    return this.squares.get(square.notation) || null;
  }

  setPieceAt(square: Square, piece: Piece | null): void {
    this.squares.set(square.notation, piece);
    if (piece) {
      piece.setPosition(square);
    }
  }

  movePiece(from: Square, to: Square): Move | null {
    const piece = this.getPieceAt(from);
    if (!piece) return null;

    const capturedPiece = this.getPieceAt(to);
    let actualCapturedPiece = capturedPiece;
    
    // Update halfmove clock
    if (piece.type === 'pawn' || capturedPiece) {
      this.halfmoveClock = 0;
    } else {
      this.halfmoveClock++;
    }

    // Handle en passant capture
    if (
      piece.type === 'pawn' &&
      !capturedPiece &&
      this.enPassantSquare &&
      to.equals(this.enPassantSquare)
    ) {
      // Remove the captured pawn (on the same file, different rank)
      const capturedRank = piece.color === PieceColors.WHITE ? to.rank - 1 : to.rank + 1;
      const capturedSquare = new Square(to.file, capturedRank as Rank);
      actualCapturedPiece = this.getPieceAt(capturedSquare);
      this.setPieceAt(capturedSquare, null);
    }

    // Make move
    this.setPieceAt(to, piece);
    this.setPieceAt(from, null);

    // Update en passant square
    if (piece.type === 'pawn') {
      // Check if pawn moved two squares forward
      const pawnDirection = piece.color === PieceColors.WHITE ? 1 : -1;
      if (Math.abs(to.rank - from.rank) === 2) {
        // Set en passant square to the square the pawn passed through
        const enPassantRank = (from.rank + pawnDirection) as Rank;
        this.enPassantSquare = new Square(from.file, enPassantRank);
      } else {
        // Clear en passant square
        this.enPassantSquare = null;
      }
    } else {
      // Clear en passant square after non-pawn moves
      this.enPassantSquare = null;
    }

    // Update castling rights
    if (piece.type === 'king') {
      if (piece.color === PieceColors.WHITE) {
        this.castlingRights.whiteKingside = false;
        this.castlingRights.whiteQueenside = false;
      } else {
        this.castlingRights.blackKingside = false;
        this.castlingRights.blackQueenside = false;
      }
    } else if (piece.type === 'rook') {
      if (piece.color === PieceColors.WHITE) {
        if (from.file === 'a' && from.rank === 1) {
          this.castlingRights.whiteQueenside = false;
        } else if (from.file === 'h' && from.rank === 1) {
          this.castlingRights.whiteKingside = false;
        }
      } else {
        if (from.file === 'a' && from.rank === 8) {
          this.castlingRights.blackQueenside = false;
        } else if (from.file === 'h' && from.rank === 8) {
          this.castlingRights.blackKingside = false;
        }
      }
    }

    // Also update castling rights if opponent's rook is captured
    if (actualCapturedPiece && actualCapturedPiece.type === 'rook') {
      const rookSquare = actualCapturedPiece.getPosition();
      if (rookSquare) {
        if (actualCapturedPiece.color === PieceColors.WHITE) {
          if (rookSquare.file === 'a' && rookSquare.rank === 1) {
            this.castlingRights.whiteQueenside = false;
          } else if (rookSquare.file === 'h' && rookSquare.rank === 1) {
            this.castlingRights.whiteKingside = false;
          }
        } else {
          if (rookSquare.file === 'a' && rookSquare.rank === 8) {
            this.castlingRights.blackQueenside = false;
          } else if (rookSquare.file === 'h' && rookSquare.rank === 8) {
            this.castlingRights.blackKingside = false;
          }
        }
      }
    }

    // Toggle active color
    this.activeColor = this.activeColor === PieceColors.WHITE ? PieceColors.BLACK : PieceColors.WHITE;
    
    // Increment fullmove number after black's move
    if (this.activeColor === 'white') {
      this.fullmoveNumber++;
    }

    const move: Move = {
      from,
      to,
      piece,
      capturedPiece: actualCapturedPiece || undefined,
      timestamp: Date.now()
    };

    this.moveHistory.push(move);
    return move;
  }

  getAllPieces(color?: PieceColor): Piece[] {
    const pieces: Piece[] = [];
    this.squares.forEach(piece => {
      if (piece && (!color || piece.color === color)) {
        pieces.push(piece);
      }
    });
    return pieces;
  }

  findKing(color: PieceColor): Piece | null {
    return this.getAllPieces(color).find(p => p.type === 'king') || null;
  }

  isSquareUnderAttack(square: Square, byColor: PieceColor): boolean {
    const attackers = this.getAllPieces(byColor);
    return attackers.some(piece => {
      // Special case for kings: check if adjacent (distance = 1)
      // This avoids infinite recursion from King.getLegalMoves() → isSquareAttacked() → King.canMoveTo() → King.getLegalMoves()
      if (piece.type === 'king') {
        const kingPos = piece.getPosition();
        return kingPos && kingPos.distanceTo(square) === 1;
      }
      // For all other pieces, use normal move validation
      return piece.canMoveTo(square, this, true);
    });
  }

  isSquareAttacked(square: Square, byColor: PieceColor): boolean {
    return this.isSquareUnderAttack(square, byColor);
  }

  /**
   * Checks whether a square is protected by any piece of the given color
   * that is currently sitting on a different square.
   */
  isSquareProtected(square: Square, byColor: PieceColor): boolean {
    return this.getAllPieces(byColor).some((piece) => {
      const piecePosition = piece.getPosition();
      if (!piecePosition || piecePosition.equals(square)) {
        return false;
      }

      if (piece.type === 'king') {
        return piecePosition.distanceTo(square) === 1;
      }
      
      return piece.canMoveTo(square, this, true);
    });
  }

  isInCheck(color: PieceColor): boolean {
    const king = this.findKing(color);
    if (!king || !king.getPosition()) return false;

    const opponentColor = color === PieceColors.WHITE ? PieceColors.BLACK : PieceColors.WHITE;
    return this.isSquareAttacked(king.getPosition()!, opponentColor);
  }

  /**
   * Returns all truly legal moves for the given color.
   * Filters pseudo-legal moves from pieces to exclude moves that would leave the king in check.
   * This is where check and checkmate are validated.
   */
  getAllLegalMoves(color: PieceColor): Move[] {
    const legalMoves: Move[] = [];
    const pieces = this.getAllPieces(color);

    for (const piece of pieces) {
      const possibleMoves = piece.getLegalMoves(this);
      const piecePosition = piece.getPosition();
      
      if (!piecePosition) continue;

      for (const targetSquare of possibleMoves) {
        // Test move on a clone to see if it leaves king in check
        const testBoard = this.clone();
        testBoard.movePiece(piecePosition, targetSquare);
        
        // If this move doesn't leave own king in check, it's legal
        if (!testBoard.isInCheck(color)) {
          legalMoves.push({
            from: piecePosition,
            to: targetSquare,
            piece,
            timestamp: Date.now()
          });
        }
      }
    }

    return legalMoves;
  }

  checkIsCheckmate(color: PieceColor): boolean {
    // Must be in check
    if (!this.isInCheck(color)) {
      return false;
    }

    // No legal moves available
    const legalMoves = this.getAllLegalMoves(color);
    return legalMoves.length === 0;
  }

  checkIsStalemate(color: PieceColor): boolean {
    // Must NOT be in check
    if (this.isInCheck(color)) {
      return false;
    }

    // No legal moves available
    const legalMoves = this.getAllLegalMoves(color);
    return legalMoves.length === 0;
  }

  clone(): Board {
    const newBoard = new Board();
    
    // Clone pieces
    this.squares.forEach((piece, notation) => {
      if (piece) {
        const square = Square.fromNotation(notation);
        newBoard.setPieceAt(square, piece.clone());
      }
    });

    // Clone game state
    newBoard.activeColor = this.activeColor;
    newBoard.castlingRights = { ...this.castlingRights };
    newBoard.enPassantSquare = this.enPassantSquare;
    newBoard.halfmoveClock = this.halfmoveClock;
    newBoard.fullmoveNumber = this.fullmoveNumber;
    newBoard.moveHistory = [...this.moveHistory];

    return newBoard;
  }

  getMoveHistory(): Move[] {
    return [...this.moveHistory];
  }

  getActiveColor(): PieceColor {
    return this.activeColor;
  }

  setActiveColor(color: PieceColor): void {
    this.activeColor = color;
  }

  getEnPassantSquare(): Square | null {
    return this.enPassantSquare;
  }

  clear(): void {
    this.squares.forEach((_, notation) => {
      this.squares.set(notation, null);
    });
    this.moveHistory = [];
    this.activeColor = PieceColors.WHITE;
    this.castlingRights = { 
      whiteKingside: true, 
      whiteQueenside: true, 
      blackKingside: true, 
      blackQueenside: true 
    };
    this.enPassantSquare = null;
    this.halfmoveClock = 0;
    this.fullmoveNumber = 1;
  }
}

