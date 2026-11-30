import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { http, httpClient, parseApiError } from "@/Api/httpClient";
import type { IPagedResponse } from "@/Api/types";

/** A pickup ticket for a counter or food court: lines and a total, never a payment (guide §4 PagerOrdersController). */

export enum PagerStatus {
  Preparing = 0,
  Ready = 1,
  /** The customer pressed "on my way". */
  Acknowledged = 2,
  Dismissed = 3,
  /** Picked up. */
  Closed = 4,
  Cancelled = 5,
}

export interface IPagerItemInput {
  name: string;
  quantity: number;
  unitPrice: number;
  notes?: string | null;
  menuItemId?: string | null;
}
export interface IPagerItem extends IPagerItemInput {
  id: string;
  lineTotal: number;
}
export interface IPagerOrder {
  id: string;
  restaurantId: string;
  orderNumber: string;
  /** 6 characters printed under the QR, for customers who can't scan. */
  orderCode: string;
  pageUrl: string;
  status: PagerStatus;
  total: number;
  currencyIsoCode?: string | null;
  readyAt?: string | null;
  notifyCount: number;
  notCollectedRaised: boolean;
  /** At least one phone can be pushed; otherwise staff call the number out. */
  hasPush: boolean;
  creationDateTime: string;
  items: IPagerItem[];
}
export interface IPagerSettings {
  autoRingEnabled: boolean;
  autoRingIntervalMinutes: number;
  autoRingMaxCount: number;
}

export const PAGER_KEY = "pager-orders";

/** On these routes a 403 is an answer ("not included in your subscription"), not a stale token. */
const QUIET = { silent: true, plain403: true } as const;
export const isNotIncluded = (error: unknown) => parseApiError(error).status === 403;

export const useBoard = (restaurantId: string, searchTerm: string) =>
  useQuery({
    queryKey: [PAGER_KEY, "board", restaurantId, searchTerm],
    enabled: !!restaurantId,
    queryFn: ({ signal }) =>
      http.get<IPagedResponse<IPagerOrder>>("pager-orders", {
        params: { restaurantId, activeOnly: true, page: 1, pageSize: 100, ...(searchTerm ? { searchTerm } : {}) },
        signal,
        ...QUIET,
      }),
    placeholderData: keepPreviousData,
    retry: false,
    // Realtime is best effort: also look again every 20 s, and stop once the answer is "not included".
    refetchInterval: (query) => (query.state.error ? false : 20_000),
  });

/** A change to one order: the server's refusal ("only while Ready") is shown, then the board is read again. */
const useBoardMutation = <V,>(run: (value: V) => Promise<IPagerOrder>) => {
  const client = useQueryClient();
  return useMutation({ mutationFn: run, onSettled: () => client.invalidateQueries({ queryKey: [PAGER_KEY] }) });
};

export type PagerAction = "ready" | "ring" | "close" | "cancel";
export const useOrderAction = () => useBoardMutation((v: { id: string; action: PagerAction }) => http.post<IPagerOrder>(`pager-orders/${v.id}/${v.action}`));

export const useSaveOrder = () =>
  useBoardMutation((v: { id?: string; restaurantId: string; orderNumber: string; items: IPagerItemInput[] }) =>
    v.id
      ? http.put<IPagerOrder>(`pager-orders/${v.id}`, { id: v.id, orderNumber: v.orderNumber, items: v.items })
      : http.post<IPagerOrder>("pager-orders", { restaurantId: v.restaurantId, orderNumber: v.orderNumber, items: v.items }),
  );

/** The QR image needs the session headers, so it is fetched and handed to the page as a local URL. */
export const fetchQr = async (id: string): Promise<Blob> => (await httpClient.get(`pager-orders/${id}/qr.png`, { responseType: "blob" })) as unknown as Blob;

const settingsPath = (restaurantId: string) => `restaurants/${restaurantId}/pager-settings`;
export const getPagerSettings = (restaurantId: string) => http.get<IPagerSettings>(settingsPath(restaurantId));
export const useSavePagerSettings = (restaurantId: string) => useMutation({ mutationFn: (body: IPagerSettings) => http.put<IPagerSettings>(settingsPath(restaurantId), body) });
