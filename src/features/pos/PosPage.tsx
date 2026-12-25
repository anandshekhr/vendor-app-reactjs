import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardList,
  CloudOff,
  History,
  ImageOff,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  RefreshCw,
  ShoppingCart,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import { Badge, Button, Checkbox, Dialog, Field, Input, Select } from '@/components/ui';
import { SearchInput } from '@/components/forms/SearchInput';
import { EmptyState } from '@/components/feedback/EmptyState';
import { useAppDispatch, useAppSelector } from '@/hooks/store';
import { useDebounce } from '@/hooks/useDebounce';
import { config } from '@/constants/config';
import { autoPrintPosReceipt } from '@/services/autoprint/autoPrint';
import { receiptDocument } from '@/services/autoprint/document';
import { runPrintJob } from '@/services/autoprint/printer';
import { usePrinterSettings } from '@/services/autoprint/settings';
import { useLiveQuery } from '@/hooks/useLiveQuery';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { useToast } from '@/hooks/useToast';
import { isApiError } from '@/services/api/errors';
import { db, getMeta, META_CATALOGUE_SYNCED_AT, type CachedProduct } from '@/services/offline/db';
import { Receipt, printReceipt, type ReceiptData } from '@/services/printing/Receipt';
import { formatCurrency, formatRelative } from '@/utils/format';
import { uuid } from '@/utils/id';
import { isValidIndianMobile, normalizeIndianMobile } from '@/utils/phone';
import type { PosPaymentMethod, PosProduct, ReceiptWhatsAppStatus } from '@/types/api';
import { deductCachedStock, refreshCachedProduct, refreshCatalogue, findCachedByBarcode, searchCached } from '@/features/offline-sync/catalogue';
import { BarcodeScanner } from '@/features/scanner/BarcodeScanner';
import { useLazyPosLookupBarcodeQuery, usePosCheckoutMutation, usePosTabsQuery } from './api';
import { OpenTabDialog } from './OpenTabDialog';
import {
  addonAdded,
  addonRemoved,
  cartCleared,
  checkoutItems,
  customerChanged,
  estimateTax,
  estimateTotal,
  itemCount,
  lineIncremented,
  lineLabel,
  lineRemoved,
  lineUnitPrice,
  MAX_ADDON_AMOUNT,
  MAX_ADDONS_PER_LINE,
  paymentMethodChanged,
  productAdded,
  quantitySet,
  type CartLine,
} from './posSlice';
import { createOfflineSale, isCatalogueStale, isOfflinePaymentAllowed, OfflinePolicyError } from './offlineSale';

const PAYMENT_METHODS: { value: PosPaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'upi', label: 'UPI' },
  { value: 'card', label: 'Card' },
];

/** "+ Extra" on a cart line: the cashier names the extra and types its price (per unit), e.g. Special masala 20. */
function AddonForm({ line, onAdd }: { line: CartLine; onAdd: (name: string, amount: number) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const value = Number(amount);
  const amountInvalid = amount.trim() !== '' && (!Number.isFinite(value) || value < 0 || value > MAX_ADDON_AMOUNT);
  const canAdd = name.trim() !== '' && amount.trim() !== '' && !amountInvalid;
  if (line.addons.length >= MAX_ADDONS_PER_LINE) return null;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="mt-1 text-xs font-medium text-brand-700 hover:underline" aria-label={`Add an extra to ${line.product.name}`}>
        + Extra
      </button>
    );
  }
  const submit = () => {
    if (!canAdd) return;
    onAdd(name, value);
    setName('');
    setAmount('');
    setOpen(false);
  };
  return (
    <form
      className="mt-1.5 flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Input aria-label="Extra name" placeholder="e.g. Special masala" className="h-7 min-w-0 flex-1 px-2 text-xs" maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      <Input
        aria-label="Extra amount"
        placeholder="₹"
        inputMode="decimal"
        className={`h-7 w-16 px-2 text-xs ${amountInvalid ? 'border-red-500' : ''}`}
        value={amount}
        onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
      />
      <Button type="submit" size="sm" className="h-7 px-2 text-xs" disabled={!canAdd}>
        Add
      </Button>
      <button type="button" onClick={() => setOpen(false)} className="text-ink-subtle hover:text-ink" aria-label="Cancel extra">
        <X className="h-3.5 w-3.5" />
      </button>
    </form>
  );
}

function ProductTile({ product, onAdd, inCart }: { product: PosProduct; onAdd: () => void; inCart: number }) {
  const out = product.stock <= 0;
  return (
    <button
      type="button"
      onClick={onAdd}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface text-left transition hover:border-brand-400 hover:shadow-card focus-visible:ring-2"
      aria-label={`Add ${product.name}, ${formatCurrency(product.final_price)}`}
    >
      <div className="relative flex aspect-[4/3] items-center justify-center bg-ink/[0.03]">
        {product.image ? <img src={product.image} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ImageOff className="h-6 w-6 text-ink-subtle" aria-hidden />}
        {inCart > 0 && <span className="absolute right-1.5 top-1.5 rounded-full bg-brand-600 px-1.5 text-xs font-semibold text-white">{inCart}</span>}
      </div>
      <div className="flex flex-1 flex-col p-2">
        <p className="line-clamp-2 text-xs font-medium leading-snug">{product.name}</p>
        <div className="mt-auto flex items-center justify-between pt-1">
          <span className="text-sm font-semibold tabular">{formatCurrency(product.final_price)}</span>
          <span className={`text-[11px] ${out ? 'font-semibold text-red-600' : 'text-ink-subtle'}`}>{out ? 'Out' : `${product.stock} left`}</span>
        </div>
      </div>
    </button>
  );
}

export function PosPage() {
  const dispatch = useAppDispatch();
  const toast = useToast();
  const online = useOnlineStatus();
  const business = useAppSelector((s) => s.auth.business);
  const cart = useAppSelector((s) => s.pos);
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 200);
  const [category, setCategory] = useState<string>('');
  const [syncing, setSyncing] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  // Non-cash sale whose money hasn't arrived yet (or a credit sale): recorded as payment pending.
  const [payLater, setPayLater] = useState(false);
  // WhatsApp the receipt link when the customer gave both a name and a number (on by default, the cashier can untick).
  const [sendReceipt, setSendReceipt] = useState(true);
  const [paymentReference, setPaymentReference] = useState('');
  const [discount, setDiscount] = useState('');
  // The discount is typed in rupees or as a % of the items; the server is always sent rupees.
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [ambiguous, setAmbiguous] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  // Bill to: null = pay now; otherwise an open tab (table/customer) that is paid once, at the end.
  const [params, setParams] = useSearchParams();
  const [tabId, setTabId] = useState<number | null>(() => Number(params.get('tab')) || null);
  const [newTabOpen, setNewTabOpen] = useState(false);
  const tabsQuery = usePosTabsQuery(undefined, { skip: !online });
  const openTabs = useMemo(() => tabsQuery.data ?? [], [tabsQuery.data]);
  const selectedTab = online && tabId ? openTabs.find((t) => t.id === tabId) : undefined;
  const printer = usePrinterSettings();
  const [lookupBarcode] = useLazyPosLookupBarcodeQuery();
  const [checkout, checkoutState] = usePosCheckoutMutation();
  // One idempotency key per cart attempt; regenerated whenever the cart contents change.
  const idempotencyKey = useRef(uuid());

  const catalogueSyncedAt = useLiveQuery(() => getMeta<number>(META_CATALOGUE_SYNCED_AT), [], undefined as number | undefined);
  const catalogueCount = useLiveQuery(() => db.products.count(), [], 0);
  const results = useLiveQuery(() => searchCached(q, 60), [q], [] as CachedProduct[]);
  const categories = useLiveQuery(
    async () => [...new Set((await db.products.toArray()).map((p) => p.category_name).filter(Boolean) as string[])].sort(),
    [catalogueCount],
    [] as string[],
  );
  const pendingOffline = useLiveQuery(
    () => db.sales.where('status').anyOf('pending', 'syncing', 'unknown', 'conflict').filter((s) => s.shopId === business?.shopId).count(),
    [business?.shopId],
    0,
  );

  const stale = isCatalogueStale(catalogueSyncedAt);
  const itemsTotal = estimateTotal(cart.lines);
  const typedDiscount = Math.max(0, Number(discount) || 0);
  const discountValue = online && !selectedTab ? Math.round((discountMode === 'percent' ? (itemsTotal * Math.min(typedDiscount, 100)) / 100 : typedDiscount) * 100) / 100 : 0;
  const discountInvalid = discountValue > itemsTotal || (discountMode === 'percent' && typedDiscount > 100);
  // GST added on top for products priced without it (as the server does at checkout).
  const taxValue = estimateTax(cart.lines);
  const total = Math.max(0, itemsTotal - discountValue) + taxValue;
  const count = itemCount(cart.lines);
  const methodNeedsConfirmation = cart.paymentMethod !== 'cash';
  const offlineMethodBlocked = !online && !isOfflinePaymentAllowed(cart.paymentMethod);
  const phoneInvalid = cart.customerPhone.trim() !== '' && !isValidIndianMobile(cart.customerPhone);
  const canSendReceipt = cart.customerName.trim() !== '' && cart.customerPhone.trim() !== '' && !phoneInvalid;
  const wantsReceipt = canSendReceipt && sendReceipt;

  // A new key whenever the sale itself changes; an unchanged retry keeps its key, so the server can dedupe it.
  useEffect(() => {
    idempotencyKey.current = uuid();
    setAmbiguous(false);
  }, [cart.lines, cart.paymentMethod, discount, discountMode, payLater, tabId]);

  // When the tab was chosen; only a tab list fetched after that can say the tab is gone (a new tab isn't listed yet).
  const tabChosenAt = useRef(0);
  const chooseTab = useCallback(
    (id: number | null) => {
      tabChosenAt.current = Date.now();
      setTabId(id);
      setParams(id ? { tab: String(id) } : {}, { replace: true });
    },
    [setParams],
  );

  // The chosen tab was settled or cancelled elsewhere: fall back to paying now.
  useEffect(() => {
    const fresh = !tabsQuery.isFetching && (tabsQuery.fulfilledTimeStamp ?? 0) > tabChosenAt.current;
    if (tabId && tabsQuery.isSuccess && fresh && !openTabs.some((t) => t.id === tabId)) chooseTab(null);
  }, [tabId, tabsQuery.isSuccess, tabsQuery.isFetching, tabsQuery.fulfilledTimeStamp, openTabs, chooseTab]);

  useEffect(() => {
    setPaymentConfirmed(false);
  }, [cart.paymentMethod, total]);

  // Auto-print the receipt when a sale completes (Settings → Printer). Each sale prints once per device.
  useEffect(() => {
    if (receipt) void autoPrintPosReceipt(receipt, business);
  }, [receipt, business]);

  useEffect(() => {
    if (cart.lines.length === 0) {
      setDiscount('');
      setPayLater(false);
      setPaymentReference('');
    }
  }, [cart.lines.length]);

  const syncCatalogue = useCallback(async () => {
    if (!navigator.onLine) return;
    setSyncing(true);
    try {
      const n = await refreshCatalogue();
      toast.success('Catalogue synced', `${n} active products cached for offline use.`);
    } catch (err) {
      toast.error('Catalogue sync failed', err);
    } finally {
      setSyncing(false);
    }
  }, [toast]);

  // First open on this device: build the offline catalogue automatically.
  useEffect(() => {
    if (online && catalogueSyncedAt === undefined) {
      const t = window.setTimeout(() => {
        void db.products.count().then((n) => {
          if (n === 0) void syncCatalogue();
        });
      }, 300);
      return () => window.clearTimeout(t);
    }
  }, [online, catalogueSyncedAt, syncCatalogue]);

  // Online with an outdated catalogue (stock changes from online orders and adjustments): refresh it quietly once.
  const quietRefreshDone = useRef(false);
  useEffect(() => {
    if (!online || !stale || catalogueSyncedAt === undefined || quietRefreshDone.current) return;
    quietRefreshDone.current = true;
    void refreshCatalogue().catch(() => undefined);
  }, [online, stale, catalogueSyncedAt]);

  const filtered = useMemo(() => (category ? results.filter((p) => p.category_name === category) : results), [results, category]);
  // Units of each product across its lines (a product can be on two lines with different extras).
  const quantities = useMemo(() => {
    const m = new Map<number, number>();
    for (const l of cart.lines) m.set(l.product.id, (m.get(l.product.id) ?? 0) + l.quantity);
    return m;
  }, [cart.lines]);

  const addProduct = (p: PosProduct) => {
    const current = quantities.get(p.id) ?? 0;
    if (current + 1 > p.stock) toast.warning(`${p.name}: only ${p.stock} in stock`, 'The server will reject the sale if stock is insufficient.');
    dispatch(productAdded(p));
  };

  const incrementLine = (l: CartLine) => {
    const current = quantities.get(l.product.id) ?? 0;
    if (current + 1 > l.product.stock) toast.warning(`${l.product.name}: only ${l.product.stock} in stock`, 'The server will reject the sale if stock is insufficient.');
    dispatch(lineIncremented(l.id));
  };

  const handleScan = async (code: string) => {
    if (navigator.onLine) {
      const res = await lookupBarcode(code);
      if (res.data) {
        void refreshCachedProduct(res.data).catch(() => undefined);
        return addProduct(res.data);
      }
      if (isApiError(res.error) && res.error.status === 404) return toast.error(`No active product for barcode ${code}`);
      // Network trouble: fall through to the cached catalogue.
    }
    const cached = await findCachedByBarcode(code);
    if (cached) {
      addProduct(cached);
      if (!navigator.onLine) toast.info(`Added from offline catalogue`, cached.name);
    } else {
      toast.error(`Barcode ${code} not found`, navigator.onLine ? undefined : 'Not in the offline catalogue.');
    }
  };

  const addToTab = async () => {
    if (!selectedTab) return;
    try {
      const order = await checkout({
        request: {
          items: checkoutItems(cart.lines),
          // Recorded unpaid on the tab; the real method is taken when the tab is settled.
          payment_method: 'cash',
          payment_status: 'pending',
          customer_name: '',
          customer_phone: '',
          client_reference: idempotencyKey.current,
          tab_id: selectedTab.id,
        },
        idempotencyKey: idempotencyKey.current,
      }).unwrap();
      await deductCachedStock(cart.lines.map((l) => ({ productId: l.product.id, quantity: l.quantity }))).catch(() => undefined);
      toast.success(`Added ${formatCurrency(order.total_amount)} to ${selectedTab.display_name}`, 'Settle the tab from Open tabs when the customer pays.');
      dispatch(cartCleared());
      chooseTab(null);
      setCartOpen(false);
    } catch (err) {
      const e = isApiError(err) ? err : null;
      if (e && (e.isAmbiguous || e.status === null || (e.status ?? 0) >= 500)) setAmbiguous(true);
      else toast.error('Could not add to the tab', err);
    }
  };

  const tellReceiptOutcome = (outcome: ReceiptWhatsAppStatus | null | undefined, phone: string) => {
    if (outcome === 'queued') toast.success('Receipt sent on WhatsApp', phone);
    else if (outcome === 'invalid_phone') toast.warning('Receipt not sent', 'That number is not a valid mobile number.');
    else if (outcome === 'unavailable') toast.info('Receipt not sent', 'WhatsApp receipts are not set up yet. You can share the receipt link from the sale.');
    // undefined: an older server without WhatsApp receipts; nothing to say.
  };

  const completeOnline = async () => {
    try {
      const order = await checkout({
        request: {
          items: checkoutItems(cart.lines),
          payment_method: cart.paymentMethod,
          customer_name: cart.customerName.trim(),
          customer_phone: cart.customerPhone.trim() ? normalizeIndianMobile(cart.customerPhone) : '',
          client_reference: idempotencyKey.current,
          discount_amount: discountValue ? discountValue.toFixed(2) : undefined,
          payment_status: payLater ? 'pending' : 'paid',
          payment_reference: paymentReference.trim() || undefined,
          send_receipt: wantsReceipt,
        },
        idempotencyKey: idempotencyKey.current,
      }).unwrap();
      if (wantsReceipt) tellReceiptOutcome(order.receipt_whatsapp, order.customer_phone);
      setReceipt({
        orderId: order.id,
        createdAt: order.created_at,
        lines: (order.items ?? []).map((i) => ({
          name: lineLabel(i.product_snapshot?.name ?? `#${i.product}`, i.product_snapshot?.addons),
          quantity: i.quantity,
          unitPrice: i.unit_price,
          lineTotal: i.line_total ?? Number(i.unit_price) * i.quantity,
        })),
        itemTotal: order.item_total,
        discount: order.discount_amount,
        tax: order.tax_amount,
        total: order.total_amount,
        paymentMethod: cart.paymentMethod,
        customerName: order.customer_name,
        customerPhone: order.customer_phone,
        paidConfirmed: order.is_paid,
      });
      // The server took the stock off; show the same on this device's POS grid straight away.
      await deductCachedStock(cart.lines.map((l) => ({ productId: l.product.id, quantity: l.quantity }))).catch(() => undefined);
      dispatch(cartCleared());
      setCartOpen(false);
    } catch (err) {
      const e = isApiError(err) ? err : null;
      if (e?.isNetworkError && !e.isAmbiguous) {
        toast.warning('You went offline', 'Record the sale offline or try again when connected.');
      } else if (e && (e.isAmbiguous || e.status === null || (e.status ?? 0) >= 500)) {
        // The request may have been processed. With server idempotency the same key makes a retry safe;
        // otherwise the cashier must check the sales history first.
        setAmbiguous(true);
      } else {
        toast.error('Checkout rejected', err);
      }
    }
  };

  const completeOffline = async () => {
    try {
      if (!business) throw new OfflinePolicyError('Business profile is not loaded.');
      const sale = await createOfflineSale({
        shopId: business.shopId,
        lines: cart.lines,
        paymentMethod: cart.paymentMethod,
        customerName: cart.customerName,
        customerPhone: cart.customerPhone.trim() ? normalizeIndianMobile(cart.customerPhone) : '',
        sendReceipt: wantsReceipt,
      });
      setReceipt({
        orderId: null,
        clientReference: sale.clientReference,
        createdAt: sale.createdAt,
        lines: sale.items.map((i) => ({ name: lineLabel(i.name, i.addons), quantity: i.quantity, unitPrice: i.unitPrice, lineTotal: Number(i.unitPrice) * i.quantity })),
        itemTotal: (Number(sale.provisionalTotal) - taxValue).toFixed(2),
        discount: null,
        tax: taxValue ? taxValue.toFixed(2) : null,
        total: sale.provisionalTotal,
        paymentMethod: sale.paymentMethod,
        customerName: sale.customerName,
        customerPhone: sale.customerPhone,
        paidConfirmed: false,
      });
      // Keep the till's counts right until the sale syncs (the server then takes the same stock off).
      await deductCachedStock(sale.items.map((i) => ({ productId: i.productId, quantity: i.quantity }))).catch(() => undefined);
      dispatch(cartCleared());
      setCartOpen(false);
      toast.info('Sale saved offline', wantsReceipt ? 'It will sync, and the receipt will go on WhatsApp, when you are back online.' : 'It will sync automatically when you are back online.');
    } catch (err) {
      toast.error(err instanceof OfflinePolicyError ? 'Not allowed offline' : 'Could not save offline sale', err instanceof Error ? err.message : err);
    }
  };

  const canCheckout = selectedTab
    ? cart.lines.length > 0
    : cart.lines.length > 0 && !phoneInvalid && !offlineMethodBlocked && !discountInvalid && (!methodNeedsConfirmation || paymentConfirmed || payLater || !online);

  const cartPanel = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">
          Current sale <span className="text-ink-subtle">({count} item{count === 1 ? '' : 's'})</span>
        </h2>
        {cart.lines.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => dispatch(cartCleared())} leftIcon={<Trash2 className="h-3.5 w-3.5" />}>
            Clear
          </Button>
        )}
      </div>
      <div className="flex-1 overflow-y-auto">
        {cart.lines.length === 0 ? (
          <EmptyState icon={<ShoppingCart className="h-5 w-5" />} title="Cart is empty" description="Scan a barcode or tap a product." />
        ) : (
          <ul className="divide-y divide-line">
            {cart.lines.map((l) => {
              const over = (quantities.get(l.product.id) ?? 0) > l.product.stock;
              const unit = lineUnitPrice(l);
              return (
                <li key={l.id} className="px-4 py-2.5" data-testid="cart-line">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{l.product.name}</p>
                      <p className="text-xs text-ink-subtle">
                        {l.addons.length ? `${formatCurrency(l.product.final_price)} + extras = ${formatCurrency(unit)} each` : `${formatCurrency(l.product.final_price)} each`}
                      </p>
                      {l.addons.length > 0 && (
                        <ul className="mt-1 flex flex-wrap gap-1" aria-label={`Extras on ${lineLabel(l.product.name, l.addons)}`}>
                          {l.addons.map((a, i) => (
                            <li key={`${a.name}-${i}`} className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-xs text-brand-800">
                              + {a.name} {formatCurrency(a.amount)}
                              <button type="button" onClick={() => dispatch(addonRemoved({ lineId: l.id, index: i }))} aria-label={`Remove extra ${a.name}`} className="hover:text-red-600">
                                <X className="h-3 w-3" />
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                      <AddonForm line={l} onAdd={(name, amount) => dispatch(addonAdded({ lineId: l.id, name, amount }))} />
                    </div>
                    <button type="button" onClick={() => dispatch(lineRemoved(l.id))} className="text-ink-subtle hover:text-red-600" aria-label={`Remove ${l.product.name}`}>
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => dispatch(quantitySet({ lineId: l.id, quantity: l.quantity - 1 }))} aria-label="Decrease quantity">
                        <Minus className="h-3 w-3" />
                      </Button>
                      <Input
                        aria-label={`Quantity of ${l.product.name}`}
                        className="h-7 w-14 px-1 text-center"
                        inputMode="numeric"
                        value={l.quantity}
                        onChange={(e) => dispatch(quantitySet({ lineId: l.id, quantity: Number(e.target.value.replace(/\D/g, '')) || 0 }))}
                      />
                      <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => incrementLine(l)} aria-label="Increase quantity">
                        <Plus className="h-3 w-3" />
                      </Button>
                    </div>
                    <span className="text-sm font-semibold tabular">{formatCurrency(unit * l.quantity)}</span>
                  </div>
                  {over && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-amber-700">
                      <AlertTriangle className="h-3 w-3" /> Only {l.product.stock} in stock (last known)
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="space-y-3 border-t border-line p-4">
        <Field label="Bill to" hint={online ? undefined : 'Tabs need an internet connection.'}>
          <Select
            value={selectedTab ? String(selectedTab.id) : ''}
            disabled={!online}
            onChange={(e) => {
              if (e.target.value === 'new') return setNewTabOpen(true);
              chooseTab(Number(e.target.value) || null);
            }}
          >
            <option value="">Pay now</option>
            {openTabs.map((t) => (
              <option key={t.id} value={t.id}>
                {t.display_name} · open tab · {formatCurrency(t.amount_due)} due
              </option>
            ))}
            <option value="new">+ New tab (table or customer)…</option>
          </Select>
        </Field>
        {selectedTab ? (
          <p className="rounded-md bg-brand-50 p-2 text-xs text-brand-800 dark:bg-brand-900/30 dark:text-brand-100">
            These items go on <strong>{selectedTab.display_name}</strong>'s tab ({selectedTab.order_count} round{selectedTab.order_count === 1 ? '' : 's'} so far,{' '}
            {formatCurrency(selectedTab.amount_due)} due). Stock is taken now; payment is collected when the tab is settled.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Input aria-label="Customer name" placeholder="Customer name (optional)" value={cart.customerName} onChange={(e) => dispatch(customerChanged({ name: e.target.value }))} maxLength={100} />
              <Input
                aria-label="Customer phone"
                aria-invalid={phoneInvalid || undefined}
                placeholder="Phone (optional)"
                inputMode="tel"
                value={cart.customerPhone}
                onChange={(e) => dispatch(customerChanged({ phone: e.target.value }))}
              />
            </div>
            {phoneInvalid && <p className="text-xs text-red-600">Enter a valid 10-digit mobile number or leave it blank.</p>}
            {canSendReceipt && (
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={sendReceipt} onChange={(e) => setSendReceipt(e.target.checked)} />
                <MessageCircle className="h-4 w-4 text-green-600" aria-hidden />
                Send the receipt on WhatsApp
              </label>
            )}
            {!cart.customerName && !cart.customerPhone && (
              <p className="flex items-center gap-1 text-xs text-ink-subtle">
                <UserRound className="h-3 w-3" /> Walk-in customer
              </p>
            )}
            <Field label="Payment method">
              <Select value={cart.paymentMethod} onChange={(e) => dispatch(paymentMethodChanged(e.target.value as PosPaymentMethod))}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value} disabled={!online && !isOfflinePaymentAllowed(m.value)}>
                    {m.label}
                    {!online && !isOfflinePaymentAllowed(m.value) ? ' (online only)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
            {online && cart.lines.length > 0 && (
              <div className="space-y-2">
                {methodNeedsConfirmation && !payLater && (
                  <label className="flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
                    <Checkbox checked={paymentConfirmed} onChange={(e) => setPaymentConfirmed(e.target.checked)} className="mt-0.5" />
                    I have seen {formatCurrency(total)} received on the {cart.paymentMethod.toUpperCase()} terminal/app.
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs text-ink-muted">
                  <Checkbox checked={payLater} onChange={(e) => setPayLater(e.target.checked)} />
                  Not paid yet — record as payment pending (mark paid later from the sale)
                </label>
                {methodNeedsConfirmation && (
                  <Input
                    aria-label="Payment reference"
                    placeholder={cart.paymentMethod === 'upi' ? 'UPI transaction ID (optional)' : 'Card slip number (optional)'}
                    value={paymentReference}
                    onChange={(e) => setPaymentReference(e.target.value)}
                    maxLength={200}
                  />
                )}
              </div>
            )}
          </>
        )}
        <dl className="space-y-1 text-sm">
          <div className="flex justify-between text-ink-muted">
            <dt>Items</dt>
            <dd className="tabular">{formatCurrency(itemsTotal)}</dd>
          </div>
          <div className="flex items-center justify-between gap-3 text-ink-muted">
            <dt>Discount</dt>
            <dd>
              {selectedTab ? (
                <span className="text-xs">When settling</span>
              ) : online ? (
                <span className="flex items-center gap-1">
                  <span className="inline-flex rounded-md border border-line p-0.5" role="group" aria-label="Discount in">
                    {(['amount', 'percent'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={discountMode === m}
                        onClick={() => setDiscountMode(m)}
                        className={`rounded px-1.5 text-xs font-medium ${discountMode === m ? 'bg-brand-600 text-white' : 'text-ink-muted hover:bg-ink/5'}`}
                      >
                        {m === 'amount' ? '₹' : '%'}
                      </button>
                    ))}
                  </span>
                  <Input
                    // The cart renders twice (desktop panel + mobile drawer), so no shared id/htmlFor here.
                    aria-label={discountMode === 'amount' ? 'Discount (₹)' : 'Discount (%)'}
                    inputMode="decimal"
                    className="h-8 w-24 text-right"
                    value={discount}
                    aria-invalid={discountInvalid || undefined}
                    onChange={(e) => setDiscount(e.target.value.replace(/[^\d.]/g, ''))}
                    placeholder="0"
                  />
                </span>
              ) : (
                <span className="text-xs">Online only</span>
              )}
            </dd>
          </div>
          {discountMode === 'percent' && discountValue > 0 && !discountInvalid && (
            <div className="flex justify-end text-xs text-ink-muted">− {formatCurrency(discountValue)}</div>
          )}
          {discountInvalid && <p className="text-xs text-red-600">The discount can't be more than the bill.</p>}
          <div className="flex justify-between text-ink-muted">
            <dt>GST added</dt>
            <dd className="tabular">{taxValue ? formatCurrency(taxValue) : 'Included in prices'}</dd>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <dt>{discountValue ? 'Total after discount' : 'Estimated total'}</dt>
            <dd className="tabular">{formatCurrency(total)}</dd>
          </div>
        </dl>
        {ambiguous &&
          (config.posServerIdempotency ? (
            <div role="alert" className="rounded-md border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
              The server did not respond. Retrying is safe: it uses the same sale reference, so the sale is recorded only once.
            </div>
          ) : (
            <div role="alert" className="rounded-md border border-amber-400 bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-900/20 dark:text-amber-200">
              The server did not respond, so we cannot tell whether this sale was saved.{' '}
              <Link to="/pos/sales" className="font-semibold underline">
                Check sales history
              </Link>{' '}
              before trying again, to avoid a duplicate sale.
            </div>
          ))}
        {selectedTab ? (
          <Button size="lg" className="w-full" disabled={!canCheckout} loading={checkoutState.isLoading} onClick={addToTab} leftIcon={<ClipboardList className="h-4 w-4" />}>
            {ambiguous ? 'Retry adding to tab' : `Add to ${selectedTab.display_name} · ${formatCurrency(total)}`}
          </Button>
        ) : online ? (
          <Button size="lg" className="w-full" disabled={!canCheckout} loading={checkoutState.isLoading} onClick={completeOnline}>
            {ambiguous ? (config.posServerIdempotency ? 'Retry checkout' : 'Retry checkout anyway') : `Charge ${formatCurrency(total)}`}
          </Button>
        ) : (
          <Button size="lg" className="w-full" disabled={!canCheckout} onClick={completeOffline} leftIcon={<CloudOff className="h-4 w-4" />}>
            Save offline sale · {formatCurrency(total)}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <div className="-mx-3 -my-5 flex min-h-[calc(100vh-3.5rem)] flex-col sm:-mx-5 lg:-mx-6 lg:flex-row">
      <section className="flex min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4" aria-label="Products">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">Point of Sale</h1>
          <div className="flex flex-wrap items-center gap-2">
            {pendingOffline > 0 && (
              <Link to="/pos/sales?tab=offline">
                <Badge tone="warning">{pendingOffline} offline sale(s) pending</Badge>
              </Link>
            )}
            <Link to="/pos/tabs">
              <Button variant="outline" size="sm" leftIcon={<ClipboardList className="h-3.5 w-3.5" />}>
                Open tabs{openTabs.length ? ` (${openTabs.length})` : ''}
              </Button>
            </Link>
            <Link to="/pos/sales">
              <Button variant="outline" size="sm" leftIcon={<History className="h-3.5 w-3.5" />}>
                Sales
              </Button>
            </Link>
            <Button variant="outline" size="sm" onClick={syncCatalogue} loading={syncing} disabled={!online} leftIcon={<RefreshCw className="h-3.5 w-3.5" />}>
              Sync catalogue
            </Button>
          </div>
        </div>
        <p className={`text-xs ${stale ? 'font-medium text-amber-700' : 'text-ink-subtle'}`} role="status">
          {catalogueSyncedAt ? `Catalogue: ${catalogueCount} products, synced ${formatRelative(catalogueSyncedAt)}.` : 'Catalogue not synced on this device yet.'}
          {stale && catalogueSyncedAt ? ' Prices and stock may be outdated.' : ''}
          {!online && ' Offline: cash sales are queued and synced later.'}
        </p>
        <BarcodeScanner onScan={handleScan} compact dedupeMs={900} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, SKU or barcode" label="Search products" className="w-full sm:flex-1" />
        </div>
        {categories.length > 0 && (
          <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="Categories">
            {['', ...categories].map((c) => (
              <button
                key={c || 'all'}
                type="button"
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className={`whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${category === c ? 'border-brand-600 bg-brand-600 text-white' : 'border-line bg-surface text-ink-muted hover:text-ink'}`}
              >
                {c || 'All'}
              </button>
            ))}
          </div>
        )}
        {catalogueCount === 0 ? (
          <EmptyState
            title={online ? 'Building offline catalogue…' : 'No offline catalogue'}
            description={online ? 'Your products are being cached so the POS works without internet.' : 'Connect to the internet once to cache your products.'}
          />
        ) : filtered.length === 0 ? (
          <EmptyState title="No products found" />
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
            {filtered.map((p) => (
              <ProductTile key={p.id} product={p} inCart={quantities.get(p.id) ?? 0} onAdd={() => addProduct(p)} />
            ))}
          </div>
        )}
      </section>

      <aside className="hidden w-[380px] shrink-0 border-l border-line bg-surface lg:block" aria-label="Cart">
        <div className="sticky top-0 h-[calc(100vh-3.5rem)]">{cartPanel}</div>
      </aside>

      <div className="sticky bottom-0 border-t border-line bg-surface p-3 lg:hidden">
        <Button size="lg" className="w-full" onClick={() => setCartOpen(true)} leftIcon={<ShoppingCart className="h-4 w-4" />}>
          {selectedTab ? selectedTab.display_name : 'View cart'} · {count} · {formatCurrency(total)}
        </Button>
      </div>
      <Dialog open={cartOpen} onClose={() => setCartOpen(false)} title="Cart" size="md">
        <div className="-mx-5 -my-4">{cartPanel}</div>
      </Dialog>

      <OpenTabDialog
        open={newTabOpen}
        onClose={() => setNewTabOpen(false)}
        onOpened={(id) => {
          setNewTabOpen(false);
          chooseTab(id);
        }}
      />

      <Dialog
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title={receipt?.orderId ? `Sale #${receipt.orderId} completed` : 'Offline sale recorded'}
        description={receipt?.orderId ? 'Saved on the server. Stock has been updated.' : 'Pending sync — shown as provisional until the server confirms it.'}
        footer={
          <>
            <Button variant="outline" onClick={() => setReceipt(null)}>
              New sale
            </Button>
            <Button
              onClick={async () => {
                // A thermal printer gets the receipt directly; otherwise use the browser's print dialog.
                if (!receipt || printer.connection === 'browser') return printReceipt();
                const ok = await runPrintJob(`pos:reprint:${Date.now()}`, () => receiptDocument(receipt, business), { auto: false });
                if (!ok) toast.error('Could not reach the printer', 'Check Settings → Printer.');
              }}
              leftIcon={<Printer className="h-4 w-4" />}
            >
              Print receipt
            </Button>
          </>
        }
      >
        {receipt && <Receipt business={business} data={receipt} />}
      </Dialog>
    </div>
  );
}
