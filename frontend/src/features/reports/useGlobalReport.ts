import { useEffect, useState } from 'react';
import { fetchGlobalReport } from './reportsApi';
import type { GlobalReport } from './types';

interface State {
  data: GlobalReport | null;
  isLoading: boolean;
  error: string | null;
}

export function useGlobalReport(from: string, to: string, enabled = true): State {
  const [state, setState] = useState<State>({ data: null, isLoading: enabled, error: null });

  useEffect(() => {
    if (!enabled) {
      setState({ data: null, isLoading: false, error: null });
      return;
    }

    const ctrl = new AbortController();
    setState((s) => ({ ...s, isLoading: true, error: null }));

    fetchGlobalReport(from, to, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setState({ data, isLoading: false, error: null });
      })
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        const message = e instanceof Error ? e.message : 'Erreur inconnue.';
        setState({ data: null, isLoading: false, error: message });
      });

    return () => ctrl.abort();
  }, [from, to, enabled]);

  return state;
}