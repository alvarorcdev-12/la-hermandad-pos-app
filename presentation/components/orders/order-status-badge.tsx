import { Badge } from '@/components/ui/badge';
import { Text } from '@/components/ui/text';
import type { Order } from '@/domain/entities/order.entity';

const labels: Record<string, { label: string; badgeClass: string; textClass: string }> = {
  PAID: {
    label: 'Pagado',
    badgeClass: 'bg-emerald-500/10 border-emerald-500/30',
    textClass: 'text-emerald-700 dark:text-emerald-400',
  },
  PENDING: {
    label: 'Sin pagar',
    badgeClass: 'bg-amber-500/10 border-amber-500/30',
    textClass: 'text-amber-700 dark:text-amber-400',
  },
  PARTIALLY_PAID: {
    label: 'Parcial',
    badgeClass: 'bg-blue-500/10 border-blue-500/30',
    textClass: 'text-blue-700 dark:text-blue-400',
  },
  CANCELLED: {
    label: 'Cancelado',
    badgeClass: 'bg-destructive/10 border-destructive/30',
    textClass: 'text-destructive',
  },
  VOIDED: {
    label: 'Anulado',
    badgeClass: 'bg-muted border-border',
    textClass: 'text-muted-foreground',
  },
  REFUNDED: {
    label: 'Reembolsado',
    badgeClass: 'bg-destructive/10 border-destructive/30',
    textClass: 'text-destructive',
  },
  PARTIALLY_REFUNDED: {
    label: 'Reembolso parcial',
    badgeClass: 'bg-destructive/10 border-destructive/30',
    textClass: 'text-destructive',
  },
};

export function OrderStatusBadge({ order }: { order: Pick<Order, 'financialStatus' | 'status'> }) {
  const config = labels[order.status === 'CANCELLED' ? 'CANCELLED' : order.financialStatus] ?? {
    label: 'No reconocido',
    badgeClass: 'bg-muted border-border',
    textClass: 'text-muted-foreground',
  };
  return (
    <Badge variant="outline" className={config.badgeClass}>
      <Text className={`text-xs font-semibold ${config.textClass}`}>{config.label}</Text>
    </Badge>
  );
}
