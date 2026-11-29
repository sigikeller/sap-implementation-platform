import { describe, expect, it } from 'vitest';
import { buildXlsx } from '../lib/xlsx';
import { buildImportRows, matchColumns } from './mappingImport';
import { STRUCTURE_IMPORT } from './importSpecs';
import { columnIndex, detectDelimiter, normHeader, parseDelimited, readXlsx } from './tableImport';

describe('parseDelimited', () => {
  it('liest Semikolon-CSV mit Anfuehrungszeichen, Umbruechen und BOM', () => {
    const t = parseDelimited('﻿Name;Text\r\n"A;B";"Zeile1\nZeile2"\r\n"Sagt ""Hallo""";x\r\n');
    expect(t).toEqual([['Name', 'Text'], ['A;B', 'Zeile1\nZeile2'], ['Sagt "Hallo"', 'x']]);
  });
  it('erkennt Tabulator aus der Excel-Zwischenablage', () => {
    expect(detectDelimiter('a\tb\tc\n1\t2\t3')).toBe('\t');
    expect(parseDelimited('a\tb\n1\t2\n')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('ueberspringt leere Zeilen und hat Komma als Rueckfall', () => {
    expect(parseDelimited('a,b\n\n1,2\n,\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(detectDelimiter('einspaltig')).toBe(',');
  });
});

describe('xlsx lesen', () => {
  it('liest, was der eigene Export schreibt (Rundlauf)', async () => {
    const bytes = buildXlsx('Test', ['Name', 'Zahl', 'Flag'], [['Müller & <Co>', 42, true], ['Zeile 2', 3.5, false], [null, null, null], ['', '', 'x']]);
    const t = await readXlsx(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
    expect(t[0]).toEqual(['Name', 'Zahl', 'Flag']);
    expect(t[1]).toEqual(['Müller & <Co>', '42', 'true']);
    expect(t[2]).toEqual(['Zeile 2', '3.5', 'false']);
    expect(t[3]).toEqual(['', '', 'x']);
  });
  it('rechnet Spaltenbuchstaben um', () => {
    expect(['A', 'Z', 'AA', 'AB'].map(columnIndex)).toEqual([0, 25, 26, 27]);
  });
});

describe('Spaltenzuordnung', () => {
  const dicts = {
    en: { 'map.f.target_field': 'Target field', 'map.targetField': 'Target field', 'map.f.site_ref_id': 'Site (empty = all sites)', 'map.site': 'Site', 'map.f.business_required': 'Business required' },
    de: { 'map.f.target_field': 'Zielfeld', 'map.f.site_ref_id': 'Standort (leer = alle Standorte)', 'map.site': 'Standort', 'map.f.business_required': 'Fachlich erforderlich' },
  };
  it('erkennt technische Namen, Bezeichnungen in beiden Sprachen und ignoriert Nr.', () => {
    expect(matchColumns(['No.', 'Zielfeld', 'target_field', 'Standort', 'Fachlich erforderlich', 'Irgendwas', ''], dicts)).toEqual([null, 'target_field', null, 'site', 'business_required', null, null]);
  });
  it('baut Objekte je Datenzeile', () => {
    const rows = buildImportRows([['a', 'b'], ['1', '2'], ['3']], ['target_field', null]);
    expect(rows).toEqual([{ target_field: '1' }, { target_field: '3' }]);
  });
  it('normalisiert Ueberschriften', () => {
    expect(normHeader(' Ziel-Feld (SAP) ')).toBe('zielfeldsap');
    expect(normHeader('Länge')).toBe('lange');
  });
});

describe('Import-Spalten der Strukturlisten', () => {
  const dicts = {
    en: { 'waves.id': 'Wave ID', 'waves.no': 'No.', 'waves.name': 'Name', 'waves.golive': 'Planned go-live (YYYY-MM-DD)', 'waves.status': 'Status', 'scope.object': 'Object', 'scope.objectName': 'Object name', 'scope.site': 'Site', 'scope.siteName': 'Site name', 'scope.source': 'Source', 'scope.scope': 'Scope', 'scope.volume': 'Volume', 'common.wave': 'Wave' },
    de: { 'waves.id': 'Wave-ID', 'waves.no': 'Nr.', 'waves.name': 'Name', 'waves.golive': 'Go-live geplant (JJJJ-MM-TT)', 'waves.status': 'Status', 'scope.object': 'Objekt', 'scope.objectName': 'Objektname', 'scope.site': 'Standort', 'scope.siteName': 'Standortname', 'scope.source': 'Quelle', 'scope.scope': 'Scope', 'scope.volume': 'Volumen', 'common.wave': 'Welle' },
  };
  it('Wellen: "Nr." ist die Wellennummer, Status wird uebergangen', () => {
    expect(matchColumns(['Wave-ID', 'Nr.', 'Name', 'Go-live geplant (JJJJ-MM-TT)', 'Status'], dicts, STRUCTURE_IMPORT.waves)).toEqual(['wave_id', 'sequence_no', 'name', 'planned_golive', null]);
  });
  it('Scope: Schluessel erkannt, abgeleitete Namen uebergangen, technische Namen gehen auch', () => {
    expect(matchColumns(['Welle', 'Objekt', 'Objektname', 'Standort', 'Standortname', 'Quelle', 'Scope', 'Volumen'], dicts, STRUCTURE_IMPORT.scope)).toEqual(['wave', 'object', null, 'site', null, 'source_system', 'scope', 'volume']);
    expect(matchColumns(['wave', 'source_system'], dicts, STRUCTURE_IMPORT.scope)).toEqual(['wave', 'source_system']);
  });
  it('Mapping bleibt unveraendert: "Nr." wird dort ignoriert', () => {
    expect(matchColumns(['Nr.', 'target_field'], dicts)).toEqual([null, 'target_field']);
  });
});
