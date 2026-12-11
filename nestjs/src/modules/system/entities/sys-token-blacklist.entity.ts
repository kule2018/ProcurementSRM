import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

@Entity('sys_token_blacklist')
export class SysTokenBlacklist {
  @PrimaryGeneratedColumn({ type: 'bigint' })
  id: number;

  @Index()
  @Column({ length: 500 })
  token: string;

  @Column({ type: 'bigint', nullable: true })
  userId: number;

  @Column({ type: 'datetime' })
  expireAt: Date;

  @CreateDateColumn({ name: 'create_time' })
  createTime: Date;
}
