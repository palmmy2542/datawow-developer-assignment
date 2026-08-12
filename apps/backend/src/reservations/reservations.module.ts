import { Module } from '@nestjs/common';
import { ReservationsService } from './reservations.service';
import {
  ReservationsController,
  AdminReservationsController,
} from './reservations.controller';

@Module({
  controllers: [ReservationsController, AdminReservationsController],
  providers: [ReservationsService],
})
export class ReservationsModule {}
