interface Window {
  electronAPI?: {
    isElectron: boolean;
    preferences: {
      getItem: (key: string) => string | null;
      setItem: (key: string, value: string) => void;
    };
    onCloseRequested: (callback: () => void) => () => void;
    allowClose: () => void;
  };
}
