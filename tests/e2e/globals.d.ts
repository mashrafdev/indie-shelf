declare global {
  interface Window {
    __auditMarker?: string;
    __blogInitialColorScheme?: string | null;
    __clicked?: boolean;
    __emptyArticle?: boolean;
    __imgError?: boolean;
    __initialColorScheme?: string | null;
    __readerXss?: boolean;
    __swapTheme?: string | null;
  }
}

export {};
