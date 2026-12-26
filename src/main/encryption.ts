import { safeStorage } from 'electron';
import type { Encryption } from './keys.js';

/** The encryption of Electron: the keychain of macOS, DPAPI of Windows, or a wallet of Linux. */
export const systemEncryption: Encryption = {
  isAvailable: async () => {
    // Without a wallet, Electron would use a password that everyone knows.
    if (process.platform === 'linux') {
      const backend = safeStorage.getSelectedStorageBackend();
      if (backend === 'basic_text' || backend === 'unknown') return false;
    }
    return safeStorage.isAsyncEncryptionAvailable();
  },
  encrypt: (text) => safeStorage.encryptStringAsync(text),
  decrypt: async (bytes) => (await safeStorage.decryptStringAsync(bytes)).result,
};
