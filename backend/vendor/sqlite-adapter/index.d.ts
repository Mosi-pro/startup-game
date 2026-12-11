import type { SqlDriverAdapterFactory } from '@prisma/driver-adapter-utils';

export interface NodeSqliteConfig {
  /** Pfad zur Datenbankdatei, z. B. "file:/pfad/spielstand.db" oder ":memory:" */
  url: string;
  timeout?: number;
}
export interface NodeSqliteOptions {
  timestampFormat?: 'iso8601' | 'unixepoch-ms';
  shadowDatabaseUrl?: string;
}
export declare class PrismaNodeSqlite implements SqlDriverAdapterFactory {
  readonly provider: 'sqlite';
  readonly adapterName: string;
  constructor(config: NodeSqliteConfig, options?: NodeSqliteOptions);
  connect(): ReturnType<SqlDriverAdapterFactory['connect']>;
  connectToShadowDb(): ReturnType<SqlDriverAdapterFactory['connectToShadowDb']>;
}
