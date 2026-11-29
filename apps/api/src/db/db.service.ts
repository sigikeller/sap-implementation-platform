import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient, types } from 'pg';
import { loadEnv } from '../config/env';

// date-Spalten als 'JJJJ-MM-TT' behalten; sonst macht pg daraus ein Date mit Zeitzonen-Versatz
types.setTypeParser(1082, (value: string) => value);

export interface RequestContext {
  tenantId: string;
  userId: string;
}

/**
 * Einziger Weg zu Mandantendaten: withTenant() oeffnet eine Transaktion und setzt app.tenant_id,
 * worauf die Row-Level-Security der Datenbank filtert. Kein pool.query() fuer fachliche Daten!
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly pool = new Pool({ connectionString: loadEnv().DATABASE_URL, max: 10 });

  async withTenant<T>(ctx: RequestContext, fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [
        ctx.tenantId,
        ctx.userId,
      ]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /** Nur fuer den Health-Check (keine Mandantendaten). */
  async ping(): Promise<void> {
    await this.pool.query('SELECT 1');
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
