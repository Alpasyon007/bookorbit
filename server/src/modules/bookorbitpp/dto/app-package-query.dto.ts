import { IsOptional, Matches } from 'class-validator';

export class AppPackageQueryDto {
  @IsOptional()
  @Matches(/^[0-9a-f]{64}$/, { message: 'sha256 must be a lowercase SHA-256 digest' })
  sha256?: string;
}
