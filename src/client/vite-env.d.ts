/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** iOS paketinin konuştuğu sunucu (ör. https://lens.example). Yalnızca `npm run build:ios` için. */
  readonly VITE_API_ORIGIN?: string;
}
