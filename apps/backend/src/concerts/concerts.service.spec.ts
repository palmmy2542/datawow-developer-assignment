import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ConcertsService } from './concerts.service';
import { PrismaService } from '../prisma/prisma.service';

describe('ConcertsService', () => {
  let service: ConcertsService;
  const prisma = {
    concert: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
  };
  const logger = {
    setContext: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConcertsService,
        { provide: PrismaService, useValue: prisma },
        { provide: PinoLogger, useValue: logger },
      ],
    }).compile();

    service = module.get(ConcertsService);
  });

  it('creates a concert', async () => {
    const dto = { name: 'Show', description: 'desc', totalSeats: 10 };
    prisma.concert.create.mockResolvedValue({
      id: '1',
      ...dto,
      reservedSeats: 0,
    });

    const result = await service.create(dto);

    expect(prisma.concert.create).toHaveBeenCalledWith({ data: dto });
    expect(result).toMatchObject(dto);
  });

  it('deletes an existing concert', async () => {
    prisma.concert.findUnique.mockResolvedValue({ id: '1' });
    prisma.concert.delete.mockResolvedValue({ id: '1' });

    await service.remove('1');

    expect(prisma.concert.delete).toHaveBeenCalledWith({ where: { id: '1' } });
  });

  it('throws NotFoundException when deleting a missing concert', async () => {
    prisma.concert.findUnique.mockResolvedValue(null);

    await expect(service.remove('missing')).rejects.toThrow(NotFoundException);
    expect(prisma.concert.delete).not.toHaveBeenCalled();
  });
});
