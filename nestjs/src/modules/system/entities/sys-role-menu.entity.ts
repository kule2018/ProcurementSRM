import { Column, Entity, PrimaryColumn } from 'typeorm';

@Entity('sys_role_menu')
export class SysRoleMenu {
  @PrimaryColumn({ type: 'bigint' })
  roleId: number;

  @PrimaryColumn({ type: 'bigint' })
  menuId: number;
}
