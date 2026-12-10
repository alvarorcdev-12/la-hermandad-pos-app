export interface UpdateOrderPayload {
  customerId?: string | null;
  email?: string | null;
  phone?: string | null;
  note?: string | null;
  discountAmount?: number;
  discountReason?: string | null;
  items?: never;
}

export type OrderEdit =
  | { type: 'update'; changes: UpdateOrderPayload }
  | { type: 'add'; productIds: string[] }
  | { type: 'quantity'; itemId: string; quantity: number };
