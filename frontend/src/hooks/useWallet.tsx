import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Address } from 'viem';
import { activeAccount, connectWallet, sameAddress } from '../lib/wallet';

type WalletState = {
  address?: Address;
  connecting: boolean;
  error?: string;
  connect: () => Promise<Address | undefined>;
  isReviewer: (expected?: string) => boolean;
  refresh: () => Promise<void>;
};

const WalletContext = createContext<WalletState>({
  connecting: false,
  connect: async () => undefined,
  isReviewer: () => false,
  refresh: async () => {},
});

export function WalletProvider({ children }: { children: ReactNode }) {
  const [address, setAddress] = useState<Address | undefined>();
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const refresh = useCallback(async () => {
    setAddress(await activeAccount());
  }, []);

  useEffect(() => {
    void refresh();
    const eth = window.ethereum;
    if (!eth?.on) return;
    const onAccounts = (accounts: unknown) => {
      const list = accounts as string[];
      setAddress((list[0] as Address | undefined) ?? undefined);
    };
    eth.on('accountsChanged', onAccounts);
    return () => eth.removeListener?.('accountsChanged', onAccounts);
  }, [refresh]);

  const connect = useCallback(async () => {
    setConnecting(true);
    setError(undefined);
    try {
      const account = await connectWallet();
      setAddress(account);
      return account;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    } finally {
      setConnecting(false);
    }
  }, []);

  const isReviewer = useCallback((expected?: string) => sameAddress(address, expected), [address]);
  const value = useMemo(() => ({ address, connecting, error, connect, isReviewer, refresh }), [address, connecting, error, connect, isReviewer, refresh]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet() {
  return useContext(WalletContext);
}
