import { IsBoolean, IsEmail, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';

import {
  DISPLAY_SAFE_TEXT_MESSAGE,
  DISPLAY_SAFE_TEXT_PATTERN,
  TRIMMED_TEXT_MESSAGE,
  TRIMMED_TEXT_PATTERN,
} from '../../../common/constants/display-safe-text.constants';
import { KindleRecipientDto } from './kindle-recipient.dto';

export class UpdateUserDto extends KindleRecipientDto {
  @ValidateIf((dto: UpdateUserDto) => dto.username !== undefined)
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  @Matches(DISPLAY_SAFE_TEXT_PATTERN, { message: `username ${DISPLAY_SAFE_TEXT_MESSAGE}` })
  @Matches(TRIMMED_TEXT_PATTERN, { message: `username ${TRIMMED_TEXT_MESSAGE}` })
  username?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(255)
  @IsOptional()
  name?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsBoolean()
  @IsOptional()
  active?: boolean;
}
