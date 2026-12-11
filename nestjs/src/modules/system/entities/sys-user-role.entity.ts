import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('sys_user_role')
export class SysUserRole {
  @PrimaryColumn({ type: 'bigint' })
  userId: number;

  @PrimaryColumn({ type: 'bigint' })
  roleId: number;
}
