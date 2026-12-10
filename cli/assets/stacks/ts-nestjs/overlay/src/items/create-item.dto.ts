import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, NotContains } from 'class-validator';

export class CreateItemDto {
  @ApiProperty({ maxLength: 200 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  // PostgreSQL cannot store NUL: refuse it here instead of failing the insert.
  @NotContains('\0', { message: 'title must not contain the NUL character' })
  title: string;
}
