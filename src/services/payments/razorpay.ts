/** Razorpay Checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/), loaded on demand. */
const SRC = 'https://checkout.razorpay.com/v1/checkout.js';

export interface RazorpaySuccess {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill?: { contact?: string; name?: string };
  theme?: { color?: string };
  handler: (res: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => { open: () => void; on: (event: string, cb: (e: unknown) => void) => void };
  }
}

let loading: Promise<void> | null = null;

export function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = SRC;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => {
        loading = null;
        reject(new Error('Could not load the payment window. Check your internet connection and try again.'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** Opens Razorpay Checkout; resolves with the payment proof, rejects 'cancelled' when the customer closes it. */
export async function payWithRazorpay(options: Omit<RazorpayOptions, 'handler' | 'modal'>): Promise<RazorpaySuccess> {
  await loadRazorpay();
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay!({ ...options, handler: resolve, modal: { ondismiss: () => reject(new Error('cancelled')) } });
    checkout.on('payment.failed', () => reject(new Error('The payment failed. No money was taken; you can try again.')));
    checkout.open();
  });
}

/** The key the mock API hands out: there is no Razorpay behind it, so the portal skips the checkout. */
export const MOCK_RAZORPAY_KEY = 'mock';
