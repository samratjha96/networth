import { QueryClient, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Account, AccountInput, Currency, Me } from "../../shared/model.ts";
import { DEMO_ME, demoRequest } from "./demo.ts";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** Signed-out visitors get the demo portfolio; their calls never reach the server. */
let demo = false;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  if (demo && !path.startsWith("/auth")) {
    try {
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      return demoRequest(init?.method ?? "GET", path, body) as T;
    } catch (error) {
      const status = (error as { status?: number }).status ?? 500;
      throw new ApiError((error as Error).message, status);
    }
  }
  const response = await fetch(`/api${path}`, {
    ...init,
    headers: init?.body ? { "Content-Type": "application/json" } : undefined,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new ApiError(data?.error ?? "Something went wrong.", response.status);
  }
  return (response.status === 204 ? undefined : await response.json()) as T;
}

const send = (method: string, body?: unknown) => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
});

export const useMe = () =>
  useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      try {
        return await request<Me>("/me");
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) throw error;
        demo = true;
        return DEMO_ME;
      }
    },
    retry: false,
  });

export const isDemo = (me: Me | undefined) => me?.id === DEMO_ME.id;

export const usePortfolio = (enabled: boolean) =>
  useQuery({
    queryKey: ["portfolio"],
    enabled,
    queryFn: () => request<{ accounts: Account[] }>("/portfolio").then((r) => r.accounts),
  });

function useWrite<V, R = unknown>(fn: (vars: V) => Promise<R>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSettled: () => client.invalidateQueries({ queryKey: ["portfolio"] }),
  });
}

export const useAddAccount = () =>
  useWrite((v: AccountInput & { balance: number }) =>
    request<{ id: string }>("/accounts", send("POST", v)),
  );

export const useEditAccount = () =>
  useWrite(({ id, ...v }: AccountInput & { id: string }) =>
    request(`/accounts/${id}`, send("PATCH", v)),
  );

export const useDeleteAccount = () =>
  useWrite((id: string) => request(`/accounts/${id}`, send("DELETE")));

export const useAddBalance = () =>
  useWrite(
    ({ accountId, value, recordedAt }: { accountId: string; value: number; recordedAt?: string }) =>
      request(`/accounts/${accountId}/balances`, send("POST", { value, recordedAt })),
  );

export const useEditBalance = () =>
  useWrite(({ id, value, recordedAt }: { id: string; value: number; recordedAt: string }) =>
    request(`/balances/${id}`, send("PATCH", { value, recordedAt })),
  );

export const useDeleteBalance = () =>
  useWrite((id: string) => request(`/balances/${id}`, send("DELETE")));

export function useSetCurrency() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (currency: Currency) => request<Me>("/me", send("PATCH", { currency })),
    onSuccess: (me) => client.setQueryData(["me"], me),
  });
}

export async function signOut() {
  await request("/auth/logout", send("POST"));
  queryClient.clear();
  window.location.assign("/");
}
