import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';

/**
 * Data-loading helper used by every screen: it keeps `loading`, `error` and the
 * reload callback in one place and drops results that arrive after a newer
 * request (the classic filter-typing race).
 */
export function useAsync<T>(
  loader: () => Promise<T>,
  deps: unknown[],
  options: { immediate?: boolean; onError?: (error: unknown) => void } = {}
): { data: T | null; loading: boolean; error: unknown; reload: () => Promise<void>; setData: (value: T) => void } {
  const { handleError } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(options.immediate !== false);
  const [error, setError] = useState<unknown>(null);
  const requestId = useRef(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const result = await loaderRef.current();
      if (id === requestId.current) setData(result);
    } catch (loadError) {
      if (id === requestId.current) {
        setError(loadError);
        if (options.onError) options.onError(loadError);
        else handleError(loadError, 'The data could not be loaded.');
      }
    } finally {
      if (id === requestId.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handleError]);

  useEffect(() => {
    if (options.immediate === false) return;
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { data, loading, error, reload, setData };
}

/** Debounces a rapidly changing value (search boxes). */
export function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/** Tracks a form object with a typed setter for individual fields. */
export function useForm<T extends object>(
  initial: T
): {
  values: T;
  setValue: <K extends keyof T>(key: K, value: T[K]) => void;
  setValues: (next: Partial<T>) => void;
  reset: (next?: T) => void;
} {
  const [values, setAll] = useState<T>(initial);
  const setValue = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    setAll((current) => ({ ...current, [key]: value }));
  }, []);
  const setValues = useCallback((next: Partial<T>) => {
    setAll((current) => ({ ...current, ...next }));
  }, []);
  const reset = useCallback((next?: T) => setAll(next ?? initial), [initial]);
  return { values, setValue, setValues, reset };
}
