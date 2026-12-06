import { createContext } from 'react';
export interface SidecarStatus { port: number | null; isSidecarReady: boolean; isStarting: boolean; hasError: boolean }
export const SidecarStatusContext = createContext<{ status: SidecarStatus; setStatus: React.Dispatch<React.SetStateAction<SidecarStatus>> } | null>(null);
