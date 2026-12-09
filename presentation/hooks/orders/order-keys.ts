export const orderKeys = {
  scope: (userId?: string) => ['orders', userId] as const,
  list: (userId: string | undefined, page: number) =>
    [...orderKeys.scope(userId), 'list', page] as const,
  detail: (userId: string | undefined, id: string) =>
    [...orderKeys.scope(userId), 'detail', id] as const,
};

export const checkoutKeys = {
  session: (userId: string | undefined, revision: number) =>
    ['checkout', userId, revision] as const,
};
