import { Injectable } from '@nestjs/common';
import { openings } from '../openings/data/openings';

@Injectable()
export class TrainingService {
  async getOpening(id: number) {
    return openings.find(o => o.id === id);
  }

  async validateMove(openingId: number, move: string, index: number) {
    const opening = await this.getOpening(openingId);
    const expected = opening.moves[index];
    const correct = move === expected;

    return {
      correct,
      expectedMove: expected,
      nextMove: correct ? opening.moves[index + 1] : null,
      explanation: opening.metadata?.explanations?.[index] || ''
    };
  }

  async getHint(openingId: number, index: number) {
    const opening = await this.getOpening(openingId);
    return {
      move: opening.moves[index],
      explanation: opening.metadata?.explanations?.[index] || 'Standard theory'
    };
  }
}
