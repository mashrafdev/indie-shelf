declare global {
  interface Window {
    __auditMarker?: string;
    __blogInitialColorScheme?: string | null;
    __clicked?: boolean;
    __emptyArticle?: boolean;
    __embedXss?: boolean;
    __imgError?: boolean;
    __initialColorScheme?: string | null;
    __initialThemeColors?: string[];
    __i18nMarker?: string;
    __pageLoads?: number;
    __readerXss?: boolean;
    __swapTheme?: string | null;
  }
}

export {};
