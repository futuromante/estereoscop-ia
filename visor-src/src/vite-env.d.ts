/// <reference types="vite/client" />
interface ImportMetaEnv { readonly VITE_UN_ARCHIVO?: string; readonly VITE_SOLO_LIBRE?: string }

declare module 'virtual:modelos' { const m: Record<string, string>; export default m; }
declare module 'virtual:catalogo-nc' { const c: { version: string; objetos: unknown[] }; export default c; }
