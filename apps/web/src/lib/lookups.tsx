import { useCallback, useEffect, useState } from 'react';
import { api, LookupLists } from './api';

let cache: Promise<LookupLists> | null = null;

/** Aktive Werte aller Auswahllisten (einmal je Seitenaufruf geladen; nach Aenderungen im Konfigurator reloadLookups()). */
export function reloadLookups(): Promise<LookupLists> {
  cache = api.lookups().catch(() => ({}) as LookupLists);
  return cache;
}

/** Auswahllisten fuer Auswahlfelder: keys(list) liefert die Schluessel, label(list, key) die Bezeichnung. */
export function useLookups() {
  const [lists, setLists] = useState<LookupLists>({});
  useEffect(() => {
    let alive = true;
    void (cache ?? reloadLookups()).then((l) => alive && setLists(l));
    return () => {
      alive = false;
    };
  }, []);
  const keys = useCallback((list: string, current?: string | null): string[] => {
    const k = (lists[list] ?? []).map((v) => v.key);
    // ein inzwischen deaktivierter Wert bleibt fuer den bestehenden Datensatz waehlbar
    return current && !k.includes(current) ? [current, ...k] : k;
  }, [lists]);
  const label = useCallback((list: string, key: string | null | undefined): string => {
    if (!key) return '';
    return (lists[list] ?? []).find((v) => v.key === key)?.label ?? key;
  }, [lists]);
  return { lists, keys, label };
}
