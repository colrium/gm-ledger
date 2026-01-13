import {
  WebSocketGateway,
  SubscribeMessage,
  MessageBody,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server } from 'socket.io';
import { StockfishService } from './stockfish.service';
import { TrainingService } from '../training/training.service';

@WebSocketGateway({ cors: true })
export class EngineGateway {
  @WebSocketServer() server: Server;

  constructor(
    private stockfish: StockfishService,
    private training: TrainingService,
  ) {}

  @SubscribeMessage('startDrill')
  async startDrill(@MessageBody() data: { openingId: number }) {
    const opening = await this.training.getOpening(data.openingId);
    return { opening };
  }

  @SubscribeMessage('makeMove')
  async makeMove(
    @MessageBody() data: { openingId: number; move: string; moveIndex: number; fen: string }
  ) {
    const valid = await this.training.validateMove(
      data.openingId,
      data.move,
      data.moveIndex
    );

    if (valid.correct) {
      const nextMove = valid.nextMove;
      const evaluation = await this.stockfish.evaluate(data.fen);
      return { valid: true, correct: true, nextMove, evaluation };
    }

    return { valid: true, correct: false, expectedMove: valid.expectedMove };
  }

  @SubscribeMessage('requestHint')
  async hint(@MessageBody() data: { openingId: number; moveIndex: number }) {
    const hint = await this.training.getHint(data.openingId, data.moveIndex);
    return { hint };
  }
}
