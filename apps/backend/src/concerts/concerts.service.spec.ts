import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PinoLogger } from 'nestjs-pino';
import { ConcertsService } from './concerts.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../generated/prisma/client.js';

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

  it('throws BadRequestException when the concert still has reservations (FK violation)', async () => {
    prisma.concert.findUnique.mockResolvedValue({ id: '1' });
    prisma.concert.delete.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        'Foreign key constraint failed',
        {
          code: 'P2003',
          clientVersion: '7.9.1',
        },
      ),
    );

    await expect(service.remove('1')).rejects.toThrow(BadRequestException);
  });
});
