/** Nur http(s)-Adressen als Link darstellen (die API laesst ohnehin nur solche zu); alles andere ergibt undefined. */
export function safeHref(url: string | null | undefined): string | undefined {
  return url && /^https?:\/\//i.test(url.trim()) ? url.trim() : undefined;
}
