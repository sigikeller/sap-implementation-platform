import type { Readable } from 'node:stream';

/**
 * Document-Provider-Schnittstelle. Die Datenbank haelt nur Metadaten (document, document_version);
 * die Dateien liegen hinter dieser Schnittstelle: S3-kompatibel (Standard, z. B. Infomaniak Object Storage)
 * oder SharePoint (optional). Zugriff fuer Nutzer nur ueber kurzlebige signierte URLs nach Rechtepruefung.
 * Implementierungen folgen (S3 zuerst).
 */
export interface DocumentStorage {
  put(key: string, body: Buffer | Readable, meta: { mimeType: string; sha256: string }): Promise<void>;
  getSignedUrl(key: string, options: { expiresInSeconds: number; fileName?: string }): Promise<string>;
  delete(key: string): Promise<void>;
}

export const DOCUMENT_STORAGE = Symbol('DOCUMENT_STORAGE');
