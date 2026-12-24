export type User = { id: number; login: string; owner: boolean };

/** Wysyła JSON; błąd serwera wraca jako Error z gotowym komunikatem. */
export async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/auth/${path}`, {
      method,
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Brak połączenia z serwerem');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new Error(data?.error ?? 'Coś poszło nie tak');
  return data as T;
}

/** Pełne przeładowanie: w pamięci nie zostaje nic z poprzedniego konta. */
export const restart = () => {
  history.replaceState(null, '', '/');
  location.reload();
};
export const signOut = async () => {
  await send('POST', 'logout');
  restart();
};
