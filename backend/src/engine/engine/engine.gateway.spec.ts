import { Test, TestingModule } from '@nestjs/testing';
import { EngineGateway } from './engine.gateway';

describe('EngineGateway', () => {
  let gateway: EngineGateway;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [EngineGateway],
    }).compile();

    gateway = module.get<EngineGateway>(EngineGateway);
  });

  it('should be defined', () => {
    expect(gateway).toBeDefined();
  });
});
